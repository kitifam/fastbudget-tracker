// ===================================================
// Summary Page — monthly summary list + category comparison (like Fast Budget "Summary")
// ===================================================

const SummaryPage = {
  tab: 'summary',
  monthsBack: null,
  cat: null,
  expanded: new Set(),
  views: [],

  PRESETS: ['Other', 'Last 7 days', 'This month', 'Last 31 days', 'Last month', 'This year', 'Last 365 days', 'Last year'],

  _ymd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  _money(v) {
    const sign = v < 0 ? '-' : '';
    return '฿' + sign + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  _esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  },

  _presetRange(name) {
    const t = new Date();
    const y = t.getFullYear(), m = t.getMonth(), d = t.getDate();
    const back = n => [new Date(y, m, d - (n - 1)), t];
    switch (name) {
      case 'Last 7 days': return back(7);
      case 'Last 31 days': return back(31);
      case 'Last 365 days': return back(365);
      case 'This month': return [new Date(y, m, 1), new Date(y, m + 1, 0)];
      case 'Last month': return [new Date(y, m - 1, 1), new Date(y, m, 0)];
      case 'This year': return [new Date(y, 0, 1), new Date(y, 11, 31)];
      case 'Last year': return [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)];
      default: return null;
    }
  },

  // Rows counted the same way as Fast Budget's Summary: open accounts only (used = 1), no transfers / card payments
  _rows(fromYmd, toYmd, account = '') {
    const ph = DB.TRANSFER_CATEGORIES.map(() => '?').join(',');
    let sql = `SELECT date, i_e, value, category FROM income_or_expense
               WHERE used = 1 AND date >= ? AND date <= ? AND category NOT IN (${ph})`;
    const params = [DB._dateToStartMs(fromYmd), DB._dateToEndMs(toYmd), ...DB.TRANSFER_CATEGORIES];
    if (account) { sql += ' AND account = ?'; params.push(account); }
    else { const ex = DB.excludeSql(); if (ex.cond) { sql += ' AND ' + ex.cond; params.push(...ex.params); } }
    const stmt = window.sqliteDB.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  },

  async render() {
    if (this.monthsBack === null) this.monthsBack = new Date().getMonth() + 12;
    if (!this.cat) {
      const [from, to] = this._presetRange('Last 31 days');
      this.cat = { ei: 0, account: '', from: this._ymd(from), to: this._ymd(to), preset: 'Last 31 days', compare: false };
    }
    const view = this.views[this.views.length - 1];
    if (view?.kind === 'month-tx') return this._shell(this._titleBar(this._monthName(view.ym).toUpperCase()), this.renderMonthTx(view));
    if (view?.kind === 'month-cats') return this._shell(this._monthNavBar(view.ym), this.renderMonthCats(view));
    if (view?.kind === 'cat-tx') return this._shell(this._titleBar(view.title.toUpperCase()), this.renderCatTx(view));

    const tabBtn = (id, label) => `
      <button onclick="SummaryPage.setTab('${id}')"
        class="flex-1 py-3 text-sm font-bold tracking-widest uppercase border-b-4 transition-colors ${this.tab === id ? 'text-white border-slate-800' : 'text-white/60 border-transparent hover:text-white'}">${label}</button>`;
    return this._shell(`<div class="flex mt-2">${tabBtn('summary', 'Summary')}${tabBtn('categories', 'Categories')}</div>`,
      this.tab === 'summary' ? this.renderMonths() : this.renderCategories());
  },

  _shell(subHeader, body) {
    return `
      <div class="page-transition max-w-2xl mx-auto">
        <div class="bg-[#2196f3] -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 -mt-2 sm:-mt-4 md:-mt-6 lg:mt-0 lg:rounded-t-2xl shadow-md">
          <div class="flex items-center gap-3 px-4 pt-3">
            <button onclick="SummaryPage.back()" class="p-1 text-white hover:bg-white/20 rounded-full" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>
            <h1 class="text-white text-xl font-medium">Summary</h1>
          </div>
          ${subHeader}
        </div>
        <div id="summary-body" class="bg-white lg:rounded-b-2xl lg:shadow-sm -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 min-h-[60vh]">${body}</div>
      </div>`;
  },

  _titleBar(title) {
    return `<p class="text-center text-white text-xl font-bold tracking-wide py-3">${this._esc(title)}</p>`;
  },

  _monthNavBar(ym) {
    return `
      <div class="flex items-center justify-between px-8 py-2">
        <button onclick="SummaryPage.shiftMonth(-1)" class="p-2 text-white hover:bg-white/20 rounded-full" aria-label="Previous month"><i data-lucide="chevron-left" class="w-7 h-7"></i></button>
        <span class="text-white text-xl">${this._monthName(ym)}</span>
        <button onclick="SummaryPage.shiftMonth(1)" class="p-2 text-white hover:bg-white/20 rounded-full" aria-label="Next month"><i data-lucide="chevron-right" class="w-7 h-7"></i></button>
      </div>`;
  },

  _monthName([y, m]) {
    return new Date(y, m, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  },

  _monthRange([y, m]) {
    return [this._ymd(new Date(y, m, 1)), this._ymd(new Date(y, m + 1, 0))];
  },

  async setTab(tab) {
    this.tab = tab;
    await this.refresh();
  },

  // ===== Drill-down navigation =====
  async open(view) {
    this.views.push({ ...view, scroll: window.scrollY });
    await this.refresh();
    window.scrollTo(0, 0);
  },

  async back() {
    if (!this.views.length) return navigate('overview');
    const { scroll, returnTo } = this.views.pop();
    if (returnTo === 'overview') window.OverviewPage.restoreView = true;
    if (returnTo) return navigate(returnTo);
    await this.refresh();
    window.scrollTo(0, scroll || 0);
  },

  async shiftMonth(offset) {
    const view = this.views[this.views.length - 1];
    const d = new Date(view.ym[0], view.ym[1] + offset, 1);
    view.ym = [d.getFullYear(), d.getMonth()];
    await this.refresh();
  },

  showMonthOptions(y, m) {
    document.getElementById('summary-options')?.remove();
    const item = (icon, label, fn) => `
      <button onclick="document.getElementById('summary-options').remove(); ${fn}"
        class="w-full flex items-center gap-6 px-8 py-4 hover:bg-slate-50 text-left text-lg text-slate-800">${icon}${label}</button>`;
    const pie = (color) => `<span class="w-9 h-9 rounded-full border-[3px] border-slate-800 shrink-0" style="background:conic-gradient(${color} 0 40%, white 0)"></span>`;
    document.body.insertAdjacentHTML('beforeend', `
      <div id="summary-options" class="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-4">
        <div class="absolute inset-0 bg-black/40" onclick="document.getElementById('summary-options').remove()"></div>
        <div class="relative w-full max-w-md bg-white rounded-3xl shadow-2xl py-6 animate-fade-in-up">
          <h3 class="text-center text-2xl font-bold text-slate-800 mb-3">Options</h3>
          ${item('<i data-lucide="list" class="w-9 h-9 text-slate-800 shrink-0"></i>', 'Transactions', `SummaryPage.open({ kind: 'month-tx', ym: [${y}, ${m}] })`)}
          ${item(pie('#4caf50'), 'Categories - Income', `SummaryPage.open({ kind: 'month-cats', ym: [${y}, ${m}], ei: 1 })`)}
          ${item(pie('#f44336'), 'Categories - Expenses', `SummaryPage.open({ kind: 'month-cats', ym: [${y}, ${m}], ei: 0 })`)}
        </div>
      </div>`);
    if (window.lucide) lucide.createIcons();
  },

  // ===== Transaction lists =====
  _txList(from, to, { ei = null, names = null, account = '' } = {}) {
    const ph = DB.TRANSFER_CATEGORIES.map(() => '?').join(',');
    let sql = `SELECT _id, date, i_e, value, category, account, notes FROM income_or_expense
               WHERE used = 1 AND date >= ? AND date <= ? AND category NOT IN (${ph})`;
    const params = [DB._dateToStartMs(from), DB._dateToEndMs(to), ...DB.TRANSFER_CATEGORIES];
    if (ei !== null) { sql += ' AND i_e = ?'; params.push(ei); }
    if (names) { sql += ` AND category IN (${names.map(() => '?').join(',')})`; params.push(...names); }
    if (account) { sql += ' AND account = ?'; params.push(account); }
    else { const ex = DB.excludeSql(); if (ex.cond) { sql += ' AND ' + ex.cond; params.push(...ex.params); } }
    return DB._query(sql + ' ORDER BY date DESC', params);
  },

  _iconFor(name, ei) {
    if (!this._iconCache) {
      this._iconCache = {};
      DB._query('SELECT name, ei, icon_name FROM categories_table').forEach(c => {
        const k = c.ei + '|' + c.name;
        if (!(k in this._iconCache)) this._iconCache[k] = c.icon_name;
      });
    }
    return this._iconCache[ei + '|' + name] || null;
  },

  _mdy(ms) {
    const d = new Date(ms);
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
  },

  _txRows(rows) {
    if (!rows.length) return '<p class="text-center text-slate-400 py-10">ไม่มีรายการ</p>';
    return rows.map(r => {
      const signed = r.i_e === 1 ? r.value : -r.value;
      return `
        <div onclick="SummaryPage.editTx(${r._id})" class="flex items-center gap-3 pl-3 py-2 cursor-pointer hover:bg-slate-50">
          ${this._icon(this._iconFor(r.category, r.i_e), 16)}
          <div class="flex-1 min-w-0">
            <p class="text-lg text-slate-800 truncate">${this._esc(r.category)}</p>
            <p class="text-sm text-slate-600 truncate">${this._esc(r.account)}${r.notes ? ` <span class="text-slate-400">· ${this._esc(r.notes)}</span>` : ''}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="font-bold text-slate-800">${this._money(signed)}</p>
            <p class="text-sm text-slate-500">${this._mdy(r.date)}</p>
          </div>
          <span class="w-1.5 self-stretch ${r.i_e === 1 ? 'bg-[#43a047]' : 'bg-[#e53935]'}"></span>
        </div>`;
    }).join('');
  },

  _totalLine(total, extra = '') {
    const color = total > 0 ? 'text-[#2e9e3e]' : total < 0 ? 'text-[#e53935]' : 'text-slate-800';
    return `<div class="flex items-center justify-between gap-3 px-4 py-3">${extra || '<span></span>'}
      <p class="text-xl text-slate-800">Total: <span class="${color}">${this._money(total)}</span></p></div>`;
  },

  renderMonthTx(view) {
    const rows = this._txList(...this._monthRange(view.ym));
    const total = rows.reduce((s, r) => s + (r.i_e === 1 ? r.value : -r.value), 0);
    return this._totalLine(total) + this._txRows(rows);
  },

  // ===== Month categories (donut + legend) =====
  PALETTE_EXPENSE: ['#f44336', '#03a9f4', '#4caf50', '#ff9800', '#ffeb3b', '#cddc39', '#7986cb', '#ec407a', '#ff7043', '#1e88e5', '#8bc34a', '#00897b', '#9c27b0', '#795548', '#607d8b'],
  PALETTE_INCOME: ['#4caf50', '#03a9f4', '#f44336', '#ff9800', '#ffeb3b', '#cddc39', '#7986cb', '#ec407a', '#ff7043', '#1e88e5', '#8bc34a', '#00897b', '#9c27b0', '#795548', '#607d8b'],

  renderMonthCats(view) {
    const [from, to] = this._monthRange(view.ym);
    const sums = {};
    this._txList(from, to, { ei: view.ei }).forEach(r => { sums[r.category] = (sums[r.category] || 0) + r.value; });
    const tree = this._categoryTree(sums, view.ei);
    const total = tree.reduce((s, n) => s + n.value, 0);
    const sign = view.ei === 1 ? 1 : -1;
    const palette = view.ei === 1 ? this.PALETTE_INCOME : this.PALETTE_EXPENSE;
    let acc = 0;
    const stops = tree.map((n, i) => {
      const start = acc; acc += total ? (n.value / total) * 360 : 0;
      return `${palette[i % palette.length]} ${start}deg ${acc}deg`;
    }).join(', ');
    this._monthCatsTree = tree;
    const legend = tree.map((n, i) => `
      <button onclick="SummaryPage.openCategory(${i})" class="w-full flex items-center gap-4 px-4 py-3 hover:bg-slate-50 text-left">
        <span class="w-14 h-8 rounded-full shrink-0" style="background:${palette[i % palette.length]}"></span>
        <span class="flex-1 min-w-0 text-lg text-slate-800 truncate">${this._esc(n.name)}</span>
        <span class="w-14 text-right text-lg text-slate-700">${total ? Math.round((n.value / total) * 100) : 0}%</span>
        <span class="w-36 text-right text-lg text-slate-800">${this._money(sign * n.value)}</span>
      </button>`).join('');
    return `
      <div class="bg-slate-100 p-4 space-y-4">
        <div class="bg-white rounded-3xl shadow-sm p-6 flex justify-center">
          ${tree.length ? `<div class="w-full max-w-[320px] aspect-square rounded-full flex items-center justify-center" style="background:conic-gradient(from 90deg, ${stops})">
            <div class="w-1/2 h-1/2 rounded-full bg-white"></div></div>` : '<p class="text-slate-400 py-16">ไม่มีรายการ</p>'}
        </div>
        <div class="bg-white rounded-3xl shadow-sm py-2">
          ${legend}
          <p class="text-right px-4 py-3 text-xl text-slate-800">Total: <span class="${view.ei === 1 ? 'text-[#2e9e3e]' : 'text-[#e53935]'}">${this._money(sign * total)}</span></p>
        </div>
      </div>`;
  },

  openCategory(index) {
    const view = this.views[this.views.length - 1];
    const node = this._monthCatsTree[index];
    const [from, to] = this._monthRange(view.ym);
    this.open({ kind: 'cat-tx', title: node.name, names: this._namesOf(node), ei: view.ei, from, to, account: '' });
  },

  _namesOf(node) {
    return [...new Set([node.name, ...(node.children || []).map(c => c.name)])];
  },

  // ===== Category transactions (cumulative chart + list) =====
  _cumulativeChart(rows, from, to, sign) {
    const start = new Date(from + 'T00:00:00'), end = new Date(to + 'T00:00:00');
    const days = Math.max(1, Math.round((end - start) / 86400000) + 1);
    const perDay = new Array(days).fill(0);
    rows.forEach(r => {
      const i = Math.floor((r.date - start.getTime()) / 86400000);
      if (i >= 0 && i < days) perDay[i] += r.value;
    });
    let run = 0;
    const pts = perDay.map(v => (run += v));
    const max = Math.max(run, 1);
    const W = 600, H = 220, L = 70, B = 30;
    const x = i => L + (days === 1 ? 0 : (i / (days - 1)) * (W - L - 10));
    const y = v => 10 + (sign > 0 ? (1 - v / max) : v / max) * (H - B - 10);
    const line = pts.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    const base = y(0);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const v = max * f;
      return `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#334155">${(Math.round(sign * v) || 0).toLocaleString('en-US')}</text>`;
    }).join('');
    const xt = [0, 0.2, 0.4, 0.6, 0.8, 1].map(f => {
      const i = Math.round(f * (days - 1));
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return `<text x="${x(i)}" y="${H - 8}" text-anchor="${f === 1 ? 'end' : f === 0 ? 'start' : 'middle'}" font-size="12" fill="#334155">${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}</text>`;
    }).join('');
    return `
      <div class="bg-[#eef6fd] px-2 py-3 border-b-8 border-slate-100">
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Cumulative total">
          <polygon points="${x(0)},${base} ${line} ${x(days - 1)},${base}" fill="#bbdefb" />
          <polyline points="${line}" fill="none" stroke="#1e293b" stroke-width="2" />
          <line x1="${L}" y1="10" x2="${L}" y2="${H - B}" stroke="#1e293b" stroke-width="2" />
          <line x1="${L}" y1="${H - B}" x2="${W - 10}" y2="${H - B}" stroke="#1e293b" stroke-width="2" />
          ${ticks}${xt}
        </svg>
      </div>`;
  },

  renderCatTx(view) {
    let rows = this._txList(view.from, view.to, { ei: view.ei, names: view.names, account: view.account });
    const q = (view.search || '').toLowerCase();
    if (q) rows = rows.filter(r => `${r.category} ${r.account} ${r.notes || ''}`.toLowerCase().includes(q));
    const sign = view.ei === 1 ? 1 : -1;
    const total = rows.reduce((s, r) => s + r.value, 0);
    const search = `
      <label class="flex items-center gap-2 text-slate-800">
        <i data-lucide="search" class="w-6 h-6 shrink-0"></i>
        <input type="search" value="${this._esc(view.search || '')}" placeholder="ค้นหา" onchange="SummaryPage.setSearch(this.value)"
               class="w-32 sm:w-48 border-b border-slate-300 focus:border-blue-500 focus:outline-none py-1 text-sm">
      </label>`;
    return this._cumulativeChart([...rows].reverse(), view.from, view.to, sign) + this._totalLine(sign * total, search) + this._txRows(rows);
  },

  async setSearch(value) {
    this.views[this.views.length - 1].search = value;
    await this.refresh();
  },

  async editTx(id) {
    await TransactionsPage._ensureLookups();
    const { data } = await DB.getTransactions(null, { id, limit: 1 });
    if (!data?.length) return Toast.show('ไม่พบรายการ', 'error');
    TransactionsPage._renderFullForm(TransactionsPage._toFormModel(data[0]));
  },

  async refresh() {
    const content = document.getElementById('page-content');
    content.innerHTML = await this.render();
    if (window.lucide) lucide.createIcons();
  },

  _donut(income, expense) {
    const total = income + expense;
    const bg = total === 0
      ? '#e2e8f0'
      : `conic-gradient(#4caf50 0 ${(income / total) * 360}deg, #f44336 0 360deg)`;
    return `<div class="w-20 h-20 rounded-full shrink-0 flex items-center justify-center" style="background:${bg}"><div class="w-12 h-12 rounded-full bg-white"></div></div>`;
  },

  // ===== SUMMARY tab =====
  renderMonths() {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() - this.monthsBack, 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const buckets = {};
    for (const r of this._rows(this._ymd(first), this._ymd(last))) {
      const d = new Date(r.date);
      const key = d.getFullYear() * 12 + d.getMonth();
      const b = buckets[key] || (buckets[key] = { income: 0, expense: 0 });
      if (r.i_e === 1) b.income += r.value; else b.expense += r.value;
    }
    const rows = [];
    for (let i = 0; i <= this.monthsBack; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const b = buckets[d.getFullYear() * 12 + d.getMonth()] || { income: 0, expense: 0 };
      const total = b.income - b.expense;
      const color = v => v > 0 ? 'text-[#2e9e3e]' : v < 0 ? 'text-[#e53935]' : 'text-slate-800';
      rows.push(`
        <div onclick="SummaryPage.showMonthOptions(${d.getFullYear()}, ${d.getMonth()})" class="px-5 py-4 border-b border-slate-200 cursor-pointer hover:bg-slate-50">
          <h3 class="font-bold text-slate-800 text-lg mb-2">${d.toLocaleString('en-US', { month: 'long', year: 'numeric' })}</h3>
          <div class="flex items-center gap-6">
            ${this._donut(b.income, b.expense)}
            <dl class="flex-1 grid grid-cols-[1fr_auto] gap-y-1 text-base">
              <dt class="text-slate-500">Income:</dt><dd class="text-right ${color(b.income)}">${this._money(b.income)}</dd>
              <dt class="text-slate-500">Expenses:</dt><dd class="text-right ${color(-b.expense)}">${this._money(-b.expense)}</dd>
              <dt class="text-slate-700 font-medium">Total:</dt><dd class="text-right font-medium ${color(total)}">${this._money(total)}</dd>
            </dl>
          </div>
        </div>`);
    }
    return `${rows.join('')}
      <div class="p-5">
        <button onclick="SummaryPage.loadMore()" class="w-full py-3 rounded-full bg-[#42a5f5] hover:bg-[#2196f3] text-white font-medium">Load more</button>
      </div>`;
  },

  async loadMore() {
    const y = window.scrollY;
    this.monthsBack += 12;
    await this.refresh();
    window.scrollTo(0, y);
  },

  // ===== CATEGORIES tab =====
  _accountNames() {
    const keep = this.cat?.account || '';
    const accounts = DB._query(`SELECT name FROM account WHERE use_account = 1 OR name = ? ORDER BY name`, [keep]).map(r => r.name);
    const cards = DB._query(`SELECT name FROM credit_cards WHERE use_account = 1 OR name = ? ORDER BY name`, [keep]).map(r => r.name);
    return [...accounts, ...cards].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
  },

  _sumByCategory(from, to) {
    const sums = {};
    for (const r of this._rows(from, to, this.cat.account)) {
      if (r.i_e !== this.cat.ei) continue;
      sums[r.category] = (sums[r.category] || 0) + r.value;
    }
    return sums;
  },

  _previousRange() {
    const from = new Date(this.cat.from + 'T00:00:00');
    const to = new Date(this.cat.to + 'T00:00:00');
    const days = Math.round((to - from) / 86400000) + 1;
    return [this._ymd(new Date(from.getFullYear(), from.getMonth(), from.getDate() - days)),
            this._ymd(new Date(from.getFullYear(), from.getMonth(), from.getDate() - 1))];
  },

  _categoryTree(sums, ei = this.cat.ei) {
    const cats = DB._query(`SELECT _id AS id, name, icon_name AS icon, parent_id FROM categories_table WHERE ei = ?`, [ei]);
    const byName = {};
    cats.forEach(c => { if (!byName[c.name]) byName[c.name] = c; });
    const roots = {};
    const rootOf = c => {
      const parent = c.parent_id ? cats.find(p => p.id === c.parent_id) : null;
      return parent || c;
    };
    for (const [name, value] of Object.entries(sums)) {
      const c = byName[name] || { id: 'x-' + name, name, icon: null, parent_id: null };
      const root = rootOf(c);
      const node = roots[root.id] || (roots[root.id] = { ...root, value: 0, children: {} });
      node.value += value;
      if (root.id !== c.id) {
        const child = node.children[c.id] || (node.children[c.id] = { ...c, value: 0 });
        child.value += value;
      }
    }
    return Object.values(roots)
      .map(r => ({ ...r, children: Object.values(r.children).sort((a, b) => b.value - a.value) }))
      .sort((a, b) => b.value - a.value);
  },

  _icon(icon, size) {
    const color = TransactionsPage._categoryColor(icon);
    const inner = size === 16 ? 8 : 6;
    return `<div class="w-${size} h-${size} rounded-full flex items-center justify-center shrink-0" style="background:${color};color:white">
              <i data-lucide="${TransactionsPage._safeIcon(icon)}" class="w-${inner} h-${inner}"></i></div>`;
  },

  renderCategories() {
    const c = this.cat;
    const sign = c.ei === 1 ? 1 : -1;
    const valColor = c.ei === 1 ? 'text-[#2e9e3e]' : 'text-[#e53935]';
    const sums = this._sumByCategory(c.from, c.to);
    const prev = c.compare ? this._sumByCategory(...this._previousRange()) : null;
    const tree = this._categoryTree(sums);
    this._catTree = tree;
    const total = Object.values(sums).reduce((s, v) => s + v, 0);
    const prevTotal = prev ? Object.values(prev).reduce((s, v) => s + v, 0) : 0;
    const prevOf = node => {
      if (!prev) return '';
      const names = node.children?.length ? [node.name, ...node.children.map(ch => ch.name)] : [node.name];
      const p = [...new Set(names)].reduce((s, n) => s + (prev[n] || 0), 0);
      const diff = p ? ((node.value - p) / p) * 100 : null;
      return `<p class="text-xs text-slate-400">ก่อนหน้า ${this._money(sign * p)}${diff === null ? '' : ` (${diff >= 0 ? '+' : ''}${diff.toFixed(0)}%)`}</p>`;
    };
    const field = 'w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-base text-slate-700 focus:outline-none';
    const accounts = this._accountNames();

    const rowsHtml = tree.map((root, ri) => {
      const hasKids = root.children.length > 0;
      const open = this.expanded.has(String(root.id));
      return `
        <div>
          <div class="flex items-center gap-4 px-4 py-2">
            <button onclick="SummaryPage.openFromCats(${ri})" class="flex-1 min-w-0 flex items-center gap-4 text-left hover:bg-slate-50 rounded-xl">
            ${this._icon(root.icon, 16)}
            <div class="flex-1 min-w-0">
              <p class="text-lg text-slate-800 truncate">${this._esc(root.name)}</p>
              <p class="text-lg ${valColor}">${this._money(sign * root.value)}</p>
              ${prevOf(root)}
            </div>
            </button>
            ${hasKids ? `<button onclick="SummaryPage.toggle('${this._esc(root.id)}')" class="p-3 hover:bg-slate-100 rounded-full" aria-label="Show subcategories">
              <i data-lucide="${open ? 'chevron-up' : 'chevron-down'}" class="w-6 h-6 text-slate-700"></i></button>` : ''}
          </div>
          ${open ? `<div class="ml-12 border-l-2 border-slate-400">${root.children.map((ch, ci) => `
            <div onclick="SummaryPage.openFromCats(${ri}, ${ci})" class="flex items-center gap-4 pl-4 pr-4 py-2 relative cursor-pointer hover:bg-slate-50">
              <span class="absolute left-0 top-1/2 w-4 border-t-2 border-slate-400"></span>
              ${this._icon(ch.icon, 16)}
              <div class="flex-1 min-w-0">
                <p class="text-lg text-slate-800 truncate">${this._esc(ch.name)}</p>
                <p class="text-lg ${valColor}">${this._money(sign * ch.value)}</p>
                ${prevOf(ch)}
              </div>
            </div>`).join('')}</div>` : ''}
        </div>`;
    }).join('');

    return `
      <div class="p-4 space-y-3">
        <p class="text-center text-lg text-slate-800">Compare the values of the categories</p>
        <div class="grid grid-cols-[2fr_3fr] items-center gap-3">
          <label class="text-lg text-slate-800">Type:</label>
          <select onchange="SummaryPage.setFilter('ei', +this.value)" class="${field}">
            <option value="1" ${c.ei === 1 ? 'selected' : ''}>Income</option>
            <option value="0" ${c.ei === 0 ? 'selected' : ''}>Expense</option>
          </select>
          <label class="text-lg text-slate-800">Account:</label>
          <select onchange="SummaryPage.setFilter('account', this.value)" class="${field} text-center">
            <option value="">All accounts</option>
            ${accounts.map(a => `<option value="${this._esc(a)}" ${a === c.account ? 'selected' : ''}>${this._esc(a)}</option>`).join('')}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <label class="text-lg text-slate-800">From:<input type="date" value="${c.from}" onchange="SummaryPage.setDate('from', this.value)" class="${field} text-center mt-1"></label>
          <label class="text-lg text-slate-800">To:<input type="date" value="${c.to}" onchange="SummaryPage.setDate('to', this.value)" class="${field} text-center mt-1"></label>
          <div></div>
          <select onchange="SummaryPage.setPreset(this.value)" class="${field}">
            ${this.PRESETS.map(p => `<option ${p === c.preset ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <label class="flex items-center gap-3 text-lg text-slate-800 cursor-pointer">
          <input type="checkbox" ${c.compare ? 'checked' : ''} onchange="SummaryPage.setFilter('compare', this.checked)" class="w-6 h-6 accent-[#2196f3]">
          Compare with the previous period
        </label>
      </div>
      <div class="h-8 bg-slate-100 border-y border-slate-200"></div>
      <div class="py-3">
        <p class="text-right px-4 text-xl text-slate-800">Total: <span class="${valColor}">${this._money(sign * total)}</span></p>
        ${prev ? `<p class="text-right px-4 text-sm text-slate-400">ก่อนหน้า (${this._previousRange().join(' ถึง ')}): ${this._money(sign * prevTotal)}</p>` : ''}
        ${tree.length ? rowsHtml : '<p class="text-center text-slate-400 py-10">ไม่มีรายการในช่วงนี้</p>'}
      </div>`;
  },

  openFromCats(ri, ci = null) {
    const root = this._catTree[ri];
    const node = ci === null ? root : root.children[ci];
    const names = ci === null ? this._namesOf(root) : [node.name];
    this.open({ kind: 'cat-tx', title: node.name, names, ei: this.cat.ei, from: this.cat.from, to: this.cat.to, account: this.cat.account });
  },

  async setFilter(key, value) {
    this.cat[key] = value;
    if (key === 'ei') this.expanded.clear();
    await this.refresh();
  },

  async setDate(key, value) {
    if (!value) return;
    this.cat[key] = value;
    this.cat.preset = 'Other';
    await this.refresh();
  },

  async setPreset(name) {
    this.cat.preset = name;
    const range = this._presetRange(name);
    if (range) {
      this.cat.from = this._ymd(range[0]);
      this.cat.to = this._ymd(range[1]);
    }
    await this.refresh();
  },

  async toggle(id) {
    const key = String(id);
    if (this.expanded.has(key)) this.expanded.delete(key);
    else this.expanded.add(key);
    const y = window.scrollY;
    await this.refresh();
    window.scrollTo(0, y);
  },
};
