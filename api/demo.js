// Session for the shared demo account, so /dashboard?demo=1 needs no Google sign-in.
// Only the fixed demo account is ever signed in here; no input picks the user and no password is stored.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from '@supabase/supabase-js';
import { DEMO_EMAIL } from './_demo.js';

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set' });

  try {
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, options);
    // first call creates the account; "already registered" on later calls is expected
    await admin.auth.admin.createUser({ email: DEMO_EMAIL, email_confirm: true });
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: DEMO_EMAIL });
    if (linkError) throw linkError;

    const { data, error } = await createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, options).auth
      .verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
    if (error) throw error;
    return res.status(200).json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
