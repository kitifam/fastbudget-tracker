// ===================================================
// Preferences — like Fast Budget: categories, transaction templates, customize pages
// ===================================================

// Small per-device settings store (localStorage)
window.Prefs = {
  _key: 'fb_prefs',
  _all() {
    try { return JSON.parse(localStorage.getItem(this._key) || '{}'); } catch { return {}; }
  },
  get(name, def = null) {
    const v = this._all()[name];
    return v === undefined ? def : v;
  },
  set(name, value) {
    const all = this._all();
    all[name] = value;
    localStorage.setItem(this._key, JSON.stringify(all));
    PrefSync.push(`p:${name}`);
  }
};

// Overview page layout: card order, visibility and the per-card settings behind each card's menu
window.OverviewCfg = {
  SECTIONS: [
    ['summary', 'Summary'],
    ['bills', 'Upcoming bills'],
    ['accounts', 'Accounts'],
    ['last7', 'Chart: Expenses'],
    ['budgets', 'Budgets'],
    ['charts1', 'Efficiency & Volume / Trend'],
    ['charts2', 'Allocation / Rankings / Weights'],
    ['table', 'Related transactions']
  ],
  PERIODS: [
    ['today', 'Today'], ['yesterday', 'Yesterday'], ['last7', 'Last 7 days'], ['thisMonth', 'This month'],
    ['last31', 'Last 31 days'], ['lastMonth', 'Last month'], ['thisYear', 'This year'], ['lastYear', 'Last year'], ['total', 'Total']
  ],
  CHART_MODES: [['expense', 'Expenses'], ['income', 'Income'], ['both', 'Both']],
  EDITABLE: ['summary', 'accounts', 'last7', 'budgets', 'bills'],
  // Settings behind the 3-dot menu of each analysis chart; the first choice of a field is its default
  CHARTS: (() => {
    const SHOW = [['show', 'แสดง'], ['hide', 'ซ่อน']];
    const TYPE = ['type', 'ประเภทรายการ', [['follow', 'ตามปุ่มด้านบน'], ['expense', 'รายจ่าย'], ['income', 'รายรับ']]];
    const GROUP = ['group', 'จัดกลุ่มตาม', [['sub', 'หมวดย่อย'], ['parent', 'หมวดหลัก']]];
    const TOP = ['top', 'จำนวนอันดับ', [[10, '10'], [5, '5'], [15, '15']]];
    const LABEL = ['label', 'ตัวเลขบนแท่ง', [['amount', 'จำนวนเงิน'], ['percent', 'เปอร์เซ็นต์'], ['both', 'ทั้งคู่']]];
    return {
      effvol: { title: 'Efficiency & Volume', fields: [
        ['savings', 'เส้น Savings Rate', SHOW],
        ['net', 'เส้น Net (รายรับ - รายจ่าย)', [['hide', 'ซ่อน'], ['show', 'แสดง']]]
      ] },
      trend: { title: 'Trend Analysis', fields: [
        ['mode', 'โหมดเดือน', [['cumulative', 'สะสม'], ['weekly', 'แยกรายสัปดาห์']]],
        ['prev', 'เส้น Prev Month / Prev Year', SHOW],
        ['budget', 'เส้น Budget Pace (โหมดเดือน)', SHOW],
        ['top', 'ไฮไลต์เดือนจ่ายสูง (โหมดปี)', [[3, '3'], [5, '5'], [0, 'ไม่ไฮไลต์']]]
      ] },
      alloc: { title: 'Allocation', fields: [
        TYPE,
        ['slices', 'จำนวนชิ้นก่อนรวมเป็นอื่นๆ', [[11, '11'], [8, '8'], [5, '5']]],
        GROUP
      ] },
      catrank: { title: 'Category Rankings', fields: [TYPE, TOP, GROUP, LABEL] },
      accweight: { title: 'Account Weights', fields: [
        TYPE, TOP,
        ['cards', 'บัตรเครดิต', [['all', 'รวมทั้งหมด'], ['only', 'เฉพาะบัตรเครดิต'], ['exclude', 'ไม่รวมบัตรเครดิต']]],
        LABEL
      ] }
    };
  })(),
  DEFAULTS: {
    summary: { count: 4, slots: ['yesterday', 'last7', 'thisMonth', 'thisYear', 'today', 'last31'] },
    accounts: { count: 2, names: [] },
    budgets: { count: 3, ids: [] },
    bills: { count: 4 },
    last7: { show: 'expense' }
  },

  order() {
    const saved = Prefs.get('overview.order', []);
    const keys = this.SECTIONS.map(s => s[0]);
    const order = saved.filter(k => keys.includes(k));
    // A card added later goes right after the card that precedes it in the default layout
    keys.forEach((k, i) => {
      if (order.includes(k)) return;
      const prev = order.indexOf(keys[i - 1]);
      order.splice(prev + 1, 0, k);
    });
    return order;
  },

  title(key) {
    return this.SECTIONS.find(s => s[0] === key)?.[1] || key;
  },

  cfg(key) {
    const defaults = this.CHARTS[key]
      ? Object.fromEntries(this.CHARTS[key].fields.map(([name, , options]) => [name, options[0][0]]))
      : this.DEFAULTS[key];
    return { ...defaults, ...Prefs.get(`overview.cfg.${key}`, {}) };
  },

  _esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  },

  move(key, d) {
    const order = this.order();
    const i = order.indexOf(key), j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    Prefs.set('overview.order', order);
    PreferencesPage.go('overview');
  },

  reorder() {
    PreferencesPage.view = 'overview';
    navigate('preferences');
  },

  openMenu(btn, key) {
    document.getElementById('ov-menu')?.remove();
    const r = btn.getBoundingClientRect();
    const item = (icon, label, fn) => `<button onclick="${fn}" class="w-full flex items-center gap-4 px-5 py-3 hover:bg-slate-50 text-left text-lg text-slate-800">
      <i data-lucide="${icon}" class="w-6 h-6 shrink-0"></i>${label}</button>`;
    document.body.insertAdjacentHTML('beforeend', `
      <div id="ov-menu" class="fixed inset-0 z-[120]" onclick="this.remove()">
        <div class="absolute bg-white rounded-xl shadow-2xl py-1 w-52" style="top:${r.bottom + 4}px;left:${Math.max(8, r.right - 208)}px">
          ${item('pencil', 'Edit', `OverviewCfg.openEdit('${key}')`)}
          ${item('arrow-up-down', 'Reorder', 'OverviewCfg.reorder()')}
        </div>
      </div>`);
    if (window.lucide) lucide.createIcons();
  },

  closeEdit() {
    document.getElementById('ov-edit')?.remove();
  },

  _select(id, options, selected, onchange = '') {
    return `<select id="${id}" ${onchange ? `onchange="${onchange}"` : ''} class="w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-lg text-slate-800 focus:outline-none">
      ${options.map(([v, label]) => `<option value="${this._esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${this._esc(label)}</option>`).join('')}</select>`;
  },

  _slotRows(prefix, max, count, optionsFor, current) {
    return Array.from({ length: max }, (_, i) => `
      <div id="${prefix}-row-${i}" class="grid grid-cols-[2rem_1fr] items-center gap-2 ${i >= count ? 'hidden' : ''}">
        <span class="text-lg text-slate-700">${i + 1}:</span>${this._select(`${prefix}-${i}`, optionsFor(i), current[i])}
      </div>`).join('');
  },

  setCount(prefix, max, count) {
    for (let i = 0; i < max; i++) document.getElementById(`${prefix}-row-${i}`)?.classList.toggle('hidden', i >= count);
  },

  openEdit(key) {
    const countRow = (prefix, counts, count, max) => `
      <div class="flex items-center justify-between gap-4 mb-4">
        <span class="text-lg text-slate-800">Number of items shown:</span>
        <div class="w-28">${this._select(`${prefix}-count`, counts.map(n => [n, n]), count, `OverviewCfg.setCount('${prefix}', ${max}, Number(this.value))`)}</div>
      </div>`;
    let body = '';
    if (this.CHARTS[key]) {
      const c = this.cfg(key);
      body = this.CHARTS[key].fields.map(([name, label, options]) =>
        `<p class="text-lg text-slate-800 mt-3 mb-2">${label}</p>${this._select(`ovx-${name}`, options, c[name])}`).join('');
    } else if (key === 'summary') {
      const c = this.cfg('summary');
      body = countRow('ovs', [1, 2, 4, 6], c.count, 6) +
        `<div class="space-y-3">${this._slotRows('ovs', 6, c.count, () => this.PERIODS, c.slots)}</div>`;
    } else if (key === 'accounts') {
      const c = this.cfg('accounts');
      const names = DB._query('SELECT name FROM account WHERE use_account = 1 ORDER BY position ASC, name ASC').map(r => r.name);
      const current = this.pickNames(names, c.names, 9);
      body = countRow('ova', [1, 2, 3, 4, 5, 6, 7, 8, 9], c.count, 9) +
        `<div class="space-y-3">${this._slotRows('ova', 9, c.count, () => names.map(n => [n, n]), current)}</div>`;
    } else if (key === 'budgets') {
      const c = this.cfg('budgets');
      const budgets = DB._query('SELECT _id AS id, name, category FROM budget ORDER BY position ASC, _id ASC')
        .map(b => [b.id, b.category === '_all_categories_' ? 'All categories' : b.name]);
      body = countRow('ovb', [1, 2, 3, 4, 5, 6, 7, 8, 9], c.count, 9) +
        `<div class="space-y-3">${this._slotRows('ovb', 9, c.count, () => [['', 'No budget selected'], ...budgets], c.ids)}</div>`;
    } else if (key === 'bills') {
      body = countRow('ovbl', [1, 2, 3, 4, 5, 6, 7, 8, 9], this.cfg('bills').count, 0);
    } else if (key === 'last7') {
      body = `<p class="text-lg text-slate-800 mb-2">Displayed transactions:</p>${this._select('ovc-show', this.CHART_MODES, this.cfg('last7').show)}`;
    }
    this.closeEdit();
    document.body.insertAdjacentHTML('beforeend', `
      <div id="ov-edit" class="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-4">
        <div class="absolute inset-0 bg-black/40" onclick="OverviewCfg.closeEdit()"></div>
        <div class="relative w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 max-h-[90vh] overflow-y-auto">
          <h3 class="text-center text-2xl font-bold text-slate-800 mb-4">${key === 'last7' ? 'Charts' : this.CHARTS[key]?.title || this.title(key)}</h3>
          ${body}
          <div class="grid grid-cols-2 gap-4 mt-6">
            <button onclick="OverviewCfg.closeEdit()" class="py-3 border-2 border-slate-400 rounded-full font-bold tracking-widest text-slate-700">CANCEL</button>
            <button onclick="OverviewCfg.saveEdit('${key}')" class="py-3 bg-[#2196f3] text-white rounded-full font-bold tracking-widest">SAVE</button>
          </div>
        </div>
      </div>`);
  },

  // Chosen names first, then the remaining names in order, so empty or stale slots still fill up
  pickNames(all, chosen, count) {
    const valid = chosen.filter(n => all.includes(n));
    const picked = [];
    for (let i = 0; i < count; i++) {
      const n = chosen[i] && all.includes(chosen[i]) ? chosen[i] : all.find(a => !valid.includes(a) && !picked.includes(a));
      if (n !== undefined) picked.push(n);
    }
    return picked;
  },

  saveEdit(key) {
    const val = id => document.getElementById(id).value;
    const list = (prefix, max) => Array.from({ length: max }, (_, i) => val(`${prefix}-${i}`));
    let cfg;
    if (this.CHARTS[key]) {
      // Select values are strings; keep numeric choices numeric
      cfg = Object.fromEntries(this.CHARTS[key].fields.map(([name, , options]) =>
        [name, options.find(([v]) => String(v) === val(`ovx-${name}`))[0]]));
    } else if (key === 'summary') cfg = { count: Number(val('ovs-count')), slots: list('ovs', 6) };
    else if (key === 'accounts') cfg = { count: Number(val('ova-count')), names: list('ova', 9) };
    else if (key === 'budgets') cfg = { count: Number(val('ovb-count')), ids: list('ovb', 9) };
    else if (key === 'bills') cfg = { count: Number(val('ovbl-count')) };
    else cfg = { show: val('ovc-show') };
    Prefs.set(`overview.cfg.${key}`, cfg);
    this.closeEdit();
    if (window.location.hash.substring(1).split('?')[0] === 'preferences') PreferencesPage.go('overview');
    else {
      // Come back to the same period, view mode and scroll position
      if (OverviewPage.savedView) {
        OverviewPage.savedView.scroll = window.scrollY;
        OverviewPage.restoreView = true;
      }
      navigate('overview', false);
    }
  }
};

const PreferencesPage = {
  view: 'main',
  tplType: 'expense',

  TITLES: {
    categories: 'Categories management',
    templates: 'Transaction templates',
    overview: 'Overview',
    newtx: 'New transactions',
    transactions: 'Transactions'
  },

  _esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  },

  _money(v) {
    return '฿' + (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  async render() {
    const sub = this.view !== 'main';
    const body = {
      main: () => this._renderMain(),
      categories: () => `<div class="p-3">${SettingsPage.categoryCard()}</div>`,
      templates: () => this._renderTemplates(),
      overview: () => this._renderOverviewPrefs(),
      newtx: () => this._renderNewTxPrefs(),
      transactions: () => this._renderTxPrefs()
    }[this.view] || (() => this._renderMain());
    return `
      <div class="page-transition max-w-2xl mx-auto">
        <div class="bg-[#2196f3] -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 -mt-2 sm:-mt-4 md:-mt-6 lg:mt-0 lg:rounded-t-2xl shadow-md">
          <div class="flex items-center gap-3 px-4 py-3">
            ${sub ? `<button onclick="PreferencesPage.go('main')" class="p-1 text-white hover:bg-white/20 rounded-full" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>` : ''}
            <h1 class="text-white text-xl font-medium">${sub ? this.TITLES[this.view] : 'Preferences'}</h1>
          </div>
          ${this.view === 'templates' ? this._templateTabs() : ''}
        </div>
        <div class="bg-slate-100 -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 lg:rounded-b-2xl min-h-[60vh] pb-24">${body()}</div>
      </div>`;
  },

  async go(view) {
    this.view = view;
    const content = document.getElementById('page-content');
    content.innerHTML = await this.render();
    if (window.lucide) lucide.createIcons();
    window.scrollTo(0, 0);
  },

  _row(icon, title, subtitle, fn) {
    return `
      <button onclick="${fn}" class="w-full flex items-center gap-5 px-5 py-4 text-left hover:bg-slate-50">
        <i data-lucide="${icon}" class="w-7 h-7 text-slate-800 shrink-0"></i>
        <span class="flex-1 min-w-0">
          <span class="block text-xl text-slate-800">${title}</span>
          ${subtitle ? `<span class="block text-base text-slate-500">${subtitle}</span>` : ''}
        </span>
        <i data-lucide="chevron-right" class="w-7 h-7 text-slate-800 shrink-0"></i>
      </button>`;
  },

  _card(inner, title = '') {
    return `<div class="bg-white rounded-3xl shadow-sm overflow-hidden divide-y divide-slate-200">
      ${title ? `<p class="px-5 pt-5 pb-2 text-xl text-slate-800 border-0">${title}</p>` : ''}${inner}</div>`;
  },

  _renderMain() {
    return `
      <div class="p-3 space-y-4">
        ${this._card(
          this._row('shapes', 'Categories management', 'Create and manage your categories', "PreferencesPage.go('categories')") +
          this._row('copy', 'Transaction templates', 'Create and manage your transaction templates', "PreferencesPage.go('templates')"))}
        ${this._card(
          this._row('layout-dashboard', 'Overview', '', "PreferencesPage.go('overview')") +
          this._row('plus', 'New transactions', '', "PreferencesPage.go('newtx')") +
          this._row('list', 'Transactions', '', "PreferencesPage.go('transactions')"), 'Customize pages')}
      </div>`;
  },

  // ===== TRANSACTION TEMPLATES =====

  _templateTabs() {
    const tab = (t, label) => `<button onclick="PreferencesPage.tplType='${t}'; PreferencesPage.go('templates')"
      class="flex-1 py-3 text-sm font-bold tracking-widest uppercase border-b-4 ${this.tplType === t ? 'text-white border-slate-800' : 'text-white/60 border-transparent hover:text-white'}">${label}</button>`;
    return `<div class="flex">${tab('income', 'Income')}${tab('expense', 'Expenses')}</div>`;
  },

  _templates() {
    const ie = this.tplType === 'income' ? 1 : 0;
    const icons = {};
    DB._query('SELECT name, ei, icon_name FROM categories_table').forEach(c => { const k = c.ei + '|' + c.name; if (!(k in icons)) icons[k] = c.icon_name; });
    return DB._query(`SELECT _id AS id, i_e, name, value, category, account, from_or_to, notes, position
                      FROM recurrent_income_or_expense WHERE i_e = ? ORDER BY position ASC, _id ASC`, [ie])
      .map(t => ({ ...t, icon: icons[t.i_e + '|' + t.category] }));
  },

  // Starter sets by role: [type, name, value (0 = varies), category names to try in order]
  STARTER_SETS: {
    student: { label: 'นักเรียน / นักศึกษา', items: [
      ['expense', 'ข้าวกลางวัน', 50, ['Eating out', 'Food/Drinks', 'Food']],
      ['expense', 'ขนม / เครื่องดื่ม', 30, ['Bar', 'Food/Drinks', 'Eating out']],
      ['expense', 'ค่ารถ / เดินทาง', 40, ['Bus', 'Transportation']],
      ['expense', 'อุปกรณ์การเรียน', 100, ['Education', 'Books/Magazines', 'Shopping']],
      ['expense', 'ค่าเน็ตมือถือ', 200, ['Phone', 'Communication', 'Home', 'Other (Expenses)']],
      ['expense', 'ดูหนัง / เล่นเกม', 150, ['Entertainment']],
      ['income', 'เงินค่าขนม', 500, ['Allowance', 'Other (Income)', 'Odd jobs', 'Salary']],
      ['income', 'งานพิเศษ', 300, ['Odd jobs', 'Salary', 'Other (Income)']]
    ] },
    family: { label: 'ครอบครัว', items: [
      ['expense', 'ซื้อของเข้าบ้าน', 800, ['Groceries', 'Food/Drinks']],
      ['expense', 'อาหารนอกบ้าน', 400, ['Eating out', 'Food/Drinks']],
      ['expense', 'ค่าไฟ', 0, ['Energy bill', 'Utilities', 'Home']],
      ['expense', 'ค่าน้ำ', 0, ['Water bill', 'Utilities', 'Home']],
      ['expense', 'ค่าอินเทอร์เน็ต', 600, ['Home', 'Utilities', 'Other (Expenses)']],
      ['expense', 'ค่าน้ำมัน', 500, ['Fuel', 'Car Fuel', 'Transportation', 'Car']],
      ['expense', 'ค่าเล่าเรียนบุตร', 0, ['Education']],
      ['expense', 'ค่ายา / หมอ', 0, ['Health', 'Medical']],
      ['income', 'เงินเดือน', 0, ['Salary', 'Work+']],
      ['income', 'ค่าเช่า', 0, ['Other (Income)', 'Salary']]
    ] },
    worker: { label: 'ทำงานประจำ / ฟรีแลนซ์', items: [
      ['expense', 'กาแฟ', 60, ['Bar', 'Eating out', 'Food/Drinks']],
      ['expense', 'อาหารกลางวัน', 80, ['Eating out', 'Food/Drinks', 'Food']],
      ['expense', 'ค่าทางด่วน', 50, ['Express way', 'Transportation']],
      ['expense', 'ค่าน้ำมัน', 500, ['Fuel', 'Car Fuel', 'Transportation', 'Car']],
      ['expense', 'ค่าโทรศัพท์', 399, ['Phone', 'Communication', 'Home', 'Other (Expenses)']],
      ['expense', 'สมัครสมาชิกรายเดือน', 199, ['Entertainment']],
      ['income', 'เงินเดือน', 0, ['Salary', 'Work+']],
      ['income', 'รายได้ฟรีแลนซ์', 0, ['Odd jobs', 'Salary', 'Other (Income)']],
      ['income', 'เงินคืน / ดอกเบี้ย', 0, ['Cashback', 'Interest', 'Other (Income)']]
    ] }
  },

  openStarterSets() {
    const set = (key, s) => `
      <button onclick="PreferencesPage.installStarter('${key}')" class="w-full text-left px-8 py-4 hover:bg-slate-50">
        <span class="block text-lg text-slate-800">${s.label}</span>
        <span class="block text-sm text-slate-500">${s.items.map(i => i[1]).join(', ')}</span>
      </button>`;
    this._modal(`
      <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md py-6 animate-fade-in-up max-h-[90vh] overflow-y-auto">
        <h3 class="text-center text-2xl font-bold text-slate-800">Template ตั้งต้น</h3>
        <p class="text-center text-sm text-slate-500 px-6 mb-3">เลือกชุดที่ตรงกับคุณ ระบบเพิ่มเฉพาะที่ยังไม่มีชื่อซ้ำ และแก้ไขหรือลบทีหลังได้</p>
        ${Object.entries(this.STARTER_SETS).map(([k, s]) => set(k, s)).join('')}
      </div>`, 'items-end sm:items-center');
  },

  // Uses the first listed category the user really has; the cash account (else the first account) as the account
  async installStarter(key) {
    const set = this.STARTER_SETS[key];
    const accounts = DB._query('SELECT name FROM account WHERE use_account = 1 ORDER BY position, _id').map(a => a.name);
    const account = accounts.find(n => /cash|wallet|เงินสด|กระเป๋า/i.test(n)) || accounts[0];
    if (!account) return Toast.show('ยังไม่มีบัญชี กรุณาเพิ่มบัญชีก่อน', 'error');
    const have = ei => new Set(DB._query('SELECT name FROM categories_table WHERE ei = ?', [ei]).map(c => c.name));
    const categories = { expense: have(0), income: have(1) };
    const taken = new Set(DB._query('SELECT name FROM recurrent_income_or_expense').map(t => String(t.name).trim().toLowerCase()));
    const todo = set.items.filter(([, name]) => !taken.has(name.toLowerCase()));
    if (!todo.length) return Toast.show('มี template ชุดนี้ครบแล้ว', 'info');
    if (!confirm(`ติดตั้งชุด "${set.label}" (${todo.length} รายการ) ใช้บัญชี ${account}?`)) return;
    this.closeModal();
    let added = 0;
    for (const [type, name, amount, candidates] of todo) {
      const category = candidates.find(c => categories[type].has(c));
      if (!category) continue;
      const { error } = await DB.saveRecurrent({ type, name, amount, category, account, from_or_to: '', note: '' });
      if (error) return Toast.show(error.message, 'error');
      added++;
    }
    TransactionsPage.templates = await DB.getRecurrent(null);
    Toast.show(added < todo.length ? `เพิ่ม ${added} รายการ (ข้าม ${todo.length - added} รายการที่ไม่พบหมวดหมู่)` : `เพิ่ม ${added} รายการแล้ว`, 'success');
    this.go('templates');
  },

  _renderTemplates() {
    const list = this._templates();
    this._tpl = list;
    const income = this.tplType === 'income';
    const accent = income ? '#4caf50' : '#f44336';
    const soft = income ? 'bg-[#e8f5e9]' : 'bg-[#fde8ea]';
    return `
      <div class="p-3 space-y-2">
        <button onclick="PreferencesPage.openStarterSets()" class="w-full py-4 rounded-full bg-[#2196f3] text-white font-bold tracking-widest">ติดตั้ง TEMPLATE ตั้งต้น</button>
        <button onclick="PreferencesPage.alphabetical()" class="w-full py-4 rounded-full ${income ? 'bg-[#a5d6a7]' : 'bg-[#ef9a9a]'} font-bold tracking-widest text-slate-800">ALPHABETICAL ORDER</button>
      </div>
      <div class="bg-white">
        ${list.length ? list.map((t, i) => `
          <button onclick="PreferencesPage.openTemplate(${i})" class="w-full flex items-center gap-4 px-4 py-2 hover:bg-slate-50 text-left">
            <span class="w-14 h-14 rounded-full flex items-center justify-center shrink-0" style="background:${TransactionsPage._categoryColor(t.icon)};color:white">
              <i data-lucide="${TransactionsPage._safeIcon(t.icon || 'tag')}" class="w-7 h-7"></i></span>
            <span class="flex-1 min-w-0 text-xl text-slate-800 truncate">${this._esc(t.name)}</span>
            <span class="w-24 py-1 rounded-full ${soft} text-center text-xl text-slate-800">${i + 1}</span>
          </button>`).join('') : '<p class="text-center text-slate-400 py-12">ยังไม่มี template</p>'}
      </div>
      <button onclick="PreferencesPage.openTemplateForm(null)" aria-label="New template"
        class="fixed bottom-6 right-5 z-40 w-16 h-16 rounded-2xl text-white shadow-2xl flex items-center justify-center active:scale-90" style="background:${accent}">
        <i data-lucide="plus" class="w-9 h-9"></i></button>`;
  },

  _modal(html, align = 'items-center') {
    const modal = document.getElementById('account-modal');
    modal.className = `fixed inset-0 z-50 flex ${align} justify-center p-4`;
    modal.innerHTML = `<div class="absolute inset-0 bg-black/40" onclick="PreferencesPage.closeModal()"></div>${html}`;
    if (window.lucide) lucide.createIcons();
  },

  closeModal() {
    const modal = document.getElementById('account-modal');
    modal.className = 'hidden fixed inset-0 z-50';
    modal.innerHTML = '';
  },

  openTemplate(i) {
    const t = this._tpl[i];
    const income = t.i_e === 1;
    const line = (label, v) => `<p class="text-xl text-slate-800">${label}: ${v ? this._esc(v) : '-'}</p>`;
    this._modal(`
      <div class="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden animate-fade-in-up">
        <div class="px-6 pt-6 pb-10 text-white" style="background:${income ? '#4caf50' : '#f44336'}">
          <h3 class="text-center text-2xl font-bold">${this._esc(t.name)}</h3>
          <p class="mt-4 text-xl font-bold">Value: ${this._money(income ? t.value : -t.value)}</p>
        </div>
        <button onclick="PreferencesPage.templateOptions(${i})" aria-label="Options"
          class="absolute right-6 top-[6.5rem] w-14 h-14 rounded-2xl bg-[#2196f3] text-white shadow-lg flex items-center justify-center"><i data-lucide="more-vertical" class="w-6 h-6"></i></button>
        <div class="p-6 space-y-4">
          <div class="flex items-center gap-4">
            <span class="w-14 h-14 rounded-full flex items-center justify-center shrink-0" style="background:${TransactionsPage._categoryColor(t.icon)};color:white">
              <i data-lucide="${TransactionsPage._safeIcon(t.icon || 'tag')}" class="w-7 h-7"></i></span>
            <span class="text-xl text-slate-800">${this._esc(t.category)}</span>
          </div>
          ${line('Account', t.account)}${line(income ? 'From' : 'To', t.from_or_to)}${line('Notes', t.notes)}
        </div>
      </div>`);
  },

  templateOptions(i) {
    const t = this._tpl[i];
    const item = (icon, color, label, fn) => `
      <button onclick="${fn}" class="w-full flex items-center gap-6 px-8 py-4 hover:bg-slate-50 text-left text-lg text-slate-800">
        <i data-lucide="${icon}" class="w-8 h-8 ${color} shrink-0"></i>${label}</button>`;
    this._modal(`
      <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md py-6 animate-fade-in-up">
        <h3 class="text-center text-2xl font-bold text-slate-800">Options</h3>
        <p class="text-center text-lg text-slate-600 mb-3">${this._esc(t.name)}</p>
        ${item('pencil', 'text-blue-500', 'Edit template', `PreferencesPage.openTemplateForm(${i})`)}
        ${item('arrow-up-down', 'text-sky-500', 'Reorder template', 'PreferencesPage.openReorder()')}
        ${item('trash-2', 'text-red-600', 'Delete template', `PreferencesPage.deleteTemplate(${i})`)}
      </div>`, 'items-end sm:items-center');
  },

  openTemplateForm(i) {
    const t = i === null ? null : this._tpl[i];
    const type = t ? (t.i_e === 1 ? 'income' : 'expense') : this.tplType;
    const ie = type === 'income' ? 1 : 0;
    const tree = DB.buildCategoryTree(DB._query(
      'SELECT _id AS id, name, parent_id, position FROM categories_table WHERE ei = ? ORDER BY position, name', [ie])
      .filter(c => !DB.isTransferCategory(c.name)));
    const keep = t?.account || '';
    const accounts = [
      ...DB._query('SELECT name FROM account WHERE use_account = 1 OR name = ?', [keep]),
      ...DB._query('SELECT name FROM credit_cards WHERE use_account = 1 OR name = ?', [keep])
    ].map(r => r.name).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    const field = 'w-full border border-slate-300 rounded-xl px-4 py-3 text-base focus:outline-none focus:border-[#2196f3]';
    const opt = (name, sel, label = name) => `<option value="${this._esc(name)}" ${name === sel ? 'selected' : ''}>${this._esc(label)}</option>`;
    const color = type === 'income' ? '#4caf50' : '#f44336';
    this._modal(`
      <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[94vh] overflow-y-auto animate-fade-in-up">
        <div class="px-6 py-4 text-white text-center text-2xl font-bold" style="background:${color}">${t ? 'Edit template' : (type === 'income' ? 'New income template' : 'New expense template')}</div>
        <div class="p-6 space-y-4">
          <label class="block"><span class="text-sm text-slate-600">Name</span><input id="tf-name" class="${field}" value="${this._esc(t?.name || '')}"></label>
          <label class="block"><span class="text-sm text-slate-600">Value</span><input id="tf-amount" type="number" step="0.01" min="0" class="${field} font-number" value="${t ? t.value : ''}"></label>
          <label class="block"><span class="text-sm text-slate-600">Category</span>
            <select id="tf-category" class="${field}"><option value="">Select category</option>
              ${tree.map(r => opt(r.name, t?.category) + (r.children || []).map(c => opt(c.name, t?.category, '  └ ' + c.name)).join('')).join('')}
            </select></label>
          <label class="block"><span class="text-sm text-slate-600">Account</span>
            <select id="tf-account" class="${field}"><option value="">Select account</option>${accounts.map(a => opt(a, t?.account)).join('')}</select></label>
          <label class="block"><span class="text-sm text-slate-600">${type === 'income' ? 'From' : 'To'} (Optional)</span><input id="tf-fromto" class="${field}" value="${this._esc(t?.from_or_to || '')}"></label>
          <label class="block"><span class="text-sm text-slate-600">Notes (Optional)</span><input id="tf-notes" class="${field}" value="${this._esc(t?.notes || '')}"></label>
          <div class="grid grid-cols-2 gap-4 pt-2">
            <button onclick="PreferencesPage.closeModal()" class="py-3 border border-slate-400 rounded-full font-bold tracking-widest text-slate-700">CANCEL</button>
            <button id="tf-save" onclick="PreferencesPage.saveTemplate(${t ? t.id : 'null'}, '${type}')" class="py-3 text-white rounded-full font-bold tracking-widest" style="background:${color}">SAVE</button>
          </div>
        </div>
      </div>`);
  },

  async saveTemplate(id, type) {
    const val = k => document.getElementById(k).value;
    const amount = parseFloat(val('tf-amount')) || 0;
    if (!val('tf-category')) return Toast.show('กรุณาเลือกหมวดหมู่', 'error');
    if (!val('tf-account')) return Toast.show('กรุณาเลือกบัญชี', 'error');
    const payload = { type, name: val('tf-name').trim(), amount, category: val('tf-category'), account: val('tf-account'),
                      from_or_to: val('tf-fromto').trim(), note: val('tf-notes').trim() };
    if (id) payload.id = id;
    const btn = document.getElementById('tf-save');
    btn.disabled = true;
    const { error } = await DB.saveRecurrent(payload);
    btn.disabled = false;
    if (error) return Toast.show(error.message, 'error');
    Toast.show('บันทึก template แล้ว', 'success');
    this.closeModal();
    TransactionsPage.templates = await DB.getRecurrent(null);
    this.go('templates');
  },

  async deleteTemplate(i) {
    const t = this._tpl[i];
    if (!confirm(`ลบ template "${t.name}"?`)) return;
    const { error } = await DB.deleteRecurrent(t.id);
    if (error) return Toast.show(error.message, 'error');
    Toast.show('ลบ template แล้ว', 'success');
    this.closeModal();
    await this._saveOrder(this._tpl.filter(x => x.id !== t.id).map(x => x.id), false);
    this.go('templates');
  },

  openReorder() {
    this._order = this._tpl.map(t => ({ id: t.id, name: t.name }));
    this._renderReorder();
  },

  _renderReorder() {
    const n = this._order.length;
    this._modal(`
      <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[94vh] overflow-y-auto p-6">
        <h3 class="text-center text-2xl font-bold text-slate-800 mb-4">Reorder templates</h3>
        <div class="space-y-2">${this._order.map((o, i) => `
          <div class="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-50">
            <span class="w-8 text-center text-slate-500">${i + 1}</span>
            <span class="flex-1 text-lg text-slate-800 truncate">${this._esc(o.name)}</span>
            <button onclick="PreferencesPage._move(${i}, -1)" ${i === 0 ? 'disabled' : ''} class="p-2 rounded-lg hover:bg-slate-200 disabled:opacity-30" aria-label="Move up"><i data-lucide="arrow-up" class="w-5 h-5"></i></button>
            <button onclick="PreferencesPage._move(${i}, 1)" ${i === n - 1 ? 'disabled' : ''} class="p-2 rounded-lg hover:bg-slate-200 disabled:opacity-30" aria-label="Move down"><i data-lucide="arrow-down" class="w-5 h-5"></i></button>
          </div>`).join('')}</div>
        <div class="grid grid-cols-2 gap-4 mt-6">
          <button onclick="PreferencesPage.closeModal()" class="py-3 border border-slate-400 rounded-full font-bold tracking-widest text-slate-700">CANCEL</button>
          <button onclick="PreferencesPage._saveOrder(PreferencesPage._order.map(o => o.id))" class="py-3 bg-[#2196f3] text-white rounded-full font-bold tracking-widest">SAVE</button>
        </div>
      </div>`);
  },

  _move(i, d) {
    const j = i + d;
    [this._order[i], this._order[j]] = [this._order[j], this._order[i]];
    this._renderReorder();
  },

  async _saveOrder(ids, notify = true) {
    if (!ids.length) return;
    const { error } = await DB.reorderRecurrent(ids.map(Number));
    if (error) return Toast.show(error.message, 'error');
    if (notify) Toast.show('จัดลำดับแล้ว', 'success');
    this.closeModal();
    TransactionsPage.templates = await DB.getRecurrent(null);
    this.go('templates');
  },

  alphabetical() {
    if (!this._tpl.length || !confirm('เรียง template ตามตัวอักษร?')) return;
    const ids = [...this._tpl].sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true, sensitivity: 'base' })).map(t => t.id);
    this._saveOrder(ids);
  },

  // ===== CUSTOMIZE PAGES =====

  _switch(key, label, desc = '', def = false, invert = false) {
    const on = invert ? !Prefs.get(key, def) : !!Prefs.get(key, def);
    return `
      <label class="flex items-center gap-4 px-5 py-4 cursor-pointer">
        <span class="flex-1"><span class="block text-xl text-slate-800">${label}</span>${desc ? `<span class="block text-sm text-slate-500">${desc}</span>` : ''}</span>
        <input type="checkbox" class="sr-only peer" ${on ? 'checked' : ''} onchange="Prefs.set('${key}', ${invert ? '!this.checked' : 'this.checked'})">
        <span class="relative w-12 h-7 rounded-full bg-slate-300 peer-checked:bg-[#2196f3] transition-colors
                     after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-6 after:h-6 after:rounded-full after:bg-white after:shadow
                     after:transition-transform peer-checked:after:translate-x-5"></span>
      </label>`;
  },

  _renderOverviewPrefs() {
    const order = OverviewCfg.order();
    const arrow = (key, d, icon, disabled) => `<button onclick="OverviewCfg.move('${key}', ${d})" ${disabled ? 'disabled' : ''}
      class="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-30" aria-label="Move ${d < 0 ? 'up' : 'down'}"><i data-lucide="${icon}" class="w-5 h-5"></i></button>`;
    const row = (key, i) => {
      const on = !Prefs.get(`overview.hide.${key}`, false);
      const label = OverviewCfg.title(key);
      const name = OverviewCfg.EDITABLE.includes(key)
        ? `<button onclick="OverviewCfg.openEdit('${key}')" class="flex-1 text-left text-xl text-slate-800">${label}</button>`
        : `<span class="flex-1 text-xl text-slate-800">${label}</span>`;
      return `<div class="flex items-center gap-1 px-3 py-2">
        ${arrow(key, -1, 'arrow-up', i === 0)}${arrow(key, 1, 'arrow-down', i === order.length - 1)}
        <span class="w-2"></span>${name}
        <label class="cursor-pointer">
          <input type="checkbox" class="sr-only peer" ${on ? 'checked' : ''} onchange="Prefs.set('overview.hide.${key}', !this.checked)">
          <span class="block relative w-12 h-7 rounded-full bg-slate-300 peer-checked:bg-[#2196f3] transition-colors
                       after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-6 after:h-6 after:rounded-full after:bg-white after:shadow
                       after:transition-transform peer-checked:after:translate-x-5"></span>
        </label>
      </div>`;
    };
    return `<div class="p-3 space-y-3">
      <p class="px-2 text-slate-600">Reorder with the arrows. Tap a name to customize that card, use the switch to show or hide it.</p>
      ${this._card(order.map(row).join(''))}
    </div>`;
  },

  _renderNewTxPrefs() {
    const names = [
      ...DB._query('SELECT name FROM account WHERE use_account = 1'),
      ...DB._query('SELECT name FROM credit_cards WHERE use_account = 1')
    ].map(r => r.name).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    const sel = type => {
      const cur = Prefs.get(`newtx.account.${type}`, '');
      return `<select onchange="Prefs.set('newtx.account.${type}', this.value)" class="w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-base text-slate-800 focus:outline-none">
        <option value="">No default account</option>
        ${names.map(n => `<option value="${this._esc(n)}" ${n === cur ? 'selected' : ''}>${this._esc(n)}</option>`).join('')}</select>`;
    };
    return `<div class="p-3 space-y-4">
      ${this._card(`
        <div class="px-5 py-4 space-y-3">
          <p class="text-xl text-slate-800">Default account for:</p>
          <div class="grid grid-cols-[6rem_1fr] items-center gap-3"><span class="text-lg text-slate-700">Income:</span>${sel('income')}</div>
          <div class="grid grid-cols-[6rem_1fr] items-center gap-3"><span class="text-lg text-slate-700">Expenses:</span>${sel('expense')}</div>
        </div>`, 'Default account')}
      ${this._card(this._switch('newtx.checked', 'Checked by default', 'รายการใหม่ติ๊ก Checked ไว้ให้เลย (ใช้เทียบกับ statement ธนาคาร)'), 'Checked / Not checked')}
    </div>`;
  },

  _renderTxPrefs() {
    return `<div class="p-3 space-y-4">
      ${this._card(this._switch('tx.hideEmpty', 'Hide empty periods', 'ไม่แสดงเดือนที่ไม่มีรายการในมุมมองรายปี'))}
    </div>`;
  }
};
