// Auth — Supabase Google login
const LOCAL_USER = { id: 'local', email: '', user_metadata: {} };

const Auth = {
  async signOut() {
    // local: the default 'global' scope also ends the sessions on the user's other devices
    if (window.sb) await window.sb.auth.signOut({ scope: 'local' });
  },

  async getOnlineSession() {
    if (!window.sb) return null;
    const { data } = await window.sb.auth.getSession();
    return data.session;
  },

  async getSession() {
    return (await this.getOnlineSession()) || { user: LOCAL_USER };
  },

  async getCurrentUser() {
    return (await this.getSession()).user;
  },

  async requireAuth() {
    return this.getSession();
  },

  onChange(callback) {
    if (!window.sb) return;
    window.sb.auth.onAuthStateChange((_event, session) => callback(session));
  },

  async signInWithGoogle() {
    const { error } = await window.sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.AppUrl.dashboard(), queryParams: { prompt: 'select_account' } }
    });
    if (error) throw error;
  },
  redirectIfLoggedIn() {}
};
