// Config — SQLite local database version

// ================================================================
// แก้ที่นี่เพียงจุดเดียว เมื่อต้องการเปลี่ยนชื่อหรือ version ของแอป
// หลังแก้ต้องอัปเดตด้วย:
//   1. CACHE_NAME ใน sw.js            (เพื่อ clear service worker cache)
//   2. "name" ใน manifest.webmanifest (PWA install name)
//   3. <title> ใน index.html          (redirect page)
//   4. <title> ใน dashboard.html      (main page)
// ================================================================
window.AppConfig = {
  name: 'FastBudget Online',
  version: 'v2.17',
  get fullName() { return `${this.name} ${this.version}`; },
};

window.AppUrl = {
  resolve(path = '') {
    const normalizedPath = String(path).replace(/^\//, '');
    return new URL(normalizedPath, window.location.href).toString();
  },
  currentPage() {
    return window.location.pathname.split('/').pop() || 'index.html';
  },
  dashboard() {
    return this.resolve('dashboard.html');
  }
};

const Theme = {
  color(varName, fallback = '') {
    try {
      return getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
    } catch (_) {
      return fallback;
    }
  },
  alpha(hex, opacity = 1) {
    const clean = String(hex || '').replace('#', '');
    const parsed = clean.length === 3
      ? clean.split('').map(ch => ch + ch).join('')
      : clean;
    const intVal = Number.parseInt(parsed, 16);
    if (Number.isNaN(intVal)) return `rgba(59,130,246,${opacity})`;
    const r = (intVal >> 16) & 255;
    const g = (intVal >> 8) & 255;
    const b = intVal & 255;
    return `rgba(${r},${g},${b},${opacity})`;
  },
  palette() {
    return {
      primary: '#3B82F6',
      success: '#10B981',
      danger: '#EF4444',
      warning: '#F59E0B',
      warningStrong: '#F97316',
      purple: '#8B5CF6',
      pink: '#EC4899',
      cyan: '#06B6D4',
      slate: '#6B7280',
      slateLight: '#94A3B8',
      white: '#FFFFFF',
      chart: ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#6B7280', '#14B8A6'],
    };
  },
};

// Brand colours come from window.BankBrand (js/bank-brands.js)
window.BrandColors = {
  resolve(name, userColor, type = null, fallback = '#64748b') {
    const brand = window.BankBrand?.resolve(name);
    if (brand) return brand.color;
    if (type === 'cash') return '#6366f1';
    return userColor || fallback;
  }
};

window.getBrandColor = function(name, userColor, type = null, fallback = '#64748b') {
  return window.BrandColors.resolve(name, userColor, type, fallback);
};

// Display preferences live in localStorage for speed and are copied to Supabase (table user_pref) so every device of
// the account shows the same layout. A change that could not be uploaded stays marked dirty and wins on the next pull.
window.PrefSync = {
  STORES: { p: 'fb_prefs', a: 'expense_account_prefs' },
  DIRTY: 'fb_pref_dirty',
  DEMO_EMAIL: 'fastbudget.demo@example.com',   // the shared demo account never syncs; keep in step with dashboard.html

  _read(key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; }
  },

  async _session() {
    const session = (await window.sb?.auth.getSession())?.data?.session;
    return session && session.user.email !== this.DEMO_EMAIL ? session : null;
  },

  _mark(name, dirty) {
    const all = this._read(this.DIRTY);
    if (dirty) all[name] = true; else delete all[name];
    localStorage.setItem(this.DIRTY, JSON.stringify(all));
  },

  _local(name) {
    return this._read(this.STORES[name[0]])[name.slice(2)];
  },

  async push(name) {
    this._mark(name, true);
    try {
      if (!(await this._session())) return;
      const { error } = await window.sb.from('user_pref').upsert({ name, value: this._local(name), updated_at: new Date().toISOString() }, { onConflict: 'user_id,name' });
      if (!error) this._mark(name, false);
    } catch { /* stays dirty, retried by the next pull */ }
  },

  // Returns true when this device's values changed
  async pull() {
    try {
      if (!(await this._session())) return false;
      const { data, error } = await window.sb.from('user_pref').select('name,value');
      if (error) throw error;
      const dirty = this._read(this.DIRTY);
      const remote = new Map(data.map(r => [r.name, r.value]));
      const stores = Object.fromEntries(Object.entries(this.STORES).map(([k, key]) => [k, this._read(key)]));
      let changed = false;
      remote.forEach((value, name) => {
        const store = stores[name[0]];
        if (!store || dirty[name] || JSON.stringify(store[name.slice(2)]) === JSON.stringify(value)) return;
        store[name.slice(2)] = value;
        changed = true;
      });
      Object.entries(this.STORES).forEach(([k, key]) => localStorage.setItem(key, JSON.stringify(stores[k])));
      const upload = [];
      Object.entries(stores).forEach(([k, store]) => Object.keys(store).forEach(n => {
        if (!remote.has(`${k}:${n}`) || dirty[`${k}:${n}`]) upload.push(`${k}:${n}`);
      }));
      await Promise.all(upload.map(name => this.push(name)));
      return changed;
    } catch (err) {
      console.error('Preference sync:', err.message);
      return false;
    }
  }
};

window.AccountPrefs = {
  getAll() {
    try {
      return JSON.parse(localStorage.getItem('expense_account_prefs') || '{}');
    } catch {
      return {};
    }
  },
  get(id) {
    return this.getAll()[id] || { hidden: false, excludeSum: false, order: 0 };
  },
  set(id, prefs) {
    const all = this.getAll();
    all[id] = { ...this.get(id), ...prefs };
    localStorage.setItem('expense_account_prefs', JSON.stringify(all));
    PrefSync.push(`a:${id}`);
  }
};

// /api/* only exists on Vercel; when testing on localhost use the deployed one
window.apiBase = () => ['127.0.0.1', 'localhost'].includes(location.hostname) ? 'https://fastbudget-tracker.vercel.app' : '';

// Cards use white text; yellow cards (Krungsri, gold) use the brown of the BAY logo because white does not read on yellow
window.cardTone = function (hex) {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || '');
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  let lum = 0;
  if (m) { const n = parseInt(m[1], 16); lum = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); }
  return lum > 0.5
    ? { text: 'text-[#6f5f5e]', btn: 'bg-black/10 hover:bg-black/20', track: 'bg-black/15 peer-checked:bg-black/40', up: 'text-emerald-800', down: 'text-red-700', chip: 'bg-black/10' }
    : { text: 'text-white', btn: 'bg-white/20 hover:bg-white/35', track: 'bg-white/30 peer-checked:bg-white/70', up: 'text-emerald-200', down: 'text-red-200', chip: 'bg-white/25' };
};

window.Format = {
  money(val) {
    const n = parseFloat(val || 0);
    return n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  },
  currency(val) {
    const n = parseFloat(val || 0);
    return '฿' + n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  },
  number(val) {
    return parseFloat(val || 0).toLocaleString('th-TH');
  },
  compactNumber(val) {
    const n = parseFloat(val || 0);
    if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1) + 'k';
    return n.toLocaleString('th-TH');
  },
  date(val) {
    if (!val) return '-';
    return new Date(val).toLocaleDateString('th-TH');
  }
};

window.FUND_ACCOUNTS = [
  // กองทุนหุ้น (ชื่อ account ต้องตรงกับ Fast Budget)
  { name: 'FND SCBS&P500A',   type: 'mutual_fund', source: 'scbam',    navKey: 'SCBS&P500A',    scbamPath: '/th/fund/foreign-investment-fund-equity/fund-information/scbs-p500a' },
  { name: 'FND SCBS&P500E',   type: 'mutual_fund', source: 'scbam',    navKey: 'SCBS&P500E',    scbamPath: '/th/fund/morningstar/fund-information/scbs-p500e' },
  // RMF (ชื่อ account ใช้รูปแบบ R+เลข ตาม Fast Budget)
  { name: 'R1 SCBRMS&P500',   type: 'mutual_fund', source: 'scbam',    navKey: 'SCBRMS&P500',   scbamPath: '/en/fund/rmf/fund-information/scbrms-p500' },
  { name: 'R2 KFGTECHRMF',    type: 'mutual_fund', source: 'navtable', navKey: 'KFGTECHRMF',    color: '#FFCC00' },
  { name: 'R3 TMBGQGRMF',     type: 'mutual_fund', source: 'navtable', navKey: 'TMBGQGRMF' ,  color: '#004C92' },
  { name: 'R4 B-INNOTECHRMF', type: 'mutual_fund', source: 'navtable', navKey: 'B-INNOTECHRMF', color: '#1E4598' },
  { name: 'R4 B-USAlphaRMF',  type: 'mutual_fund', source: 'navtable', navKey: 'B-USAlpha-RMF' , color: '#1E4598'},
  // กองทุนพันธบัตร/ตลาดเงิน
  { name: 'FND BFIXED',       type: 'mutual_fund', source: 'navtable', navKey: 'BFIXED',         color: '#1E4598' },
  { name: 'FND PVDWORLD',     type: 'mutual_fund', source: 'manual',   navKey: 'PVDWORLD',       color: '#4E2E7F' },
  // หุ้น
  { name: 'ST SKY',           type: 'stock',       source: 'yahoo',    ticker: 'SKY.BK',         color: '#55a630' },
  { name: 'ST BRKB80',        type: 'stock',       source: 'yahoo',    ticker: 'BRKB80.BK',      color: '#55a630' },
];

window.sqlDbFileName = '';

async function getSqlJs() {
  if (!window.SQL) {
    window.SQL = await initSqlJs({
      locateFile: (f) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}`
    });
  }
  return window.SQL;
}

window.SUPABASE_URL = 'https://uvqvscadftgyohbbjhct.supabase.co';
window.SUPABASE_KEY = 'sb_publishable_Arq9KNyijukfSpVLyYgtHA_n2j3gbXx';
window.sb = window.supabase ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY) : null;
