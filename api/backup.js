// Nightly full backup (Vercel Cron) and "Backup now" from the Settings page.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, RESEND_API_KEY
// Optional: BACKUP_USER_IDS (comma separated, default every user with imported data), BACKUP_EMAIL_TO, BACKUP_EMAIL_FROM
import { createClient } from '@supabase/supabase-js';
import { DEMO_EMAIL } from './_demo.js';
import { emailBackupFile, loadFbBackup, loadSql, runUserBackup } from './_backup-lib.js';

const DEFAULT_TO = 'kitifam.yt@gmail.com';
const DEFAULT_FROM = 'FastBudget Backup <onboarding@resend.dev>';

async function cronUsers(sb) {
  const ids = (process.env.BACKUP_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (ids.length) return ids;
  const { data, error } = await sb.from('fb_meta').select('user_id').eq('status', 'ready');
  if (error) throw new Error(`fb_meta: ${error.message}`);
  return data.map(r => r.user_id);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, RESEND_API_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set' });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  try {
    const isCron = !!CRON_SECRET && token === CRON_SECRET;
    let uids;
    if (isCron) {
      uids = await cronUsers(sb);
    } else {
      const { data } = token ? await sb.auth.getUser(token) : { data: null };
      if (!data?.user) return res.status(401).json({ error: 'unauthorized' });
      if (data.user.email === DEMO_EMAIL && req.query?.action === 'email') return res.status(403).json({ error: 'not available in demo' });
      uids = [data.user.id];
    }

    const mailConfig = RESEND_API_KEY
      ? { apiKey: RESEND_API_KEY, to: process.env.BACKUP_EMAIL_TO || DEFAULT_TO, from: process.env.BACKUP_EMAIL_FROM || DEFAULT_FROM }
      : null;

    // "Send by e-mail" for one stored file, only from the signed-in user's own folder
    if (!isCron && req.query?.action === 'email') {
      const path = String(req.query.path || '');
      if (!path.startsWith(`${uids[0]}/`) || !path.endsWith('.bak') || path.includes('..')) return res.status(400).json({ error: 'invalid path' });
      if (!mailConfig) return res.status(500).json({ error: 'RESEND_API_KEY not set' });
      await emailBackupFile(sb, path, mailConfig);
      return res.status(200).json({ sent: path.split('/').pop(), to: mailConfig.to });
    }

    const [SQL, FbBackup] = [await loadSql(), loadFbBackup()];
    const email = isCron ? mailConfig : null;
    const force = !isCron && req.query?.force === '1';

    const results = [];
    for (const uid of uids) {
      try {
        results.push(await runUserBackup(sb, uid, { SQL, FbBackup, force, email }));
      } catch (err) {
        results.push({ uid, error: err.message });
      }
    }
    const failed = results.filter(r => r.error);
    return res.status(failed.length === results.length && results.length ? 500 : 200).json({ results, emailEnabled: !!email });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
