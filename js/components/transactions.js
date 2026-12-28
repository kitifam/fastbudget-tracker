// ===================================================
// Transactions Component — หัวใจหลักของแอป
// เพิ่ม/แก้ไข/ลบ ธุรกรรม + filter + search + pagination
// ===================================================

window.TransactionsPage = {
    _IC_ICON_MAP: {
        'ic_workbag': 'briefcase', 'ic_plate_fork_knife': 'utensils', 'ic_fuel': 'fuel',
        'ic_party_hat': 'sparkles', 'ic_car': 'car', 'ic_water_drop': 'droplets',
        'ic_family': 'users', 'ic_shopping_cart': 'shopping-cart', 'ic_student_hat': 'graduation-cap',
        'ic_book': 'book-open', 'ic_t_shirt': 'shirt', 'ic_umbrella': 'umbrella',
        'ic_sheet_red': 'file-text', 'ic_sheet_green': 'file-text', 'ic_gift': 'gift',
        'ic_base_pet_food': 'paw-print', 'ic_health': 'heart-pulse', 'ic_cellular': 'smartphone',
        'ic_footprint': 'footprints', 'ic_coach': 'bus', 'ic_blank_red': 'circle-dot',
        'ic_blank_orange': 'circle-dot', 'ic_blank_green': 'circle-dot',
        'ic_drawing_tools': 'pencil-ruler', 'ic_base_road': 'map-pin',
        'ic_cocktail': 'wine', 'ic_coffee': 'coffee', 'ic_controller': 'gamepad-2',
        'ic_cruise': 'ship', 'ic_cup': 'coffee', 'ic_old_man': 'user', 'ic_power_cord': 'zap',
        'ic_telephone': 'phone', 'ic_weights': 'wifi', 'ic_pacifier': 'baby',
        'ic_heart': 'heart', 'ic_home': 'home', 'ic_piggy_bank': 'piggy-bank',
        'ic_bank': 'landmark', 'ic_base_incomes': 'trending-up', 'ic_tools': 'wrench',
        'ic_house_rent': 'house',
    },
    _IC_COLOR_MAP: {
        'ic_workbag': '#f26b4f', 'ic_plate_fork_knife': '#b3261e', 'ic_fuel': '#e8b100',
        'ic_party_hat': '#2aa7c9', 'ic_car': '#5fb8a8', 'ic_water_drop': '#29a9d6',
        'ic_family': '#8e4f9e', 'ic_shopping_cart': '#5aaee0', 'ic_student_hat': '#3fb6b2',
        'ic_book': '#f06b6b', 'ic_t_shirt': '#d9a93c', 'ic_umbrella': '#64748b',
        'ic_sheet_red': '#dc2626', 'ic_sheet_green': '#16a34a', 'ic_gift': '#f43f5e',
        'ic_base_pet_food': '#84cc16', 'ic_health': '#ef4444', 'ic_cellular': '#0ea5e9',
        'ic_footprint': '#78716c', 'ic_coach': '#3b82f6', 'ic_blank_red': '#94a3b8',
        'ic_blank_orange': '#94a3b8', 'ic_blank_green': '#94a3b8',
        'ic_drawing_tools': '#8b5cf6', 'ic_base_road': '#64748b',
        'ic_cocktail': '#f43f5e', 'ic_coffee': '#92400e', 'ic_controller': '#7c3aed',
        'ic_cruise': '#0ea5e9', 'ic_cup': '#f97316', 'ic_old_man': '#78716c',
        'ic_power_cord': '#eab308', 'ic_telephone': '#0ea5e9', 'ic_weights': '#6366f1',
        'ic_pacifier': '#f9a8d4', 'ic_heart': '#ef4444', 'ic_home': '#16a34a',
        'ic_piggy_bank': '#16a34a', 'ic_bank': '#1d4ed8', 'ic_base_incomes': '#16a34a',
        'ic_tools': '#6366f1', 'ic_house_rent': '#0d9488',
    },

    _safeIcon(icon) {
        if (!icon || icon === 'interest') return 'badge-percent';
        if (icon.startsWith('ic_')) return this._IC_ICON_MAP[icon] || 'tag';
        return icon;
    },

    _categoryColor(icon) {
        return this._IC_COLOR_MAP[icon] || '#94a3b8';
    },

    transactions: [],
    accounts: [],
    categories: [],
    templates: [],
    totalCount: 0,
    userId: null,
    previousPage: null, 
  
    filters: {
        type: null,
        accountId: null,
        accountType: null,
        categoryId: null,
        dateFrom: null,
        dateTo: null,
        search: null,
        excludeCategories: null,
        page: 1,
        perPage: 50,
        selectedYear: new Date().getFullYear(),
        selectedMonth: new Date().getMonth(),
        selectedDay: new Date().getDate(),
        period: 'years',
        showChecked: true,
        showUnchecked: true,
        types: { income: true, expense: true, transfer: false },
        adv: {},
        sortBy: 'date',
        ascending: false,
        contextLabel: null,
        onlyIds: null,
        tempTypes: false,
    },

    pendingCheckedStates: {}, // txId -> boolean

    _isFabOpen: false,

    async handleQuickAdd(type, accountName = null) {
        this.toggleQuickAddMenu(false);
        const modal = document.getElementById('tx-modal');
        if (!modal) return;
        modal.classList.remove('hidden');
        await this._ensureLookups();

        if (type === 'transfer') {
            const visible = this.accounts.filter(a => a.use_account === undefined || a.use_account === 1);
            const accountId = this.filters.accountId || (visible.length > 0 ? visible[0].id : '');
            const nameOf = id => this.accounts.find(a => String(a.id) === String(id))?.name || '';
            await this.openTransfer(accountName || nameOf(accountId));
        } else {
            const preset = window.Prefs?.get(`newtx.account.${type}`, '');
            const names = this._entryAccounts().map(a => a.name);
            const fallback = type === 'expense' ? this._cashName() : '';
            const account = accountName || (names.includes(preset) ? preset : '') || fallback || names[0] || '';
            this._renderFullForm({ type, category_id: '', account_name: account, amount: '', note: '', date: this._today() });
            this._openCategoryPicker();
        }
    },

    // Template list opened straight from the + menu
    async openTemplates() {
        this.toggleQuickAddMenu(false);
        const modal = document.getElementById('tx-modal');
        if (!modal) return;
        modal.classList.remove('hidden');
        await this._ensureLookups();
        this._modalTx = null;
        this._renderStepTemplates();
    },

    // The one account (or card) the list is showing, so a new entry starts on it
    _filteredAccountName() {
        const f = this.filters;
        if (f.cycle) return f.cycle.name;
        if (!f.accountId || Array.isArray(f.accountId)) return null;
        return this.accounts.find(a => String(a.id) === String(f.accountId))?.name || null;
    },

    toggleQuickAddMenu(open = null) {
        this._isFabOpen = (open !== null) ? open : !this._isFabOpen;
        const menu = document.getElementById('fab-menu');
        const backdrop = document.getElementById('fab-backdrop');
        const mainBtn = document.getElementById('fab-main-btn');
        const iconContainer = mainBtn?.querySelector('.icon-wrapper');

        if (this._isFabOpen) {
            menu?.classList.remove('hidden');
            menu?.classList.add('flex');
            backdrop?.classList.remove('hidden');
            mainBtn?.classList.add('bg-blue-500');
            mainBtn?.classList.remove('bg-purple-600');
            if (iconContainer) iconContainer.innerHTML = '<i data-lucide="x" class="w-8 h-8 md:w-9 md:h-9 scale-110"></i>';
        } else {
            menu?.classList.add('hidden');
            menu?.classList.remove('flex');
            backdrop?.classList.add('hidden');
            mainBtn?.classList.remove('bg-blue-500');
            mainBtn?.classList.add('bg-purple-600');
            if (iconContainer) iconContainer.innerHTML = '<i data-lucide="plus" class="w-8 h-8 md:w-9 md:h-9"></i>';
        }
        if (window.lucide) lucide.createIcons();
    },
  
    // ===== RENDER หน้าหลัก =====
  
    async render(userId, fromPage = null) {
      this.userId = userId;
      if (fromPage) this.previousPage = fromPage;

      const [accounts, categories, cards, templates] = await Promise.all([
        DB.getAccounts(userId),
        DB.getCategories(userId),
        DB.getCreditCards(userId),
        DB.getRecurrent(userId)
      ]);
      this.cards = cards || [];
      this.accounts = (accounts || []).sort((a, b) =>
        a.name.localeCompare(b.name, 'th', { numeric: true, sensitivity: 'base' })
      );
      this.categories = categories;
      this.templates = templates || [];

      await this._loadTransactions();
      const mobileIcons = document.getElementById('mobile-tx-period');
      if (mobileIcons) mobileIcons.innerHTML = `<div class="flex items-center gap-1">${this._renderPeriodIcons(false)}</div>`;

      return `
        <div class="page-transition min-h-screen bg-white -mx-2 sm:-mx-4 md:-mx-6 lg:-mx-8 -mt-2 sm:-mt-4 md:-mt-6 lg:-mt-8 p-0 pb-24">
          <style>
            .swipe-container { position: relative; overflow: hidden; touch-action: pan-y; }
            .swipe-content { position: relative; background: white; z-index: 2; transition: transform 0.2s ease-out; will-change: transform; }
            .swipe-action { position: absolute; right: 0; top: 0; bottom: 0; width: 80px; background: #f43f5e; color: white;
              display: flex; align-items: center; justify-content: center; z-index: 1; font-weight: bold; font-size: 12px; }
            .swipe-duplicate { right: 80px; background: #2196f3; }
            .swiped .swipe-content { transform: translateX(-160px); }
          </style>
          <div class="sticky top-[61px] lg:top-0 z-20 shadow-md">
            <div class="bg-[#2196f3] px-3 py-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                ${this.previousPage && this.previousPage !== 'transactions' ? `
                  <button onclick="TransactionsPage.goBack()" class="p-2 text-white hover:bg-white/10 rounded-full" aria-label="Back">
                    <i data-lucide="arrow-left" class="w-6 h-6"></i>
                  </button>` : ''}
                <h1 class="text-white text-xl font-medium">${this.filters.cycle ? 'Account transactions' : 'Transactions'}</h1>
              </div>
              <div class="flex items-center gap-1">
                <div class="hidden lg:flex items-center gap-1 mr-3">${this._renderPeriodIcons(true)}</div>
                <div id="tx-header-actions" class="flex items-center gap-1">${this._renderHeaderActions()}</div>
              </div>
            </div>
            ${this._renderPeriodBar()}
          </div>
          ${this._renderContextChips()}
          ${this._renderCardSummary()}
          <div id="tx-list-container">${this._renderList()}</div>

          <div id="fab-backdrop" class="hidden fixed inset-0 bg-slate-900/20 z-30" onclick="TransactionsPage.toggleQuickAddMenu(false)"></div>
          <div class="fixed bottom-6 right-5 z-40 flex flex-col items-end gap-3">
            <div id="fab-menu" class="hidden flex-col items-end gap-3">
                <button onclick="TransactionsPage.toggleQuickAddMenu(false); QuickPage.open()" class="group flex items-center gap-3 transition-all active:scale-95 outline-none">
                  <span class="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100">บันทึกด่วน${QuickPage.count() ? ` (${QuickPage.count()})` : ''}</span>
                  <div class="w-14 h-14 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-lg"><i data-lucide="zap" class="w-8 h-8"></i></div>
                </button>
                <button onclick="TransactionsPage.openTemplates()" class="group flex items-center gap-3 transition-all active:scale-95 outline-none">
                  <span class="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-violet-500 group-hover:text-white transition-all duration-200">แม่แบบ</span>
                  <div class="w-14 h-14 rounded-2xl bg-violet-500 text-white flex items-center justify-center shadow-lg group-hover:bg-violet-600 transition-all duration-200"><i data-lucide="star" class="w-8 h-8"></i></div>
                </button>
                <button onclick="TransactionsPage.handleQuickAdd('income', TransactionsPage._filteredAccountName())" class="group flex items-center gap-3 transition-all active:scale-95 outline-none">
                  <span class="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-emerald-500 group-hover:text-white transition-all duration-200">รายรับ</span>
                  <div class="w-14 h-14 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-lg group-hover:bg-emerald-600 transition-all duration-200"><i data-lucide="plus" class="w-8 h-8"></i></div>
                </button>
                <button onclick="TransactionsPage.handleQuickAdd('expense', TransactionsPage._filteredAccountName())" class="group flex items-center gap-3 transition-all active:scale-95 outline-none">
                  <span class="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-rose-500 group-hover:text-white transition-all duration-200">รายจ่าย</span>
                  <div class="w-14 h-14 rounded-2xl bg-rose-500 text-white flex items-center justify-center shadow-lg group-hover:bg-rose-600 transition-all duration-200"><i data-lucide="minus" class="w-8 h-8"></i></div>
                </button>
            </div>
            <button id="fab-main-btn" onclick="TransactionsPage.toggleQuickAddMenu()"
              class="w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center bg-[#2196f3] text-white shadow-2xl transition-all duration-300 active:scale-90">
              <span class="icon-wrapper flex items-center justify-center"><i data-lucide="plus" class="w-8 h-8 md:w-9 md:h-9"></i></span>
            </button>
          </div>
        </div>
      `;
    },

    // ===== Period navigation (Years / Months / Days, like Fast Budget) =====

    _anchor() {
        const f = this.filters;
        return new Date(f.selectedYear, f.selectedMonth, f.selectedDay || 1);
    },

    // A "week" is a block of 7 days counted from the 1st of the month (1-7, 8-14, ...), the last one ends with the month
    _weekDays() {
        const d = this._anchor();
        const a = Math.floor((d.getDate() - 1) / 7) * 7 + 1;
        return [a, Math.min(a + 6, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())];
    },

    _periodRange() {
        const d = this._anchor();
        const y = d.getFullYear(), m = d.getMonth();
        if (this.filters.period === 'days') return [d, d];
        if (this.filters.period === 'weeks') { const [a, b] = this._weekDays(); return [new Date(y, m, a), new Date(y, m, b)]; }
        if (this.filters.period === 'months') return [new Date(y, m, 1), new Date(y, m + 1, 0)];
        if (this.filters.period === 'cycle' && this.filters.cycle) {
            const c = BillRules.statementPeriod(this.filters.cycle.startDay, y, m);
            return [new Date(`${c.start}T00:00:00`), new Date(`${c.end}T00:00:00`)];
        }
        return [new Date(y, 0, 1), new Date(y, 11, 31)];
    },

    _periodLabel() {
        const d = this._anchor();
        if (this.filters.period === 'days') return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        if (this.filters.period === 'weeks') { const [a, b] = this._weekDays(); return `${d.toLocaleDateString('en-US', { month: 'long' })} ${a}-${b}, ${d.getFullYear()}`; }
        if (this.filters.period === 'months') return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        if (this.filters.period === 'cycle' && this.filters.cycle) return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        return String(d.getFullYear());
    },

    _hasSearch() {
        return Object.values(this.filters.adv || {}).some(v => v && v.on);
    },

    _renderPeriodBar() {
        const f = this.filters;
        if (f.dateFrom || f.dateTo) {
            return `
              <div class="bg-[#2196f3] border-t border-white/20 py-3 px-5 text-white text-sm flex items-center justify-between">
                <span class="flex items-center gap-2"><i data-lucide="calendar" class="w-4 h-4"></i>${f.dateFrom || '...'} - ${f.dateTo || '...'}</span>
                <span class="flex items-center gap-2">
                  ${this._renderAmountSort()}
                  <button onclick="TransactionsPage.clearDateFilter()" class="text-xs bg-white/20 px-3 py-1 rounded-full hover:bg-white/30">Reset</button>
                </span>
              </div>`;
        }
        if (this._hasSearch()) {
            return `
              <div class="bg-[#2196f3] border-t border-white/20 py-3 px-5 text-white flex items-center justify-between">
                <span class="flex items-center gap-2 text-base"><i data-lucide="search" class="w-5 h-5"></i>ผลการค้นหา</span>
                <span class="flex items-center gap-2">
                  ${this._renderAmountSort()}
                  <button onclick="TransactionsPage.clearSearch()" class="text-sm bg-white/20 px-3 py-1 rounded-full hover:bg-white/30">ล้างการค้นหา</button>
                </span>
              </div>`;
        }
        const arrow = (step, icon, label) => `
            <button onclick="TransactionsPage.changePeriod(${step})" class="p-2 hover:bg-black/10 rounded-full active:scale-90" aria-label="${label}">
              <i data-lucide="${icon}" class="w-8 h-8"></i>
            </button>`;
        return `
          ${f.cycle ? `<p class="bg-[#2196f3] text-center text-white font-bold tracking-wide uppercase px-4">${this._esc(f.cycle.name)}</p>` : ''}
          <div class="relative bg-[#2196f3] pb-2 px-4 flex items-center justify-center gap-1 sm:gap-2 text-white">
            ${arrow(-1, 'chevron-left', 'Previous')}
            <span class="text-xl sm:text-2xl min-w-[170px] sm:min-w-[240px] text-center whitespace-nowrap">${this._periodLabel()}</span>
            ${arrow(1, 'chevron-right', 'Next')}
            <span class="absolute right-1 sm:right-4 top-1/2 -translate-y-1/2 -mt-1">${this._renderAmountSort()}</span>
          </div>`;
    },

    _renderAmountSort() {
        const [icon, label] = {
            desc: ['arrow-down-wide-narrow', 'เรียงจำนวนเงิน: มากไปน้อย'],
            asc: ['arrow-up-narrow-wide', 'เรียงจำนวนเงิน: น้อยไปมาก']
        }[this.filters.amountSort] || ['arrow-up-down', 'เรียงตามจำนวนเงิน'];
        return `
            <button onclick="TransactionsPage.cycleAmountSort()" title="${label}" aria-label="${label}"
              class="w-8 h-8 rounded-full flex items-center justify-center ${this.filters.amountSort ? 'bg-white text-[#2196f3] shadow-md' : 'bg-white/20 text-white hover:bg-white/30'}">
              <i data-lucide="${icon}" class="w-4 h-4"></i>
            </button>`;
    },

    // Largest first -> smallest first -> off; sorts inside each month and replaces the header sort
    cycleAmountSort() {
        const f = this.filters;
        f.amountSort = !f.amountSort ? 'desc' : f.amountSort === 'desc' ? 'asc' : null;
        f.sortBy = 'date';
        f.ascending = false;
        this.refresh();
    },

    setPeriod(period) {
        this.filters.period = period;
        this.filters.page = 1;
        this.refresh();
    },

    // Weekly / Monthly / Yearly as calendar icons: white mobile header, or the blue title row on wide screens
    _renderPeriodIcons(onBlue) {
        const f = this.filters;
        if (f.cycle || f.dateFrom || f.dateTo || this._hasSearch()) return '';
        const off = onBlue ? 'text-white hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100';
        const on = onBlue ? 'bg-white text-[#2196f3] shadow-md' : 'bg-[#2196f3] text-white shadow-md';
        return [['weeks', 'W', 'Weekly'], ['months', 'M', 'Monthly'], ['years', 'Y', 'Yearly']].map(([p, letter, name]) => `
            <button onclick="TransactionsPage.setPeriod('${p}')" title="${name}" aria-label="${name}" aria-pressed="${f.period === p}"
              class="w-8 h-8 rounded-full flex items-center justify-center ${f.period === p ? on : off}">
              <i data-lucide="calendar" class="w-6 h-6"></i>
              <span class="absolute inset-0 flex items-center justify-center pt-1 text-[9px] font-black">${letter}</span>
            </button>`).join('');
    },

    // Card view like Fast Budget's Account transactions: amount due now and the net of this statement period (card payments left out)
    _renderCardSummary() {
        const c = this.filters.cycle;
        if (!c) return '';
        const [a, b] = this._periodRange();
        const md = x => `${String(x.getMonth() + 1).padStart(2, '0')}/${String(x.getDate()).padStart(2, '0')}`;
        const net = this.transactions.filter(tx => !window.TransactionRules.isTransferLike(tx)).reduce((s, tx) => s + this._signed(tx), 0);
        const tone = v => v < 0 ? 'text-red-600' : v > 0 ? 'text-green-700' : 'text-slate-800';
        return `
          <div class="px-4 py-3 text-right text-xl text-slate-800 border-b border-slate-100">
            <p>Amount due: <span class="${c.outstanding > 0 ? 'text-red-600' : 'text-green-700'}">${this._money(c.outstanding)}</span></p>
            <p>Period (${md(a)}-${md(b)}): <span class="${tone(net)}">${this._money(net)}</span></p>
          </div>`;
    },

    // Opens a credit card's own transactions on the statement period that contains today
    openCardView(card, day = DB._msToDate(Date.now())) {
        const startDay = card.statement_date > 0 ? card.statement_date : 1;
        const [year, month] = BillRules.statementMonthOf(startDay, day);
        this.resetContextFilters({
            period: 'cycle', cycle: { name: card.bank_name, startDay, outstanding: card.outstanding_balance || 0 },
            types: { income: true, expense: true, transfer: true },
            selectedYear: year, selectedMonth: month, selectedDay: 1
        });
        navigate('transactions');
    },

    _categoryLabel(name) {
        return { CCARD_Manual_Bill: 'Credit card bill', CCARD_Monthly_Bill: 'Monthly credit card bill' }[name] || name || '-';
    },

    _renderContextChips() {
        const f = this.filters;
        const chips = [];
        if (f.contextLabel || f.accountId) {
            const acc = !Array.isArray(f.accountId) && this.accounts.find(a => String(a.id) === String(f.accountId));
            chips.push(`<span class="inline-flex items-center gap-1.5 bg-blue-100 text-blue-700 text-xs font-medium px-2.5 py-1 rounded-full">
                <i data-lucide="landmark" class="w-3 h-3"></i>${this._esc(f.contextLabel || acc?.name || 'บัญชีที่เลือก')}
                <button onclick="TransactionsPage.clearContextFilter()" title="ล้าง filter นี้"><i data-lucide="x" class="w-3 h-3"></i></button></span>`);
        }
        if (f.search) {
            chips.push(`<span class="inline-flex items-center gap-1.5 bg-blue-100 text-blue-700 text-xs font-medium px-2.5 py-1 rounded-full">
                <i data-lucide="search" class="w-3 h-3"></i>${this._esc(f.search)}
                <button onclick="TransactionsPage.filters.search = null; TransactionsPage.filters.excludeCategories = null; TransactionsPage.refresh()" title="ล้าง filter นี้"><i data-lucide="x" class="w-3 h-3"></i></button></span>`);
        }
        if (f.type) {
            chips.push(`<span class="inline-flex items-center gap-1.5 bg-blue-100 text-blue-700 text-xs font-medium px-2.5 py-1 rounded-full">
                ${f.type === 'income' ? 'รายรับ' : f.type === 'expense' ? 'รายจ่าย' : 'โอน'}
                <button onclick="TransactionsPage.filters.type = null; TransactionsPage.refresh()" title="ล้าง filter นี้"><i data-lucide="x" class="w-3 h-3"></i></button></span>`);
        }
        return chips.length ? `<div class="flex flex-wrap items-center gap-2 px-4 py-2 bg-slate-50 border-b border-slate-200">${chips.join('')}</div>` : '';
    },

    goBack() {
        const page = this.previousPage || 'dashboard';
        this.previousPage = null;
        // Coming back to Overview keeps the period, view mode and scroll position it had
        if (page === 'overview' || page === 'dashboard') window.OverviewPage.restoreView = true;
        navigate(page);
    },

    clearDateFilter() {
        this.filters.onlyIds = null;
        this.filters.contextLabel = null;
        this.filters.dateFrom = null;
        this.filters.dateTo = null;
        this.refresh();
    },

    clearContextFilter() {
        this.filters.onlyIds = null;
        this.filters.accountId = null;
        this.filters.accountType = null;
        this.filters.contextLabel = null;
        this.refresh();
    },

    resetContextFilters(overrides = {}) {
        this.filters = {
            ...this.filters,
            type: null,
            accountId: null,
            accountType: null,
            categoryId: null,
            dateFrom: null,
            dateTo: null,
            search: null,
            excludeCategories: null,
            page: 1,
            contextLabel: null,
            adv: {},
            cycle: null,
            onlyIds: null,
            amountSort: null,
            tempTypes: false,
            period: this.filters.period === 'cycle' ? 'months' : this.filters.period,
            // a card's view shows transfers (its payments); other views go back to hiding them
            types: this.filters.cycle || this.filters.tempTypes ? { income: true, expense: true, transfer: false } : this.filters.types,
            ...overrides
        };
        this.pendingCheckedStates = {};
    },

    changePeriod(offset) {
        let d = this._anchor();
        if (this.filters.period === 'weeks') {
            const [a, b] = this._weekDays();
            const y = d.getFullYear(), m = d.getMonth();
            if (offset > 0) d = b >= new Date(y, m + 1, 0).getDate() ? new Date(y, m + 1, 1) : new Date(y, m, a + 7);
            else if (a > 1) d = new Date(y, m, a - 7);
            else { const last = new Date(y, m, 0); d = new Date(last.getFullYear(), last.getMonth(), Math.floor((last.getDate() - 1) / 7) * 7 + 1); }
        }
        else if (this.filters.period === 'days') d.setDate(d.getDate() + offset);
        else if (this.filters.period === 'months' || this.filters.period === 'cycle') d.setMonth(d.getMonth() + offset, 1);
        else d.setFullYear(d.getFullYear() + offset, d.getMonth(), 1);
        this.filters.selectedYear = d.getFullYear();
        this.filters.selectedMonth = d.getMonth();
        this.filters.selectedDay = d.getDate();
        this.refresh();
    },

    // Date -> value, smallest first -> value, largest first -> date
    cycleSort() {
        const f = this.filters;
        f.amountSort = null;
        if (f.sortBy !== 'amount') { f.sortBy = 'amount'; f.ascending = true; }
        else if (f.ascending) f.ascending = false;
        else { f.sortBy = 'date'; f.ascending = false; }
        this.refresh();
    },

    changeMonth(offset) {
        this.changePeriod(offset);
    },

    goToToday() {
        const now = new Date();
        Object.assign(this.filters, { selectedYear: now.getFullYear(), selectedMonth: now.getMonth(), selectedDay: now.getDate(), dateFrom: null, dateTo: null });
        this.refresh();
    },

    // ===== Loading =====

    _matchesSearch(tx) {
        const a = this.filters.adv || {};
        if (a.category?.on) {
            const ids = new Set([String(a.category.id), ...this.categories.filter(c => String(c.parent_id) === String(a.category.id)).map(c => String(c.id))]);
            if (!ids.has(String(tx.category_id))) return false;
        }
        const amt = parseFloat(tx.amount || 0);
        if (a.value?.on) {
            if (a.value.min !== '' && a.value.min != null && amt < parseFloat(a.value.min)) return false;
            if (a.value.max !== '' && a.value.max != null && amt > parseFloat(a.value.max)) return false;
        }
        if (a.fromTo?.on && !(tx.from_or_to || '').toLowerCase().includes((a.fromTo.text || '').toLowerCase())) return false;
        if (a.notes?.on && !(tx.note || '').toLowerCase().includes((a.notes.text || '').toLowerCase())) return false;
        return true;
    },

    _passesFilters(tx) {
        // opened from an Overview chart: show exactly the rows that made up the bar
        if (this.filters.onlyIds) return this.filters.onlyIds.includes(String(tx.id));
        const f = this.filters;
        if (tx.used === 0) return false;
        if (this.filters.cycle && tx.accounts?.name !== this.filters.cycle.name) return false;
        const isTransfer = window.TransactionRules.isTransferLike(tx);
        if (!f.type) {
            if (isTransfer && !f.types.transfer) return false;
            if (!isTransfer && tx.type === 'income' && !f.types.income) return false;
            if (!isTransfer && tx.type === 'expense' && !f.types.expense) return false;
        }
        if (tx.is_checked && !f.showChecked) return false;
        if (!tx.is_checked && !f.showUnchecked) return false;
        return this._matchesSearch(tx);
    },

    async _loadTransactions() {
        const f = this.filters;
        const adv = f.adv || {};
        let from = null, to = null;
        if (f.dateFrom || f.dateTo) {
            from = f.dateFrom; to = f.dateTo;
        } else if (this._hasSearch()) {
            if (adv.period?.on) { from = adv.period.from || null; to = adv.period.to || null; }
        } else {
            const [s, e] = this._periodRange();
            from = DB._msToDate(s.getTime()); to = DB._msToDate(e.getTime());
        }

        const { data } = await DB.getTransactions(this.userId, {
            limit: 50000,
            offset: 0,
            type: f.type,
            accountId: f.accountId,
            includeExcluded: true,
            excludeCategories: f.excludeCategories,
            accountType: f.accountType,
            categoryId: f.categoryId,
            dateFrom: from,
            dateTo: to,
            search: f.search,
            sortBy: f.sortBy,
            ascending: f.ascending
        });

        this.transactions = (data || []).filter(tx => this._passesFilters(tx));
        // Sort by value counts the sign (income +, expense -), so income and expenses mix in one list
        if (f.sortBy === 'amount') this.transactions.sort((a, b) => (this._signed(a) - this._signed(b)) * (f.ascending ? 1 : -1));
        this.totalCount = this.transactions.length;
    },

    // ===== List =====

    _signed(tx) {
        return tx.type === 'income' ? parseFloat(tx.amount || 0) : -parseFloat(tx.amount || 0);
    },

    _money(v) {
        return '฿' + (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    _groupHeader(label, txs) {
        const total = txs.reduce((s, t) => s + this._signed(t), 0);
        const color = total > 0 ? 'text-[#2e9e3e]' : total < 0 ? 'text-[#e53935]' : 'text-slate-800';
        return `
          <div class="bg-[#eeeeee] px-5 pt-3 pb-2">
            <p class="text-center text-lg font-bold text-slate-800">${label}</p>
            <p class="text-right text-lg text-slate-800">Total: <span class="${color}">${this._money(total)}</span></p>
          </div>`;
    },

    _renderList() {
        const txs = this.transactions;
        const f = this.filters;
        if (f.sortBy !== 'date') {
            return this._groupHeader(`เรียงตามจำนวนเงิน (${txs.length} รายการ)`, txs) + (txs.length
                ? txs.map(tx => this._renderTransactionRow(tx)).join('')
                : `<div class="p-12 text-center text-slate-400 text-sm">ไม่พบรายการ</div>`);
        }

        const dayPeriod = ['months', 'days', 'weeks', 'cycle'].includes(f.period);
        // sorting by amount groups by month, so there is something to sort within
        const byDay = dayPeriod && !f.amountSort;
        const keyOf = tx => byDay ? tx.date.substring(0, 10) : tx.date.substring(0, 7);
        const groups = {};
        txs.forEach(tx => (groups[keyOf(tx)] = groups[keyOf(tx)] || []).push(tx));

        // Like the app, the year view lists every month (up to the current one), even with no entries
        const plainPeriod = !f.dateFrom && !f.dateTo && !this._hasSearch() && !window.Prefs?.get('tx.hideEmpty', false);
        if (plainPeriod && !dayPeriod) {
            const now = new Date();
            const y = f.selectedYear;
            const lastMonth = y === now.getFullYear() ? now.getMonth() : (y > now.getFullYear() ? -1 : 11);
            for (let m = 0; m <= lastMonth; m++) {
                const k = `${y}-${String(m + 1).padStart(2, '0')}`;
                groups[k] = groups[k] || [];
            }
        }

        const keys = Object.keys(groups).sort((a, b) => f.ascending ? a.localeCompare(b) : b.localeCompare(a));
        if (!keys.length) return `<div class="p-12 text-center text-slate-400 text-sm">ไม่พบรายการ</div>`;
        return keys.map(k => {
            const [y, m, d] = k.split('-').map(Number);
            const label = byDay
                ? new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
                : new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
            const rows = f.amountSort
                ? [...groups[k]].sort((a, b) => (this._signed(a) - this._signed(b)) * (f.amountSort === 'asc' ? 1 : -1))
                : groups[k];
            return this._groupHeader(label, rows) + rows.map(tx => this._renderTransactionRow(tx)).join('');
        }).join('');
    },

    _renderTransactionRow(tx) {
        const isTransfer = window.TransactionRules.isTransferLike(tx);
        const iconName = tx.categories?.icon;
        const color = isTransfer ? '#2196f3' : this._categoryColor(iconName);
        const icon = isTransfer ? 'arrow-right-left' : this._safeIcon(iconName || 'tag');
        const signed = this._signed(tx);
        const [y, m, d] = tx.date.split('-');
        const sub = isTransfer && tx.from_or_to
            ? `${this._esc(tx.accounts?.name)} ${tx.type === 'income' ? '←' : '→'} ${this._esc(tx.from_or_to)}`
            : this._esc(tx.accounts?.name || '');
        const extra = [tx.from_or_to && !isTransfer ? tx.from_or_to : '', tx.note].filter(Boolean).map(s => this._esc(s)).join(' · ');

        return `
            <div class="swipe-container border-b border-slate-100" data-tx-id="${tx.id}">
                <div class="swipe-action swipe-duplicate" onclick="TransactionsPage.duplicateTransaction('${tx.id}')">
                    <div class="flex flex-col items-center gap-1"><i data-lucide="copy" class="w-5 h-5"></i><span>Duplicate</span></div>
                </div>
                <div class="swipe-action" onclick="TransactionsPage.deleteTransaction('${tx.id}')">
                    <div class="flex flex-col items-center gap-1"><i data-lucide="trash-2" class="w-5 h-5"></i><span>ลบ</span></div>
                </div>
                <div class="swipe-content"
                     onclick="TransactionsPage.handleRowClick(event, '${tx.id}')"
                     ontouchstart="TransactionsPage.handleSwipeStart(event)"
                     ontouchmove="TransactionsPage.handleSwipeMove(event)"
                     ontouchend="TransactionsPage.handleSwipeEnd(event)"
                     onmousedown="TransactionsPage.handleMouseDown(event)"
                     onmousemove="TransactionsPage.handleMouseMove(event)"
                     onmouseup="TransactionsPage.handleMouseUp(event)"
                     onmouseleave="TransactionsPage.handleMouseUp(event)">
                    <div class="flex items-center gap-3 pl-3 py-2 hover:bg-slate-50 cursor-pointer">
                        <div class="w-14 h-14 rounded-full flex items-center justify-center shrink-0 shadow-sm" style="background-color:${color};color:white">
                            <i data-lucide="${icon}" class="w-7 h-7"></i>
                        </div>
                        <div class="flex-1 min-w-0">
                            <p class="text-lg text-slate-800 truncate">${this._esc(this._categoryLabel(tx.categories?.name))}</p>
                            <p class="text-sm text-slate-600 truncate">${sub}</p>
                            ${extra ? `<p class="text-xs text-slate-400 truncate">${extra}</p>` : ''}
                        </div>
                        <div class="text-right shrink-0">
                            <p class="font-bold text-slate-800">${this._money(signed)}</p>
                            <p class="text-sm text-slate-500 flex items-center justify-end gap-1">
                                <button onclick="event.stopPropagation(); TransactionsPage.toggleCheck('${tx.id}')"
                                        title="${tx.is_checked ? 'Checked' : 'Not checked'}"
                                        class="${tx.is_checked ? 'text-emerald-500' : 'text-slate-300 hover:text-slate-500'}">
                                    <i data-lucide="${tx.is_checked ? 'check-circle-2' : 'circle'}" class="w-4 h-4"></i>
                                </button>
                                ${m}/${d}/${y}
                            </p>
                        </div>
                        <span class="w-1.5 self-stretch ${isTransfer ? 'bg-[#2196f3]' : tx.type === 'income' ? 'bg-[#43a047]' : 'bg-[#e53935]'}"></span>
                    </div>
                </div>
            </div>`;
    },

    async toggleCheck(txId) {
        const tx = this.transactions.find(t => String(t.id) === String(txId));
        if (!tx) return;
        const checked = !tx.is_checked;
        const { error } = await DB.bulkUpdateTransactions([{ id: tx.id, is_checked: checked }]);
        if (error) return Toast.show('บันทึกสถานะ Checked ไม่สำเร็จ: ' + (error.message || error), 'error');
        tx.is_checked = checked;
        this.refreshListOnly();
    },

    refreshListOnly() {
        const container = document.getElementById('tx-list-container');
        if (!container) return;
        container.innerHTML = this._renderList();
        if (window.lucide) lucide.createIcons();
    },

    // ===== Dialogs (Filter / Search / menu) =====

    _dialog(id, title, body, onSave) {
        document.getElementById(id)?.remove();
        document.body.insertAdjacentHTML('beforeend', `
          <div id="${id}" class="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <div class="absolute inset-0 bg-black/40" onclick="document.getElementById('${id}').remove()"></div>
            <div class="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl p-6 animate-fade-in-up">
              <h3 class="text-center text-2xl font-bold text-slate-800 mb-5">${title}</h3>
              ${body}
              <div class="grid grid-cols-2 gap-4 mt-6">
                <button onclick="document.getElementById('${id}').remove()" class="py-3 border border-slate-400 rounded-full font-bold tracking-widest text-slate-700">CANCEL</button>
                <button onclick="${onSave}" class="py-3 bg-[#2196f3] text-white rounded-full font-bold tracking-widest">SAVE</button>
              </div>
            </div>
          </div>`);
        if (window.lucide) lucide.createIcons();
    },

    _chip(id, label, on) {
        return `<button type="button" id="${id}" data-on="${on ? 1 : 0}"
            onclick="this.dataset.on = this.dataset.on === '1' ? '0' : '1'; this.className = TransactionsPage._chipClass(this.dataset.on === '1')"
            class="${this._chipClass(on)}">${label}</button>`;
    },

    _chipClass(on) {
        return `px-6 py-2.5 rounded-full text-base ${on ? 'bg-[#bbdefb] text-slate-800' : 'bg-slate-200 text-slate-600'}`;
    },

    openFilter() {
        const f = this.filters;
        const sel = 'w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-lg text-slate-800 focus:outline-none';
        const opt = (v, label, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
        this._dialog('tx-filter-dialog', 'Filter', `
          <div class="grid grid-cols-2 items-center gap-4">
            <label class="text-lg text-slate-800">Period:</label>
            <select id="flt-period" class="${sel}">${opt('days', 'Days', f.period)}${opt('weeks', 'Weeks', f.period)}${opt('months', 'Months', f.period)}${opt('years', 'Years', f.period)}${f.cycle ? opt('cycle', 'Statement', f.period) : ''}</select>
          </div>
          <div class="flex justify-center gap-3 my-5">${this._chip('flt-checked', 'Checked', f.showChecked)}${this._chip('flt-unchecked', 'Not checked', f.showUnchecked)}</div>
          <div class="grid grid-cols-2 items-center gap-4">
            <label class="text-lg text-slate-800">Order by:</label>
            <select id="flt-order" class="${sel}">${opt('date', 'Date', f.sortBy)}${opt('amount', 'Value', f.sortBy)}</select>
            <label class="text-lg text-slate-800">Direction:</label>
            <select id="flt-dir" class="${sel}">${opt('desc', 'Newest / Largest first', f.ascending ? 'asc' : 'desc')}${opt('asc', 'Oldest / Smallest first', f.ascending ? 'asc' : 'desc')}</select>
          </div>
          <p class="text-lg text-slate-800 mt-5 mb-3">Type:</p>
          <div class="flex flex-wrap justify-center gap-3">
            ${this._chip('flt-income', 'Income', f.types.income)}${this._chip('flt-expense', 'Expenses', f.types.expense)}
            ${this._chip('flt-transfer', 'Transfer between accounts', f.types.transfer)}
          </div>`, 'TransactionsPage.saveFilter()');
    },

    saveFilter() {
        const on = id => document.getElementById(id)?.dataset.on === '1';
        const f = this.filters;
        f.period = document.getElementById('flt-period').value;
        f.sortBy = document.getElementById('flt-order').value;
        f.amountSort = null;
        f.ascending = document.getElementById('flt-dir').value === 'asc';
        f.showChecked = on('flt-checked');
        f.showUnchecked = on('flt-unchecked');
        f.types = { income: on('flt-income'), expense: on('flt-expense'), transfer: on('flt-transfer') };
        document.getElementById('tx-filter-dialog')?.remove();
        this.refresh();
    },

    openSearch() {
        const a = this.filters.adv || {};
        const box = 'w-full bg-[#f5f5f5] rounded-xl px-4 py-3 text-base text-slate-800 text-center focus:outline-none';
        const outline = 'w-full border border-slate-400 rounded-xl px-4 py-3 text-base text-center focus:outline-none focus:border-[#2196f3]';
        const check = (id, label, on) => `<label class="flex items-center gap-4 text-xl text-slate-800 mt-4 mb-2">
            <input type="checkbox" id="${id}" ${on ? 'checked' : ''} class="w-6 h-6 accent-[#2196f3]">${label}</label>`;
        const tree = DB.buildCategoryTree(this.categories.filter(c => !DB.isTransferCategory(c.name)));
        const catOpts = ['income', 'expense'].map(type => `<optgroup label="${type === 'income' ? 'Income' : 'Expense'}">${tree.filter(r => r.type === type).map(r =>
            `<option value="${r.id}" ${String(a.category?.id) === String(r.id) ? 'selected' : ''}>${this._esc(r.name)}</option>` +
            r.children.map(ch => `<option value="${ch.id}" ${String(a.category?.id) === String(ch.id) ? 'selected' : ''}>&nbsp;&nbsp;└ ${this._esc(ch.name)}</option>`).join('')).join('')}</optgroup>`).join('');
        const auto = `onfocus="document.getElementById(this.dataset.flag).checked = true" `;
        this._dialog('tx-search-dialog', 'Search', `
          ${check('srch-cat-on', 'Category:', a.category?.on)}
          <select id="srch-cat" data-flag="srch-cat-on" ${auto} class="${box}"><option value="">-</option>${catOpts}</select>
          ${check('srch-period-on', 'Period:', a.period?.on)}
          <div class="grid grid-cols-2 gap-3">
            <label class="text-lg text-slate-800">From:<input type="date" id="srch-from" data-flag="srch-period-on" ${auto} value="${a.period?.from || ''}" class="${box} mt-1"></label>
            <label class="text-lg text-slate-800">To:<input type="date" id="srch-to" data-flag="srch-period-on" ${auto} value="${a.period?.to || ''}" class="${box} mt-1"></label>
          </div>
          ${check('srch-value-on', 'Value:', a.value?.on)}
          <div class="grid grid-cols-2 gap-3">
            <input type="number" step="0.01" id="srch-vmin" data-flag="srch-value-on" ${auto} placeholder="From" value="${a.value?.min ?? ''}" class="${outline}">
            <input type="number" step="0.01" id="srch-vmax" data-flag="srch-value-on" ${auto} placeholder="To" value="${a.value?.max ?? ''}" class="${outline}">
          </div>
          <div class="grid grid-cols-2 items-center gap-3 mt-2">
            ${check('srch-ft-on', 'From/To:', a.fromTo?.on)}
            <input type="text" id="srch-ft" data-flag="srch-ft-on" ${auto} placeholder="-" value="${this._esc(a.fromTo?.text || '')}" class="${outline}">
            ${check('srch-notes-on', 'Notes:', a.notes?.on)}
            <input type="text" id="srch-notes" data-flag="srch-notes-on" ${auto} placeholder="-" value="${this._esc(a.notes?.text || '')}" class="${outline}">
          </div>`, 'TransactionsPage.saveSearch()');
    },

    saveSearch() {
        const val = id => document.getElementById(id)?.value ?? '';
        const on = id => !!document.getElementById(id)?.checked;
        this.filters.adv = {
            category: { on: on('srch-cat-on') && !!val('srch-cat'), id: val('srch-cat') },
            period: { on: on('srch-period-on') && !!(val('srch-from') || val('srch-to')), from: val('srch-from'), to: val('srch-to') },
            value: { on: on('srch-value-on') && (val('srch-vmin') !== '' || val('srch-vmax') !== ''), min: val('srch-vmin'), max: val('srch-vmax') },
            fromTo: { on: on('srch-ft-on') && !!val('srch-ft'), text: val('srch-ft') },
            notes: { on: on('srch-notes-on') && !!val('srch-notes'), text: val('srch-notes') }
        };
        document.getElementById('tx-search-dialog')?.remove();
        this.refresh();
    },

    clearSearch() {
        this.filters.adv = {};
        this.refresh();
    },

    toggleMoreMenu() {
        const existing = document.getElementById('tx-more-menu');
        if (existing) return existing.remove();
        document.body.insertAdjacentHTML('beforeend', `
          <div id="tx-more-menu" class="fixed inset-0 z-[120]" onclick="this.remove()">
            <div class="absolute top-14 right-3 bg-white rounded-xl shadow-2xl py-2 min-w-[220px]" onclick="event.stopPropagation()">
              <button onclick="document.getElementById('tx-more-menu').remove(); TransactionsPage.goToToday()" class="w-full text-left px-5 py-3 text-lg text-slate-800 hover:bg-slate-50">Go to today</button>
              <button onclick="document.getElementById('tx-more-menu').remove(); TransactionsPage.exportToCSV()" class="w-full text-left px-5 py-3 text-lg text-slate-800 hover:bg-slate-50">Export CSV</button>
              <button onclick="document.getElementById('tx-more-menu').remove(); TransactionsPage.resetAll()" class="w-full text-left px-5 py-3 text-lg text-slate-800 hover:bg-slate-50">Reset filters</button>
            </div>
          </div>`);
    },

    resetAll() {
        this.resetContextFilters({ period: 'years', sortBy: 'date', ascending: false, showChecked: true, showUnchecked: true,
            types: { income: true, expense: true, transfer: false } });
        this.goToToday();
    },

    // ===== MODAL LOGIC =====

    async openModal(txId = null) {
        if (!this.userId) {
            const session = await Auth.getSession();
            this.userId = session?.user?.id;
        }
        const modal = document.getElementById('tx-modal');
        if (!modal) return;

        // ถ้าเป็นการแก้ไข หรือเป็นรายการโอนเดิม ให้เปิดฟอร์มเต็มเลย
        if (txId) {
            const tx = this.transactions.find(t => String(t.id) === String(txId));
            if (!tx) return Toast.show('ไม่พบรายการ', 'error');
            this._renderFullForm(this._toFormModel(tx));
            return;
        }

        // ถ้าเป็นการเพิ่มใหม่ เริ่มที่ Step 1: เลือกประเภท
        this._renderStepType();
    },

    _today() {
        return DB._msToDate(Date.now());
    },

    _esc(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    async _ensureLookups(force = false) {
        if (!force && this.categories?.length) return;
        const [accounts, categories, cards, templates] = await Promise.all([
            DB.getAccounts(null), DB.getCategories(null), DB.getCreditCards(null), DB.getRecurrent(null)
        ]);
        this.accounts = accounts || [];
        this.categories = categories || [];
        this.cards = cards || [];
        this.templates = templates || [];
    },

    _categoryIconHtml(cat, size = 12) {
        const color = cat?.color || this._categoryColor(cat?.icon);
        const inner = Math.round(size / 2);
        return `<div class="w-${size} h-${size} rounded-full flex items-center justify-center shrink-0 shadow-sm" style="background-color:${color};color:white">
                    <i data-lucide="${this._safeIcon(cat?.icon)}" class="w-${inner} h-${inner}"></i>
                </div>`;
    },

    _categoryButtonInner(categoryId) {
        const cat = this.categories.find(c => String(c.id) === String(categoryId));
        if (!cat) {
            return `<div class="w-10 h-10 rounded-full bg-white flex items-center justify-center text-slate-500 shadow-sm"><i data-lucide="tag" class="w-5 h-5"></i></div>
                    <span class="flex-1 py-2 text-sm font-bold text-slate-400">Select category</span>
                    <i data-lucide="chevron-down" class="w-5 h-5 text-slate-400"></i>`;
        }
        const parent = this.categories.find(c => String(c.id) === String(cat.parent_id));
        return `${this._categoryIconHtml(cat, 10)}
                <span class="flex-1 py-2 text-sm font-bold text-slate-700">${parent ? this._esc(parent.name) + ' / ' : ''}${this._esc(cat.name)}</span>
                <i data-lucide="chevron-down" class="w-5 h-5 text-slate-400"></i>`;
    },

    _openCategoryPicker() {
        const modal = document.getElementById('tx-modal');
        if (!modal) return;
        this._catExpanded = new Set();
        const headerBg = this._modalType === 'income' ? '#4caf50' : '#f44336';
        document.getElementById('cat-picker')?.remove();
        modal.insertAdjacentHTML('beforeend', `
            <div id="cat-picker" class="fixed inset-0 z-[120] flex items-center justify-center p-4">
                <div class="absolute inset-0 bg-black/40" onclick="TransactionsPage._closeCategoryPicker()"></div>
                <div class="relative w-full max-w-md max-h-[85vh] bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-fade-in-up">
                    <div class="relative py-4 text-center text-white text-lg font-bold shrink-0" style="background-color:${headerBg}">Select category
                        ${!this._modalTx?.id ? `
                        <button onclick="TransactionsPage._renderStepTemplates('${this._modalType}')" class="p-2 hover:bg-white/20 rounded-full" style="position:absolute;right:12px;top:10px" title="Templates" aria-label="Templates">
                            <i data-lucide="star" class="w-5 h-5"></i>
                        </button>` : ''}
                    </div>
                    <div id="cat-picker-list" class="overflow-y-auto py-2"></div>
                </div>
            </div>`);
        this._renderCategoryList();
    },

    _renderCategoryList() {
        const list = document.getElementById('cat-picker-list');
        if (!list) return;
        const type = this._modalType === 'income' ? 'income' : 'expense';
        const cats = this.categories.filter(c => c.type === type && !DB.isTransferCategory(c.name));
        const tree = DB.buildCategoryTree(cats);
        const row = (cat, isChild) => {
            const hasKids = !isChild && cat.children?.length > 0;
            const open = hasKids && this._catExpanded.has(String(cat.id));
            return `
                <div class="flex items-center ${isChild ? 'pl-10 bg-slate-50' : ''}">
                    <button onclick="TransactionsPage._pickCategory('${cat.id}')"
                            class="flex-1 flex items-center gap-4 px-4 py-2 text-left hover:bg-slate-100 active:bg-slate-200">
                        ${this._categoryIconHtml(cat, isChild ? 10 : 12)}
                        <span class="flex-1 ${isChild ? 'text-sm' : 'text-base'} text-slate-700">${this._esc(cat.name)}</span>
                    </button>
                    ${hasKids ? `
                    <button onclick="TransactionsPage._toggleCategoryGroup('${cat.id}')" class="p-4 hover:bg-slate-100 rounded-full" aria-label="Show subcategories">
                        <i data-lucide="${open ? 'chevron-up' : 'chevron-down'}" class="w-5 h-5 text-slate-500"></i>
                    </button>` : ''}
                </div>
                ${open ? cat.children.map(sub => row(sub, true)).join('') : ''}`;
        };
        list.innerHTML = tree.length
            ? tree.map(root => row(root, false)).join('')
            : '<p class="text-center text-slate-400 py-10">ไม่มีหมวดหมู่</p>';
        lucide.createIcons();
    },

    _toggleCategoryGroup(id) {
        const key = String(id);
        if (this._catExpanded.has(key)) this._catExpanded.delete(key);
        else this._catExpanded.add(key);
        this._renderCategoryList();
    },

    _closeCategoryPicker() {
        document.getElementById('cat-picker')?.remove();
    },

    _pickCategory(id) {
        const input = document.getElementById('m-category');
        const btn = document.getElementById('m-category-btn');
        if (input) input.value = id;
        if (this._modalTx) this._modalTx.category_id = id;
        if (btn) btn.innerHTML = this._categoryButtonInner(id);
        this._closeCategoryPicker();
        lucide.createIcons();
        document.getElementById('m-amount')?.focus();
    },

    // Accounts + credit cards, the way Fast Budget lists them for an entry.
    // Hidden ones (use_account 2) are left out, except names in `keep` (the values of a row being edited).
    _entryAccounts(cardsOnly = false, keep = []) {
        const shown = x => x.use_account === undefined || x.use_account === 1 || keep.includes(x.name ?? x.bank_name);
        const cards = (this.cards || []).filter(shown).map(c => ({ name: c.bank_name, balance: -(c.outstanding_balance || 0), isCard: true }));
        const accounts = cardsOnly ? [] : (this.accounts || []).filter(shown).map(a => ({ name: a.name, balance: a.balance, isCard: false }));
        return [...accounts, ...cards].sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true, sensitivity: 'base' }));
    },

    // Existing row -> form model. Transfer-like rows open as a transfer with both sides resolved.
    _toFormModel(tx) {
        const name = tx.accounts?.name || '';
        const category = tx.categories?.name || '';
        const base = { id: tx.id, amount: tx.amount, note: tx.note, date: tx.date, date_ms: tx.date_ms, is_checked: tx.is_checked };
        if (DB.isTransferCategory(category)) {
            const isOut = tx.type === 'expense';
            return {
                ...base, type: 'transfer', category_name: category,
                account_name: isOut ? name : tx.from_or_to,
                to_account_name: isOut ? tx.from_or_to : name
            };
        }
        return { ...base, type: tx.type, category_id: tx.category_id, account_name: name, from_or_to: tx.from_or_to };
    },

    // Opens the row as a new, unsaved entry: without an id, saving inserts instead of updating
    duplicateTransaction(txId) {
        const tx = this.transactions.find(t => String(t.id) === String(txId));
        if (!tx) return Toast.show('ไม่พบรายการ', 'error');
        const { id, date_ms, is_checked, ...copy } = this._toFormModel(tx);
        document.querySelector(`.swipe-container[data-tx-id="${id}"]`)?.classList.remove('swiped');
        this._renderFullForm(copy);
    },

    // The cash account (name contains "cash"), the default place money is spent from and moved into
    _cashName() {
        return this._entryAccounts().find(a => !a.isCard && a.name.toLowerCase().includes('cash'))?.name || '';
    },

    // Opened on the cash account itself, the cash account is the destination and the source is left to pick
    async openTransfer(fromName = '', toName = '') {
        await this._ensureLookups(true);
        const cash = this._cashName();
        if (cash && !toName) {
            toName = cash;
            if (fromName === cash) fromName = '';
        }
        this._renderFullForm({ type: 'transfer', account_name: fromName, to_account_name: toName, amount: '', note: '', date: this._today() });
    },

    async openCardPayment(cardName = '') {
        await this._ensureLookups(true);
        this._renderFullForm({ type: 'transfer', payCard: true, to_account_name: cardName, amount: '', note: '', date: this._today() });
    },

    _renderStepType() {
        const modal = document.getElementById('tx-modal');
        const templates = JSON.parse(localStorage.getItem('TX_TEMPLATES') || '[]');

        modal.innerHTML = `
            <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm modal-backdrop" onclick="TransactionsPage.closeModal()"></div>
            <div class="absolute bottom-0 left-0 right-0 bg-white rounded-t-[2.5rem] shadow-2xl p-8 animate-fade-in-up max-h-[90vh] overflow-y-auto">
                <div class="w-12 h-1 bg-slate-200 rounded-full mx-auto mb-6"></div>
                
                <!-- Quick Templates Section -->
                ${templates.length > 0 ? `
                <div class="mb-8">
                    <h3 class="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">ธุรกรรมด่วน (Templates)</h3>
                    <div class="flex gap-3 overflow-x-auto pb-2 scrollbar-hide -mx-1 px-1">
                        ${templates.map(t => {
                            const cat = this.categories.find(c => c.id === t.categoryId);
                            const color = cat?.color || '#94a3b8';
                            return `
                                <button onclick="TransactionsPage.applyTemplate('${t.id}')"
                                    class="flex-none w-20 flex flex-col items-center gap-2 group">
                                    <div class="w-14 h-14 rounded-2xl flex items-center justify-center transition-all group-active:scale-95 shadow-sm"
                                         style="background-color: ${color}15; color: ${color}">
                                        <i data-lucide="${this._safeIcon(cat?.icon || 'layout-template')}" class="w-6 h-6"></i>
                                    </div>
                                    <span class="text-[10px] font-bold text-slate-500 text-center truncate w-full">${t.name}</span>
                                </button>
                            `;
                        }).join('')}
                    </div>
                </div>
                ` : ''}

                <h3 class="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">ประเภทรายการ</h3>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
                    <button onclick="TransactionsPage.handleQuickAdd('income')" class="flex flex-col items-center gap-3 p-4 rounded-2xl bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-all">
                        <div class="w-12 h-12 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                            <i data-lucide="trending-up" class="w-6 h-6"></i>
                        </div>
                        <span class="font-bold text-sm">Income</span>
                    </button>
                    <button onclick="TransactionsPage.handleQuickAdd('expense')" class="flex flex-col items-center gap-3 p-4 rounded-2xl bg-rose-50 text-rose-600 hover:bg-rose-100 transition-all">
                        <div class="w-12 h-12 rounded-full bg-rose-500 text-white flex items-center justify-center">
                            <i data-lucide="trending-down" class="w-6 h-6"></i>
                        </div>
                        <span class="font-bold text-sm">Expense</span>
                    </button>
                    <button onclick="TransactionsPage._renderFullForm({ type: 'transfer', amount: '', note: '', date: TransactionsPage._today() })"  
                            class="flex flex-col items-center gap-3 p-4 rounded-2xl bg-blue-50 text-blue-600 hover:bg-blue-100 transition-all">
                        <div class="w-12 h-12 rounded-full bg-blue-500 text-white flex items-center justify-center">
                            <i data-lucide="refresh-cw" class="w-6 h-6"></i>
                        </div>
                        <span class="font-bold text-sm">Transfer</span>
                    </button>
                    <button onclick="TransactionsPage.openCardPayment()"
                            class="flex flex-col items-center gap-3 p-4 rounded-2xl bg-violet-50 text-violet-600 hover:bg-violet-100 transition-all">
                        <div class="w-12 h-12 rounded-full bg-violet-500 text-white flex items-center justify-center">
                            <i data-lucide="credit-card" class="w-6 h-6"></i>
                        </div>
                        <span class="font-bold text-sm">Pay card</span>
                    </button>
                </div>
            </div>
        `;
        modal.classList.remove('hidden');
        lucide.createIcons();
    },

    applyTemplate(templateId) {
        const t = (this.templates || []).find(tpl => String(tpl.id) === String(templateId));
        if (!t) return;
        this._renderFullForm({
            type: t.type,
            category_id: t.category_id,
            account_name: t.account || '',
            amount: t.amount || '',
            from_or_to: t.from_or_to || '',
            note: t.note || '',
            date: this._today()
        });
        const amount = document.getElementById('m-amount');
        amount?.focus();
        amount?.select();
    },

    _renderStepTemplates(type) {
        const modal = document.getElementById('tx-modal');
        modal.classList.remove('hidden');
        const templates = this.templates || [];
        const backFn = this._modalTx
            ? `TransactionsPage._renderFullForm(TransactionsPage._modalTx)`
            : type ? `TransactionsPage._renderStepType()` : `TransactionsPage.closeModal()`;

        modal.innerHTML = `
            <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm modal-backdrop" onclick="TransactionsPage.closeModal()"></div>
            <div class="absolute bottom-0 left-0 right-0 bg-white rounded-t-[2.5rem] shadow-2xl p-6 max-h-[85vh] overflow-y-auto animate-fade-in-up">
                <div class="w-12 h-1 bg-slate-200 rounded-full mx-auto mb-4"></div>
                <div class="flex items-center gap-2 mb-4">
                    <button onclick="${backFn}" class="p-2 hover:bg-slate-100 rounded-full">
                        <i data-lucide="arrow-left" class="w-5 h-5"></i>
                    </button>
                    <h3 class="text-xl font-bold text-slate-800">Select a template</h3>
                </div>
                ${templates.length === 0 ? `
                    <div class="text-center py-12 text-slate-400">
                        <i data-lucide="star" class="w-12 h-12 mx-auto mb-3 opacity-20"></i>
                        <p class="text-sm font-medium">No templates yet</p>
                        <button onclick="TransactionsPage.closeModal(); PreferencesPage.view = 'templates'; navigate('preferences')"
                                class="mt-4 text-sm font-bold text-blue-500 hover:underline">+ Create template</button>
                    </div>
                ` : `
                    <div class="space-y-1">
                        ${templates.map(t => {
                            const cat = this.categories.find(c => String(c.id) === String(t.category_id));
                            const color = cat?.color || '#94a3b8';
                            const icon = this._safeIcon(cat?.icon || t.categories?.icon || 'layout-template');
                            const typeColors = { income: '#4caf50', expense: '#f44336', transfer: '#2196f3' };
                            const typeDot = typeColors[t.type] || '#94a3b8';
                            return `
                                <button onclick="TransactionsPage.applyTemplate('${t.id}')"
                                    class="w-full flex items-center gap-4 px-3 py-3 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-all text-left">
                                    <div class="w-12 h-12 rounded-full flex items-center justify-center shrink-0"
                                         style="background-color: ${color}; color: white">
                                        <i data-lucide="${icon}" class="w-6 h-6"></i>
                                    </div>
                                    <div class="flex-1 min-w-0">
                                        <p class="font-bold text-slate-700 truncate">${t.name}</p>
                                        <p class="text-xs text-slate-400">${t.category || ''}</p>
                                    </div>
                                    <div class="text-right shrink-0">
                                        ${t.amount ? `<p class="font-bold text-slate-800">฿${Number(t.amount).toLocaleString()}</p>` : ''}
                                        <span class="inline-block w-2 h-2 rounded-full mt-1" style="background-color:${typeDot}"></span>
                                    </div>
                                </button>
                            `;
                        }).join('')}
                    </div>
                `}
            </div>
        `;
        lucide.createIcons();
    },

    _renderFullForm(tx) {
        const modal = document.getElementById('tx-modal');
        this._modalType = tx.type;
        this._modalTx = tx;

        // กำหนดสีและข้อความตามประเภท
        const config = {
            income: { 
                title: 'New income', 
                headerBg: 'bg-[#4caf50]', 
                actionColor: 'text-[#4caf50]', 
                btnBg: 'bg-[#4caf50]',
                pastelBg: 'bg-[#f1f8e9]'
            },
            expense: { 
                title: 'New expense', 
                headerBg: 'bg-[#f44336]', 
                actionColor: 'text-[#f44336]', 
                btnBg: 'bg-[#f44336]',
                pastelBg: 'bg-[#ffebee]'
            },
            transfer: { 
                title: tx.payCard ? 'Pay credit card' : 'Transfer money', 
                headerBg: 'bg-[#2196f3]', 
                actionColor: 'text-[#2196f3]', 
                btnBg: 'bg-[#2196f3]',
                pastelBg: 'bg-[#e3f2fd]'
            }
        };
        const active = config[tx.type] || config.expense;

        const keep = [tx.account_name, tx.to_account_name].filter(Boolean);
        const sortedAccounts = this._entryAccounts(false, keep);
        const toAccounts = this._entryAccounts(!!tx.payCard, keep);
        const accountOption = (a, selectedName) =>
            `<option value="${this._esc(a.name)}" data-balance="${a.balance}" data-card="${a.isCard ? 1 : 0}" ${a.name === selectedName ? 'selected' : ''}>${this._esc(a.name)}${a.isCard ? ' (บัตร)' : ''}</option>`;

        modal.innerHTML = `
            <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm modal-backdrop" onclick="TransactionsPage.closeModal()"></div>
            <div class="fixed bottom-0 left-0 right-0 md:top-0 md:bottom-0 md:left-0 md:right-0 md:mx-auto md:w-full md:max-w-xl bg-[#f8f9fa] rounded-t-[2rem] md:rounded-none shadow-2xl overflow-hidden z-10 animate-fade-in-up h-[92vh] md:h-screen flex flex-col">
                
                <!-- HEADER -->
                <div class="${active.headerBg} px-4 py-4 flex items-center justify-between text-white shadow-md shrink-0">
                    <div class="flex items-center gap-4">
                        <button onclick="TransactionsPage.closeModal()" class="p-1 hover:bg-white/20 rounded-full transition-colors">
                            <i data-lucide="arrow-left" class="w-6 h-6"></i>
                        </button>
                        <h3 class="text-xl font-medium">${tx.id ? 'Edit ' + tx.type : active.title}</h3>
                    </div>
                    ${!tx.id ? `
                    <button onclick="TransactionsPage._renderStepTemplates('${tx.type}')" class="p-1 hover:bg-white/20 rounded-full transition-colors" title="Templates">
                        <i data-lucide="star" class="w-5 h-5"></i>
                    </button>` : ''}
                </div>

                <!-- SCROLLABLE CONTENT -->
                <div class="flex-1 overflow-y-auto p-5 space-y-6">
                    <!-- SECTION 1: AMOUNT & CATEGORY -->
                    <div class="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 space-y-5">
                        <div class="flex items-start justify-between gap-4">
                            <div class="relative flex-1">
                                <div class="absolute -top-3 left-3 px-2 bg-white text-[10px] font-bold text-slate-400 uppercase tracking-widest">Value</div>
                                <div class="flex items-center gap-2 border border-slate-200 rounded-xl px-4 py-3 focus-within:border-blue-500 transition-all">
                                    <input type="number" id="m-amount" value="${tx.amount ?? ''}" placeholder="0.00" autofocus
                                           class="w-full text-2xl font-bold text-slate-800 bg-transparent focus:outline-none font-number">
                                    <span class="text-slate-400 font-bold">฿</span>
                                </div>
                            </div>
                        </div>

                        <!-- Category Selector (Hide if transfer) -->
                        <div id="m-category-container" class="${tx.type === 'transfer' ? 'hidden' : ''}">
                            <input type="hidden" id="m-category" value="${this._esc(tx.category_id ?? '')}">
                            <button type="button" id="m-category-btn" onclick="TransactionsPage._openCategoryPicker()"
                                    class="w-full flex items-center gap-4 bg-[#f5f5f5] rounded-xl px-4 py-2 text-left">
                                ${this._categoryButtonInner(tx.category_id)}
                            </button>
                            <div class="mt-2 pl-16 text-xs text-slate-400 font-medium">
                                Total: <span class="font-bold text-slate-600">0.00 ฿</span>
                            </div>
                        </div>
                    </div>

                    <!-- SECTION 2: ACCOUNT & DATE -->
                    <div class="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 space-y-5">
                        <!-- Account Selector -->
                        <div class="flex items-center gap-4">
                            <div class="w-10 h-10 flex items-center justify-center text-slate-400">
                                <i data-lucide="${tx.type === 'transfer' ? 'arrow-down-circle' : 'landmark'}" class="w-6 h-6"></i>
                            </div>
                            <div class="flex-1 bg-[#f5f5f5] rounded-xl px-4 py-0.5">
                                <div class="text-[10px] font-bold text-slate-400 mt-1 uppercase">${tx.type === 'transfer' ? 'From:' : 'Account:'}</div>
                                <select id="m-account" onchange="TransactionsPage.updateToAccountOptions()"
                                        class="w-full bg-transparent border-none py-1.5 text-sm font-bold text-slate-700 focus:outline-none">
                                    <option value="" data-balance="0">Select account</option>
                                    ${sortedAccounts.map(a => accountOption(a, tx.account_name)).join('')}
                                </select>
                            </div>
                        </div>
                        <div id="m-account-bal-container" class="pl-14 -mt-3 text-xs font-bold text-emerald-500">
                             <span id="m-account-bal-label"></span>
                        </div>

                        <!-- Transfer To (Show if transfer) -->
                        <div id="m-transfer-container" class="${tx.type === 'transfer' ? '' : 'hidden'} space-y-5">
                            <div class="flex items-center gap-4">
                                <div class="w-10 h-10 flex items-center justify-center text-slate-400">
                                    <i data-lucide="arrow-up-circle" class="w-6 h-6"></i>
                                </div>
                                <div class="flex-1 bg-[#f5f5f5] rounded-xl px-4 py-0.5">
                                    <div class="text-[10px] font-bold text-slate-400 mt-1 uppercase">To:</div>
                                    <select id="m-account-to" onchange="TransactionsPage.updateToAccountOptions()"
                                            class="w-full bg-transparent border-none py-1.5 text-sm font-bold text-slate-700 focus:outline-none">
                                        <option value="" data-balance="0">Select destination</option>
                                        ${toAccounts.map(a => accountOption(a, tx.to_account_name)).join('')}
                                    </select>
                                </div>
                            </div>
                            <div class="pl-14 -mt-3 text-xs font-bold text-rose-500">
                                <span id="m-account-to-bal-label"></span>
                                <span id="m-card-pay-label" class="hidden ml-2 text-violet-600">จ่ายบัตรเครดิต</span>
                            </div>
                        </div>

                        <!-- Date Selector -->
                        <div class="flex items-center gap-4">
                            <div class="w-10 h-10 flex items-center justify-center text-slate-400">
                                <i data-lucide="calendar" class="w-6 h-6"></i>
                            </div>
                            <div class="flex-1 flex items-center gap-3">
                                <span class="text-sm font-medium text-slate-500 w-12">Date:</span>
                                <div class="bg-[#f5f5f5] rounded-xl px-4 py-3 flex-1">
                                    <input type="date" id="m-date" value="${tx.date}" 
                                           class="w-full bg-transparent border-none text-sm font-bold text-slate-700 focus:outline-none">
                                </div>
                            </div>
                        </div>

                        <!-- From/To Optional (Hide if transfer) -->
                        <div id="m-from-to-container" class="${tx.type === 'transfer' ? 'hidden' : ''} flex items-center gap-4">
                            <div class="w-10 h-10 flex items-center justify-center text-slate-400">
                                <i data-lucide="user" class="w-6 h-6"></i>
                            </div>
                            <div class="flex-1 border border-slate-200 rounded-xl px-4 py-3">
                                <input type="text" id="m-from-to" value="${this._esc(tx.from_or_to)}"  
                                       placeholder="${tx.type === 'income' ? 'From (Optional)' : 'To (Optional)'}" 
                                       class="w-full bg-transparent border-none text-sm font-medium text-slate-700 focus:outline-none">
                            </div>
                        </div>

                        <!-- Note Selector -->
                        <div class="flex items-center gap-4">
                            <div class="w-10 h-10 flex items-center justify-center text-slate-400">
                                <i data-lucide="edit-3" class="w-6 h-6"></i>
                            </div>
                            <div class="flex-1 border border-slate-200 rounded-xl px-4 py-3">
                                <input type="text" id="m-note" value="${this._esc(tx.note)}" placeholder="Notes (Optional)"  
                                       class="w-full bg-transparent border-none text-sm font-medium text-slate-700 focus:outline-none">
                            </div>
                        </div>

                        <!-- Checked Switch -->
                        <div class="flex items-center justify-between pl-14">
                            <span class="text-sm font-medium text-slate-500">Checked</span>
                            <label class="relative inline-flex items-center cursor-pointer">
                                <input type="checkbox" id="m-checked" class="sr-only peer" ${(tx.id ? tx.is_checked : (tx.is_checked ?? window.Prefs?.get('newtx.checked', false))) ? 'checked' : ''}>
                                <div class="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:${active.headerBg.replace('bg-', 'bg')}"></div>
                            </label>
                        </div>
                    </div>

                    <!-- SECTION 3: SCHEDULE -->
                    <div class="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 flex items-center justify-between opacity-60">
                        <div class="flex items-center gap-4">
                            <i data-lucide="calendar-clock" class="w-6 h-6 text-slate-400"></i>
                            <span class="text-sm font-medium text-slate-700">Scheduled ${tx.type === 'transfer' ? 'transfer' : 'expense'} <i data-lucide="pickaxe" class="w-3.5 h-3.5 text-amber-500 inline-block ml-1"></i></span>
                        </div>
                        <label class="relative inline-flex items-center cursor-not-allowed">
                            <input type="checkbox" class="sr-only peer" disabled>
                            <div class="w-11 h-6 bg-slate-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
                        </label>
                    </div>

                </div>

                <!-- FOOTER BUTTONS -->
                <div class="p-6 bg-white border-t border-slate-100 grid ${tx.id ? 'grid-cols-3' : 'grid-cols-2'} gap-4 shrink-0">
                    <button onclick="TransactionsPage.closeModal()"
                            class="py-4 border border-slate-300 rounded-full font-bold text-slate-500 hover:bg-slate-50 active:scale-95 transition-all">
                        CANCEL
                    </button>
                    ${tx.id ? `<button onclick="TransactionsPage.deleteTransaction('${tx.id}')"
                            class="py-4 border border-rose-300 rounded-full font-bold text-rose-500 hover:bg-rose-50 active:scale-95 transition-all">
                        DELETE
                    </button>` : ''}
                    <button id="m-save-btn" onclick="TransactionsPage.saveTransaction('${tx.id || ''}')"  
                            class="py-4 ${active.btnBg} text-white rounded-full font-bold shadow-lg active:scale-95 transition-all uppercase tracking-widest">
                        SAVE
                    </button>
                </div>
            </div>
        `;
        modal.classList.remove('hidden');
        lucide.createIcons();
        
        // Initial balance update
        this.updateToAccountOptions();
    },

    updateToAccountOptions() {
        const fromSelect = document.getElementById('m-account');
        const toSelect = document.getElementById('m-account-to');
        const fromId = fromSelect.value;
        
        // Update balance labels
        const fromOpt = fromSelect.options[fromSelect.selectedIndex];
        const fromBal = fromOpt ? parseFloat(fromOpt.dataset.balance || 0) : 0;
        const fromBalLabel = document.getElementById('m-account-bal-label');
        if (fromBalLabel) {
            fromBalLabel.textContent = fromId ? `(Balance: ฿${Math.round(fromBal).toLocaleString()})` : '';
            fromBalLabel.className = fromBal < 0 ? 'text-rose-500 ml-1' : 'text-blue-500 ml-1';
        }

        if (!toSelect) return;

        const toOpt = toSelect.options[toSelect.selectedIndex];
        const toBal = toOpt ? parseFloat(toOpt.dataset.balance || 0) : 0;
        const cardLabel = document.getElementById('m-card-pay-label');
        if (cardLabel) cardLabel.classList.toggle('hidden', toOpt?.dataset.card !== '1');
        const toBalLabel = document.getElementById('m-account-to-bal-label');
        if (toBalLabel) {
            toBalLabel.textContent = toSelect.value ? `(Balance: ฿${Math.round(toBal).toLocaleString()})` : '';
        }

        const options = toSelect.querySelectorAll('option');
        options.forEach(opt => {
            if (!opt.value) return; 
            if (opt.value === fromId) {
                opt.disabled = true;
                opt.classList.add('hidden');
                if (toSelect.value === fromId) toSelect.value = '';
            } else {
                opt.disabled = false;
                opt.classList.remove('hidden');
            }
        });
    },

    setModalType(type) {
        const incBtn = document.getElementById('m-type-income');
        const expBtn = document.getElementById('m-type-expense');
        const transBtn = document.getElementById('m-type-transfer');
        
        const catContainer = document.getElementById('m-category-container');
        const transContainer = document.getElementById('m-transfer-container');
        const normalContainer = document.getElementById('m-normal-account-container');
        const dateContainer = document.getElementById('m-date-container');
        const datePlaceholder = document.getElementById('m-date-transfer-placeholder');
        const accountLabel = document.getElementById('m-account-label');

        this._modalType = type;

        if (incBtn) incBtn.className = 'flex-1 py-3 text-sm font-bold rounded-xl transition-all text-slate-500 hover:bg-white/50';
        if (expBtn) expBtn.className = 'flex-1 py-3 text-sm font-bold rounded-xl transition-all text-slate-500 hover:bg-white/50';
        if (transBtn) transBtn.className = 'flex-1 py-3 text-sm font-bold rounded-xl transition-all text-slate-500 hover:bg-white/50';

        if (catContainer) catContainer.classList.remove('hidden');
        if (transContainer) transContainer.classList.add('hidden');
        if (normalContainer) normalContainer.classList.remove('grid-cols-1');
        if (normalContainer) normalContainer.classList.add('grid-cols-2');
        if (dateContainer) dateContainer.classList.remove('hidden');
        if (accountLabel) accountLabel.innerText = 'ACCOUNT';
        
        // Move date back if needed
        if (dateContainer && normalContainer && dateContainer.parentElement !== normalContainer) {
            normalContainer.prepend(dateContainer);
        }

        if (type === 'income') {
            if (incBtn) incBtn.className = 'flex-1 py-3 text-sm font-bold rounded-xl transition-all bg-emerald-500 text-white shadow-lg';
        } else if (type === 'expense') {
            if (expBtn) expBtn.className = 'flex-1 py-3 text-sm font-bold rounded-xl transition-all bg-rose-500 text-white shadow-lg';
        } else if (type === 'transfer') {
            if (transBtn) transBtn.className = 'flex-1 py-3 text-sm font-bold rounded-xl transition-all bg-blue-500 text-white shadow-lg';
            if (catContainer) catContainer.classList.add('hidden');
            if (transContainer) transContainer.classList.remove('hidden');
            if (normalContainer) {
                normalContainer.classList.remove('grid-cols-2');
                normalContainer.classList.add('grid-cols-1'); // From Account full width
            }
            if (accountLabel) accountLabel.innerText = 'FROM ACCOUNT';
            
            // Move date to under To Account
            if (dateContainer && datePlaceholder) {
                datePlaceholder.appendChild(dateContainer);
            }
        }
    },

    closeModal() {
        const modal = document.getElementById('tx-modal');
        if (modal) modal.classList.add('hidden');
        this._afterSave = null;
    },

    async saveTransaction(id) {
        const tx = this._modalTx || {};
        const type = this._modalType || 'expense';
        const amount = parseFloat(document.getElementById('m-amount').value);
        const account = document.getElementById('m-account').value;
        const date = document.getElementById('m-date').value;
        const note = document.getElementById('m-note').value;
        const checked = document.getElementById('m-checked')?.checked || false;
        if (!amount || amount <= 0 || !account || !date) {
            return Toast.show('กรุณากรอกจำนวนเงิน บัญชี และวันที่ให้ครบ', 'error');
        }

        let request;
        if (type === 'transfer') {
            const to = document.getElementById('m-account-to').value;
            if (!to) return Toast.show('กรุณาเลือกบัญชีปลายทาง', 'error');
            if (to === account) return Toast.show('บัญชีต้นทางและปลายทางต้องไม่เป็นบัญชีเดียวกัน', 'error');
            request = DB.saveTransfer({
                id: id || null, from: account, to, amount, note, date, date_ms: tx.date_ms, checked,
                category: tx.category_name === 'CCARD_Monthly_Bill' ? tx.category_name : null
            });
        } else {
            const categoryId = document.getElementById('m-category').value;
            const category = this.categories.find(c => String(c.id) === String(categoryId));
            if (!category) return Toast.show('กรุณาเลือกหมวดหมู่', 'error');
            request = DB.saveEntry({
                id: id || null, type, amount, category: category.name, account,
                from_or_to: document.getElementById('m-from-to')?.value || '',
                note, date, date_ms: tx.date_ms, checked
            });
        }

        const saveBtn = document.getElementById('m-save-btn');
        if (saveBtn) saveBtn.disabled = true;
        try {
            const { error } = await request;
            if (error) return Toast.show('บันทึกไม่สำเร็จ: ' + error.message, 'error');
            Toast.show(id ? 'อัปเดตรายการสำเร็จ' : 'บันทึกรายการสำเร็จ', 'success');
            const afterSave = this._afterSave;
            this.closeModal();
            await afterSave?.();
            await this._afterWrite();
        } catch (err) {
            console.error('Save error:', err);
            Toast.show('บันทึกไม่สำเร็จ: ' + err.message, 'error');
        } finally {
            if (saveBtn) saveBtn.disabled = false;
        }
    },

    async deleteTransaction(id) {
        const tx = this.transactions?.find(t => String(t.id) === String(id));
        const isTransfer = DB.isTransferCategory(tx?.categories?.name);
        if (!confirm(isTransfer ? 'ลบรายการโอนนี้? (จะลบทั้งฝั่งต้นทางและปลายทาง)' : 'ลบรายการนี้?')) return;
        try {
            const { error } = await DB.deleteEntry(id);
            if (error) return Toast.show('ลบไม่สำเร็จ: ' + error.message, 'error');
            Toast.show('ลบรายการแล้ว', 'success');
            this.closeModal();
            await this._afterWrite();
        } catch (err) {
            console.error('Delete error:', err);
            Toast.show('ลบไม่สำเร็จ: ' + err.message, 'error');
        }
    },

    async _afterWrite() {
        const page = window.location.hash.substring(1) || 'overview';
        if (page === 'transactions') return this.refresh();
        if (page === 'summary') return SummaryPage.refresh();
        await navigate(page, false);
    },

    handleRowClick(e, txId) {
        // ถ้ากำลัง swipe อยู่ ไม่ต้องเปิด modal
        const container = e.currentTarget.closest('.swipe-container');
        if (container.classList.contains('swiped')) {
            container.classList.remove('swiped');
            return;
        }
        this.openModal(txId);
    },

    handleSwipeStart(e) {
        this._touchX = e.touches[0].clientX;
        this._activeSwipeContainer = e.currentTarget.closest('.swipe-container');
    },

    handleSwipeMove(e) {
        if (!this._touchX || !this._activeSwipeContainer) return;
        const currentX = e.touches[0].clientX;
        const diffX = currentX - this._touchX;
        
        // ถ้า swipe ซ้าย (diffX < 0) ให้เตรียมโชว์ปุ่มลบ
        if (diffX < -30) {
            this._activeSwipeContainer.classList.add('swiped');
        } else if (diffX > 30) {
            this._activeSwipeContainer.classList.remove('swiped');
        }
    },

    handleSwipeEnd() {
        this._touchX = null;
        this._activeSwipeContainer = null;
    },

    // PC Mouse Support
    handleMouseDown(e) {
        this._isMouseDown = true;
        this._touchX = e.clientX;
        this._activeSwipeContainer = e.currentTarget.closest('.swipe-container');
    },

    handleMouseMove(e) {
        if (!this._isMouseDown) return;
        const currentX = e.clientX;
        const diffX = currentX - this._touchX;
        if (diffX < -30) {
            this._activeSwipeContainer.classList.add('swiped');
        } else if (diffX > 30) {
            this._activeSwipeContainer.classList.remove('swiped');
        }
    },

    handleMouseUp() {
        this._isMouseDown = false;
        this._touchX = null;
        this._activeSwipeContainer = null;
    },

    async refresh() {
        const container = document.getElementById('page-content');
        if (container) {
            container.innerHTML = await this.render(this.userId);
            if (window.lucide) lucide.createIcons();
        }
    },

    async exportToCSV() {
        try {
            if (this.totalCount === 0) {
                Toast.show('ไม่พบข้อมูลสำหรับการ Export', 'warning');
                return;
            }

            Toast.show('กำลังเตรียมไฟล์ CSV...', 'info');
            
            const data = this.transactions;

            // 2. Format CSV Header & Rows
            const headers = ['Date', 'Type', 'Category', 'Account', 'To_Account', 'From/To', 'Note', 'Amount', 'Checked'];
            const rows = data.map(tx => [
                tx.date,
                tx.type,
                tx.categories?.name || '-',
                tx.accounts?.name || '-',
                tx.to_accounts?.name || '-', 
                tx.from_or_to || '-',
                tx.note || '-',
                tx.amount,
                tx.is_checked ? 'Checked' : 'Unchecked'
            ]);

            // 3. Convert to CSV String
            const csvContent = [
                headers.join(','),
                ...rows.map(row => row.map(val => {
                    const str = String(val === null || val === undefined ? '' : val);
                    return `"${str.replace(/"/g, '""')}"`;
                }).join(','))
            ].join('\n');

            // 4. Handle Thai Encoding (UTF-8 BOM)
            const BOM = '\uFEFF';
            const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
            
            // 5. Trigger Download
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const dateStr = new Date().toISOString().split('T')[0];
            link.setAttribute('href', url);
            link.setAttribute('download', `transactions_export_${dateStr}.csv`);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            Toast.show('Export สำเร็จ', 'success');
        } catch (error) {
            console.error('Export Error:', error);
            Toast.show('เกิดข้อผิดพลาดในการ Export', 'error');
        }
    },

    _renderHeaderActions() {
        const btn = (fn, icon, label, active = false) => `
            <button onclick="${fn}" title="${label}" aria-label="${label}"
                class="p-2.5 text-white hover:bg-white/10 rounded-full transition-colors relative">
                <i data-lucide="${icon}" class="w-6 h-6"></i>
                ${active ? '<span class="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-amber-300 rounded-full"></span>' : ''}
            </button>`;
        const f = this.filters;
        const filtered = f.period !== 'years' || f.sortBy !== 'date' || f.ascending || !f.showChecked || !f.showUnchecked
            || !f.types.income || !f.types.expense || f.types.transfer;
        const byValue = f.sortBy === 'amount';
        const sortIcon = byValue ? (f.ascending ? 'arrow-up-narrow-wide' : 'arrow-down-wide-narrow') : 'calendar-days';
        const sortLabel = byValue ? (f.ascending ? 'เรียงตามยอด (มี +/-): น้อยไปมาก' : 'เรียงตามยอด (มี +/-): มากไปน้อย') : 'เรียงตามวันที่';
        return btn('TransactionsPage.openSearch()', 'search', 'Search', this._hasSearch())
            + btn('TransactionsPage.cycleSort()', sortIcon, sortLabel + ' (กดเพื่อสลับ)', byValue)
            + btn('TransactionsPage.openFilter()', 'list-filter', 'Filter', filtered)
            + btn('TransactionsPage.toggleMoreMenu()', 'more-vertical', 'More options');
    },

    updateHeaderActions() {
        const container = document.getElementById('tx-header-actions');
        if (container) {
            container.innerHTML = this._renderHeaderActions();
            if (window.lucide) lucide.createIcons();
        }
    }
};
