// Full .bak backups with Grandfather-Father-Son rotation (files starting with "_" are not served as API routes)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';

export const BUCKET = 'fb-templates';
export const GFS = { daily: 7, weekly: 4, monthly: 12, manual: 5 };
const PAGE = 1000;

// ---------- GFS rules ----------

// Calendar parts in Thailand time; the cron runs at 23:30 so the date matches the day being backed up
export function bangkokParts(now = new Date()) {
  const t = new Date(now.getTime() + 7 * 3600 * 1000);
  const y = t.getUTCFullYear(), m = t.getUTCMonth(), d = t.getUTCDate();
  return {
    date: t.toISOString().slice(0, 10),
    time: t.toISOString().slice(11, 16).replace(':', ''),
    isSunday: t.getUTCDay() === 0,
    isMonthEnd: d === new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  };
}

// One backup file can be Daily, Weekly (Sunday) and Monthly (last day of the month) at the same time
export function tagsFor(parts) {
  return ['daily', ...(parts.isSunday ? ['weekly'] : []), ...(parts.isMonthEnd ? ['monthly'] : [])];
}

// Adds a new backup to the list and drops tags beyond each limit (newest kept); files left without any tag are returned in `remove`
export function planGfs(entries, entry, limits = GFS) {
  const next = entries.filter(e => e.file !== entry.file).map(e => ({ ...e, tags: [...e.tags] }));
  next.push({ ...entry, tags: [...entry.tags] });
  const key = e => e.created_at || e.date;
  next.sort((a, b) => key(b).localeCompare(key(a)));
  for (const [tag, keep] of Object.entries(limits)) {
    next.filter(e => e.tags.includes(tag)).slice(keep).forEach(e => { e.tags = e.tags.filter(t => t !== tag); });
  }
  return { entries: next.filter(e => e.tags.length), remove: next.filter(e => !e.tags.length) };
}

// ---------- .bak build (same code as the web export) ----------

export function loadFbBackup() {
  const src = fs.readFileSync(new URL('../js/fb-backup.js', import.meta.url), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'window', src)(mod, {});
  return mod.exports;
}

export async function loadSql() {
  const require = createRequire(import.meta.url);
  const initSqlJs = require('sql.js');
  return initSqlJs({ locateFile: file => require.resolve(`sql.js/dist/${file}`) });
}

export async function buildBak({ SQL, FbBackup, template, fetchRows }) {
  const probe = new SQL.Database(template);
  const data = {};
  try {
    for (const table of FbBackup.dataTables(probe)) {
      const columns = FbBackup.columnsOf(probe, table);
      const rows = await fetchRows(table);
      data[table] = { columns, values: rows.map(r => columns.map(c => (r[c] === undefined ? null : r[c]))) };
    }
  } finally {
    probe.close();
  }
  return FbBackup.build(SQL, template, data);
}

async function fetchRows(sb, uid, table) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from(table).select('*').eq('user_id', uid).is('deleted_at', null)
      .order('_id').range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// ---------- storage ----------

async function readManifest(sb, uid) {
  const { data, error } = await sb.storage.from(BUCKET).download(`${uid}/gfs/index.json`);
  if (error) return [];
  try { return JSON.parse(await data.text()); } catch { return []; }
}

async function writeManifest(sb, uid, entries) {
  const { error } = await sb.storage.from(BUCKET).upload(`${uid}/gfs/index.json`, Buffer.from(JSON.stringify(entries)), {
    contentType: 'application/json', upsert: true
  });
  if (error) throw new Error(`index.json: ${error.message}`);
}

async function downloadBytes(sb, path) {
  const { data, error } = await sb.storage.from(BUCKET).download(path);
  if (error) throw new Error(`${path}: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}

// ---------- email (Resend) ----------

export async function sendBackupEmail({ apiKey, from, to, entry, labels, bytes }) {
  const packed = gzipSync(bytes);
  const mb = b => (b.length / 1048576).toFixed(1);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [to],
      subject: `FastBudget backup ${entry.date} (${labels.join(' + ')})`,
      text: `FastBudget full backup of ${entry.date}\n${entry.tags.length ? `Kept as: ${entry.tags.join(', ')}\n` : ''}Size: ${mb(packed)} MB (${mb(bytes)} MB uncompressed)\n\nExtract the .gz file to get ${entry.file}, then restore it in the FastBudget Settings > Backup page or in the Fast Budget app.`,
      attachments: [{ filename: `${entry.file}.gz`, content: packed.toString('base64') }]
    })
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

// Emails one stored backup file (picked in the Settings page) to the configured address
export async function emailBackupFile(sb, path, email) {
  const bytes = await downloadBytes(sb, path);
  const file = path.split('/').pop();
  await sendBackupEmail({ ...email, entry: { file, date: file.replace(/\.bak$/, ''), tags: [] }, labels: ['requested'], bytes });
}

// ---------- one user ----------

export async function runUserBackup(sb, uid, { SQL, FbBackup, now = new Date(), force = false, email = null }) {
  const parts = bangkokParts(now);
  const manifest = await readManifest(sb, uid);
  const existing = manifest.find(e => e.date === parts.date && !e.manual);
  let entry = existing;
  let bytes = null;

  if (!existing || force) {
    const template = await downloadBytes(sb, `${uid}/template.bak`);
    bytes = await buildBak({ SQL, FbBackup, template, fetchRows: table => fetchRows(sb, uid, table) });
    const file = force ? `FastBudget_${parts.date}_${parts.time}.bak` : `FastBudget_${parts.date}.bak`;
    const { error } = await sb.storage.from(BUCKET).upload(`${uid}/gfs/${file}`, Buffer.from(bytes), {
      contentType: 'application/octet-stream', upsert: true
    });
    if (error) throw new Error(`${file}: ${error.message}`);
    entry = force
      ? { file, date: parts.date, size: bytes.length, created_at: now.toISOString(), tags: ['manual'], manual: true }
      : { file, date: parts.date, size: bytes.length, created_at: now.toISOString(), tags: tagsFor(parts), emailed: existing?.emailed || {} };
  }

  const plan = planGfs(manifest, entry);
  await writeManifest(sb, uid, plan.entries);
  if (plan.remove.length) await sb.storage.from(BUCKET).remove(plan.remove.map(e => `${uid}/gfs/${e.file}`));

  const emailed = [], emailErrors = [];
  if (email) {
    const pending = plan.entries.filter(e => ['weekly', 'monthly'].some(t => e.tags.includes(t) && !e.emailed?.[t])).slice(0, 3);
    for (const e of pending) {
      const labels = ['weekly', 'monthly'].filter(t => e.tags.includes(t) && !e.emailed?.[t]);
      try {
        const attachment = e.file === entry.file && bytes ? bytes : await downloadBytes(sb, `${uid}/gfs/${e.file}`);
        await sendBackupEmail({ ...email, entry: e, labels, bytes: Buffer.from(attachment) });
        e.emailed = { ...e.emailed, ...Object.fromEntries(labels.map(t => [t, true])) };
        emailed.push(e.file);
      } catch (err) {
        emailErrors.push(`${e.file}: ${err.message}`);
      }
    }
    if (emailed.length) await writeManifest(sb, uid, plan.entries);
  }

  return {
    uid, file: entry.file, date: entry.date, tags: entry.tags, size: entry.size,
    created: !existing || force, removed: plan.remove.map(e => e.file), emailed, emailErrors
  };
}
