// Auth — Supabase email + password. Falls back to a local user when signed out (local .bak mode).
const LOCAL_USER = { id: 'local', email: '', user_metadata: {} };

const Auth = {
  async signIn(email, password) {
    const { data, error } = await window.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.session;
  },

  async signOut() {
    if (window.sb) await window.sb.auth.signOut();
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
      options: { redirectTo: window.AppUrl.dashboard() }
    });
    if (error) throw error;
  },
  redirectIfLoggedIn() {}
};
