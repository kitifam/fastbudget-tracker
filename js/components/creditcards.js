// ===================================================
// Credit Cards Component — จัดการบัตรเครดิต
// แสดงวงเงิน, ยอดค้าง, วันตัดรอบ, วันครบกำหนด
// ===================================================

const CreditCardsPage = {
  cards: [],
  accounts: [],
  userId: null,
  sortBy: 'due',
  sortOrder: 'asc',
  showHidden: false,

  // ===== RENDER หน้าหลัก =====

  async render(userId) {
    this.userId = userId;

    const [rawCards, accounts] = await Promise.all([
      DB.getCreditCards(userId),
      DB.getAccounts(userId)
    ]);

    this.accounts = accounts;

    // Split active (use_account=1) and hidden (use_account=2)
    const activeCards = rawCards.filter(c => c.use_account === 1);
    const hiddenCards  = rawCards.filter(c => c.use_account !== 1);
    if (!hiddenCards.length) this.showHidden = false;
    this.cards = activeCards;
    this._allCards = rawCards;

    // Build display list
    let activeDisplay = activeCards.map(c => ({...c, _hidden: false}));
    let hiddenDisplay  = hiddenCards.map(c => ({...c, _hidden: true}));

    // Sort each group
    const sortFn = (a, b) => {
      let comparison = 0;
      if (this.sortBy === 'bank') {
        comparison = a.bank_name.localeCompare(b.bank_name);
      } else if (this.sortBy === 'due') {
        const dueA = this._cycle(a)?.daysLeft ?? Infinity;
        const dueB = this._cycle(b)?.daysLeft ?? Infinity;
        comparison = dueA - dueB;
      } else if (this.sortBy === 'balance') {
        const balA = Math.abs(parseFloat(a.accounts?.balance || 0));
        const balB = Math.abs(parseFloat(b.accounts?.balance || 0));
        comparison = balA - balB;
      } else if (this.sortBy === 'statement') {
        const stmtA = this._getNextDueDate(a.statement_date).daysLeft ?? Infinity;
        const stmtB = this._getNextDueDate(b.statement_date).daysLeft ?? Infinity;
        comparison = stmtA - stmtB;
      }
      return this.sortOrder === 'asc' ? comparison : -comparison;
    };
    activeDisplay.sort(sortFn);
    hiddenDisplay.sort(sortFn);

    // Show either Normal or Hidden cards; the summary follows what is shown
    const displayCards = this.showHidden ? hiddenDisplay.map(c => ({ ...c, _hidden: false })) : activeDisplay;
    const shownCards = this.showHidden ? hiddenCards : activeCards;

    const totalLimit = shownCards.reduce((s, c) => s + (c.credit_limit || 0), 0);
    const totalUsed  = shownCards.reduce((s, c) => s + Math.abs(parseFloat(c.accounts?.balance || 0)), 0);
    const totalAvail = totalLimit - totalUsed;

    const hiddenCount = hiddenCards.length;

    return `
        <div class="page-transition">
          <!-- Mobile header -->
          <div class="lg:hidden bg-blue-600 -mx-2 sm:-mx-4 md:-mx-6 -mt-2 sm:-mt-4 md:-mt-6 px-4 py-3 mb-5 flex items-center justify-between shadow-md">
            <h1 class="text-white font-bold text-lg">Credit Cards</h1>
          </div>
          ${this._renderSummary(totalLimit, totalUsed, totalAvail)}

          <div class="flex flex-col gap-4">
            <div class="flex items-center justify-between gap-2">
               <div class="flex items-center gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
               ${['custom', 'bank', 'due', 'balance', 'statement'].map(key => {
      const meta = { custom: ['grip-vertical', 'จัดเรียงเอง'], bank: ['landmark', 'เรียงตามธนาคาร'], due: ['calendar-clock', 'เรียงตามวันครบกำหนด'], balance: ['banknote', 'เรียงตามยอดค้าง'], statement: ['receipt', 'เรียงตามวันตัดรอบ'] }[key];
      const isActive = this.sortBy === key;
      return `
                   <button onclick="CreditCardsPage.setSort('${key}')" title="${meta[1]}" aria-label="${meta[1]}"
                     class="w-8 h-8 rounded-full flex items-center justify-center transition-all
                     ${isActive ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}">
                     <i data-lucide="${meta[0]}" class="w-4 h-4"></i>
                   </button>
                 `;
    }).join('')}
               <button onclick="CreditCardsPage.toggleOrder()" title="${this.sortOrder === 'asc' ? 'น้อยไปมาก' : 'มากไปน้อย'}" aria-label="สลับลำดับการเรียง"
                 class="w-8 h-8 rounded-full flex items-center justify-center border-l border-slate-200 text-slate-500 hover:text-blue-500 transition-colors">
                 <i data-lucide="${this.sortOrder === 'asc' ? 'sort-asc' : 'sort-desc'}" class="w-4 h-4"></i>
               </button>
               </div>
               ${hiddenCount > 0 ? `
                 <div class="flex items-center gap-1 p-1 rounded-full bg-white border border-slate-200 shadow-sm">
                   <button onclick="if (CreditCardsPage.showHidden) CreditCardsPage.toggleHidden()" title="บัตร Normal" aria-label="แสดงบัตร Normal"
                     class="w-8 h-8 rounded-full flex items-center justify-center transition-all ${this.showHidden ? 'text-slate-500 hover:bg-slate-100' : 'bg-blue-500 text-white shadow-sm'}">
                     <i data-lucide="eye" class="w-4 h-4"></i>
                   </button>
                   <button onclick="if (!CreditCardsPage.showHidden) CreditCardsPage.toggleHidden()" title="บัตร Hidden (${hiddenCount})" aria-label="แสดงบัตร Hidden"
                     class="h-8 pl-2 pr-2.5 rounded-full flex items-center gap-1 text-xs font-bold transition-all ${this.showHidden ? 'bg-blue-500 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}">
                     <i data-lucide="eye-off" class="w-4 h-4"></i>${hiddenCount}
                   </button>
                 </div>
               ` : ''}
            </div>

          </div>

          <div id="cc-grid" class="flex flex-col gap-3 mt-6 max-w-3xl">
            ${displayCards.length > 0
        ? displayCards.map(c => this._renderCard(c)).join('')
        : this._renderEmpty()
      }
          </div>
        </div>
      `;
  },

  // ===== SUMMARY =====

  _renderSummary(totalLimit, totalUsed, totalAvail) {
    const usedPct = totalLimit > 0 ? Math.round((totalUsed / totalLimit) * 100) : 0;

    const cell = (icon, color, label, value, valueClass) => `
      <div class="flex-1 min-w-0 px-2 sm:px-3 py-2">
        <span class="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-widest truncate">
          <i data-lucide="${icon}" class="w-3.5 h-3.5 ${color} shrink-0"></i>${label}
        </span>
        <span class="block text-base sm:text-2xl font-bold font-number truncate ${valueClass}">${value}</span>
      </div>`;

    return `
        <div class="bg-white rounded-xl border-2 border-slate-100 p-2 sm:p-3 mb-6 flex items-center gap-2 sm:gap-3"
             title="วงเงินรวม ${Format.money(totalLimit)}">
          ${cell('trending-down', 'text-red-500', `ยอดค้างชำระ (${usedPct}%)`, Format.money(totalUsed), 'text-red-500')}
          <span class="w-px self-stretch bg-slate-200"></span>
          ${cell('check-circle', 'text-emerald-500', 'เครดิตคงเหลือ', Format.money(totalAvail), 'text-emerald-600')}
        </div>
      `;
  },

  // ===== CREDIT CARD (แบบการ์ดคล้ายบัตรจริง) =====

  _renderCard(card) {
    const balance = Math.abs(parseFloat(card.accounts?.balance || 0));
    const color = card.use_account !== 1 ? '#9ca3af' : this._getAutoBankColor(card.bank_name, card.accounts?.color);
    const tone = cardTone(color);
    const cycle = this._cycle(card);
    const urgent = cycle && cycle.daysLeft < 7;
    const dueText = cycle
      ? `ครบกำหนด ${this._mdy(cycle.bill)} <span class="ml-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${urgent ? 'bg-red-600 text-white shadow' : tone.chip}">${cycle.daysLeft === 0 ? 'วันนี้' : `อีก ${cycle.daysLeft} วัน`}</span>`
      : 'ตัดอัตโนมัติ';
    const btn = (fn, icon, label) => `
      <button onclick="event.stopPropagation(); CreditCardsPage.${fn}" title="${label}" aria-label="${label}"
        class="w-8 h-8 rounded-lg ${tone.btn} flex items-center justify-center transition-colors">
        <i data-lucide="${icon}" class="w-4 h-4"></i>
      </button>`;

    return `
      <div onclick="CreditCardsPage.viewTransactions('${card.account_id}')"
        class="rounded-2xl px-4 py-3 ${tone.text} shadow-md cursor-pointer transition-transform hover:scale-[1.01]"
        style="background: linear-gradient(135deg, ${color}, ${color}EE)">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-lg font-bold leading-snug break-words min-w-0 flex items-center gap-2">
            ${BankBrand.badge(card.bank_name, { icon: 'credit-card' })}<span class="min-w-0">${SettingsPage.esc(card.bank_name)}</span>
          </h3>
          <p class="text-lg font-bold font-number whitespace-nowrap" title="ยอดค้างชำระ">${Format.money(balance)}</p>
        </div>
        <div class="flex items-center justify-between gap-3 mt-2">
          <div class="min-w-0 text-xs leading-relaxed">
            <p class="truncate">${dueText}</p>
            ${cycle ? `<p class="opacity-75 truncate">รอบ ${this._md(cycle.start)}-${this._md(cycle.end)}</p>` : ''}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${btn(`addExpense('${card.id}')`, 'plus', 'Add expense')}
            ${btn(`openPaymentModal('${card.id}')`, 'banknote', 'Payment')}
            ${btn(`openDetails('${card.id}')`, 'eye', 'Details')}
            ${btn(`openOptions('${card.id}')`, 'more-vertical', 'Options')}
          </div>
        </div>
      </div>
    `;
  },

  _mdy(d) {
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
  },

  _md(d) {
    return `${d.getDate()}/${d.getMonth() + 1}`;
  },

  // Next bill = the next "payment day" from today (never more than 31 days away).
  // Its statement period is the one that closed before it: from the last "starting day" up to the bill, minus one month, to the day before.
  _cycle(card) {
    const startDay = card.statement_date, payDay = card.due_date;
    if (!startDay || startDay <= 0 || !payDay || payDay <= 0) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayIn = (y, m, d) => new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
    let bill = dayIn(today.getFullYear(), today.getMonth(), payDay);
    if (bill < today) bill = dayIn(today.getFullYear(), today.getMonth() + 1, payDay);
    let next = dayIn(bill.getFullYear(), bill.getMonth(), startDay);
    if (next > bill) next = dayIn(bill.getFullYear(), bill.getMonth() - 1, startDay);
    const end = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
    const start = dayIn(next.getFullYear(), next.getMonth() - 1, startDay);
    const daysLeft = Math.round((bill - today) / 86400000);
    return { start, end, bill, daysLeft };
  },

  _card(id) {
    return this._allCards.find(c => String(c.id) === String(id));
  },

  addExpense(id) {
    TransactionsPage.handleQuickAdd('expense', this._card(id)?.bank_name || null);
  },

  openOptions(id) {
    const card = this._card(id);
    if (!card) return;
    const item = (icon, color, label, fn) => `
      <button onclick="${fn}" class="w-full flex items-center gap-6 px-8 py-4 hover:bg-slate-50 text-left text-lg text-slate-800">
        <i data-lucide="${icon}" class="w-8 h-8 ${color} shrink-0"></i>${label}</button>`;
    const modal = document.getElementById('cc-modal');
    modal.className = 'fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="CreditCardsPage.closeModal()"></div>
      <div class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto py-6 animate-fade-in-up">
        <h3 class="text-center text-2xl font-bold text-slate-800 mb-3 px-6">${SettingsPage.esc(card.bank_name)}</h3>
        ${item('arrow-right-left', 'text-emerald-500', 'Transfer money', `CreditCardsPage.transferFrom('${card.id}')`)}
        ${item('pencil', 'text-blue-500', 'Edit credit card', `CreditCardsPage.closeModal(); SettingsPage.openCardForm(${card.id})`)}
        ${item('archive', 'text-slate-600', 'Archive', `CreditCardsPage.archive('${card.id}')`)}
        ${item('trash-2', 'text-red-600', 'Delete credit card', `CreditCardsPage.closeModal(); SettingsPage.deleteItem('card', ${card.id})`)}
      </div>`;
    lucide.createIcons();
  },

  transferFrom(id) {
    this.closeModal();
    TransactionsPage.openTransfer(this._card(id)?.bank_name || '', '');
  },

  async archive(id) {
    const row = DB.getManageCards().find(c => String(c.id) === String(id));
    if (!row || !confirm(`Archive "${row.name}"?\n\nบัตรจะถูกปิด (เปิดใหม่ได้ที่ Settings > บัตรเครดิต)`)) return;
    const { error } = await DB.saveCard({
      id: row.id, name: row.name, associated_account: row.associated_account, amount_limit: row.amount_limit,
      starting_day: row.starting_day, payment_day: row.payment_day, interest_rate: row.interest_rate,
      use_account: 0, notes: row.notes || ''
    });
    if (error) return Toast.show(error.message, 'error');
    Toast.show('Archive แล้ว', 'success');
    this.closeModal();
    await this.refresh();
  },

  // ===== DETAILS =====

  openDetails(id) {
    const card = this._card(id);
    if (!card) return;
    const info = DB._query('SELECT COALESCE(creation_date, creation_time_ms) AS created FROM credit_cards WHERE _id = ?', [card.id])[0] || {};
    const lastUsed = DB._query('SELECT MAX(date) AS d FROM income_or_expense WHERE account = ?', [card.bank_name])[0]?.d;
    const cycle = this._cycle(card);
    const due = Math.abs(parseFloat(card.accounts?.balance || 0));
    const money = v => '฿' + (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const now = new Date();
    const months = [];
    const ph = DB.TRANSFER_CATEGORIES.map(() => '?').join(',');
    for (let i = 6; i >= 0; i--) {
      const s = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const e = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
      const v = DB._query(`SELECT COALESCE(SUM(value), 0) AS v FROM income_or_expense
                           WHERE account = ? AND i_e = 0 AND date >= ? AND date <= ? AND category NOT IN (${ph})`,
                          [card.bank_name, s.getTime(), e.getTime(), ...DB.TRANSFER_CATEGORIES])[0].v;
      months.push({ label: `${String(s.getMonth() + 1).padStart(2, '0')}/${String(s.getFullYear()).slice(2)}`,
                    title: s.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), value: v });
    }
    const max = Math.max(...months.map(m => m.value), 1);
    const bars = months.map(m => `
      <div class="flex-1 flex flex-col items-center justify-end gap-1 h-full">
        <span class="text-[11px] text-slate-700">${Math.round(m.value).toLocaleString('en-US')}</span>
        <div class="w-full max-w-[40px] rounded-t-lg bg-[#f44336]" style="height:${(m.value / max) * 100}%"></div>
        <span class="text-[11px] text-slate-600">${m.label}</span>
      </div>`).join('');
    const line = (icon, label, value, cls = 'text-slate-800') => `
      <div class="flex items-center gap-4 py-1.5"><i data-lucide="${icon}" class="w-7 h-7 text-slate-800 shrink-0"></i>
        <span class="flex-1 text-lg text-slate-800">${label}</span><span class="text-lg text-right ${cls}">${value}</span></div>`;
    const fmtMs = ms => ms ? this._mdy(new Date(ms)) : '-';

    const modal = document.getElementById('cc-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="CreditCardsPage.closeModal()"></div>
      <div class="relative w-full max-w-lg max-h-[95vh] overflow-y-auto rounded-3xl shadow-2xl" style="background: linear-gradient(180deg, #2196f3 0px, #90caf9 260px, #eef2f7 520px)">
        <div class="flex items-center gap-3 px-4 pt-4">
          <button onclick="CreditCardsPage.closeModal()" class="p-1 text-white hover:bg-white/20 rounded-full" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>
          <h2 class="flex-1 text-center text-white text-2xl font-bold pr-8">${SettingsPage.esc(card.bank_name)} (THB)</h2>
        </div>
        <div class="p-3 space-y-3">
          <div class="bg-white rounded-3xl px-5 py-4">
            ${line('hand-coins', 'Amount due:', money(due), due > 0 ? 'text-[#e53935] font-bold' : 'text-[#2e9e3e] font-bold')}
            ${line('banknote', 'Account:', SettingsPage.esc(card.associated_account || '-'))}
            ${line('credit-card', 'Limit:', money(card.credit_limit || 0))}
            ${line('percent', 'Interest rate:', `${(card.interest_rate || 0).toFixed(2)} %`)}
            ${line('calendar-sync', 'Starting day:', card.statement_date || '-')}
            ${line('calendar-check', 'Payment day:', card.due_date || '-')}
            ${cycle ? `<p class="text-center text-slate-500 leading-snug my-1">Period: ${this._mdy(cycle.start)} - ${this._mdy(cycle.end)}<br>
              Monthly credit card bill: ${this._mdy(cycle.bill)} (อีก ${cycle.daysLeft} วัน)</p>` : ''}
            ${line('calendar', 'Creation date:', fmtMs(info.created))}
            ${line('calendar-clock', 'Last used:', fmtMs(lastUsed))}
          </div>
          <div class="bg-[#eef6fd] rounded-3xl p-4">
            <div class="flex items-end gap-2 h-48 border-b-2 border-slate-400">${bars}</div>
          </div>
          <div class="bg-white rounded-3xl overflow-hidden">
            <p class="text-center text-xl font-bold text-slate-800 pt-4 pb-2">Expenses</p>
            ${[...months].reverse().map(m => `
              <div class="flex items-center justify-between px-5 py-3 border-t border-slate-100">
                <span class="text-lg text-slate-800">${m.title}</span>
                <span class="text-lg ${m.value ? 'text-[#e53935]' : 'text-slate-800'}">${money(-m.value)}</span>
              </div>`).join('')}
          </div>
        </div>
      </div>`;
    lucide.createIcons();
  },

  // คำนวณวันครบกำหนดถัดไป (null-safe: null/0/-1 = Autopay)
  _getNextDueDate(dueDay) {
    if (!dueDay || dueDay <= 0) {
      return { nextDue: null, daysLeft: Infinity, isAutopay: true };
    }
    const now = new Date();
    let nextDue = new Date(now.getFullYear(), now.getMonth(), dueDay);

    // ถ้าวันครบกำหนดผ่านไปแล้วเดือนนี้ → ดูเดือนหน้า
    if (nextDue <= now) {
      nextDue = new Date(now.getFullYear(), now.getMonth() + 1, dueDay);
    }

    const diffMs = nextDue - now;
    const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    return { nextDue, daysLeft, isAutopay: false };
  },

  // ===== EMPTY STATE =====

  _renderEmpty() {
    return `
        <div class="col-span-full bg-white rounded-xl shadow-sm p-12
                    flex flex-col items-center text-center">
          <div class="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mb-4">
            <i data-lucide="credit-card" class="w-8 h-8 text-slate-300"></i>
          </div>
          <h3 class="font-semibold text-slate-700 mb-2">ไม่พบบัตรเครดิตใน Fast Budget DB</h3>
          <p class="text-sm text-slate-400">ตรวจสอบว่าไฟล์ .bak มีข้อมูลในตาราง credit_cards</p>
        </div>
      `;
  },

  // ===== MODAL =====

  async openModal(editId = null) {
    if (!this.userId) {
      const session = await Auth.getSession();
      this.userId = session?.user?.id;
    }
    const modal = document.getElementById('cc-modal');
    let card = null;

    if (editId) {
      card = this.cards.find(c => c.id === editId);
    }

    const isEdit = !!card;

    // บัญชีประเภท credit_card ที่มีอยู่แล้ว
    const ccAccounts = this.accounts.filter(a => a.type === 'credit_card');

    // บัญชี credit_card ที่ยังไม่ถูกเชื่อมกับบัตร
    const linkedAccountIds = this.cards
      .filter(c => !editId || c.id !== editId)
      .map(c => c.account_id);
    const availableAccounts = ccAccounts.filter(a => !linkedAccountIds.includes(a.id));

    // ถ้า edit → เพิ่ม account ปัจจุบันกลับ
    const accountOptions = isEdit
      ? [ccAccounts.find(a => a.id === card.account_id), ...availableAccounts].filter(Boolean)
      : availableAccounts;

    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="CreditCardsPage.closeModal()"></div>
        <div class="relative bg-white rounded-xl shadow-2xl w-full max-w-md modal-content max-h-[90vh] overflow-y-auto">
  
          <div class="sticky top-0 bg-white flex items-center justify-between p-5 border-b border-slate-100 z-10">
            <h2 class="text-lg font-semibold text-slate-800">
              ${isEdit ? 'แก้ไขบัตรเครดิต' : 'เพิ่มบัตรเครดิตใหม่'}
            </h2>
            <button onclick="CreditCardsPage.closeModal()"
              class="p-1.5 hover:bg-slate-100 rounded-lg transition-colors">
              <i data-lucide="x" class="w-5 h-5 text-slate-400"></i>
            </button>
          </div>
  
          <div class="p-5 space-y-4">
  
            <!-- เลือกบัญชี credit_card -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">เชื่อมกับบัญชี</label>
              ${accountOptions.length > 0 ? `
                <select id="cc-account" ${isEdit ? 'disabled' : ''}
                  class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white
                         focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm
                         ${isEdit ? 'opacity-60' : ''}">
                  <option value="">เลือกบัญชีบัตรเครดิต</option>
                  ${accountOptions.map(a =>
      `<option value="${a.id}" ${card?.account_id === a.id ? 'selected' : ''}>${a.name}</option>`
    ).join('')}
                </select>
                <p class="text-xs text-slate-400 mt-1">
                  ต้องสร้างบัญชีประเภท "บัตรเครดิต" ในหน้า Accounts ก่อน
                </p>
              ` : `
                <div class="px-3 py-2.5 bg-amber-50 rounded-lg text-sm text-amber-700">
                  <i data-lucide="alert-triangle" class="w-4 h-4 inline mr-1"></i>
                  ไม่มีบัญชีบัตรเครดิตที่ว่าง —
                  <a href="#" onclick="event.preventDefault(); CreditCardsPage.closeModal(); navigate('accounts')"
                     class="underline font-medium">ไปสร้างบัญชีก่อน</a>
                </div>
              `}
            </div>
  
            <!-- ชื่อธนาคาร -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">ธนาคาร</label>
              <input type="text" id="cc-bank" value="${card?.bank_name || ''}"
                placeholder="เช่น กสิกร, กรุงเทพ, SCB"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm
                       focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm">
            </div>
  
            <!-- 4 ตัวท้าย -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">4 หลักท้ายของบัตร</label>
              <input type="text" id="cc-last4" value="${card?.last_four || ''}"
                placeholder="1234" maxlength="4" pattern="[0-9]{4}"
                oninput="this.value = this.value.replace(/[^0-9]/g, '').slice(0, 4)"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm font-mono tracking-widest
                       focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm">
            </div>
  
            <!-- วงเงิน -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">วงเงิน</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">฿</span>
                <input type="number" id="cc-limit" step="1000" min="1"
                  value="${card?.credit_limit || ''}"
                  placeholder="50000"
                  class="w-full pl-8 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm font-number
                         focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm">
              </div>
            </div>
  
            <!-- วันตัดรอบ + วันครบกำหนด -->
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-sm font-medium text-slate-700 mb-1">วันตัดรอบ</label>
                <select id="cc-statement"
                  class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white
                         focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm">
                  ${Array.from({ length: 28 }, (_, i) => i + 1).map(d =>
      `<option value="${d}" ${card?.statement_date === d ? 'selected' : ''}>
                      วันที่ ${d}
                    </option>`
    ).join('')}
                </select>
              </div>
              <div>
                <label class="block text-sm font-medium text-slate-700 mb-1">วันครบกำหนดชำระ</label>
                <select id="cc-due"
                  class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white
                         focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm">
                  ${Array.from({ length: 28 }, (_, i) => i + 1).map(d =>
      `<option value="${d}" ${card?.due_date === d ? 'selected' : ''}>
                      วันที่ ${d}
                    </option>`
    ).join('')}
                </select>
              </div>
            </div>
  
            <!-- ดอกเบี้ย -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">ดอกเบี้ยต่อปี (%)</label>
              <input type="number" id="cc-interest" step="0.01" min="0"
                value="${card?.interest_rate || ''}"
                placeholder="18.00"
                class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm font-number
                       focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm">
            </div>
          </div>
  
          <!-- Footer -->
          <div class="sticky bottom-0 bg-white flex gap-3 p-5 border-t border-slate-100">
            <button onclick="CreditCardsPage.closeModal()"
              class="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm
                     font-medium text-slate-600 hover:bg-slate-50 transition-colors">
              ยกเลิก
            </button>
            <button onclick="CreditCardsPage.save('${editId || ''}')"
              class="flex-1 px-4 py-2.5 bg-blue-500 hover:bg-blue-600 rounded-lg text-sm
                     font-medium text-white transition-colors active:scale-[0.98]">
              ${isEdit ? 'บันทึก' : 'เพิ่มบัตร'}
            </button>
          </div>
        </div>
      `;
    lucide.createIcons();
  },

  closeModal() {
    const modal = document.getElementById('cc-modal');
    modal.className = 'hidden fixed inset-0 z-50';
    modal.innerHTML = '';
  },

  // ===== SAVE =====

  async save(_editId) {
    Toast.show('Read-only mode — ไม่สามารถบันทึกข้อมูลได้', 'warning');
    this.closeModal();
    return;
  },

  async _save_disabled(editId) {
    const accountId = document.getElementById('cc-account')?.value;
    const bankName = document.getElementById('cc-bank').value.trim();
    const lastFour = document.getElementById('cc-last4').value.trim();
    const creditLimit = parseFloat(document.getElementById('cc-limit').value);
    const statementDate = parseInt(document.getElementById('cc-statement').value);
    const dueDate = parseInt(document.getElementById('cc-due').value);
    const interestRate = parseFloat(document.getElementById('cc-interest').value) || 0;

    // Validation
    if (!editId && !accountId) {
      Toast.show('กรุณาเลือกบัญชีบัตรเครดิต', 'error');
      return;
    }
    if (!bankName) {
      Toast.show('กรุณาใส่ชื่อธนาคาร', 'error');
      return;
    }
    if (lastFour && lastFour.length !== 4) {
      Toast.show('4 หลักท้ายของบัตรต้องมี 4 ตัวเลข', 'error');
      return;
    }
    if (!creditLimit || creditLimit <= 0) {
      Toast.show('กรุณาใส่วงเงิน', 'error');
      return;
    }

    const cardData = {
      bank_name: bankName,
      last_four: lastFour,
      credit_limit: creditLimit,
      statement_date: statementDate,
      due_date: dueDate,
      interest_rate: interestRate
    };

    let result;
    if (editId) {
      result = await DB.updateCreditCard(editId, cardData);
    } else {
      result = await DB.createCreditCard({
        ...cardData,
        user_id: this.userId,
        account_id: accountId
      });
    }

    if (result.error) {
      Toast.show('บันทึกไม่สำเร็จ: ' + result.error.message, 'error');
      return;
    }

    Toast.show(editId ? 'แก้ไขบัตรสำเร็จ' : 'เพิ่มบัตรสำเร็จ', 'success');
    this.closeModal();
    await this.refresh();
  },

  // ===== DELETE =====

  confirmDelete(id, bankName) {
    const modal = document.getElementById('cc-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="CreditCardsPage.closeModal()"></div>
        <div class="relative bg-white rounded-xl shadow-2xl w-full max-w-sm modal-content p-6 text-center">
          <div class="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <i data-lucide="alert-triangle" class="w-6 h-6 text-red-500"></i>
          </div>
          <h3 class="text-lg font-semibold text-slate-800 mb-2">ลบบัตร ${bankName}?</h3>
          <p class="text-sm text-slate-500 mb-6">เฉพาะข้อมูลบัตรจะถูกลบ บัญชีจะยังอยู่</p>
          <div class="flex gap-3">
            <button onclick="CreditCardsPage.closeModal()"
              class="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm
                     font-medium text-slate-600 hover:bg-slate-50 transition-colors">
              ยกเลิก
            </button>
            <button onclick="CreditCardsPage.deleteCard('${id}')"
              class="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 rounded-lg text-sm
                     font-medium text-white transition-colors">
              ลบ
            </button>
          </div>
        </div>
      `;
    lucide.createIcons();
  },

  async deleteCard(_id) {
    Toast.show('Read-only mode — ไม่สามารถลบข้อมูลได้', 'warning');
    this.closeModal();
  },

  // ===== NAVIGATION & LAYOUT =====

  setSort(val) {
    if (this.sortBy === val) {
      this.toggleOrder();
      return;
    }
    this.sortBy = val;
    this.refresh();
  },

  toggleOrder() {
    this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
    this.refresh();
  },

  toggleHidden() { this.showHidden = !this.showHidden; this.refresh(); },


  _getAutoBankColor(bankName, userColor) {
    if (typeof getBrandColor === 'function') {
      return getBrandColor(bankName, userColor, null, Theme.palette().primary);
    }
    return userColor || Theme.palette().primary;
  },

  async viewTransactions(cardId) {
    // Filter transactions by credit card name (credit cards are not in the account table)
    const card = this._allCards.find(c => String(c.id) === String(cardId) || String(c.account_id) === String(cardId));
    if (typeof TransactionsPage !== 'undefined') {
      const now = new Date();
      TransactionsPage.resetContextFilters({
        search: card ? card.bank_name : '',
        period: 'months', selectedYear: now.getFullYear(), selectedMonth: now.getMonth(), selectedDay: now.getDate()
      });
    }
    navigate('transactions');
  },

  // ===== PAYMENT MODAL =====

  async openPaymentModal(cardId) {
    const card = this._allCards.find(c => String(c.id) === String(cardId));
    await TransactionsPage.openCardPayment(card?.bank_name || '');
  },

  async _openPaymentModal_disabled(cardId) {
    const modal = document.getElementById('cc-modal');
    const card = this.cards.find(c => c.id === cardId);
    if (!card) return;

    const balance = Math.abs(parseFloat(card.accounts?.balance || 0));
    const sourceAccounts = this.accounts.filter(a => a.type !== 'credit_card');

    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black/40 modal-backdrop" onclick="CreditCardsPage.closeModal()"></div>
        <div class="relative bg-white rounded-xl shadow-2xl w-full max-w-md modal-content">
          <div class="flex items-center justify-between p-5 border-b border-slate-100">
            <h2 class="text-lg font-semibold text-slate-800">
              จ่ายบิลบัตรเครดิต (${card.bank_name})
            </h2>
            <button onclick="CreditCardsPage.closeModal()" class="p-1.5 hover:bg-slate-100 rounded-lg transition-colors">
              <i data-lucide="x" class="w-5 h-5 text-slate-400"></i>
            </button>
          </div>
          <div class="p-5 space-y-4">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">จ่ายจากบัญชี</label>
              <select id="pay-source" class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                ${sourceAccounts.map(a => `<option value="${a.id}">${a.name} (คงเหลือ ฿${Math.round(a.balance).toLocaleString()})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">จำนวนเงิน</label>
              <input type="number" id="pay-amount" value="${balance}" min="1" class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-lg font-bold text-slate-800 font-number focus:outline-none focus:ring-2 focus:ring-blue-500">
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">วันที่ชำระ</label>
              <input type="date" id="pay-date" value="${new Date().toISOString().split('T')[0]}" class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">หมายเหตุ (Note)</label>
              <input type="text" id="pay-note" value="จ่ายบิลบัตร ${card.bank_name}${card.last_four ? ' ' + card.last_four.slice(-2) : ''}" class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            </div>
          </div>
          <div class="flex gap-3 p-5 border-t border-slate-100">
            <button onclick="CreditCardsPage.closeModal()" class="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors">ยกเลิก</button>
            <button onclick="CreditCardsPage.savePayment('${card.id}')" class="flex-1 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 rounded-lg text-sm font-medium text-white transition-colors">ยืนยันการชำระ</button>
          </div>
        </div>
      `;
    lucide.createIcons();
  },

  async savePayment(_cardId) {
    Toast.show('Read-only mode — ไม่สามารถบันทึกข้อมูลได้', 'warning');
    return;
  },

  async _savePayment_disabled(cardId) {
    const card = this.cards.find(c => c.id === cardId);
    const sourceId = document.getElementById('pay-source').value;
    const amount = parseFloat(document.getElementById('pay-amount').value);
    const date = document.getElementById('pay-date').value;
    const note = document.getElementById('pay-note').value;

    if (!sourceId || !amount || amount <= 0) {
      Toast.show('ข้อมูลไม่ถูกต้อง', 'error');
      return;
    }

    // ตรวจสอบยอดเงินคงเหลือ
    const sourceAccount = this.accounts.find(a => a.id === sourceId);
    if (sourceAccount && parseFloat(sourceAccount.balance) < amount) {
      Toast.show('ยอดเงินในบัญชีต้นทางไม่เพียงพอ', 'error');
      return;
    }

    Toast.show('กำลังบันทึก...', 'info');

    // 1. หักเงินจากบัญชีต้นทาง (Expense)
    const expenseResult = await DB.createTransaction({
      user_id: this.userId,
      account_id: sourceId,
      category_id: null, // ไม่มีหมวดหมู่ หรืออาจจะหาหมวดหมู่ที่เหมาะสม
      amount: amount,
      type: 'expense',
      date: date,
      note: note
    });

    if (expenseResult.error) {
      Toast.show('เกิดข้อผิดพลาดในการตัดยอด', 'error');
      return;
    }

    // 2. เพิ่มเงินเข้าบัตรเครดิต (Income)
    const incomeResult = await DB.createTransaction({
      user_id: this.userId,
      account_id: card.account_id,
      category_id: null,
      amount: amount,
      type: 'income',
      date: date,
      note: note
    });

    if (incomeResult.error) {
      Toast.show('เกิดข้อผิดพลาดในการปรับยอดบัตร', 'error');
      return;
    }

    Toast.show('ชำระบิลสำเร็จ', 'success');
    this.closeModal();
    this.refresh();
  },

  // ===== REFRESH =====

  async refresh() {
    const container = document.getElementById('page-content');
    container.innerHTML = await this.render(this.userId);
    lucide.createIcons();
  }
};
