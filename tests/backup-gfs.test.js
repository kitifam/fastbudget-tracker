import assert from 'node:assert';
import { gunzipSync } from 'node:zlib';
import { bangkokParts, planGfs, sendBackupEmail, GFS } from '../api/_backup-lib.js';

const parts = bangkokParts(new Date('2026-12-08T10:05:00Z'));
assert.strictEqual(parts.date, '2026-12-08');
assert.strictEqual(parts.time, '1705');

const auto = { file: 'FastBudget_2026-12-08.bak', date: '2026-12-08', created_at: '2026-12-08T16:30:00Z', tags: ['daily'] };
let entries = [auto];
for (let i = 0; i < 6; i++) {
  const m = { file: `FastBudget_2026-12-08_10${i}0.bak`, date: '2026-12-08', created_at: `2026-12-08T0${i}:00:00Z`, tags: ['manual'], manual: true };
  const plan = planGfs(entries, m, GFS);
  entries = plan.entries;
}
assert.strictEqual(entries.filter(e => e.manual).length, GFS.manual);
assert.ok(entries.some(e => e.file === auto.file));
const bak = Buffer.from('SQLite format 3\0'.repeat(1000));
let sent;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => { sent = JSON.parse(opts.body); return { ok: true }; };
await sendBackupEmail({ apiKey: 'test', from: 'a@example.test', to: 'b@example.test', entry: auto, labels: ['weekly'], bytes: bak });
globalThis.fetch = realFetch;
assert.strictEqual(sent.attachments[0].filename, `${auto.file}.gz`);
assert.deepStrictEqual(gunzipSync(Buffer.from(sent.attachments[0].content, 'base64')), bak);
console.log('backup-gfs ok');
