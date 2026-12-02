// Web Push for bill reminders.
//   GET  /api/push?action=key   public VAPID key for the browser
//   POST /api/push?action=test  signed-in user: send the current digest (or a test text) to the user's own devices
//   GET  /api/push              Vercel Cron: daily digest for every user with a subscription
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { bangkokParts } from './_backup-lib.js';
import { loadBillRules, runUser } from './_remind-lib.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (req.query?.action === 'key') {
    return VAPID_PUBLIC_KEY ? res.status(200).json({ key: VAPID_PUBLIC_KEY }) : res.status(500).json({ error: 'VAPID_PUBLIC_KEY not set' });
  }
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set' });
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return res.status(500).json({ error: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT not set' });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  try {
    const isCron = !!CRON_SECRET && token === CRON_SECRET;
    let uids;
    if (isCron) {
      const { data, error } = await sb.from('push_subscriptions').select('user_id');
      if (error) throw new Error(error.message);
      uids = [...new Set(data.map(r => r.user_id))];
    } else {
      const { data } = token ? await sb.auth.getUser(token) : { data: null };
      if (!data?.user) return res.status(401).json({ error: 'unauthorized' });
      uids = [data.user.id];
    }

    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const send = (sub, payload) => webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 86400, urgency: 'high' });

    const R = loadBillRules();
    const today = bangkokParts().date;
    const results = [];
    for (const uid of uids) {
      try {
        results.push(await runUser(sb, uid, { today, R, send, test: !isCron }));
      } catch (err) {
        results.push({ uid, error: err.message });
      }
    }
    const failed = results.filter(r => r.error);
    return res.status(failed.length && failed.length === results.length ? 500 : 200).json({ today, results });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
