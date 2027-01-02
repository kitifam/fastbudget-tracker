// ===================================================
// Investments Component — จัดการการลงทุน
// ===================================================

const InvestmentsPage = {
  accounts: [],
  userId: null,
  sortBy: 'custom',
  sortOrder: 'asc',
  activeFilter: 'all', // 'all', 'mutual_fund', 'stock', 'gold'
  showHidden: false,
  navData: {},
  navFetchState: { loading: false, results: [], failed: [] },

  // ===== NAV FETCHING =====

  // /api/nav only exists on Vercel; when testing on localhost use the deployed one
  _navApi() {
    return ['127.0.0.1', 'localhost'].includes(location.hostname) ? 'https://fastbudget-tracker.vercel.app' : '';
  },

  async fetchNAV() {
    if (!window.FUND_ACCOUNTS) return;
    const fundAccounts = window.FUND_ACCOUNTS.filter(f => f.source !== 'yahoo' && f.source !== 'manual');
    const stockAccounts = window.FUND_ACCOUNTS.filter(f => f.source === 'yahoo');

    const [mutualResult, stockResult] = await Promise.allSettled([
      this._fetchMutualFundNAV(fundAccounts),
      this._fetchStockNAV(stockAccounts),
    ]);

    if (mutualResult.status === 'fulfilled') Object.assign(this.navData, mutualResult.value);
    if (stockResult.status === 'fulfilled') Object.assign(this.navData, stockResult.value);
  },

  async _fetchMutualFundNAV(fundAccounts) {
    if (!fundAccounts.length) return {};
    const keys = fundAccounts.map(f => encodeURIComponent(f.navKey)).join(',');
    try {
      const res = await fetch(`${this._navApi()}/api/nav?funds=${keys}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      return {};
    }
  },

  async _fetchStockNAV(stockAccounts) {
    if (!stockAccounts.length) return {};
    const result = {};
    const tickers = stockAccounts.map(s => encodeURIComponent(s.ticker)).join(',');
    try {
      const res = await fetch(`${this._navApi()}/api/nav?tickers=${tickers}`);
      const json = await res.json();
      for (const s of stockAccounts) {
        const entry = json[s.ticker];
        if (entry?.nav != null) result[s.navKey ?? s.ticker] = { nav: entry.nav, date: null };
      }
    } catch {}
    return result;
  },

  _setNavAreaLoading() {
    const updateArea = document.getElementById('nav-update-area');
    if (!updateArea) return;
    updateArea.innerHTML = `
      <button disabled class="inline-flex items-center gap-2 bg-slate-100 text-slate-400 px-4 py-2.5 rounded-lg font-medium text-sm cursor-not-allowed">
        <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
        <span id="nav-status-text">กำลังเริ่ม...</span>
      </button>`;
    if (window.lucide) lucide.createIcons();
  },

  async _doFetchPrices(fundAccounts, stockAccounts, setMsg) {
    const results = [];
    const failedEntries = [];

    if (fundAccounts.length) {
      setMsg(`กำลังดึงกองทุนรวม ${fundAccounts.length} รายการ...`);
      const navResult = await this._fetchMutualFundNAV(fundAccounts);
      for (const [k, v] of Object.entries(navResult)) {
        if (v?.nav != null) this.navData[k] = v;
      }
      for (const f of fundAccounts) {
        const entry = navResult[f.navKey];
        const ok = !!(entry?.nav);
        if (!ok) failedEntries.push(f);
        results.push({
          label: `${f.navKey}${ok ? ' ' + Number(entry.nav).toFixed(entry.nav > 100 ? 2 : 4) : ''}`,
          ok,
        });
      }
    }

    if (stockAccounts.length) {
      setMsg(`กำลังดึงราคาหุ้น ${stockAccounts.length} รายการ...`);
      const tickers = stockAccounts.map(s => encodeURIComponent(s.ticker)).join(',');
      let tickerResult = {};
      try {
        const res = await fetch(`${this._navApi()}/api/nav?tickers=${tickers}`);
        tickerResult = await res.json();
      } catch {}
      for (const s of stockAccounts) {
        const label = s.name.replace(/^ST /, '');
        const key = s.navKey ?? s.ticker;
        const entry = tickerResult[s.ticker];
        if (entry?.nav != null) {
          this.navData[key] = { nav: entry.nav, date: null };
          results.push({ label: `${label} ${entry.nav.toFixed(2)}`, ok: true });
        } else {
          failedEntries.push(s);
          results.push({ label, ok: false });
        }
      }
    }

    return { results, failedEntries };
  },

  _loadNavFromCache() {
    try {
      const cached = JSON.parse(localStorage.getItem('inv_nav_cache') || '{}');
      for (const [key, val] of Object.entries(cached)) {
        if (!this.navData[key] && val?.nav) this.navData[key] = val;
      }
    } catch {}
  },

  _saveNavToCache() {
    try {
      localStorage.setItem('inv_nav_cache', JSON.stringify(this.navData));
    } catch {}
  },

  _calcLots(lots) {
    const buys = lots.filter(t => t.units > 0).map(t => ({ ...t, remaining: t.units }));
    const sells = lots.filter(t => t.units < 0);

    for (const sell of sells) {
      let toSell = Math.abs(sell.units);
      for (const buy of buys) {
        if (buy.remaining <= 0 || toSell <= 0) continue;
        const consumed = Math.min(buy.remaining, toSell);
        buy.remaining -= consumed;
        toSell -= consumed;
      }
    }

    const openBuys = buys.filter(b => b.remaining > 0);
    const netUnits = openBuys.reduce((s, b) => s + b.remaining, 0);
    const investedAmount = openBuys.reduce((s, b) => s + (b.remaining / b.units) * b.cost, 0);
    return { buys, sells, netUnits, investedAmount };
  },

  // ===== RENDER หน้าหลัก =====

  async render(userId) {
    this.userId = userId;
    let rawAccounts = await DB.getAccounts(userId);

    if (window.AccountPrefs) {
      rawAccounts = rawAccounts.filter(a => !window.AccountPrefs.get(a.id).hidden);
    }

    // 1. เอาเฉพาะการลงทุน
    const investAccounts = rawAccounts.filter(a => ['investment', 'mutual_fund', 'stock', 'gold'].includes(a.type));
    // Normal (use_account=1) or Hidden (use_account=2); the summary totals follow what is shown
    const hiddenAccounts = investAccounts.filter(a => a.use_account !== 1);
    if (!hiddenAccounts.length) this.showHidden = false;
    this.accounts = this.showHidden ? hiddenAccounts : investAccounts.filter(a => a.use_account === 1);
    const hiddenCount = hiddenAccounts.length;

    this._loadNavFromCache();
    // 2. populate investments[0] จาก navData ที่ cache ไว้ (user กด "อัปเดตราคา" เพื่อ fetch ใหม่)
    if (window.FUND_ACCOUNTS) {
      for (const account of this.accounts) {
        const fundCfg = window.FUND_ACCOUNTS.find(f => f.name === account.name);
        if (!fundCfg) continue;

        const lots = DB.getInvestmentLots(account.name);
        if (!lots.length) continue;
        account._hasLots = true;

        const navKey = fundCfg.navKey ?? fundCfg.ticker;
        const navEntry = this.navData[navKey];
        if (!navEntry?.nav) continue;

        const { netUnits, investedAmount: calcInvested } = this._calcLots(lots);
        if (netUnits <= 0) continue;
        const netBal = DB.getAccountNetBalance(account.name);
        const investedAmount = lots.some(l => l._isCheckpoint)
          ? netBal
          : Math.max(calcInvested, netBal);

        account.investments = [{
          current_value: netUnits * navEntry.nav,
          invested_amount: investedAmount,
          units: netUnits,
          nav: navEntry.nav,
          nav_date: navEntry.date,
        }];
      }
    }

    // 3. fallback: คำนวณ balance จาก transactions
    // ให้ getAccountNetBalance มีสิทธิ์ก่อนเสมอ เพราะ account.value ใน DB อาจ stale
    // fallback ไปที่ account.balance เฉพาะเมื่อยังไม่มี transactions เลย
    for (const account of this.accounts) {
      if (account.investments?.length) continue;
      const netBal = DB.getAccountNetBalance(account.name);
      if (netBal > 0) {
        account._investedAmt = netBal;
        account._currentVal = netBal;
      } else {
        const bal = Math.max(0, parseFloat(account.balance) || 0);
        account._investedAmt = bal;
        account._currentVal = bal;
      }
    }

    // 3.5 ตรวจหาบัญชีหุ้นกู้ (เฉพาะ mutual_fund/investment เท่านั้น — ไม่รวม stock/gold)
    for (const account of this.accounts) {
      if (account._hasLots) continue;
      if (account.type === 'stock' || account.type === 'gold') continue;
      if (window.FUND_ACCOUNTS?.find(f => f.name === account.name)) continue;
      const bonds = DB.getAccountBondHoldings(account.name);
      if (!bonds.length) continue;
      account._hasBonds = true;
      account._bondData = bonds;
      // ใช้ยอดรวม active bonds เป็น investedAmt แทน getAccountNetBalance
      // เพราะ bond maturity บันทึกเป็น transfer (i_e=2) ทำให้ getAccountNetBalance นับสูงเกิน
      const activeTotal = bonds.filter(b => !b.matured).reduce((s, b) => s + b.totalValue, 0);
      account._investedAmt = activeTotal;
      account._currentVal  = activeTotal;
    }

    // 4. กรองตามแถบสรุปยอด
    let filtered = [...this.accounts];
    if (this.activeFilter !== 'all') {
      // if filter is mutual_fund, stock, or gold
      if (this.activeFilter === 'mutual_fund') {
        filtered = filtered.filter(a => ['mutual_fund', 'investment'].includes(a.type));
      } else {
        filtered = filtered.filter(a => a.type === this.activeFilter);
      }
    }

    // 3. ระบบเรียงลำดับ
    const _hasNavCfg = (a) => !!(window.FUND_ACCOUNTS?.find(f => f.name === a.name));
    filtered.sort((a, b) => {
      // บัญชีที่ไม่มี nav config อยู่ท้ายกลุ่มเสมอ
      const navDiff = _hasNavCfg(b) - _hasNavCfg(a);
      if (navDiff !== 0) return navDiff;

      let comparison = 0;
      if (this.sortBy === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (this.sortBy === 'balance') {
        comparison = parseFloat(a.balance) - parseFloat(b.balance);
      } else if (this.sortBy === 'type') {
        comparison = a.type.localeCompare(b.type);
      } else if (this.sortBy === 'custom' && window.AccountPrefs) {
        comparison = window.AccountPrefs.get(a.id).order - window.AccountPrefs.get(b.id).order;
        if (comparison === 0) comparison = a.name.localeCompare(b.name);
      }
      return this.sortOrder === 'asc' ? comparison : -comparison;
    });

    return `
        <div class="page-transition pb-24">
          ${TransactionsPage.fabHtml()}
          <!-- Summary Cards (Acting as Filters) -->
          ${this._renderSummary()}

          <!-- Header Toolbar -->
          <div class="flex flex-col gap-4 mb-6">
            <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
               ${['custom', 'name', 'balance', 'type'].map(key => {
      const meta = { custom: ['grip-vertical', 'จัดเรียงเอง'], name: ['arrow-down-a-z', 'เรียงตามชื่อบัญชี'], balance: ['banknote', 'เรียงตามมูลค่ารวม'], type: ['layers', 'เรียงตามประเภท'] }[key];
      const isActive = this.sortBy === key;
      return `
                   <button onclick="InvestmentsPage.setSort('${key}')" title="${meta[1]}" aria-label="${meta[1]}"
                     class="w-8 h-8 rounded-full flex items-center justify-center transition-all
                     ${isActive ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}">
                     <i data-lucide="${meta[0]}" class="w-4 h-4"></i>
                   </button>
                 `;
    }).join('')}
               <button onclick="InvestmentsPage.toggleOrder()" title="${this.sortOrder === 'asc' ? 'น้อยไปมาก' : 'มากไปน้อย'}" aria-label="สลับลำดับการเรียง"
                 class="w-8 h-8 rounded-full flex items-center justify-center border-l border-slate-200 text-slate-500 hover:text-blue-500 transition-colors">
                 <i data-lucide="${this.sortOrder === 'asc' ? 'sort-asc' : 'sort-desc'}" class="w-4 h-4"></i>
               </button>
            </div>
               ${hiddenCount > 0 ? `
                 <div class="flex items-center gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
                   <button onclick="if (InvestmentsPage.showHidden) InvestmentsPage.toggleHidden()" title="บัญชี Normal" aria-label="แสดงบัญชี Normal"
                     class="w-8 h-8 rounded-full flex items-center justify-center transition-all ${this.showHidden ? 'text-slate-500 hover:bg-slate-100' : 'bg-blue-500 text-white shadow-sm'}">
                     <i data-lucide="eye" class="w-4 h-4"></i>
                   </button>
                   <button onclick="if (!InvestmentsPage.showHidden) InvestmentsPage.toggleHidden()" title="บัญชี Hidden (${hiddenCount})" aria-label="แสดงบัญชี Hidden"
                     class="h-8 pl-2 pr-2.5 rounded-full flex items-center gap-1 text-xs font-bold transition-all ${this.showHidden ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}">
                     <i data-lucide="eye-off" class="w-4 h-4"></i>${hiddenCount}
                   </button>
                 </div>
               ` : ''}
            </div>

            <div class="flex items-center justify-between">
              <div></div>
              ${this._renderNavUpdateBtn()}
            </div>
          </div>
  
          <!-- Accounts Groups -->
          <div class="flex flex-col gap-8 w-full max-w-3xl mx-auto xl:max-w-none">
            ${this._renderGroups(filtered)}
          </div>
        </div>
  
        </div>
      `;
  },

  _renderGroups(filtered) {
    if (filtered.length === 0) return this._renderEmpty();

    const subGroups = {};
    filtered.forEach(item => {
      if (!subGroups[item.type]) subGroups[item.type] = [];
      subGroups[item.type].push(item);
    });

    let html = `<div><h2 class="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2"><i data-lucide="trending-up" class="w-5 h-5 text-blue-500"></i> หมวดการลงทุน</h2>`;

    const typeOrder = ['mutual_fund', 'stock', 'gold', 'investment'];
    const sortedTypes = Object.keys(subGroups).sort((a, b) => typeOrder.indexOf(a) - typeOrder.indexOf(b));

    sortedTypes.forEach(t => {
      const typeLabels = { investment: 'การลงทุนอื่นๆ', mutual_fund: 'พอร์ตกองทุนรวม', stock: 'พอร์ตหุ้น', gold: 'พอร์ตทองคำ' };
      html += `
              <div class="mb-6">
                <h3 class="text-sm font-semibold text-slate-500 mb-3 border-b border-slate-100 pb-1">${typeLabels[t] || t}</h3>
                <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  ${subGroups[t].map((a, i) => this._renderAccountCard(a, i)).join('')}
                </div>
              </div>
            `;
    });

    html += `</div>`;
    return html;
  },

  // ===== SUMMARY FILTERS =====

  _renderSummary() {
    const cur = { all: 0, mutual_fund: 0, stock: 0, gold: 0 };
    const inv = { all: 0, mutual_fund: 0, stock: 0, gold: 0 };

    this.accounts.forEach(a => {
      if (AccountPrefs.get(a.id).excludeSum) return;
      const invested = a.investments?.[0]
        ? parseFloat(a.investments[0].invested_amount)
        : (a._investedAmt ?? 0);
      const current = a.investments?.[0]
        ? parseFloat(a.investments[0].current_value)
        : (a._currentVal ?? 0);

      cur.all += current; inv.all += invested;
      if (['mutual_fund', 'investment'].includes(a.type)) { cur.mutual_fund += current; inv.mutual_fund += invested; }
      if (a.type === 'stock') { cur.stock += current; inv.stock += invested; }
      if (a.type === 'gold') { cur.gold += current; inv.gold += invested; }
    });

    const items = [
      { id: 'stock',       label: 'หุ้น',      color: 'orange',  icon: 'line-chart' },
      { id: 'mutual_fund', label: 'กองทุนรวม', color: 'emerald', icon: 'pie-chart' },
      { id: 'gold',        label: 'ทองคำ',     color: 'amber',   icon: 'coins' },
      { id: 'all',         label: 'Total',     color: 'blue',    icon: 'wallet' },
    ];
    const cell = item => {
      const currentVal = cur[item.id];
      const investedVal = inv[item.id];
      const profit = currentVal - investedVal;
      const profitPct = investedVal > 0 ? (profit / investedVal) * 100 : 0;
      const isActive = this.activeFilter === item.id;
      const sign = profit >= 0 ? '▲' : '▼';
      return `
        <button onclick="InvestmentsPage.setFilter('${item.id}')" title="${item.label} — ลงทุน ${Format.money(investedVal)}"
          class="flex-1 min-w-0 text-left rounded-lg px-1.5 sm:px-3 py-2 transition-all border-b-4
                 ${isActive ? `bg-${item.color}-50 border-${item.color}-500` : 'border-transparent hover:bg-slate-50'}">
          <span class="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider truncate">
            <i data-lucide="${item.icon}" class="w-3.5 h-3.5 text-${item.color}-500 shrink-0"></i>${item.label}
          </span>
          <span class="block text-sm sm:text-2xl font-bold font-number truncate ${item.id === 'all' ? `text-${item.color}-600` : 'text-slate-800'}">${Format.money(currentVal)}</span>
          ${investedVal > 0 ? `<span class="block text-[10px] font-bold truncate ${profit >= 0 ? 'text-emerald-700' : 'text-red-700'}">${sign} ${Format.money(Math.abs(profit))} (${profitPct.toFixed(2)}%)</span>` : ''}
        </button>`;
    };
    const op = sign => `<span class="text-base sm:text-2xl font-bold text-slate-300 shrink-0">${sign}</span>`;

    return `
        <div class="bg-white rounded-xl border-2 border-slate-100 p-1.5 sm:p-3 mb-8 flex items-center gap-0.5 sm:gap-3">
          ${cell(items[0])}${op('+')}${cell(items[1])}${op('+')}${cell(items[2])}${op('=')}${cell(items[3])}
        </div>
      `;
  },

  // ===== ACCOUNT CARD =====

  _renderAccountCard(account, index = 0) {
    const inv = account.investments?.[0];
    const fundCfg = window.FUND_ACCOUNTS?.find(f => f.name === account.name);
    const themeColor = account.use_account === 2 ? '#9ca3af' : (fundCfg?.color ?? this._getAutoBankColor(account.name, account.color, account.type));
    const tone = cardTone(themeColor);
    const hasFundData = account._hasLots || !!inv?.units;
    const editNavKey = fundCfg?.navKey ?? fundCfg?.ticker;
    const currentNav = editNavKey ? this.navData[editNavKey] : null;

    const invested = inv ? parseFloat(inv.invested_amount) : (account._investedAmt ?? 0);
    const current  = inv ? parseFloat(inv.current_value)   : (account._currentVal  ?? 0);
    const profit    = current - invested;
    const profitPct = invested > 0 ? (profit / invested) * 100 : 0;
    const hasChange = invested > 0 && Math.abs(profit) > 0.01;
    const unitLabel = account.type === 'stock' ? 'หุ้น' : 'หน่วย';
    const unitsText = inv?.units != null
      ? inv.units.toLocaleString('th-TH', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : null;
    const icon = (name, cls = 'w-3 h-3') => `<i data-lucide="${name}" class="${cls} shrink-0"></i>`;
    const profitHtml = hasChange
      ? `<span class="font-bold ${profit >= 0 ? tone.up : tone.down}">${profit >= 0 ? '▲' : '▼'} ${Format.money(Math.abs(profit))} (${profitPct.toFixed(2)}%)</span>`
      : currentNav?.nav
        ? `<span class="opacity-60 inline-flex items-center gap-1" title="ไม่มีการเปลี่ยนแปลง">${icon('minus')}0.00%</span>`
        : `<span class="opacity-60 inline-flex items-center gap-1" title="ยังไม่อัปเดตราคา">${icon('alert-circle')}ยังไม่อัปเดต</span>`;
    const navDate = currentNav?.date
      ? `<span class="opacity-60 inline-flex items-center gap-1" title="NAV ${currentNav.date}">${icon('calendar')}${currentNav.date.slice(5)}</span>` : '';
    const clickFn = hasFundData ? `openLotModal(${account.id})` : account._hasBonds ? `openBondModal(${account.id})` : `viewTransactions('${account.id}')`;
    const btn = (fn, icon, label) => `
      <button onclick="event.stopPropagation(); InvestmentsPage.${fn}" title="${label}" aria-label="${label}"
        class="w-8 h-8 rounded-lg ${tone.btn} flex items-center justify-center transition-colors">
        <i data-lucide="${icon}" class="w-4 h-4"></i>
      </button>`;

    return `
      <div onclick="InvestmentsPage.${clickFn}"
        class="rounded-2xl px-4 py-3 ${tone.text} shadow-md cursor-pointer transition-transform hover:scale-[1.01]"
        style="background: linear-gradient(135deg, ${themeColor}, ${themeColor}CC)">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-lg font-medium leading-snug break-words min-w-0 flex items-center gap-2">
            ${BankBrand.badge(account.name, { fundCode: fundCfg?.navKey, icon: this._getTypeIcon(account.type) })}<span class="min-w-0">${account.name}</span>
          </h3>
          <p class="text-lg font-bold font-number whitespace-nowrap">${Format.money(current)}</p>
        </div>
        <div class="flex items-center justify-end gap-2 text-xs leading-relaxed mt-0.5">
          ${profitHtml}${navDate}
        </div>
        <div class="flex items-center justify-between gap-3 mt-2">
          <label onclick="event.stopPropagation()" class="flex items-center gap-2 cursor-pointer select-none shrink-0">
            <span class="text-[11px] opacity-70 w-10">${account.use_account === 2 ? 'Hidden' : 'Normal'}</span>
            <input type="checkbox" class="sr-only peer" ${account.use_account === 2 ? 'checked' : ''} onchange="InvestmentsPage.toggleHiddenStatus('${account.id}', this.checked)">
            <span class="relative w-8 h-[18px] rounded-full ${tone.track} transition-colors
                         after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3.5 after:h-3.5 after:rounded-full after:bg-white after:shadow
                         after:transition-transform peer-checked:after:translate-x-3.5"></span>
          </label>
          <div class="flex-1 min-w-0 flex flex-col items-center text-xs leading-snug opacity-85">
            <span class="inline-flex items-center gap-1 whitespace-nowrap" title="ลงทุน ${Format.money(invested)}">${icon('wallet')}${Format.money(invested)}</span>
            ${unitsText ? `<span class="inline-flex items-center gap-1 whitespace-nowrap" title="${unitsText} ${unitLabel}">${icon('layers')}${unitsText}</span>` : ''}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            ${editNavKey ? btn(`openManualPriceEdit(${account.id})`, 'pencil-line', 'แก้ไขราคา / NAV') : ''}
            ${btn(`viewTransactions('${account.id}')`, 'list', 'ดู transactions')}
          </div>
        </div>
      </div>
    `;
  },

  _getTypeIcon(type) {
    const icons = { investment: 'trending-up', mutual_fund: 'pie-chart', stock: 'line-chart', gold: 'coins' };
    return icons[type] || 'circle';
  },

  // ===== LOT DETAIL MODAL =====

  async openLotModal(accountId) {
    const account = this.accounts.find(a => a.id === accountId);
    if (!account) return;
    const accountName = account.name;
    const fundCfg = window.FUND_ACCOUNTS?.find(f => f.name === accountName);

    const inv = account.investments?.[0];
    const lots = DB.getInvestmentLots(accountName);
    const hasCheckpoint = lots.some(l => l._isCheckpoint);
    const { buys, sells, netUnits, investedAmount: calcInvested } = this._calcLots(lots);
    const netBal = DB.getAccountNetBalance(accountName);
    const investedAmount = hasCheckpoint ? netBal : Math.max(calcInvested, netBal);

    const currentValue = inv?.current_value ?? 0;
    const totalProfit = currentValue - investedAmount;
    const profitPct = investedAmount > 0 ? (totalProfit / investedAmount) * 100 : 0;
    const profitColor = totalProfit >= 0 ? 'text-emerald-700' : 'text-red-700';

    const lotRows = buys.map(buy => {
      const isClosed = buy.remaining <= 0;
      const isPartial = buy.remaining > 0 && buy.remaining < buy.units;
      const statusBadge = isClosed
        ? `<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 font-medium">ปิดแล้ว</span>`
        : `<span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">ถืออยู่</span>`;
      const costPerUnit = buy.units > 0 ? buy.cost / buy.units : 0;
      const remainingCost = buy.units > 0 ? (buy.remaining / buy.units) * buy.cost : 0;
      const unitsDisplay = isPartial
        ? `${buy.remaining.toLocaleString('th-TH', { minimumFractionDigits: 4 })} <span class="text-slate-300 text-[9px]">(${buy.units.toLocaleString('th-TH', { minimumFractionDigits: 4 })})</span>`
        : buy.units.toLocaleString('th-TH', { minimumFractionDigits: 4 });
      return `
        <tr class="${isClosed ? 'opacity-50' : ''}">
          <td class="py-2 text-xs text-slate-500">${buy.date || '-'}</td>
          <td class="py-2 text-xs font-number text-right">${unitsDisplay}</td>
          <td class="py-2 text-xs font-number text-right">${Format.money(isClosed ? 0 : remainingCost)}</td>
          <td class="py-2 text-xs font-number text-right text-slate-400">${costPerUnit.toFixed(4)}</td>
          <td class="py-2 text-right">${statusBadge}</td>
        </tr>`;
    }).join('');

    const modal = document.getElementById('investment-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="InvestmentsPage.closeModal()"></div>
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        <div class="sticky top-0 bg-white px-5 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between z-10">
          <div>
            <h2 class="text-base font-bold text-slate-800">${accountName}</h2>
            <p class="text-xs text-slate-400 mt-0.5">${netUnits.toLocaleString('th-TH', { minimumFractionDigits: 4 })} หน่วย · NAV ${inv?.nav?.toFixed(4) ?? '-'}</p>
          </div>
          <button onclick="InvestmentsPage.closeModal()" class="p-2 hover:bg-slate-50 rounded-lg text-slate-400">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="px-5 py-4 border-b border-slate-100 grid grid-cols-3 gap-3">
          <div>
            <p class="text-[10px] text-slate-400 uppercase tracking-wide">ต้นทุนคงเหลือ</p>
            <p class="text-sm font-bold font-number text-slate-700">${Format.money(investedAmount)}</p>
          </div>
          <div>
            <p class="text-[10px] text-slate-400 uppercase tracking-wide">มูลค่าปัจจุบัน</p>
            <p class="text-sm font-bold font-number text-slate-700">${Format.money(currentValue)}</p>
          </div>
          <div>
            <p class="text-[10px] text-slate-400 uppercase tracking-wide">กำไร/ขาดทุน</p>
            <p class="text-sm font-bold font-number ${profitColor}">${totalProfit >= 0 ? '+' : ''}${Format.money(totalProfit)} (${profitPct.toFixed(2)}%)</p>
          </div>
        </div>

        <div class="overflow-y-auto flex-1 px-5 py-3">
          <table class="w-full">
            <thead>
              <tr class="text-[10px] text-slate-400 uppercase border-b border-slate-100">
                <th class="pb-2 text-left font-medium">วันที่</th>
                <th class="pb-2 text-right font-medium">หน่วยคงเหลือ</th>
                <th class="pb-2 text-right font-medium">ต้นทุนคงเหลือ</th>
                <th class="pb-2 text-right font-medium">ต่อหน่วย</th>
                <th class="pb-2 text-right font-medium">สถานะ</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-50">
              ${lotRows || '<tr><td colspan="5" class="py-4 text-center text-sm text-slate-400">ไม่พบข้อมูล lot (ต้องมี --units ใน notes)</td></tr>'}
            </tbody>
          </table>

          ${sells.length ? `
          <div class="mt-4">
            <p class="text-[10px] font-semibold text-slate-400 uppercase mb-2">รายการขาย/ไถ่ถอน</p>
            <table class="w-full">
              <tbody class="divide-y divide-slate-50">
                ${sells.map(s => `
                  <tr>
                    <td class="py-2 text-xs text-slate-500">${s.date || '-'}</td>
                    <td class="py-2 text-xs font-number text-right text-red-400">${s.units.toLocaleString('th-TH', { minimumFractionDigits: 4 })}</td>
                    <td class="py-2 text-xs font-number text-right">${Format.money(s.cost)}</td>
                    <td class="py-2"></td>
                    <td class="py-2 text-right"><span class="text-[9px] px-1.5 py-0.5 rounded bg-red-50 text-red-400 font-medium">ขายแล้ว</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : ''}
        </div>

        <div class="sticky bottom-0 bg-white px-5 py-4 border-t border-slate-100 flex gap-3">
          ${fundCfg ? `<button onclick="InvestmentsPage.openManualPriceEdit(${accountId})"
            class="flex-1 py-2.5 border border-blue-200 text-blue-600 rounded-lg text-sm font-medium hover:bg-blue-50">แก้ไขราคา</button>` : ''}
          <button onclick="InvestmentsPage.closeModal()" class="${fundCfg ? 'flex-1' : 'w-full'} py-2.5 border rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50">ปิด</button>
        </div>
      </div>
    `;
    lucide.createIcons();
  },

  // ===== BOND MODAL =====

  openBondModal(accountId) {
    const account = this.accounts.find(a => a.id === accountId);
    if (!account) return;
    const bonds = account._bondData || [];
    const activeBonds = bonds.filter(b => !b.matured);
    const totalActive = activeBonds.reduce((s, b) => s + b.totalValue, 0);

    const bondRow = (bond) => `
      <tr class="${bond.matured ? 'opacity-50' : ''}">
        <td class="py-2.5 text-xs font-medium text-slate-700">${bond.name}</td>
        <td class="py-2.5 text-xs font-number text-right">${Format.money(bond.totalValue)}</td>
        <td class="py-2.5 text-xs text-slate-400 text-center">${bond.firstBuyDate || '-'}</td>
        <td class="py-2.5 text-right">
          ${bond.matured
            ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 font-medium">ครบกำหนดแล้ว</span>'
            : '<span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">ถืออยู่</span>'}
        </td>
      </tr>`;

    const modal = document.getElementById('investment-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="InvestmentsPage.closeModal()"></div>
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        <div class="sticky top-0 bg-white px-5 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between z-10">
          <div>
            <h2 class="text-base font-bold text-slate-800">${account.name} — หุ้นกู้</h2>
            <p class="text-xs text-slate-400 mt-0.5">ถืออยู่ ${activeBonds.length} ตัว · ครบกำหนดแล้ว ${bonds.length - activeBonds.length} ตัว</p>
          </div>
          <button onclick="InvestmentsPage.closeModal()" class="p-2 hover:bg-slate-50 rounded-lg text-slate-400">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="px-5 py-4 border-b border-slate-100">
          <p class="text-[10px] text-slate-400 uppercase tracking-wide">มูลค่ารวมที่ถืออยู่</p>
          <p class="text-xl font-bold font-number text-slate-800">${Format.money(totalActive)}</p>
        </div>

        <div class="overflow-y-auto flex-1 px-5 py-3">
          <table class="w-full">
            <thead>
              <tr class="text-[10px] text-slate-400 uppercase border-b border-slate-100">
                <th class="pb-2 text-left font-medium">หุ้นกู้</th>
                <th class="pb-2 text-right font-medium">มูลค่า</th>
                <th class="pb-2 text-center font-medium">วันที่ซื้อ</th>
                <th class="pb-2 text-right font-medium">สถานะ</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-50">
              ${bonds.map(bondRow).join('') || '<tr><td colspan="4" class="py-4 text-center text-sm text-slate-400">ไม่พบข้อมูลหุ้นกู้</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="sticky bottom-0 bg-white px-5 py-4 border-t border-slate-100 flex gap-3">
          <button onclick="InvestmentsPage.viewTransactions('${accountId}')"
            class="flex-1 py-2.5 border rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50">ดู Transactions</button>
          <button onclick="InvestmentsPage.closeModal()"
            class="flex-1 py-2.5 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600">ปิด</button>
        </div>
      </div>
    `;
    lucide.createIcons();
  },

  // ===== EMPTY STATE =====

  _renderEmpty() {
    return `
        <div class="col-span-full bg-white rounded-xl shadow-sm p-12 flex flex-col items-center justify-center text-center">
          <i data-lucide="trending-up" class="w-8 h-8 text-slate-300 mb-4"></i>
          <h3 class="font-semibold text-slate-600 mb-2">ไม่พบรายการลงทุน</h3>
          <p class="text-sm text-slate-400 mb-4">ยังไม่มีพอร์ตในกลุ่มที่เลือก</p>
          <button onclick="InvestmentsPage.setFilter('all')" class="text-blue-500 text-sm font-medium">ดูทั้งหมด</button>
        </div>
      `;
  },

  // ===== MODAL =====

  async openModal(editId = null) {
    if (!this.userId) {
      const session = await Auth.getSession();
      this.userId = session?.user?.id;
    }
    const modal = document.getElementById('investment-modal');
    let account = null;
    let investment = null;

    if (editId) {
      account = this.accounts.find(a => a.id === editId);
      investment = account.investments?.[0];
    }

    const isEdit = !!account;
    const title = isEdit ? 'แก้ไขพอร์ต' : 'เพิ่มพอร์ตใหม่';
    const colors = Theme.palette().chart;
    const p = Theme.palette();

    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="InvestmentsPage.closeModal()"></div>
        <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-md modal-content overflow-hidden flex flex-col max-h-[90vh]">
          
          <div class="sticky top-0 bg-white p-5 border-b border-slate-100 flex items-center justify-between z-10">
            <h2 class="text-lg font-bold text-slate-800">${title}</h2>
            <button onclick="InvestmentsPage.closeModal()" class="p-2 hover:bg-slate-50 rounded-lg text-slate-400">
               <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>
  
          <div class="p-5 space-y-5 overflow-y-auto no-scrollbar">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">ชื่อพอร์ต</label>
              <input type="text" id="inv-name" value="${account?.name || ''}"
                placeholder="เช่น กองทุน SCB, หุ้น PTT"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">ประเภท</label>
              <select id="inv-type"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none">
                <option value="mutual_fund" ${account?.type === 'mutual_fund' ? 'selected' : ''}>📈 พอร์ตกองทุนรวม</option>
                <option value="stock"       ${account?.type === 'stock' ? 'selected' : ''}>📈 พอร์ตหุ้น</option>
                <option value="gold"        ${account?.type === 'gold' ? 'selected' : ''}>🏅 พอร์ตทองคำ</option>
                <option value="investment"  ${account?.type === 'investment' ? 'selected' : ''}>📈 การลงทุนอื่นๆ</option>
              </select>
            </div>
            <div id="investment-fields" class="space-y-4 p-4 bg-slate-50 rounded-xl border border-dotted border-slate-200">
               <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs text-slate-500 mb-1">เงินต้นทั้งหมด</label>
                    <input type="number" id="inv-cost" value="${investment?.invested_amount || 0}" class="w-full px-3 py-2 text-sm border rounded-lg font-number">
                  </div>
                  <div>
                    <label class="block text-xs text-slate-500 mb-1">มูลค่าปัจจุบัน</label>
                    <input type="number" id="inv-current" value="${investment?.current_value || 0}" class="w-full px-3 py-2 text-sm border rounded-lg font-number">
                  </div>
               </div>
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">สีประจำพอร์ต</label>
              <div class="flex gap-2 flex-wrap">
                ${colors.map(c => `
                  <button type="button" onclick="InvestmentsPage.selectColor('${c}')"
                    data-color="${c}" class="inv-color-btn w-8 h-8 rounded-full border-2 transition-transform hover:scale-110
                           ${(account?.color || p.primary) === c ? 'border-slate-800 scale-110' : 'border-transparent'}"
                    style="background-color: ${c}"></button>
                `).join('')}
              </div>
              <input type="hidden" id="inv-color" value="${account?.color || p.primary}">
            </div>
          </div>
          <div class="sticky bottom-0 bg-white flex gap-3 p-5 border-t border-slate-100">
            <button onclick="InvestmentsPage.closeModal()" class="flex-1 py-2.5 border rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50">ยกเลิก</button>
            <button onclick="InvestmentsPage.save('${editId || ''}')" class="flex-1 py-2.5 bg-blue-500 hover:bg-blue-600 rounded-lg text-sm font-medium text-white shadow-sm">บันทึก</button>
          </div>
        </div>
      `;
    lucide.createIcons();
  },

  selectColor(color) {
    document.getElementById('inv-color').value = color;
    document.querySelectorAll('.inv-color-btn').forEach(btn => {
      const isSelected = btn.dataset.color === color;
      btn.classList.toggle('border-slate-800', isSelected);
      btn.classList.toggle('scale-110', isSelected);
    });
  },

  closeModal() {
    const modal = document.getElementById('investment-modal');
    modal.className = 'hidden fixed inset-0 z-50';
    modal.innerHTML = '';
  },

  async save(editId) {
    const name = document.getElementById('inv-name').value.trim();
    const type = document.getElementById('inv-type').value;
    const color = document.getElementById('inv-color').value;
    let balance = parseFloat(document.getElementById('inv-current').value) || 0;
    if (!name) return Toast.show('กรุณาใส่ชื่อพอร์ต', 'error');
    const accountData = { user_id: this.userId, name, type, balance, color, currency: 'THB' };
    if (editId) delete accountData.user_id;
    const result = editId ? await DB.updateAccount(editId, accountData) : await DB.createAccount(accountData);
    if (result.error) return Toast.show('ล้มเหลว', 'error');

    const accountId = editId || result.data.id;
    await DB.saveInvestment({
      user_id: this.userId, account_id: accountId,
      invested_amount: parseFloat(document.getElementById('inv-cost').value) || 0,
      current_value: balance
    });

    Toast.show('สำเร็จ', 'success');
    this.closeModal();
    await this.refresh();
  },

  async confirmDelete(id, name) {
    const modal = document.getElementById('investment-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="InvestmentsPage.closeModal()"></div>
        <div class="relative bg-white rounded-xl p-6 text-center max-w-sm w-full mx-auto">
          <h3 class="text-lg font-bold text-slate-800 mb-4">ลบพอร์ต "${name}"?</h3>
          <div class="flex gap-3">
             <button onclick="InvestmentsPage.closeModal()" class="flex-1 py-2 border rounded-lg">ยกเลิก</button>
             <button onclick="InvestmentsPage.deleteAccount('${id}')" class="flex-1 py-2 bg-red-500 text-white rounded-lg">ลบ</button>
          </div>
        </div>
      `;
  },

  async deleteAccount(id) { await DB.deleteAccount(id); this.closeModal(); await this.refresh(); },

  toggleHidden() { this.showHidden = !this.showHidden; this.refresh(); },

  async toggleHiddenStatus(id, hidden) {
    const row = DB.getManageAccounts().find(a => String(a.id) === String(id));
    if (!row) return Toast.show('ไม่พบบัญชี', 'error');
    const { error } = await DB.saveAccount({ id: row.id, name: row.name, initial_funds: row.initial_funds, notes: row.notes || '', use_account: hidden ? 2 : 1 });
    if (error) Toast.show(error.message, 'error');
    else Toast.show(hidden ? 'ซ่อนบัญชีแล้ว' : 'แสดงบัญชีแล้ว', 'success');
    await this.refresh();
  },

  setSort(val) { if (this.sortBy === val) return this.toggleOrder(); this.sortBy = val; this.refresh(); },
  toggleOrder() { this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc'; this.refresh(); },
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
    if (['investment', 'mutual_fund', 'stock', 'gold'].includes(type)) return '#10b981'; // Emerald
    return userColor || '#64748b'; // Slate
  },

  _renderNavUpdateBtn() {
    const { loading, failed } = this.navFetchState;
    const failedCount = failed?.length ?? 0;

    if (loading) {
      return `<div id="nav-update-area" class="flex items-end">
        <button disabled class="inline-flex items-center gap-2 bg-slate-100 text-slate-400 px-4 py-2.5 rounded-lg font-medium text-sm cursor-not-allowed">
          <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
          <span id="nav-status-text">กำลังดึง...</span>
        </button>
      </div>`;
    }

    return `<div id="nav-update-area" class="flex items-center gap-2">
      ${failedCount > 0 ? `
      <button onclick="InvestmentsPage.retryFailed()"
        class="inline-flex items-center gap-2 bg-red-50 hover:bg-red-100 border border-red-200
               text-red-700 px-4 py-2.5 rounded-lg font-medium text-sm
               transition-colors active:scale-[0.98]">
        <i data-lucide="refresh-cw" class="w-4 h-4"></i>
        ลองใหม่ (${failedCount})
      </button>` : ''}
      <button onclick="InvestmentsPage.updatePrices()"
        class="inline-flex items-center gap-2 bg-blue-500 hover:bg-blue-600
               text-white px-4 py-2.5 rounded-lg font-medium text-sm
               transition-colors shadow-sm active:scale-[0.98]">
        <i data-lucide="refresh-cw" class="w-4 h-4"></i>
        อัปเดตราคา
      </button>
    </div>`;
  },

  async updatePrices() {
    if (this.navFetchState.loading || !window.FUND_ACCOUNTS) return;

    this.navFetchState = { loading: true, results: [], failed: [] };
    this._setNavAreaLoading();

    const setMsg = (msg) => {
      const el = document.getElementById('nav-status-text');
      if (el) el.textContent = msg;
    };

    const fundAccounts = window.FUND_ACCOUNTS.filter(f => f.source !== 'yahoo' && f.source !== 'manual');
    const stockAccounts = window.FUND_ACCOUNTS.filter(f => f.source === 'yahoo');

    const { results, failedEntries } = await this._doFetchPrices(fundAccounts, stockAccounts, setMsg);

    this._saveNavToCache();
    this.navFetchState = { loading: false, results: [], failed: failedEntries };
    await this.refresh();
    for (const r of results) {
      Toast.show(r.label, r.ok ? 'success' : 'error', r.ok ? 5000 : 0);
    }
  },

  async retryFailed() {
    const toRetry = this.navFetchState.failed;
    if (!toRetry?.length || this.navFetchState.loading) return;

    this.navFetchState = { loading: true, results: [], failed: [] };
    this._setNavAreaLoading();

    const setMsg = (msg) => {
      const el = document.getElementById('nav-status-text');
      if (el) el.textContent = msg;
    };

    const fundAccounts = toRetry.filter(f => f.source !== 'yahoo' && f.source !== 'manual');
    const stockAccounts = toRetry.filter(f => f.source === 'yahoo');

    const { results: newResults, failedEntries } = await this._doFetchPrices(fundAccounts, stockAccounts, setMsg);

    this._saveNavToCache();
    this.navFetchState = { loading: false, results: [], failed: failedEntries };
    await this.refresh();
    for (const r of newResults) {
      Toast.show(r.label, r.ok ? 'success' : 'error', r.ok ? 5000 : 0);
    }
  },

  openManualPriceEdit(accountId) {
    const account = this.accounts.find(a => a.id === accountId);
    if (!account) return;
    const fundCfg = window.FUND_ACCOUNTS?.find(f => f.name === account.name);
    if (!fundCfg) return;
    const navKey = fundCfg.navKey ?? fundCfg.ticker;
    const current = this.navData[navKey];

    const modal = document.getElementById('investment-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="InvestmentsPage.closeModal()"></div>
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm">
        <div class="px-5 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold text-slate-800">แก้ไขราคา</h2>
            <p class="text-xs text-slate-400 mt-0.5">${account.name}</p>
          </div>
          <button onclick="InvestmentsPage.closeModal()" class="p-2 hover:bg-slate-50 rounded-lg text-slate-400">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div class="px-5 py-4 space-y-4">
          <div>
            <label class="block text-xs font-medium text-slate-500 mb-1.5 uppercase tracking-wide">ราคา / NAV</label>
            <input type="number" id="manual-nav-price" step="0.0001"
              value="${current?.nav ?? ''}"
              placeholder="0.0000"
              class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm font-number focus:ring-2 focus:ring-blue-500 focus:outline-none">
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-500 mb-1.5 uppercase tracking-wide">วันที่ข้อมูล (ไม่บังคับ)</label>
            <input type="date" id="manual-nav-date"
              value="${current?.date ?? ''}"
              class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
          </div>
        </div>
        <div class="px-5 pb-5 flex gap-3">
          <button onclick="InvestmentsPage.closeModal()"
            class="flex-1 py-2.5 border rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50">ยกเลิก</button>
          <button onclick="InvestmentsPage.saveManualPrice('${navKey}')"
            class="flex-1 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm font-medium">บันทึก</button>
        </div>
      </div>
    `;
    lucide.createIcons();
  },

  _applyNavUpdate(navKey, nav, date) {
    this.navData[navKey] = { nav, date };
    this._saveNavToCache();
  },

  saveNavFromCard(accountId) {
    const account = this.accounts.find(a => a.id === accountId);
    if (!account) return;
    const fundCfg = window.FUND_ACCOUNTS?.find(f => f.name === account.name);
    if (!fundCfg) return;
    const navKey = fundCfg.navKey ?? fundCfg.ticker;
    const nav = parseFloat(document.getElementById(`nav-price-${accountId}`)?.value);
    if (!nav || isNaN(nav) || nav <= 0) return Toast.show('กรุณาใส่ราคาที่ถูกต้อง', 'error');
    const date = document.getElementById(`nav-date-${accountId}`)?.value || null;
    this._applyNavUpdate(navKey, nav, date);
    this.refresh();
  },

  saveManualPrice(navKey) {
    const nav = parseFloat(document.getElementById('manual-nav-price')?.value);
    if (!nav || isNaN(nav) || nav <= 0) return Toast.show('กรุณาใส่ราคาที่ถูกต้อง', 'error');
    const date = document.getElementById('manual-nav-date')?.value || null;
    this._applyNavUpdate(navKey, nav, date);
    this.closeModal();
    this.refresh();
  },

  async refresh() {
    const container = document.getElementById('page-content');
    container.innerHTML = await this.render(this.userId);
    lucide.createIcons();
  }
};
