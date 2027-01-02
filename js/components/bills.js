// Bills: stored bills / alerts plus credit card due dates derived from the Credit Cards page.
const BillsPage = {
    userId: null,
    bills: [],
    cards: [],
    rows: [],
    categories: [],
    names: [],
    today: '',
    PERIODS: [['once', 'Once'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']],
    SETUP_HINT: 'ยังไม่มีตาราง bill_reminder ใน Supabase: รันไฟล์ supabase/schema_p6.sql ใน SQL Editor ก่อน',

    // Bills and card dues as plain data; the Overview card uses it without touching the page state
    async _collect(userId) {
        const [{ rows: bills, error }, cards, categories, accounts, skips] = await Promise.all([
            DB.getBills(), DB.getCreditCards(userId), DB.getCategories(userId), DB.getAccounts(userId), DB.getCardSkips()
        ]);
        const today = TransactionsPage._today();
        const names = accounts.filter(a => a.use_account === undefined || a.use_account > 0).map(a => a.name)
            .filter(Boolean).sort((a, b) => a.localeCompare(b, 'th', { numeric: true, sensitivity: 'base' }));
        const rows = [...bills.map(b => this._billRow(b)), ...this._cardRows(cards, today).filter(r => !skips.has(`${r.name}|${r.date}`))];
        return { bills, cards, categories, names, today, rows, error };
    },

    async snapshot() {
        const { rows, today, cards, bills } = await this._collect('local');
        return { today, cards, bills, rows: rows.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)) };
    },

    // The Overview card opens the same menu on its own snapshot
    openFromOverview(snap, r) {
        Object.assign(this, { rows: snap.rows, cards: snap.cards, bills: snap.bills });
        this.openOptions(snap.rows.indexOf(r));
    },

    _onOverview() {
        return (window.location.hash.substring(1) || 'overview') === 'overview';
    },

    async render(userId) {
        const { error, ...state } = await this._collect(userId);
        Object.assign(this, state, { userId });
        const groups = BillRules.group(this.rows, this.today);

        return `
        <div class="page-transition max-w-2xl mx-auto">
          <div class="bg-[#7239c4] -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 -mt-2 sm:-mt-4 md:-mt-6 lg:mt-0 lg:rounded-t-2xl shadow-md px-4 py-4 flex items-center">
            <h1 class="flex-1 text-white text-xl font-medium">Bills</h1>
            <button onclick="BillsPage.pickImport()" title="Import Easy Bills Reminder (.xml)" aria-label="Import .xml"
              class="p-2 rounded-full text-white hover:bg-white/20"><i data-lucide="upload" class="w-6 h-6"></i></button>
            <input id="bill-import-file" type="file" accept=".xml,text/xml" class="hidden" onchange="BillsPage.readImport(this)">
          </div>
          ${error ? `<p class="bg-amber-50 text-amber-800 px-4 py-3 text-sm">${this._esc(error.code === '42P01' || /bill_reminder/.test(error.message || '') ? this.SETUP_HINT : error.message)}</p>` : ''}
          <div class="bg-white -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 min-h-[30vh] shadow-sm">
            ${this.rows.length ? this._group('Overdue', groups.overdue, 'bg-[#b71c1c]') + this._group('Upcoming', groups.upcoming, 'bg-[#283593]')
                : '<p class="text-center text-slate-400 py-10">ไม่มีรายการเตือน</p>'}
          </div>
          <button onclick="BillsPage.openForm()" aria-label="Add bill"
            class="fixed bottom-6 right-6 z-30 w-16 h-16 rounded-2xl bg-[#7239c4] hover:bg-[#6a30bb] text-white shadow-xl flex items-center justify-center">
            <i data-lucide="plus" class="w-8 h-8"></i>
          </button>
        </div>`;
    },

    async refresh() {
        if (this._onOverview()) return navigate('overview', false);
        document.getElementById('page-content').innerHTML = await this.render(this.userId);
        if (window.lucide) lucide.createIcons();
    },

    _esc(v) {
        return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    _money(n) {
        return '฿' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    _ymd(s) {
        return s.replace(/-/g, '/');
    },

    _billRow(b) {
        const signed = b.kind === 'alert' ? 0 : (b.direction === 'income' ? 1 : -1) * Number(b.amount);
        return { source: 'bill', id: b.id, kind: b.kind, name: b.name, date: b.next_date, signed, amount: Number(b.amount),
                 direction: b.direction, repeat: this._repeatLabel(b),
                 sub: b.kind === 'bill' && !Number(b.amount) ? 'ยอดแล้วแต่เดือน' : (b.note || b.account || '') };
    },

    // Only cards that owe money and whose payment day is set; a transfer to the card shortly before the due date settles it
    _cardRows(cards, today) {
        const rows = [];
        for (const card of cards) {
            if (card.use_account !== 1) continue;   // hidden cards (use_account 2) are not reminded
            const probe = BillRules.cardDueDates(card.due_date, today);
            if (!probe) continue;
            const payments = DB.getCardPaymentDates(card.bank_name, BillRules.addDays(probe.prev, -BillRules.PAID_GRACE_DAYS));
            const date = BillRules.cardReminderDate(card.due_date, today, card.outstanding_balance, payments);
            if (!date) continue;
            // the amount is what the statement closed before this due date came to
            const period = BillRules.statementForDue(card.statement_date > 0 ? card.statement_date : 1, date);
            const amount = Math.max(0, -DB.getCardPeriodNet(card.bank_name, period.start, period.end));
            if (amount <= 0) continue;
            rows.push({ source: 'card', id: card.id, kind: 'card', name: card.bank_name, date, signed: -amount, amount, direction: 'expense',
                        repeat: '1M', sub: '', caption: `รอบ ${period.start.slice(5).replace('-', '/')}-${period.end.slice(5).replace('-', '/')}` });
        }
        return rows;
    },

    _repeatLabel(b) {
        if (b.period === 'once') return '';
        return `${b.every}${{ day: 'D', week: 'W', month: 'M', year: 'Y' }[b.period]}`;
    },

    _iconFor(r) {
        const [bg, icon] = r.kind === 'card' ? ['#558b2f', 'credit-card']
            : r.kind === 'alert' ? ['#e65100', 'bell-ring']
            : r.direction === 'income' ? ['#2e7d32', 'trending-up'] : ['#c62828', 'receipt'];
        return `<div class="w-12 h-12 rounded-full text-white flex items-center justify-center shrink-0" style="background:${bg}">
                  <i data-lucide="${icon}" class="w-6 h-6"></i></div>`;
    },

    _group(title, group, bar) {
        if (!group.items.length) return '';
        const total = group.total === 0 ? '' : this._money(group.total).replace('฿-', '-฿');
        return `
        <div class="${bar} text-white flex justify-between px-3 py-2 text-lg font-medium">
          <span>${title} (${group.items.length})</span><span>${total}</span>
        </div>
        ${group.items.map(r => this._row(r)).join('')}`;
    },

    // Red pill for bills due within a week or overdue, like the Credit Cards page
    whenBadge(r, today = this.today) {
        const urgent = BillRules.daysBetween(today, r.date) < 7;
        return `<span class="ml-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${urgent ? 'bg-red-600 text-white shadow' : 'bg-slate-100 text-slate-600'}">${this.whenLabel(r, today)}</span>`;
    },

    whenLabel(r, today = this.today) {
        const left = BillRules.daysBetween(today, r.date);
        return left === 0 ? 'วันนี้' : left > 0 ? `อีก ${left} วัน` : `เลย ${-left} วัน`;
    },

    amountText(r) {
        if (r.source === 'card') return this._money(-r.amount);   // what is owed shows as a negative amount
        if (!(r.amount > 0)) return '';
        return r.direction === 'income' ? `+${this._money(r.amount)}` : this._money(-r.amount);
    },

    _row(r) {
        const i = this.rows.indexOf(r);
        const amount = this.amountText(r);
        return `
        <div onclick="BillsPage.openOptions(${i})" class="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50 border-b border-slate-100">
          ${this._iconFor(r)}
          <div class="flex-1 min-w-0">
            <p class="text-lg text-slate-800 truncate">${this._esc(r.name)}</p>
            <p class="text-sm text-slate-500 truncate">${this._ymd(r.date)}${this.whenBadge(r)}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="text-sm text-slate-400">${r.repeat ? `<i data-lucide="repeat" class="w-3 h-3 inline"></i> ${r.repeat}` : ''}</p>
            <p class="font-bold ${r.direction === 'income' ? 'text-[#2e7d32]' : 'text-red-700'}">${amount || `<span class="text-sm font-normal text-slate-500">${this._esc(r.sub)}</span>`}</p>
            ${r.caption ? `<p class="text-xs text-slate-400">${r.caption}</p>` : ''}
          </div>
        </div>`;
    },

    // ===== Overlays =====
    _overlay(inner) {
        this.closeOverlay();
        document.body.insertAdjacentHTML('beforeend', `
          <div id="bill-overlay" class="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-4">
            <div class="absolute inset-0 bg-black/40" onclick="BillsPage.closeOverlay()"></div>
            <div class="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden animate-fade-in-up max-h-[90vh] overflow-y-auto">${inner}</div>
          </div>`);
        if (window.lucide) lucide.createIcons();
    },

    closeOverlay() {
        document.getElementById('bill-overlay')?.remove();
    },

    openOptions(i) {
        const r = this.rows[i];
        const item = (icon, label, fn) => `
          <button onclick="${fn}" class="w-full flex items-center gap-6 px-8 py-4 hover:bg-slate-50 text-left text-lg text-slate-800">
            <i data-lucide="${icon}" class="w-7 h-7 shrink-0"></i>${label}</button>`;
        const paid = r.kind === 'alert' ? item('check', 'Done', `BillsPage.markPaid(${i})`)
            : item('check', r.source === 'card' ? 'Pay credit card' : 'Mark as paid', `BillsPage.markPaid(${i})`);
        const manage = r.source === 'card'
            ? item('pencil', 'Edit credit card', `BillsPage.closeOverlay(); SettingsPage.openCardForm(${r.id})`) +
              item('list', 'View transactions', `BillsPage.viewCardTransactions(${i})`)
            : item('pencil', 'Edit bill', `BillsPage.openForm(${i})`) + item('trash-2', 'Delete bill', `BillsPage.confirmDelete(${i})`);
        this._overlay(`
          <div class="py-6">
            <h3 class="text-center text-2xl font-bold text-slate-800 px-6 truncate">${this._esc(r.name)}</h3>
            <p class="text-center text-slate-500 mb-3">${this._ymd(r.date)}</p>
            ${paid}${manage}${item('bell-off', 'Skip this round', `BillsPage.skipCard(${i})`)}
          </div>`);
    },

    // The card's own transactions per statement period, like Fast Budget's Account transactions
    viewCardTransactions(i) {
        this.closeOverlay();
        if (this._onOverview()) return window.OverviewPage.viewCardBill(this.rows[i]);
        TransactionsPage.openCardView(this.cards.find(c => c.id === this.rows[i].id));
    },

    // Skips this round only: a card is hidden for this due date, a stored bill moves to its next date (a one-off bill is removed)
    async skipCard(i) {
        const r = this.rows[i];
        if (r.source !== 'card') {
            this.closeOverlay();
            return this._advance(this.bills.find(b => b.id === r.id));
        }
        this.closeOverlay();
        const { error } = await DB.skipCardDue(r.name, r.date);
        if (error) return Toast.show('ข้ามไม่สำเร็จ: ' + error.message, 'error');
        await this.refresh();
    },

    // ===== Mark as paid =====
    async markPaid(i) {
        const r = this.rows[i];
        this.closeOverlay();
        if (r.source === 'card') return TransactionsPage.openCardPayment(r.name);
        const bill = this.bills.find(b => b.id === r.id);
        if (bill.kind === 'alert') return this._advance(bill);
        await TransactionsPage._ensureLookups();
        const cat = TransactionsPage.categories.find(c => c.name === bill.category && c.type === bill.direction);
        TransactionsPage._afterSave = () => this._advance(bill, false);
        TransactionsPage._renderFullForm({
            type: bill.direction, category_id: cat?.id, account_name: bill.account || '',
            amount: bill.amount > 0 ? bill.amount : '', note: bill.name, date: TransactionsPage._today()
        });
    },

    // Moves a bill to its next date (a one-off bill is removed)
    async _advance(bill, reload = true) {
        const next = BillRules.nextDate(bill.next_date, bill.period, bill.every, bill.anchor_day);
        const { error } = next ? await DB.saveBill({ id: bill.id, next_date: next }) : await DB.deleteBill(bill.id);
        if (error) return Toast.show('อัปเดตบิลไม่สำเร็จ: ' + error.message, 'error');
        if (reload) await this.refresh();
    },

    // ===== Import from Easy Bills Reminder (.xml) =====
    pickImport() {
        document.getElementById('bill-import-file').click();
    },

    async readImport(input) {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        try {
            const taken = new Set(this.bills.map(b => b.name.trim().toLowerCase()));
            this._import = BillImport.parse(await file.text()).map(r => ({ ...r, exists: taken.has(r.name.toLowerCase()) }));
        } catch (err) {
            return Toast.show(err.message, 'error');
        }
        if (!this._import.length) return Toast.show('ไม่พบบิลที่ยังไม่จ่ายในไฟล์', 'warning');
        this._importOverlay();
    },

    _importOverlay() {
        const field = 'px-3 py-2 bg-slate-100 rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-[#7239c4]/40';
        const rows = this._import.map((r, i) => {
            const kind = r.exists ? 'skip' : r.kind;
            const opt = (v, t) => `<option value="${v}" ${kind === v ? 'selected' : ''}>${t}</option>`;
            const flags = [r.exists ? 'มีอยู่แล้ว' : '', r.periodUnknown ? 'รอบซ้ำไม่แน่ใจ ใช้รายเดือน' : ''].filter(Boolean).join(' · ');
            return `
            <div class="py-3 border-b border-slate-100 space-y-2">
              <div class="flex gap-2">
                <input id="imp-name-${i}" type="text" value="${this._esc(r.name)}" class="${field} flex-1 min-w-0">
                <select id="imp-kind-${i}" class="${field}">${opt('bill', 'Bill')}${opt('alert', 'Alert')}${opt('skip', 'Skip')}</select>
              </div>
              <p class="text-sm text-slate-500">${this._ymd(r.next_date)} · ${r.direction === 'income' ? '+' : ''}${this._money(r.amount)} · ${r.every}${{ day: 'D', week: 'W', month: 'M', year: 'Y' }[r.period]} · เตือน ${r.days_before} วัน${flags ? ` · <span class="text-amber-600">${flags}</span>` : ''}</p>
            </div>`;
        }).join('');
        this._overlay(`
          <div class="bg-[#7239c4] text-white px-6 py-4 text-xl font-medium">Import Easy Bills Reminder</div>
          <div class="px-6 pt-4 text-sm text-slate-500">พบ ${this._import.length} กฎที่ยังใช้อยู่ บัตรเครดิตตั้งเป็น Skip เพราะเตือนจากหน้า Credit Cards อยู่แล้ว แก้ชื่อหรือชนิดได้ก่อนนำเข้า และแก้ภายหลังได้ในหน้า Bills</div>
          <div class="px-6 pb-2">${rows}</div>
          <div class="flex gap-3 p-6">
            <button onclick="BillsPage.closeOverlay()" class="flex-1 py-3 rounded-full border-2 border-slate-300 text-slate-700 font-bold tracking-widest uppercase">Cancel</button>
            <button id="imp-save" onclick="BillsPage.confirmImport()" class="flex-1 py-3 rounded-full bg-[#7239c4] text-white font-bold tracking-widest uppercase">Import</button>
          </div>`);
    },

    async confirmImport() {
        const rows = [];
        this._import.forEach((r, i) => {
            const kind = document.getElementById(`imp-kind-${i}`).value;
            const name = document.getElementById(`imp-name-${i}`).value.trim();
            if (kind === 'skip' || !name) return;
            const alert = kind === 'alert';
            rows.push({
                kind, name, direction: alert ? 'expense' : r.direction, amount: alert ? 0 : r.amount,
                note: r.note, next_date: r.next_date, period: r.period, every: r.every,
                anchor_day: r.anchor_day, days_before: r.days_before
            });
        });
        if (!rows.length) return Toast.show('ไม่ได้เลือกรายการใดเลย', 'warning');
        const btn = document.getElementById('imp-save');
        btn.disabled = true;
        try {
            const { error } = await DB.addBills(rows);
            if (error) throw error;
        } catch (err) {
            btn.disabled = false;
            return Toast.show('นำเข้าไม่สำเร็จ: ' + (err.message || err), 'error');
        }
        Toast.show(`นำเข้า ${rows.length} รายการแล้ว`, 'success');
        this.closeOverlay();
        await this.refresh();
    },

    // ===== Form =====
    _selectOptions(values, selected, blank = '') {
        return (blank ? `<option value="">${blank}</option>` : '') +
            values.map(v => `<option value="${this._esc(v)}" ${v === selected ? 'selected' : ''}>${this._esc(v)}</option>`).join('');
    },

    _categoryOptions(type, selected) {
        const tree = DB.buildCategoryTree(this.categories.filter(c => c.type === type && !DB.isTransferCategory(c.name)));
        const opt = (c, label) => `<option value="${this._esc(c.name)}" ${c.name === selected ? 'selected' : ''}>${label}</option>`;
        return '<option value="">-</option>' + tree.map(root => opt(root, this._esc(root.name)) +
            (root.children || []).map(c => opt(c, '&nbsp;&nbsp;└ ' + this._esc(c.name))).join('')).join('');
    },

    openForm(i = null) {
        const r = i === null ? null : this.rows[i];
        const b = r ? this.bills.find(x => x.id === r.id) : null;
        this._formId = b?.id ?? null;
        this._formDirection = b?.direction || 'expense';
        this._formCategory = b?.category || '';
        const field = 'w-full px-4 py-3 bg-slate-100 rounded-xl text-lg focus:outline-none focus:ring-2 focus:ring-[#7239c4]/40';
        const label = t => `<label class="block text-sm text-slate-500 mb-1">${t}</label>`;
        const accounts = [...new Set([...this.names, b?.account].filter(Boolean))];
        this._overlay(`
          <div class="bg-[#7239c4] text-white px-6 py-4 text-xl font-medium">${b ? 'Edit bill' : 'New bill'}</div>
          <div class="p-6 space-y-4">
            <div>${label('Name')}<input id="bill-name" type="text" value="${this._esc(b?.name)}" class="${field}"></div>
            <div class="flex gap-3">
              <div class="flex-1">${label('Type')}<select id="bill-kind" onchange="BillsPage.syncForm()" class="${field}">
                <option value="bill" ${b?.kind !== 'alert' ? 'selected' : ''}>Bill</option>
                <option value="alert" ${b?.kind === 'alert' ? 'selected' : ''}>Alert only</option></select></div>
              <div id="bill-dir-wrap" class="flex-1">${label('Direction')}<select id="bill-direction" onchange="BillsPage.syncForm()" class="${field}">
                <option value="expense" ${this._formDirection === 'expense' ? 'selected' : ''}>Expense</option>
                <option value="income" ${this._formDirection === 'income' ? 'selected' : ''}>Income</option></select></div>
            </div>
            <div id="bill-money" class="space-y-4">
              <div>${label('Amount (0 = ยอดแล้วแต่เดือน)')}<input id="bill-amount" type="number" step="0.01" min="0" value="${b?.amount ?? 0}" class="${field}"></div>
              <div>${label('Default account (Optional)')}<select id="bill-account" class="${field}">${this._selectOptions(accounts, b?.account, '-')}</select></div>
              <div>${label('Category (Optional)')}<select id="bill-category" class="${field}"></select></div>
            </div>
            <div>${label('Next date')}<input id="bill-date" type="date" value="${b?.next_date || this.today}" class="${field}"></div>
            <div class="flex gap-3">
              <div class="flex-1">${label('Repeats every')}<input id="bill-every" type="number" min="1" step="1" value="${b?.every ?? 1}" class="${field}"></div>
              <div class="flex-1">${label('&nbsp;')}<select id="bill-period" class="${field}">${this.PERIODS.map(([v, t]) => `<option value="${v}" ${v === (b?.period || 'month') ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            </div>
            <div>${label('Remind days before')}<input id="bill-before" type="number" min="0" max="30" step="1" value="${b?.days_before ?? 1}" class="${field}"></div>
            <div>${label('Notes (Optional)')}<input id="bill-note" type="text" value="${this._esc(b?.note)}" class="${field}"></div>
            <div class="flex gap-3 pt-2">
              <button onclick="BillsPage.closeOverlay()" class="flex-1 py-3 rounded-full border-2 border-slate-300 text-slate-700 font-bold tracking-widest uppercase">Cancel</button>
              <button id="bill-save" onclick="BillsPage.save()" class="flex-1 py-3 rounded-full bg-[#7239c4] text-white font-bold tracking-widest uppercase">Save</button>
            </div>
          </div>`);
        this.syncForm();
    },

    syncForm() {
        const alert = document.getElementById('bill-kind').value === 'alert';
        document.getElementById('bill-money').classList.toggle('hidden', alert);
        document.getElementById('bill-dir-wrap').classList.toggle('hidden', alert);
        const direction = document.getElementById('bill-direction').value;
        const category = document.getElementById('bill-category');
        const keep = direction === this._formDirection ? (category.value || this._formCategory) : '';
        this._formDirection = direction;
        category.innerHTML = this._categoryOptions(direction, keep);
    },

    async save() {
        const v = id => document.getElementById(id).value;
        const alert = v('bill-kind') === 'alert';
        const date = v('bill-date');
        const bill = {
            id: this._formId,
            kind: v('bill-kind'), name: v('bill-name').trim(), note: v('bill-note').trim() || null,
            direction: alert ? 'expense' : v('bill-direction'),
            amount: alert ? 0 : parseFloat(v('bill-amount')) || 0,
            account: alert ? null : v('bill-account') || null,
            category: alert ? null : v('bill-category') || null,
            next_date: date, period: v('bill-period'), every: parseInt(v('bill-every'), 10),
            anchor_day: date ? Number(date.slice(8, 10)) : null,
            days_before: parseInt(v('bill-before'), 10)
        };
        if (!bill.name) return Toast.show('กรุณาระบุชื่อ', 'warning');
        if (!date) return Toast.show('กรุณาระบุวันที่', 'warning');
        if (!(bill.every >= 1) || !(bill.days_before >= 0 && bill.days_before <= 30)) return Toast.show('ค่าการทำซ้ำหรือจำนวนวันเตือนไม่ถูกต้อง', 'warning');
        if (bill.amount < 0) return Toast.show('จำนวนเงินต้องไม่ติดลบ', 'warning');

        const btn = document.getElementById('bill-save');
        btn.disabled = true;
        const { error } = await DB.saveBill(bill);
        if (error) {
            btn.disabled = false;
            return Toast.show('บันทึกไม่สำเร็จ: ' + error.message, 'error');
        }
        Toast.show('บันทึกเรียบร้อย', 'success');
        this.closeOverlay();
        await this.refresh();
    },

    async confirmDelete(i) {
        const r = this.rows[i];
        this.closeOverlay();
        if (!confirm(`ลบ "${r.name}"?`)) return;
        const { error } = await DB.deleteBill(r.id);
        if (error) return Toast.show('ลบไม่สำเร็จ: ' + error.message, 'error');
        Toast.show('ลบเรียบร้อย', 'success');
        await this.refresh();
    }
};
