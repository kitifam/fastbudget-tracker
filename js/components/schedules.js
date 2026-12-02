// Scheduled transactions, laid out like the Fast Budget app.
const SchedulesPage = {
    userId: null,
    schedules: [],
    categories: [],
    names: [],
    PERIODS: ['Day', 'Week', 'Month', 'Year'],
    BAR: { income: '#43a047', expense: '#e53935', transfer: '#64b5f6' },

    async render(userId) {
        this.userId = userId;
        const [schedules, categories, accounts, cards] = await Promise.all([
            DB.getSchedules(userId), DB.getCategories(userId), DB.getAccounts(userId), DB.getCreditCards(userId)
        ]);
        this.schedules = schedules;
        this.categories = categories;
        const shown = x => x.use_account === undefined || x.use_account > 0;
        this.names = [...accounts.filter(shown).map(a => a.name), ...cards.filter(shown).map(c => c.bank_name)]
            .filter(Boolean).sort((a, b) => a.localeCompare(b, 'th', { numeric: true, sensitivity: 'base' }));

        const now = new Date();
        const thisMonth = this._monthTotal(now.getFullYear(), now.getMonth());
        const nextMonth = this._monthTotal(now.getFullYear(), now.getMonth() + 1);
        return `
        <div class="page-transition max-w-2xl mx-auto">
          <div class="bg-[#2196f3] -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 -mt-2 sm:-mt-4 md:-mt-6 lg:mt-0 lg:rounded-t-2xl shadow-md px-4 py-4">
            <h1 class="text-white text-xl font-medium">Scheduled transactions</h1>
          </div>
          <div class="bg-white -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 min-h-[30vh] shadow-sm">
            ${schedules.length ? schedules.map(s => this._row(s)).join('') : '<p class="text-center text-slate-400 py-10">ไม่มีรายการล่วงหน้า</p>'}
          </div>
          <div class="bg-white rounded-3xl shadow-md mt-6 px-6 py-4 text-xl text-slate-800 space-y-3">
            ${this._totalLine('This month', thisMonth)}${this._totalLine('Next month', nextMonth)}
          </div>
          <button onclick="SchedulesPage.openForm()" aria-label="Add scheduled transaction"
            class="fixed bottom-6 right-6 z-30 w-16 h-16 rounded-2xl bg-[#2196f3] hover:bg-[#1e88e5] text-white shadow-xl flex items-center justify-center">
            <i data-lucide="plus" class="w-8 h-8"></i>
          </button>
        </div>`;
    },

    async refresh() {
        document.getElementById('page-content').innerHTML = await this.render(this.userId);
        if (window.lucide) lucide.createIcons();
    },

    _esc(v) {
        return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    _money(n) {
        return '฿' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    _mdy(ms) {
        const d = new Date(ms);
        return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
    },

    _totalLine(label, total) {
        const color = total > 0 ? 'text-[#2e9e3e]' : total < 0 ? 'text-[#e53935]' : 'text-slate-800';
        return `<div class="flex justify-between"><span>${label}</span><span class="${color}">${this._money(total)}</span></div>`;
    },

    // k-th occurrence (0-based) of a schedule; month/year steps keep the original day, clamped to month end
    _nth(s, k) {
        const d = new Date(s.next_ms);
        const step = k * s.repeat_every;
        if (s.period === 0) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + step, d.getHours(), d.getMinutes());
        if (s.period === 1) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * step, d.getHours(), d.getMinutes());
        const months = s.period === 3 ? 12 * step : step;
        const first = new Date(d.getFullYear(), d.getMonth() + months, 1, d.getHours(), d.getMinutes());
        const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        first.setDate(Math.min(d.getDate(), last));
        return first;
    },

    // income minus expenses due in the month; transfers are left out like the app's other totals
    _monthTotal(year, month) {
        const from = new Date(year, month, 1), to = new Date(year, month + 1, 1);
        let total = 0;
        for (const s of this.schedules) {
            if (s.type === 'transfer' || !s.next_ms) continue;
            const limit = s.number_of_repeat || 1000;
            for (let k = 0; k < limit; k++) {
                const d = this._nth(s, k);
                if (d >= to) break;
                if (d >= from) total += s.type === 'income' ? s.amount : -s.amount;
            }
        }
        return total;
    },

    _icon(s, size = 14) {
        if (s.type === 'transfer') {
            return `<div class="w-${size} h-${size} rounded-full bg-[#0d47a1] text-white flex items-center justify-center shrink-0">
                      <i data-lucide="refresh-cw" class="w-${size / 2} h-${size / 2}"></i></div>`;
        }
        return SummaryPage._icon(s.icon, size);
    },

    _row(s) {
        const i = this.schedules.indexOf(s);
        return `
        <div onclick="SchedulesPage.openDetails(${i})" class="flex items-center gap-3 pl-3 py-2 cursor-pointer hover:bg-slate-50">
          ${this._icon(s)}
          <div class="flex-1 min-w-0">
            <p class="text-lg text-slate-800 truncate">${this._esc(s.category)}</p>
            <p class="text-sm text-slate-600 truncate">${this._esc(s.account)}${s.note ? ` <span class="text-slate-400">· ${this._esc(s.note)}</span>` : ''}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="font-bold text-slate-800">${this._money(s.amount)}</p>
            <p class="text-sm text-slate-500">${this._mdy(s.next_ms)}</p>
          </div>
          <span class="w-1.5 self-stretch" style="background:${this.BAR[s.type]}"></span>
        </div>`;
    },

    // ===== Overlays =====
    _overlay(inner) {
        this.closeOverlay();
        document.body.insertAdjacentHTML('beforeend', `
          <div id="sch-overlay" class="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-4">
            <div class="absolute inset-0 bg-black/40" onclick="SchedulesPage.closeOverlay()"></div>
            <div class="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden animate-fade-in-up max-h-[90vh] overflow-y-auto">${inner}</div>
          </div>`);
        if (window.lucide) lucide.createIcons();
    },

    closeOverlay() {
        document.getElementById('sch-overlay')?.remove();
    },

    openDetails(i) {
        const s = this.schedules[i];
        const left = s.number_of_repeat === 0 ? 'Unlimited' : s.number_of_repeat;
        const line = (label, value) => `<p class="flex gap-4 text-lg text-slate-800"><span class="w-20 shrink-0">${label}</span><span>${this._esc(value)}</span></p>`;
        this._overlay(`
          <div class="bg-[#2196f3] text-white px-6 pt-5 pb-10 flex justify-between items-start">
            <span class="text-xl font-bold">${this._money(s.amount)}</span>
            <span class="text-xl">${this._mdy(s.next_ms)}</span>
          </div>
          <button onclick="SchedulesPage.openOptions(${i})" aria-label="Options"
            class="absolute right-5 top-[4.5rem] w-14 h-14 rounded-2xl bg-[#2196f3] text-white shadow-lg flex items-center justify-center">
            <i data-lucide="more-vertical" class="w-6 h-6"></i></button>
          <div class="px-6 py-5 space-y-3">
            <div class="flex items-center gap-3">${this._icon(s, 14)}<span class="text-lg text-slate-800">${this._esc(s.category)}</span></div>
            ${s.type === 'transfer'
                ? line('From:', s.account) + line('To:', s.from_or_to)
                : line('Account:', s.account) + (s.from_or_to ? line(s.type === 'income' ? 'From:' : 'To:', s.from_or_to) : '')}
            <p class="text-lg text-slate-800 pt-2">Repetition remaining: ${left}</p>
            <p class="text-lg text-slate-800 pb-8">Notes: ${this._esc(s.note || '-')}</p>
          </div>`);
    },

    openOptions(i) {
        const item = (icon, label, fn) => `
          <button onclick="${fn}" class="w-full flex items-center gap-6 px-8 py-4 hover:bg-slate-50 text-left text-lg text-slate-800">
            <i data-lucide="${icon}" class="w-7 h-7 shrink-0"></i>${label}</button>`;
        this._overlay(`
          <div class="py-6">
            <h3 class="text-center text-2xl font-bold text-slate-800">Options</h3>
            <p class="text-center text-slate-500 mb-3">Scheduled transaction</p>
            ${item('calendar-check', 'Repeat now', `SchedulesPage.repeatNow(${i})`)}
            ${item('copy', 'Duplicate transaction', `SchedulesPage.openForm(${i}, true)`)}
            ${item('pencil', 'Edit transaction', `SchedulesPage.openForm(${i})`)}
            ${item('trash-2', 'Delete transaction', `SchedulesPage.confirmDelete(${i})`)}
          </div>`);
    },

    // ===== Form =====
    _selectOptions(values, selected) {
        return values.map(v => `<option value="${this._esc(v)}" ${v === selected ? 'selected' : ''}>${this._esc(v)}</option>`).join('');
    },

    _categoryOptions(type, selected) {
        const tree = DB.buildCategoryTree(this.categories.filter(c => c.type === type && !DB.isTransferCategory(c.name)));
        const opt = (c, label) => `<option value="${this._esc(c.name)}" ${c.name === selected ? 'selected' : ''}>${label}</option>`;
        return tree.map(root => opt(root, this._esc(root.name)) +
            (root.children || []).map(c => opt(c, '&nbsp;&nbsp;└ ' + this._esc(c.name))).join('')).join('');
    },

    openForm(i = null, duplicate = false) {
        const s = i === null ? null : this.schedules[i];
        this._formId = s && !duplicate ? s.id : null;
        this._formType = s?.type || 'expense';
        const names = [...new Set([...this.names, s?.account, s?.type === 'transfer' ? s.from_or_to : null].filter(Boolean))];
        const field = 'w-full px-4 py-3 bg-slate-100 rounded-xl text-lg focus:outline-none focus:ring-2 focus:ring-[#2196f3]/40';
        const label = t => `<label class="block text-sm text-slate-500 mb-1">${t}</label>`;
        const tab = type => `<button id="sch-tab-${type}" onclick="SchedulesPage.setType('${type}')" class="flex-1 py-2 text-sm font-bold tracking-widest uppercase border-b-4"></button>`;
        this._overlay(`
          <div class="bg-[#2196f3] text-white px-6 py-4 text-xl font-medium">${this._formId ? 'Edit transaction' : 'New scheduled transaction'}</div>
          <div class="flex bg-[#2196f3]/10">${tab('expense')}${tab('income')}${tab('transfer')}</div>
          <div class="p-6 space-y-4">
            <div>${label('Value')}<input id="sch-amount" type="number" step="0.01" min="0" value="${s?.amount ?? ''}" class="${field}"></div>
            <div id="sch-cat-wrap">${label('Category')}<select id="sch-category" class="${field}"></select></div>
            <div>${label(this._formType === 'transfer' ? 'From account' : 'Account')}<select id="sch-account" class="${field}">${this._selectOptions(names, s?.account)}</select></div>
            <div id="sch-to-wrap">${label('To account')}<select id="sch-to" class="${field}">${this._selectOptions(names, s?.from_or_to)}</select></div>
            <div>${label('Date')}<input id="sch-date" type="date" value="${s?.next_run_date || DB._msToDate(Date.now())}" class="${field}"></div>
            <div>${label('Notes (Optional)')}<input id="sch-note" type="text" value="${this._esc(s?.note)}" class="${field}"></div>
            <div class="flex gap-3">
              <div class="flex-1">${label('Repeats every')}<input id="sch-every" type="number" min="1" step="1" value="${s?.repeat_every ?? 1}" class="${field}"></div>
              <div class="flex-1">${label('&nbsp;')}<select id="sch-period" class="${field}">${this.PERIODS.map((p, k) => `<option value="${k}" ${k === (s?.period ?? 2) ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
            </div>
            <div>${label('Number of times (0 = unlimited)')}<input id="sch-times" type="number" min="0" step="1" value="${s?.number_of_repeat ?? 1}" class="${field}"></div>
            <div class="flex gap-3 pt-2">
              <button onclick="SchedulesPage.closeOverlay()" class="flex-1 py-3 rounded-full border-2 border-slate-300 text-slate-700 font-bold tracking-widest uppercase">Cancel</button>
              <button id="sch-save" onclick="SchedulesPage.save()" class="flex-1 py-3 rounded-full bg-[#2196f3] text-white font-bold tracking-widest uppercase">Save</button>
            </div>
          </div>`);
        this._categorySelected = s && s.type !== 'transfer' ? s.category : null;
        this.setType(this._formType);
    },

    setType(type) {
        this._formType = type;
        const colors = { expense: '#e53935', income: '#43a047', transfer: '#1e88e5' };
        const names = { expense: 'Expense', income: 'Income', transfer: 'Transfer' };
        for (const t of ['expense', 'income', 'transfer']) {
            const b = document.getElementById('sch-tab-' + t);
            b.textContent = names[t];
            b.style.borderColor = t === type ? colors[t] : 'transparent';
            b.style.color = t === type ? colors[t] : '#64748b';
        }
        const isTransfer = type === 'transfer';
        document.getElementById('sch-cat-wrap').classList.toggle('hidden', isTransfer);
        document.getElementById('sch-to-wrap').classList.toggle('hidden', !isTransfer);
        if (!isTransfer) document.getElementById('sch-category').innerHTML = this._categoryOptions(type, this._categorySelected);
    },

    async save() {
        const type = this._formType;
        const v = id => document.getElementById(id).value;
        const data = {
            type, amount: parseFloat(v('sch-amount')), account: v('sch-account'), note: v('sch-note').trim(),
            next_run_date: v('sch-date'), period: Number(v('sch-period')),
            repeat_every: parseInt(v('sch-every'), 10), number_of_repeat: parseInt(v('sch-times'), 10)
        };
        if (type === 'transfer') data.from_or_to = v('sch-to');
        else data.category = v('sch-category');
        if (!(data.amount > 0)) return Toast.show('กรุณาระบุจำนวนเงิน', 'warning');
        if (!data.next_run_date) return Toast.show('กรุณาระบุวันที่', 'warning');
        if (!(data.repeat_every >= 1) || !(data.number_of_repeat >= 0)) return Toast.show('ค่าการทำซ้ำไม่ถูกต้อง', 'warning');

        const btn = document.getElementById('sch-save');
        btn.disabled = true;
        const { error } = await (this._formId ? DB.updateSchedule(this._formId, data) : DB.createSchedule(data));
        if (error) {
            btn.disabled = false;
            return Toast.show('บันทึกไม่สำเร็จ: ' + error.message, 'error');
        }
        Toast.show('บันทึกรายการล่วงหน้าเรียบร้อย', 'success');
        this.closeOverlay();
        await this.refresh();
    },

    async confirmDelete(i) {
        this.closeOverlay();
        if (!confirm('ลบรายการล่วงหน้านี้?')) return;
        const { error } = await DB.deleteSchedule(this.schedules[i].id);
        if (error) return Toast.show('ลบไม่สำเร็จ: ' + error.message, 'error');
        Toast.show('ลบรายการเรียบร้อย', 'success');
        await this.refresh();
    },

    // Opens the normal entry form filled from the schedule, dated today; the schedule itself is not changed
    async repeatNow(i) {
        const s = this.schedules[i];
        this.closeOverlay();
        await TransactionsPage._ensureLookups();
        const base = { amount: s.amount, note: s.note, date: TransactionsPage._today() };
        if (s.type === 'transfer') {
            return TransactionsPage._renderFullForm({ ...base, type: 'transfer', account_name: s.account, to_account_name: s.from_or_to });
        }
        const cat = TransactionsPage.categories.find(c => c.name === s.category && c.type === s.type);
        TransactionsPage._renderFullForm({ ...base, type: s.type, category_id: cat?.id, account_name: s.account, from_or_to: s.from_or_to });
    }
};
