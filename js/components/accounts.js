// ===================================================
// Accounts Component — จัดการบัญชีเงินฝากและการลงทุน
// ===================================================

const AccountsPage = {
  accounts: [],
  userId: null,
  sortBy: 'custom',
  sortOrder: 'asc',
  activeFilter: 'all',
  showHidden: false,

  // ===== RENDER หน้าหลัก =====

  async render(userId) {
    this.userId = userId;
    const rawAccounts = await DB.getAccounts(userId);

    // Filter out investments (shown on Investments page)
    const bankAccounts = rawAccounts.filter(a => ['cash', 'bank', 'savings', 'general'].includes(a.type));

    // Split visible (use_account=1) and hidden (use_account=2)
    const visibleAccounts = bankAccounts.filter(a => a.use_account === 1);
    const hiddenAccounts  = bankAccounts.filter(a => a.use_account !== 1);
    if (!hiddenAccounts.length) this.showHidden = false;

    // Show either Normal or Hidden accounts; the summary totals follow what is shown
    const shown = this.showHidden ? hiddenAccounts : visibleAccounts;
    this.accounts = shown;
    this._all = bankAccounts;
    const displayList = shown.map(a => ({...a, _hidden: false}));

    const is24M = (name) => /24M$/i.test(name);

    // Apply active filter
    let filtered = [...displayList];
    if (this.activeFilter === 'cash') {
      filtered = filtered.filter(a => !is24M(a.name));
    } else if (this.activeFilter === 'bank') {
      filtered = filtered.filter(a => is24M(a.name));
    }

    // Sort — keep hidden accounts after visible
    const visibleFiltered = filtered.filter(a => !a._hidden);
    const hiddenFiltered  = filtered.filter(a => a._hidden);
    const sortFn = (a, b) => {
      let comparison = 0;
      if (this.sortBy === 'name') comparison = a.name.localeCompare(b.name);
      else if (this.sortBy === 'balance') comparison = parseFloat(a.balance) - parseFloat(b.balance);
      else if (this.sortBy === 'type') comparison = a.type.localeCompare(b.type);
      return this.sortOrder === 'asc' ? comparison : -comparison;
    };
    visibleFiltered.sort(sortFn);
    hiddenFiltered.sort(sortFn);
    filtered = [...visibleFiltered, ...hiddenFiltered];

    const hiddenCount = hiddenAccounts.length;

    return `
        <div class="page-transition pb-24">
          ${TransactionsPage.fabHtml()}
          <!-- Mobile header -->
          <div class="lg:hidden bg-blue-600 -mx-2 sm:-mx-4 md:-mx-6 -mt-2 sm:-mt-4 md:-mt-6 px-4 py-3 mb-5 flex items-center justify-between shadow-md">
            <h1 class="text-white font-bold text-lg">Accounts</h1>
          </div>
          ${this._renderSummary()}

          <div class="flex flex-col gap-4 mb-6">
            <div class="flex items-center justify-between gap-2">
               <div class="flex items-center gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
               ${['custom', 'name', 'balance', 'type'].map(key => {
      const meta = { custom: ['grip-vertical', 'จัดเรียงเอง'], name: ['arrow-down-a-z', 'เรียงตามชื่อบัญชี'], balance: ['banknote', 'เรียงตามยอดเงิน'], type: ['layers', 'เรียงตามประเภท'] }[key];
      const isActive = this.sortBy === key;
      return `
                   <button onclick="AccountsPage.setSort('${key}')" title="${meta[1]}" aria-label="${meta[1]}"
                     class="w-8 h-8 rounded-full flex items-center justify-center transition-all
                     ${isActive ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}">
                     <i data-lucide="${meta[0]}" class="w-4 h-4"></i>
                   </button>
                 `;
    }).join('')}
               <button onclick="AccountsPage.toggleOrder()" title="${this.sortOrder === 'asc' ? 'น้อยไปมาก' : 'มากไปน้อย'}" aria-label="สลับลำดับการเรียง"
                 class="w-8 h-8 rounded-full flex items-center justify-center border-l border-slate-200 text-slate-500 hover:text-blue-500 transition-colors">
                 <i data-lucide="${this.sortOrder === 'asc' ? 'sort-asc' : 'sort-desc'}" class="w-4 h-4"></i>
               </button>
               </div>
               ${hiddenCount > 0 ? `
                 <div class="flex items-center gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
                   <button onclick="if (AccountsPage.showHidden) AccountsPage.toggleHidden()" title="บัญชี Normal" aria-label="แสดงบัญชี Normal"
                     class="w-8 h-8 rounded-full flex items-center justify-center transition-all ${this.showHidden ? 'text-slate-500 hover:bg-slate-100' : 'bg-blue-500 text-white shadow-sm'}">
                     <i data-lucide="eye" class="w-4 h-4"></i>
                   </button>
                   <button onclick="if (!AccountsPage.showHidden) AccountsPage.toggleHidden()" title="บัญชี Hidden (${hiddenCount})" aria-label="แสดงบัญชี Hidden"
                     class="h-8 pl-2 pr-2.5 rounded-full flex items-center gap-1 text-xs font-bold transition-all ${this.showHidden ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}">
                     <i data-lucide="eye-off" class="w-4 h-4"></i>${hiddenCount}
                   </button>
                 </div>
               ` : ''}
            </div>

          </div>

          <div class="flex flex-col gap-8 w-full max-w-3xl mx-auto xl:max-w-none">
            ${this._renderGroups(filtered)}
          </div>
        </div>
      `;
  },

  _renderGroups(filtered) {
    if (filtered.length === 0) return this._renderEmpty();

    const is24M = (name) => /24M$/i.test(name);
    const cashItems  = filtered.filter(a => !is24M(a.name));
    const fixedItems = filtered.filter(a =>  is24M(a.name));

    const subGroups = [];
    if (cashItems.length > 0)  subGroups.push({ label: 'เงินสด',    icon: 'banknote', items: cashItems });
    if (fixedItems.length > 0) subGroups.push({ label: 'ฝากประจำ', icon: 'landmark', items: fixedItems });

    let html = `<div><h2 class="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2"><i data-lucide="wallet" class="w-5 h-5 text-blue-500"></i> หมวด เงินสด+ฝากประจำ</h2>`;

    subGroups.forEach(sg => {
      html += `
        <div class="mb-6">
          <h3 class="text-sm font-semibold text-slate-500 mb-3 border-b border-slate-100 pb-1 flex items-center gap-1.5">
            <i data-lucide="${sg.icon}" class="w-3.5 h-3.5"></i> ${sg.label}
          </h3>
          <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
            ${sg.items.map((a, i) => this._renderAccountCard(a, i)).join('')}
          </div>
        </div>
      `;
    });

    html += `</div>`;
    return html;
  },

  // ===== SUMMARY FILTERS =====

  _renderSummary() {
    const is24M = (name) => /24M$/i.test(name);
    const totals = { all: 0, cash: 0, bank: 0 };

    this.accounts.forEach(a => {
      if (AccountPrefs.get(a.id).excludeSum) return;
      const bal = parseFloat(a.balance);
      if (is24M(a.name)) {
        totals.bank += bal;
      } else {
        totals.cash += bal;
      }
      totals.all += bal;
    });

    const items = [
      { id: 'cash', label: 'เงินสด', amount: totals.cash, color: 'emerald', icon: 'banknote' },
      { id: 'bank', label: 'ฝากประจำ', amount: totals.bank, color: 'orange', icon: 'landmark' },
      { id: 'all', label: 'Total', amount: totals.all, color: 'blue', icon: 'wallet' }
    ];
    const cell = item => {
      const isActive = this.activeFilter === item.id;
      return `
        <button onclick="AccountsPage.setFilter('${item.id}')" title="กรอง: ${item.label}"
          class="flex-1 min-w-0 text-left rounded-lg px-2 sm:px-3 py-2 transition-all border-b-4
                 ${isActive ? `bg-${item.color}-50 border-${item.color}-500` : 'border-transparent hover:bg-slate-50'}">
          <span class="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
            <i data-lucide="${item.icon}" class="w-3.5 h-3.5 text-${item.color}-500 shrink-0"></i>${item.label}
          </span>
          <span class="block text-base sm:text-2xl font-bold font-number text-slate-800 truncate ${item.id === 'all' ? `text-${item.color}-600` : ''}">${Format.money(item.amount)}</span>
        </button>`;
    };
    const op = sign => `<span class="text-lg sm:text-2xl font-bold text-slate-300 shrink-0">${sign}</span>`;

    return `
        <div class="bg-white rounded-xl border-2 border-slate-100 p-2 sm:p-3 mb-8 flex items-center gap-1 sm:gap-3">
          ${cell(items[0])}${op('+')}${cell(items[1])}${op('=')}${cell(items[2])}
        </div>
      `;
  },

  // ===== ACCOUNT CARD =====

  _renderAccountCard(account, index = 0) {
    const balance = parseFloat(account.balance) || 0;
    const hidden = account.use_account === 2;
    const excluded = AccountPrefs.get(account.id).excludeSum;
    const themeColor = hidden ? '#9ca3af' : this._getAutoBankColor(account.name, account.color, account.type);
    const tone = cardTone(themeColor);
    const btn = (fn, icon, label) => `
      <button onclick="event.stopPropagation(); ${fn}" title="${label}" aria-label="${label}"
        class="w-8 h-8 rounded-lg ${tone.btn} flex items-center justify-center transition-colors">
        <i data-lucide="${icon}" class="w-4 h-4"></i>
      </button>`;
    return `
      <div onclick="AccountsPage.openAccountTx('${account.id}')"
        class="rounded-2xl px-4 py-3 ${tone.text} shadow-md cursor-pointer transition-transform hover:scale-[1.01]"
        style="background: linear-gradient(135deg, ${themeColor}, ${themeColor}CC)">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-lg font-medium leading-snug break-words min-w-0 flex items-center gap-2">
            ${BankBrand.badge(account.name, { icon: account.type === 'cash' ? 'banknote' : 'landmark' })}<span class="min-w-0">${SettingsPage.esc(account.name)}</span>
          </h3>
          <p class="text-lg font-bold font-number whitespace-nowrap">${this._money(balance)}</p>
        </div>
        <div class="flex items-center justify-between gap-3 mt-2">
          <label onclick="event.stopPropagation()" class="flex items-center gap-2 cursor-pointer select-none">
            <span class="text-[11px] opacity-70 w-10">${hidden ? 'Hidden' : 'Normal'}</span>
            <input type="checkbox" class="sr-only peer" ${hidden ? 'checked' : ''} onchange="AccountsPage.toggleHiddenStatus('${account.id}', this.checked)">
            <span class="relative w-8 h-[18px] rounded-full ${tone.track} transition-colors
                         after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3.5 after:h-3.5 after:rounded-full after:bg-white after:shadow
                         after:transition-transform peer-checked:after:translate-x-3.5"></span>
          </label>
          ${excluded ? `<span class="text-[11px] px-2 py-0.5 rounded-full ${tone.chip}" title="ไม่นับรวมในยอดรวม">ไม่นับรวม</span>` : ''}
          <div class="flex items-center gap-2">
            ${btn(`AccountsPage.transferFrom('${account.id}')`, 'arrow-right-left', 'Transfer between accounts')}
            ${btn(`AccountsPage.openDetails('${account.id}')`, 'eye', 'Details')}
            ${btn(`AccountsPage.openOptions('${account.id}')`, 'more-vertical', 'Options')}
          </div>
        </div>
      </div>`;
  },

  _money(v) {
    return '฿' + (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  // ===== CARD ACTIONS (same flow as Fast Budget) =====

  _account(id) {
    return (this._all || []).find(a => String(a.id) === String(id));
  },

  _manageRow(id) {
    return DB.getManageAccounts().find(a => String(a.id) === String(id));
  },

  openAccountTx(id) {
    const acc = this._account(id);
    const now = new Date();
    TransactionsPage.resetContextFilters({
      accountId: id, contextLabel: acc?.name || null, period: 'months',
      types: { income: true, expense: true, transfer: true }, tempTypes: true,
      selectedYear: now.getFullYear(), selectedMonth: now.getMonth(), selectedDay: now.getDate()
    });
    navigate('transactions');
  },

  transferFrom(id) {
    TransactionsPage.openTransfer(this._account(id)?.name || '', '');
  },

  async _saveStatus(id, use) {
    const row = this._manageRow(id);
    if (!row) return { error: { message: 'ไม่พบบัญชี' } };
    return DB.saveAccount({ id: row.id, name: row.name, initial_funds: row.initial_funds, notes: row.notes || '', use_account: use });
  },

  async toggleHiddenStatus(id, hidden) {
    const { error } = await this._saveStatus(id, hidden ? 2 : 1);
    if (error) Toast.show(error.message, 'error');
    else Toast.show(hidden ? 'ซ่อนบัญชีแล้ว' : 'แสดงบัญชีแล้ว', 'success');
    await this.refresh();
  },

  openOptions(id) {
    const acc = this._account(id);
    if (!acc) return;
    const item = (icon, color, label, fn) => `
      <button onclick="${fn}" class="w-full flex items-center gap-6 px-8 py-4 hover:bg-slate-50 text-left text-lg text-slate-800">
        <i data-lucide="${icon}" class="w-8 h-8 ${color} shrink-0"></i>${label}</button>`;
    const modal = document.getElementById('account-modal');
    modal.className = 'fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="AccountsPage.closeModal()"></div>
      <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto py-6 animate-fade-in-up">
        <h3 class="text-center text-2xl font-bold text-slate-800 mb-3 px-6">${SettingsPage.esc(acc.name)}</h3>
        ${item('plus', 'text-emerald-700', 'Add income', `AccountsPage.quickAdd('income', '${acc.id}')`)}
        ${item('minus', 'text-rose-700', 'Add expense', `AccountsPage.quickAdd('expense', '${acc.id}')`)}
        ${item('pencil', 'text-blue-500', 'Edit account', `SettingsPage.openAccountForm(${acc.id})`)}
        ${AccountPrefs.get(acc.id).excludeSum
          ? item('sigma', 'text-emerald-700', 'นับรวมยอด', `AccountsPage.setExcluded('${acc.id}', false)`)
          : item('ban', 'text-amber-500', 'ไม่นับรวมยอด', `AccountsPage.setExcluded('${acc.id}', true)`)}
        ${item('archive', 'text-slate-600', 'Archive', `AccountsPage.archive('${acc.id}')`)}
        ${item('trash-2', 'text-red-700', 'Delete account', `AccountsPage.closeModal(); SettingsPage.deleteItem('account', ${acc.id})`)}
      </div>`;
    lucide.createIcons();
  },

  async setExcluded(id, excluded) {
    AccountPrefs.set(id, { excludeSum: excluded });
    Toast.show(excluded ? 'ไม่นับบัญชีนี้ในยอดรวมแล้ว' : 'นับบัญชีนี้ในยอดรวมแล้ว', 'success');
    this.closeModal();
    await this.refresh();
  },

  quickAdd(type, id) {
    this.closeModal();
    TransactionsPage.handleQuickAdd(type, this._account(id)?.name || null);
  },

  async archive(id) {
    const acc = this._account(id);
    if (!acc || !confirm(`Archive "${acc.name}"?\n\nบัญชีจะถูกปิด (เปิดใหม่ได้ที่ Settings > บัญชี)`)) return;
    const { error } = await this._saveStatus(id, 0);
    if (error) return Toast.show(error.message, 'error');
    Toast.show('Archive แล้ว', 'success');
    this.closeModal();
    await this.refresh();
  },

  // ===== DETAILS (balance info + history chart) =====

  openDetails(id, mode = 'weeks') {
    const row = this._manageRow(id);
    if (!row) return;
    const info = DB._query('SELECT COALESCE(creation_date, creation_time_ms) AS creation_date FROM account WHERE _id = ?', [row.id])[0] || {};
    const tx = DB._query('SELECT date, i_e, value FROM income_or_expense WHERE account = ? ORDER BY date ASC', [row.name]);
    const lastUsed = tx.length ? tx[tx.length - 1].date : null;
    const balanceAt = ms => tx.reduce((s, t) => t.date <= ms ? s + (t.i_e === 1 ? t.value : -t.value) : s, row.initial_funds || 0);
    const series = this._balanceSeries(mode, balanceAt);
    const mdy = ms => { const d = new Date(ms); return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`; };
    const line = (icon, label, value, cls = 'text-slate-800') => `
      <div class="flex items-center gap-4 py-1.5"><i data-lucide="${icon}" class="w-7 h-7 text-slate-800 shrink-0"></i>
        <span class="flex-1 text-lg text-slate-800">${label}</span><span class="text-lg ${cls}">${value}</span></div>`;
    const tab = m => `<button onclick="AccountsPage.openDetails('${id}', '${m}')"
        class="px-4 sm:px-5 py-2 rounded-full border border-slate-500 text-sm font-bold tracking-widest uppercase ${m === mode ? 'bg-[#7239c4] text-white' : 'bg-[#d5c2f3] text-slate-800'}">${m}</button>`;
    const changeCls = v => v > 0 ? 'text-[#1a6f2b]' : v < 0 ? 'text-[#c62828]' : 'text-slate-500';
    const rows = [...series].reverse().map(p => `
      <div class="flex items-start justify-between px-4 py-3 border-b border-slate-100">
        <span class="text-lg text-slate-800">${p.label}</span>
        <span class="text-right"><span class="block text-lg text-slate-800">${this._money(p.balance)}</span>
          <span class="block text-sm ${changeCls(p.change)}">${this._money(p.change)}</span></span>
      </div>`).join('');
    const modal = document.getElementById('account-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="AccountsPage.closeModal()"></div>
      <div class="relative w-full max-w-lg max-h-[95vh] overflow-y-auto rounded-3xl shadow-2xl" style="background: linear-gradient(180deg, #7239c4 0px, #b89bea 260px, #f5f2fb 520px)">
        <div class="flex items-center gap-3 px-4 pt-4">
          <button onclick="AccountsPage.closeModal()" class="p-1 text-white hover:bg-white/20 rounded-full" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>
          <h2 class="flex-1 text-center text-white text-2xl font-bold pr-8">${SettingsPage.esc(row.name)} (THB)</h2>
        </div>
        <div class="p-3 space-y-3">
          <div class="bg-white rounded-3xl px-5 py-4">
            ${line('wallet', 'Balance:', this._money(row.value), row.value < 0 ? 'text-[#c62828] font-bold' : 'text-[#1a6f2b] font-bold')}
            ${line('calendar-arrow-down', 'Last used:', lastUsed ? mdy(lastUsed) : '-')}
            ${line('piggy-bank', 'Initial amount:', this._money(row.initial_funds || 0))}
            ${line('calendar', 'Creation date:', info.creation_date ? mdy(info.creation_date) : '-')}
          </div>
          <div class="bg-white rounded-3xl overflow-hidden">
            <div class="flex justify-end gap-2 p-4">${tab('months')}${tab('weeks')}${tab('days')}</div>
            ${this._balanceChart(series)}
          </div>
          <div class="bg-white rounded-3xl overflow-hidden">${rows}</div>
        </div>
      </div>`;
    lucide.createIcons();
  },

  _balanceSeries(mode, balanceAt) {
    const now = new Date();
    const md = d => `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
    const pts = [];
    if (mode === 'months') {
      for (let i = 11; i >= 0; i--) {
        const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
        pts.push({ label: start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), short: md(start), start, end });
      }
    } else if (mode === 'weeks') {
      const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
      for (let i = 19; i >= 0; i--) {
        const start = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() - i * 7);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
        pts.push({ label: `${md(start)} - ${md(end)}`, short: md(start), start, end });
      }
    } else {
      for (let i = 29; i >= 0; i--) {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);
        pts.push({ label: `${md(start)}/${start.getFullYear()}`, short: md(start), start, end });
      }
    }
    return pts.map(p => {
      const balance = balanceAt(p.end.getTime());
      return { ...p, balance, change: balance - balanceAt(p.start.getTime() - 1) };
    });
  },

  _balanceChart(series) {
    const W = 600, H = 260, L = 90, B = 30;
    const vals = series.map(p => p.balance);
    let min = Math.min(...vals, 0), max = Math.max(...vals, 0);
    if (max === min) max = min + 1;
    const x = i => L + (series.length === 1 ? 0 : (i / (series.length - 1)) * (W - L - 10));
    const y = v => 10 + (1 - (v - min) / (max - min)) * (H - B - 10);
    const line = series.map((p, i) => `${x(i)},${y(p.balance)}`).join(' ');
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const v = min + (max - min) * f;
      return `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#334155">${(Math.round(v) || 0).toLocaleString('en-US')}</text>`;
    }).join('');
    const step = Math.max(1, Math.ceil(series.length / 6));
    const xt = series.map((p, i) => i % step ? '' :
      `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : 'middle'}" font-size="12" fill="#334155">${p.short}</text>`).join('');
    return `
      <div class="bg-[#eef6fd] px-2 py-3">
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Balance history">
          <polygon points="${x(0)},${y(min)} ${line} ${x(series.length - 1)},${y(min)}" fill="#d5c2f3" />
          <polyline points="${line}" fill="none" stroke="#1e293b" stroke-width="2" />
          <line x1="${L}" y1="10" x2="${L}" y2="${H - B}" stroke="#1e293b" stroke-width="2" />
          <line x1="${L}" y1="${y(min)}" x2="${W - 10}" y2="${y(min)}" stroke="#1e293b" stroke-width="2" />
          ${ticks}${xt}
        </svg>
      </div>`;
  },

  _getTypeIcon(type) {
    const icons = { cash: 'banknote', bank: 'landmark', savings: 'piggy-bank', general: 'wallet' };
    return icons[type] || 'circle';
  },

  // ===== EMPTY STATE =====

  _renderEmpty() {
    return `
        <div class="col-span-full bg-white rounded-xl shadow-sm p-12 flex flex-col items-center justify-center text-center">
          <i data-lucide="wallet" class="w-8 h-8 text-slate-300 mb-4"></i>
          <h3 class="font-semibold text-slate-600 mb-2">ไม่พบรายการ</h3>
          <p class="text-sm text-slate-400 mb-4">ยังไม่มีบัญชีในกลุ่มที่เลือก</p>
          <button onclick="AccountsPage.setFilter('all')" class="text-blue-500 text-sm font-medium">ดูทั้งหมด</button>
        </div>
      `;
  },

  // ===== MODAL =====

  async openModal(editId = null) {
    if (!this.userId) {
      const session = await Auth.getSession();
      this.userId = session?.user?.id;
    }
    const modal = document.getElementById('account-modal');
    let account = null;
    let investment = null;

    if (editId) {
      account = this.accounts.find(a => a.id === editId);
      investment = account.investments?.[0];
    }

    const isEdit = !!account;
    const title = isEdit ? 'แก้ไขบัญชี' : 'เพิ่มบัญชีใหม่';
    const colors = Theme.palette().chart;
    const p = Theme.palette();

    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="AccountsPage.closeModal()"></div>
        <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-md modal-content overflow-hidden flex flex-col max-h-[90vh]">
          
          <div class="sticky top-0 bg-white p-5 border-b border-slate-100 flex items-center justify-between z-10">
            <h2 class="text-lg font-bold text-slate-800">${title}</h2>
            <button onclick="AccountsPage.closeModal()" class="p-2 hover:bg-slate-50 rounded-lg text-slate-400">
               <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>
  
          <div class="p-5 space-y-5 overflow-y-auto no-scrollbar">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">ชื่อบัญชี</label>
              <input type="text" id="acc-name" value="${account?.name || ''}"
                placeholder="เช่น เงินสดออมทรัพย์, บัญชีเงินเดือน"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">ประเภท</label>
              <select id="acc-type"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none">
                <option value="cash"        ${account?.type === 'cash' ? 'selected' : ''}>💵 เงินสด</option>
                <option value="bank"        ${account?.type === 'bank' ? 'selected' : ''}>🏦 ธนาคาร (ฝากประจำ)</option>
                <option value="savings"     ${account?.type === 'savings' ? 'selected' : ''}>🐷 ออมทรัพย์</option>
                <option value="general"     ${account?.type === 'general' ? 'selected' : ''}>📂 ทั่วไป</option>
              </select>
            </div>
            <div id="balance-group">
              <label class="block text-sm font-medium text-slate-700 mb-1">${isEdit ? 'ยอดคงเหลือ' : 'ยอดเริ่มต้น'}</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">฿</span>
                <input type="number" id="acc-balance" step="0.01" value="${account?.balance ?? 0}" class="w-full pl-8 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm font-number focus:ring-2 focus:ring-blue-500">
              </div>
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">สีประจำบัญชี</label>
              <div class="flex gap-2 flex-wrap">
                ${colors.map(c => `
                  <button type="button" onclick="AccountsPage.selectColor('${c}')"
                    data-color="${c}" class="acc-color-btn w-8 h-8 rounded-full border-2 transition-transform hover:scale-110
                           ${(account?.color || p.primary) === c ? 'border-slate-800 scale-110' : 'border-transparent'}"
                    style="background-color: ${c}"></button>
                `).join('')}
              </div>
              <input type="hidden" id="acc-color" value="${account?.color || p.primary}">
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">หมายเหตุ (ไม่บังคับ)</label>
              <input type="text" id="acc-notes" value="${(account?.notes || '').replace(/'/g, '&#39;')}"
                placeholder="เช่น เลขบัญชี, อัตราดอกเบี้ย"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
            </div>
          </div>
          <div class="sticky bottom-0 bg-white flex gap-3 p-5 border-t border-slate-100">
            <button onclick="AccountsPage.closeModal()" class="flex-1 py-2.5 border rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50">ยกเลิก</button>
            <button onclick="AccountsPage.save('${editId || ''}')" class="flex-1 py-2.5 bg-blue-500 hover:bg-blue-600 rounded-lg text-sm font-medium text-white shadow-sm">บันทึก</button>
          </div>
        </div>
      `;
    lucide.createIcons();
  },

  selectColor(color) {
    document.getElementById('acc-color').value = color;
    document.querySelectorAll('.acc-color-btn').forEach(btn => {
      const isSelected = btn.dataset.color === color;
      btn.classList.toggle('border-slate-800', isSelected);
      btn.classList.toggle('scale-110', isSelected);
    });
  },

  closeModal() {
    const modal = document.getElementById('account-modal');
    modal.className = 'hidden fixed inset-0 z-50';
    modal.innerHTML = '';
  },

  async save(editId) {
    const name = document.getElementById('acc-name').value.trim();
    const type = document.getElementById('acc-type').value;
    const color = document.getElementById('acc-color').value;
    const notes = document.getElementById('acc-notes')?.value.trim() || '';
    let balance = parseFloat(document.getElementById('acc-balance')?.value) || 0;
    if (!name) return Toast.show('กรุณาใส่ชื่อบัญชี', 'error');
    const accountData = { user_id: this.userId, name, type, balance, color, currency: 'THB', notes };
    if (editId) delete accountData.user_id;
    const result = editId ? await DB.updateAccount(editId, accountData) : await DB.createAccount(accountData);
    if (result.error) return Toast.show('ล้มเหลว', 'error');
    Toast.show('สำเร็จ', 'success');
    this.closeModal();
    await this.refresh();
  },

  async confirmDelete(id, name) {
    const modal = document.getElementById('account-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="AccountsPage.closeModal()"></div>
        <div class="relative bg-white rounded-xl p-6 text-center max-w-sm w-full mx-auto">
          <h3 class="text-lg font-bold text-slate-800 mb-4">ลบบัญชี "${name}"?</h3>
          <div class="flex gap-3">
             <button onclick="AccountsPage.closeModal()" class="flex-1 py-2 border rounded-lg">ยกเลิก</button>
             <button onclick="AccountsPage.deleteAccount('${id}')" class="flex-1 py-2 bg-red-500 text-white rounded-lg">ลบ</button>
          </div>
        </div>
      `;
  },

  async deleteAccount(id) { await DB.deleteAccount(id); this.closeModal(); await this.refresh(); },

  setSort(val) { if (this.sortBy === val) return this.toggleOrder(); this.sortBy = val; this.refresh(); },
  toggleOrder() { this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc'; this.refresh(); },
  toggleHidden() { this.showHidden = !this.showHidden; this.refresh(); },
  setFilter(val) { this.activeFilter = val; this.refresh(); },

  async viewTransactions(accountId) {
    if (typeof TransactionsPage !== 'undefined') {
      const account = this.accounts.find(a => String(a.id) === String(accountId));
      TransactionsPage.resetContextFilters({
        accountId,
        showSearch: true,
        contextLabel: account?.name || null, types: { income: true, expense: true, transfer: true }, tempTypes: true,
      });
    }
    navigate('transactions');
  },

  _getAutoBankColor(accountName, userColor, type) {
    if (typeof getBrandColor === 'function') {
      return getBrandColor(accountName, userColor, type, '#64748b');
    }
    return userColor || (type === 'cash' ? '#6366f1' : '#64748b');
  },

  async refresh() {
    const container = document.getElementById('page-content');
    container.innerHTML = await this.render(this.userId);
    lucide.createIcons();
  }
};
