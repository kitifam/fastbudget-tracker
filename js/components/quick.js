// Quick entry: sentences become drafts kept on this device; nothing is saved until the user approves each one
window.QuickPage = {
  STORE: 'fb_quick_drafts',
  LEARNED: 'fb_quick_learned',
  CASH_ACCOUNT: 'Ake Cash',
  CASH_CATEGORY: 'F.Dialy',
  SLIP_ACCOUNTS: 'fb_slip_accounts',
  SLIP_PENDING: 'fb_slip_pending',
  _saving: false,

  _read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
  },
  drafts() { return this._read(this.STORE, []); },
  _store(list) { localStorage.setItem(this.STORE, JSON.stringify(list)); },
  count() { return this.drafts().length; },

  // ===== Remembered words: this device keeps a copy, Supabase (table quick_word) shares it between devices =====
  words() { return this._read(this.LEARNED, {}); },
  _storeWords(words) { localStorage.setItem(this.LEARNED, JSON.stringify(words)); },
  _syncNote: '',

  async _signedIn() {
    return !!(await window.sb?.auth.getSession())?.data?.session;
  },

  _row(word, v) {
    return { word, type: v.type, category: v.category, account: v.account || '', updated_at: new Date().toISOString() };
  },

  // Words not yet uploaded (offline, or from before the table existed) are marked `local` and sent first
  async syncWords() {
    try {
      if (!(await this._signedIn())) { this._syncNote = 'ยังไม่ได้เข้าสู่ระบบ คำที่จำเก็บในเครื่องนี้เท่านั้น'; return; }
      const mine = this.words();
      const waiting = Object.entries(mine).filter(([, v]) => v.local !== false).map(([word, v]) => this._row(word, v));
      if (waiting.length) {
        const { error } = await window.sb.from('quick_word').upsert(waiting, { onConflict: 'user_id,word' });
        if (error) throw error;
      }
      const { data, error } = await window.sb.from('quick_word').select('word,type,category,account');
      if (error) throw error;
      this._storeWords(Object.fromEntries(data.map(r => [r.word, { type: r.type, category: r.category, account: r.account, local: false }])));
      this._syncNote = '';
    } catch (err) {
      this._syncNote = /quick_word/.test(err.message || '')
        ? 'ยังไม่ได้สร้างตาราง ให้รัน supabase/schema_p8.sql ใน SQL Editor ก่อนจึงจะซิงค์ได้'
        : 'ซิงค์คำที่จำไม่ได้ ใช้ข้อมูลในเครื่องไปก่อน';
    }
  },

  async remember(word, value) {
    const words = this.words();
    words[word] = { type: value.type, category: value.category, account: value.account || '' };
    this._storeWords(words);
    await this.syncWords();
  },

  async forget(word) {
    const words = this.words();
    if (words[word]?.local === false) {
      if (!(await this._signedIn())) return Toast.show('ต้องเข้าสู่ระบบก่อนจึงจะลบได้', 'error');
      const { error } = await window.sb.from('quick_word').delete().eq('word', word);
      if (error) return Toast.show('ลบไม่สำเร็จ: ' + error.message, 'error');
    }
    delete words[word];
    this._storeWords(words);
    Toast.show(`ลบคำ "${word}" แล้ว`, 'success');
    this._renderWords();
  },

  async open() {
    await TransactionsPage._ensureLookups(true);
    document.getElementById('quick-overlay')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div id="quick-overlay" class="fixed inset-0 z-[115] bg-slate-100 flex flex-col">
        <div class="bg-[#2196f3] text-white px-3 py-3 flex items-center gap-3 shadow-md shrink-0">
          <button onclick="QuickPage.close()" class="p-2 rounded-full hover:bg-white/10" aria-label="Close"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>
          <h2 class="flex-1 text-xl font-medium">บันทึกด่วน</h2>
          <button onclick="QuickPage.openTemplates()" class="p-2 rounded-full hover:bg-white/10" title="Templates" aria-label="Templates"><i data-lucide="star" class="w-5 h-5"></i></button>
          <button onclick="QuickPage.openWords()" class="px-3 py-1.5 rounded-full bg-white/20 text-sm font-bold">คำที่จำไว้</button>
        </div>
        <div class="flex-1 overflow-y-auto">
          <div class="max-w-xl mx-auto p-3 space-y-3">
            <div class="bg-white rounded-2xl p-3 shadow-sm space-y-2">
              <div class="flex items-end gap-2">
                <textarea id="quick-text" rows="1" class="flex-1 min-w-0 resize-none border border-slate-200 rounded-xl px-3 py-2 text-lg" aria-label="ข้อความรายการ"
                  placeholder="กาแฟ 50 / วางข้อความบัตร" oninput="QuickPage.fitText()" onkeydown="QuickPage.textKey(event)"></textarea>
                <button onclick="QuickPage.add()" class="shrink-0 w-11 h-11 flex items-center justify-center rounded-full bg-[#2196f3] text-white" title="สร้างรายการรออนุมัติ" aria-label="สร้างรายการรออนุมัติ"><i data-lucide="send" class="w-5 h-5"></i></button>
              </div>
              <div class="flex items-center gap-2">
                <label class="flex-1 flex items-center justify-center gap-2 h-11 rounded-full border border-[#2196f3] text-[#2196f3] font-bold cursor-pointer" title="นำเข้าสลิป">
                  <i data-lucide="camera" class="w-5 h-5"></i>นำเข้าสลิป
                  <input id="quick-slip-files" type="file" accept="image/*" multiple class="hidden" onchange="QuickPage.importSlips([...this.files]); this.value = ''">
                </label>
              </div>
              <p id="quick-slip-status" class="empty:hidden text-sm text-slate-500 text-center"></p>
              <form id="quick-cash" class="flex gap-2" onsubmit="event.preventDefault(); QuickPage.addCash()">
                <input id="quick-cash-left" type="number" inputmode="decimal" step="any" min="0" class="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2 text-lg" aria-label="เงินสดคงเหลือ" oninput="QuickPage.previewCash()">
                <button class="shrink-0 w-11 h-11 flex items-center justify-center rounded-full bg-[#2196f3] text-white disabled:opacity-50" title="บันทึกเงินสดคงเหลือ" aria-label="บันทึกเงินสดคงเหลือ"><i data-lucide="check" class="w-5 h-5"></i></button>
              </form>
              <p id="quick-cash-preview" class="empty:hidden text-sm text-right"></p>
            </div>
            <div id="quick-list" class="space-y-3"></div>
          </div>
        </div>
      </div>`);
    this._renderList();
    document.getElementById('quick-text').focus();
    await this.syncWords();
    await this.syncSlipAccounts();
  },

  close() {
    document.getElementById('quick-overlay')?.remove();
  },

  _categories(type) {
    return TransactionsPage.categories.filter(c => c.type === type && !DB.isTransferCategory(c.name)).map(c => c.name);
  },

  _categoryOptions(type, selected) {
    const esc = v => TransactionsPage._esc(v);
    const byName = (a, b) => a.name.localeCompare(b.name, 'th');
    const tree = DB.buildCategoryTree(TransactionsPage.categories.filter(c => c.type === type && !DB.isTransferCategory(c.name)));
    let marked = false;
    const option = (c, prefix = '') => {
      const pick = !marked && c.name === selected;
      marked = marked || pick;
      return `<option value="${esc(c.name)}" ${pick ? 'selected' : ''}>${prefix}${esc(c.name)}</option>`;
    };
    return '<option value="">เลือกหมวด</option>' + tree.sort(byName)
      .map(root => option(root) + root.children.filter(c => c.name !== root.name).sort(byName)
        .map(c => option(c, '&nbsp;&nbsp;└ ')).join('')).join('');
  },

  _context() {
    const entries = TransactionsPage._entryAccounts();
    const names = entries.map(a => a.name);
    const preset = type => {
      const p = window.Prefs?.get(`newtx.account.${type}`, '');
      return names.includes(p) ? p : names[0] || '';
    };
    return {
      today: DB._msToDate(Date.now()),
      accounts: names,
      categories: { expense: this._categories('expense'), income: this._categories('income') },
      history: DB._query('SELECT i_e, category, account, notes, from_or_to FROM income_or_expense WHERE used = 1 ORDER BY date DESC LIMIT 5000')
        .filter(r => !DB.isTransferCategory(r.category)),
      learned: this.words(),
      balances: Object.fromEntries(entries.map(a => [a.name, a.balance || 0])),
      pending: this.drafts(),
      cashAccount: this.CASH_ACCOUNT,
      cashCategory: this.CASH_CATEGORY,
      cards: this.slipAccounts().from,
      defaults: { expense: preset('expense'), income: preset('income') }
    };
  },

  fitText() {
    const el = document.getElementById('quick-text');
    el.style.height = 'auto';
    if (el.value) el.style.height = `${Math.min(el.scrollHeight + 2, 200)}px`;
  },

  textKey(e) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    this.add();
  },

  add() {
    const input = document.getElementById('quick-text');
    if (!input.value.trim()) return;
    const { drafts, error } = QuickRules.parse(input.value, this._context());
    if (error) return Toast.show(error, 'warning');
    this._store([...drafts.map((d, i) => ({ ...d, id: `${Date.now()}-${i}` })), ...this.drafts()]);
    input.value = '';
    this.fitText();
    this._renderList();
  },

  // ===== Cash left: only the counted amount is typed; the difference becomes the expense draft =====
  _cashCtx: null,

  _renderCash() {
    const form = document.getElementById('quick-cash');
    if (!form) return;
    const ctx = this._cashCtx = this._context();
    const known = ctx.cashAccount in ctx.balances;
    form.querySelectorAll('input, button').forEach(el => { el.disabled = !known; });
    document.getElementById('quick-cash-left').placeholder = known
      ? `เงินสดนับได้ (ในระบบ ${TransactionsPage._money(QuickRules.cashBook(ctx))})`
      : `ไม่พบบัญชีเงินสด ${ctx.cashAccount}`;
    this.previewCash();
  },

  _cashResult(ctx) {
    const value = document.getElementById('quick-cash-left').value;
    if (value === '' || Number(value) < 0) return null;
    return QuickRules._cash(Number(value), ctx.today, ctx);
  },

  previewCash() {
    const el = document.getElementById('quick-cash-preview');
    const result = this._cashResult(this._cashCtx);
    el.className = `text-sm text-right ${result?.error ? 'text-amber-700' : 'text-red-600'}`;
    if (!result) return el.textContent = '';
    el.textContent = result.error || `จะสร้างรายจ่าย ${result.drafts[0].category} ${TransactionsPage._money(result.drafts[0].amount)}`;
  },

  addCash() {
    const result = this._cashResult(this._context());
    if (!result) return;
    if (result.error) return Toast.show(result.error, 'warning');
    this._store([{ ...result.drafts[0], id: `${Date.now()}-cash` }, ...this.drafts()]);
    document.getElementById('quick-cash-left').value = '';
    this._renderList();
  },

  // ===== Slips: read on this device; which slip number belongs to which account is remembered here =====
  slipAccounts() { return { from: {}, to: {}, ...this._read(this.SLIP_ACCOUNTS, {}) }; },

  // Changes wait in SLIP_PENDING ("side|key": account, or null to delete) until Supabase accepts them
  async syncSlipAccounts() {
    try {
      if (!(await this._signedIn())) return;
      // the first sync also uploads what this device remembered before the table existed
      let pending = this._read(this.SLIP_PENDING, null);
      if (!pending) {
        const local = this.slipAccounts();
        pending = Object.fromEntries(['from', 'to'].flatMap(side => Object.entries(local[side]).map(([key, account]) => [`${side}|${key}`, account])));
        localStorage.setItem(this.SLIP_PENDING, JSON.stringify(pending));
      }
      const table = () => window.sb.from('quick_slip_account');
      for (const [id, account] of Object.entries(pending)) {
        const side = id.slice(0, id.indexOf('|'));
        const key = id.slice(side.length + 1);
        const { error } = account
          ? await table().upsert({ side, key, account, updated_at: new Date().toISOString() }, { onConflict: 'user_id,side,key' })
          : await table().delete().eq('side', side).eq('key', key);
        if (error) throw error;
      }
      const { data, error } = await table().select('side,key,account');
      if (error) throw error;
      const map = { from: {}, to: {} };
      data.forEach(r => { map[r.side][r.key] = r.account; });
      localStorage.setItem(this.SLIP_ACCOUNTS, JSON.stringify(map));
      localStorage.setItem(this.SLIP_PENDING, '{}');
    } catch (err) {
      console.warn('slip account sync failed', err.message || err);
    }
  },

  async importSlips(files) {
    const status = text => { const el = document.getElementById('quick-slip-status'); if (el) el.textContent = text; };
    if (!files.length) return;
    if (this._reading) return;
    this._reading = true;
    const failed = [];
    try {
      await this.syncSlipAccounts();
      status('กำลังเตรียมตัวอ่าน ครั้งแรกอาจใช้เวลานาน');
      await SlipOcr.read(files, (n, all) => status(`กำลังอ่านสลิป ${n}/${all}`), (file, gray, original) => {
        const { draft, error } = this._slipDraft(gray, original, DB._msToDate(file.lastModified));
        if (error) return failed.push(file.name);
        this._store([draft, ...this.drafts()]);
        this._renderList();
      });
      status([`อ่านได้ ${files.length - failed.length} รูป`,
        failed.length ? `อ่านไม่ได้: ${failed.join(', ')}` : ''].filter(Boolean).join(' · '));
    } catch (err) {
      status('อ่านสลิปไม่สำเร็จ: ' + (err.message || err));
    } finally {
      this._reading = false;
    }
  },

  _slipDraft(gray, original, fileDate) {
    const ctx = this._context();
    const { draft, error } = SlipRules.parseBoth(gray, original, { accounts: ctx.accounts, fileDate, learned: this.slipAccounts() });
    if (error) return { error };
    if (draft.type === 'expense' && draft.note) {
      const guess = QuickRules._guess(draft.note.toLowerCase(), ctx);
      if (guess.type === 'expense' && ctx.categories.expense.includes(guess.category)) draft.category = guess.category;
    }
    return { draft: { ...draft, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` } };
  },

  _rememberSlip(d) {
    const map = this.slipAccounts();
    const pending = this._read(this.SLIP_PENDING, null);
    const changes = { [`from|${d.fromKey}`]: d.account };
    map.from[d.fromKey] = d.account;
    if (d.toKey && d.type === 'transfer') changes[`to|${d.toKey}`] = map.to[d.toKey] = d.to;
    else if (d.toKey) {
      changes[`to|${d.toKey}`] = null;
      delete map.to[d.toKey];
    }
    localStorage.setItem(this.SLIP_ACCOUNTS, JSON.stringify(map));
    // before the first sync there is no queue yet; that sync uploads the whole local map
    if (pending) localStorage.setItem(this.SLIP_PENDING, JSON.stringify({ ...pending, ...changes }));
  },

  _alreadySaved(d) {
    return DB._query('SELECT date FROM income_or_expense WHERE used = 1 AND account = ? AND ABS(ABS(value) - ?) < 0.005', [d.account, d.amount])
      .some(r => DB._msToDate(r.date) === d.date);
  },

  _warning(text) {
    return `<p class="text-xs font-bold text-amber-700 bg-amber-50 rounded-lg px-2 py-1">${TransactionsPage._esc(text)}</p>`;
  },

  // a second purchase of the same amount on one day is possible, so a card alert only warns
  _alertNotes(d) {
    const otp = d.card === 'OTP';
    return (otp ? this._warning('ข้อความ OTP ยังไม่ยืนยันว่าชำระสำเร็จ') : '')
      + (d.noDate ? this._warning('ข้อความไม่มีวันที่ ตรวจวันที่ก่อนอนุมัติ') : '')
      + (d.account && this._alreadySaved(d) ? this._warning('มีรายการยอดนี้ในบัตรและวันเดียวกันแล้ว ตรวจก่อนอนุมัติ') : '');
  },

  _slipNotes(d) {
    if (d.card) return this._alertNotes(d);
    if (!d.bank) return '';
    const warnings = [...d.warnings, ...(this._alreadySaved(d) ? ['มีรายการยอดนี้ในวันเดียวกันแล้ว อนุมัติซ้ำไม่ได้'] : [])];
    return `<p class="text-xs text-slate-500">จากสลิป ${d.bank}</p>`
      + warnings.map(w => this._warning(w)).join('');
  },

  _typeSelect(d, field, set) {
    const option = (value, text) => `<option value="${value}" ${value === d.type ? 'selected' : ''}>${text}</option>`;
    return `<select class="${field}" ${set('type')} aria-label="ประเภท">${option('expense', 'รายจ่าย')}${option('income', 'รายรับ')}${option('transfer', 'โอนเงิน')}</select>`;
  },

  _card(d) {
    const esc = v => TransactionsPage._esc(v);
    const option = (value, selected, text = value) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(text)}</option>`;
    const field = 'w-full border border-slate-200 rounded-lg px-2 py-2 text-sm bg-white';
    const set = key => `onchange="QuickPage.update('${d.id}', '${key}', this.value)"`;
    const ready = this._ready(d);
    const balance = name => {
      const a = TransactionsPage._entryAccounts().find(x => x.name === name);
      return a ? `<p class="text-xs text-right mt-0.5 px-1 ${a.balance < 0 ? 'text-red-600' : 'text-slate-500'}">คงเหลือ ${TransactionsPage._money(a.balance || 0)}</p>` : '';
    };
    if (d.type === 'transfer') {
      const accounts = (key, label) => `
          <label class="text-xs text-slate-500">${label}
            <select class="${field} text-slate-900 ${d[key] ? '' : '!border-red-500'}" ${set(key)}>
              <option value="">เลือกบัญชี</option>${TransactionsPage._entryAccounts().map(a => option(a.name, d[key])).join('')}</select>
            ${balance(d[key])}
          </label>`;
      return `
      <div class="bg-white rounded-2xl p-3 shadow-sm border-l-4 border-[#2196f3] space-y-2">
        <div class="grid grid-cols-2 gap-2">
          ${this._typeSelect(d, field + ' font-bold text-[#2196f3]', set)}
          <input type="number" inputmode="decimal" class="${field} text-right font-bold" value="${d.amount || ''}" placeholder="0" onfocus="this.select()" data-amount="${d.id}" ${set('amount')} aria-label="จำนวนเงิน">
          ${accounts('account', 'จาก')}${accounts('to', 'ไป')}
          <input type="date" class="${field}" value="${d.date}" ${set('date')} aria-label="วันที่">
          <input type="text" class="${field}" value="${esc(d.note)}" placeholder="โน้ต" ${set('note')} aria-label="โน้ต">
        </div>
        ${this._slipNotes(d)}
        ${this._cardButtons(d.id, ready)}
      </div>`;
    }
    return `
      <div class="bg-white rounded-2xl p-3 shadow-sm border-l-4 ${d.type === 'income' ? 'border-green-500' : 'border-red-500'} space-y-2">
        <div class="grid grid-cols-2 gap-2">
          ${this._typeSelect(d, field, set)}
          <input type="number" inputmode="decimal" class="${field} text-right font-bold" value="${d.amount || ''}" placeholder="0" onfocus="this.select()" data-amount="${d.id}" ${set('amount')} aria-label="จำนวนเงิน">
          <select class="${field} ${d.category ? '' : '!border-red-500'}" ${set('category')} aria-label="หมวด">
            ${this._categoryOptions(d.type, d.category)}</select>
          <div><select class="${field} ${d.account ? '' : '!border-red-500'}" ${set('account')} aria-label="บัญชี"><option value="">เลือกบัญชี</option>${TransactionsPage._entryAccounts().map(a => option(a.name, d.account)).join('')}</select>${balance(d.account)}</div>
          <input type="date" class="${field}" value="${d.date}" ${set('date')} aria-label="วันที่">
          <input type="text" class="${field}" value="${esc(d.from_or_to)}" placeholder="${d.type === 'income' ? 'จาก' : 'ถึง'} (To)" ${set('from_or_to')} aria-label="ผู้รับหรือผู้จ่าย">
          <input type="text" class="${field} col-span-2" value="${esc(d.note)}" placeholder="โน้ต" ${set('note')} aria-label="โน้ต">
        </div>
        ${this._slipNotes(d)}
        ${this._cardButtons(d.id, ready)}
      </div>`;
  },

  _cardButtons(id, ready) {
    return `
        <div class="flex gap-2">
          <button onclick="QuickPage.discard('${id}')" class="flex-1 py-2 rounded-full border border-slate-300 text-slate-600 font-bold">ทิ้ง</button>
          <button onclick="QuickPage.approve('${id}')" ${ready ? '' : 'disabled'} class="flex-1 py-2 rounded-full ${ready ? 'bg-green-600' : 'bg-slate-300'} text-white font-bold">อนุมัติ</button>
        </div>`;
  },

  _ready(d) {
    const filled = d.type === 'transfer' ? d.to && d.to !== d.account : d.category;
    return !!(d.amount > 0 && d.account && d.date && filled && !(d.bank && this._alreadySaved(d)));
  },

  _listHeader(drafts) {
    const button = (action, icon, label, color, enabled) => `<button onclick="QuickPage.${action}()" ${enabled ? '' : 'disabled'} class="shrink-0 p-2 rounded-full border bg-white ${enabled ? color : 'border-slate-200 text-slate-300'}" title="${label}" aria-label="${label}"><i data-lucide="${icon}" class="w-5 h-5"></i></button>`;
    return `<div class="flex items-center gap-2 px-1">
        <p class="flex-1 text-sm text-slate-500">รออนุมัติ ${drafts.length} รายการ (ยังไม่ถูกบันทึก)</p>
        ${button('discardAll', 'trash-2', 'ทิ้งทั้งหมด', 'border-red-500 text-red-600', true)}
        ${button('approveAll', 'check-check', 'อนุมัติทั้งหมด', 'border-green-600 text-green-600', drafts.some(d => this._ready(d)))}
      </div>`;
  },

  discardAll() {
    const count = this.count();
    if (!count || !confirm(`ทิ้งรายการรออนุมัติทั้งหมด ${count} รายการ?`)) return;
    this._store([]);
    this._renderList();
  },

  // only complete drafts are saved, oldest first; the first failure stops the run
  async approveAll() {
    const drafts = this.drafts();
    const ready = drafts.filter(d => this._ready(d)).reverse();
    if (this._bulk || !ready.length) return;
    const left = drafts.length - ready.length;
    const warned = ready.filter(d => d.noDate || d.card === 'OTP' || d.warnings?.length || this._alreadySaved(d)).length;
    const message = [`บันทึก ${ready.length} รายการ?`,
      warned ? `มี ${warned} รายการที่มีคำเตือน` : '',
      left ? `อีก ${left} รายการยังกรอกไม่ครบ จะไม่ถูกบันทึก` : ''].filter(Boolean).join(String.fromCharCode(10));
    if (!confirm(message)) return;
    this._bulk = true;
    try {
      for (const { id } of ready) {
        await this.approve(id);
        const kept = this.drafts().find(d => d.id === id);
        if (kept && this._ready(kept)) break;
      }
    } finally {
      this._bulk = false;
    }
  },

  _renderList() {
    const list = document.getElementById('quick-list');
    if (!list) return;
    this._renderCash();
    const drafts = this.drafts();
    list.innerHTML = drafts.length
      ? `${this._listHeader(drafts)}${drafts.map(d => this._card(d)).join('')}`
      : '<p class="text-center text-slate-400 py-8">ไม่มีรายการรออนุมัติ</p>';
    lucide.createIcons();
  },

  update(id, key, value) {
    const list = this.drafts();
    const d = list.find(x => x.id === id);
    if (!d) return;
    d[key] = key === 'amount' ? Number(value) : value;
    if (key === 'type') {
      d.category = '';
      d.to = d.to || '';
    }
    this._store(list);
    this._renderList();
  },

  discard(id) {
    this._store(this.drafts().filter(d => d.id !== id));
    this._renderList();
  },

  // ===== Templates: tap one to add it to the pending list =====
  openTemplates() {
    document.getElementById('quick-templates')?.remove();
    const esc = x => TransactionsPage._esc(x);
    const templates = TransactionsPage.templates || [];
    const row = (t, i) => {
      const icon = TransactionsPage._safeIcon(t.categories?.icon || 'layout-template');
      const color = TransactionsPage.categories.find(c => String(c.id) === String(t.category_id))?.color || '#94a3b8';
      return `
        <button onclick="QuickPage.useTemplate(${i})" class="w-full flex items-center gap-3 bg-white rounded-2xl p-3 shadow-sm text-left active:bg-slate-50">
          <div class="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-white" style="background-color:${color}"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
          <div class="flex-1 min-w-0">
            <p class="font-bold text-slate-700 truncate">${esc(t.name)}</p>
            <p class="text-xs text-slate-400 truncate">${esc(t.category)}${t.account ? ` · ${esc(t.account)}` : ''}</p>
          </div>
          ${t.amount ? `<p class="font-bold text-slate-800 shrink-0">${TransactionsPage._money(t.amount)}</p>` : ''}
        </button>`;
    };
    document.body.insertAdjacentHTML('beforeend', `
      <div id="quick-templates" class="fixed inset-0 z-[118] bg-slate-100 flex flex-col">
        <div class="bg-[#2196f3] text-white px-3 py-3 flex items-center gap-3 shadow-md shrink-0">
          <button onclick="document.getElementById('quick-templates').remove()" class="p-2 rounded-full hover:bg-white/10" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>
          <h2 class="text-xl font-medium">Templates</h2>
        </div>
        <div class="flex-1 overflow-y-auto"><div class="max-w-xl mx-auto p-3 space-y-2">
          ${templates.length ? templates.map(row).join('') : '<p class="text-center text-slate-400 py-8">ยังไม่มี Template (สร้างได้ที่ Preferences)</p>'}
        </div></div>
      </div>`);
    lucide.createIcons();
  },

  useTemplate(index) {
    const t = (TransactionsPage.templates || [])[index];
    if (!t) return;
    const { defaults } = this._context();
    const draft = {
      id: `${Date.now()}-tpl`, type: t.type, amount: t.amount || 0, category: t.category,
      account: t.account || defaults[t.type], from_or_to: t.from_or_to, note: t.note, label: t.name, date: DB._msToDate(Date.now())
    };
    this._store([draft, ...this.drafts()]);
    document.getElementById('quick-templates')?.remove();
    this._renderList();
    document.querySelector(`[data-amount="${draft.id}"]`)?.focus();
  },

  // ===== "คำที่จำไว้" screen =====
  async openWords() {
    document.getElementById('quick-words')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div id="quick-words" class="fixed inset-0 z-[118] bg-slate-100 flex flex-col">
        <div class="bg-[#2196f3] text-white px-3 py-3 flex items-center gap-3 shadow-md shrink-0">
          <button onclick="document.getElementById('quick-words').remove()" class="p-2 rounded-full hover:bg-white/10" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>
          <h2 class="text-xl font-medium">คำที่จำไว้</h2>
        </div>
        <div class="flex-1 overflow-y-auto"><div id="quick-words-list" class="max-w-xl mx-auto p-3 space-y-3"></div></div>
      </div>`);
    this._renderWords();
    await this.syncWords();
    this._renderWords();
  },

  _wordCard(word, v, index) {
    const esc = x => TransactionsPage._esc(x);
    const field = 'w-full min-w-0 border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white';
    const option = (value, selected, text = value) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(text)}</option>`;
    const isNew = index === null;
    const id = isNew ? 'new' : index;
    const change = key => isNew ? '' : `onchange="QuickPage.editWord(${index}, '${key}', this.value)"`;
    const toggle = (type, text) => `<button type="button" data-type="${type}" onclick="QuickPage.setType('${id}', '${type}')" class="px-3 py-1 rounded-full ${this._toggleClass(type, v.type)}">${text}</button>`;
    const card = `
      <div class="qw-content relative bg-white p-2.5 space-y-1.5 transition-transform">
        <div class="flex items-center gap-2">
          ${isNew
            ? `<input id="qw-new-word" class="${field} flex-1" placeholder="คำใหม่ เช่น กาแฟ">`
            : `<div id="qw-${id}-name" class="flex-1 min-w-0 flex items-center gap-1">
                <p class="min-w-0 truncate font-bold text-slate-800">${esc(word)}</p>
                <button onclick="QuickPage.startRename(${index})" class="p-1.5 rounded-full text-slate-400 hover:bg-slate-100" aria-label="แก้ชื่อคำ"><i data-lucide="pencil" class="w-4 h-4"></i></button>
              </div>`}
          <div id="qw-${id}-toggle" class="shrink-0 flex bg-slate-100 rounded-full p-0.5 text-xs font-bold" aria-label="ประเภท">
            ${toggle('expense', 'จ่าย')}${toggle('income', 'รับ')}
          </div>
          <input type="hidden" id="qw-${id}-type" value="${v.type}">
        </div>
        <div class="flex gap-2">
          <select id="qw-${id}-category" class="${field}" ${change('category')} aria-label="หมวด">
            ${this._categoryOptions(v.type, v.category)}</select>
          <select id="qw-${id}-account" class="${field}" ${change('account')} aria-label="บัญชี">
            <option value="">บัญชีค่าเริ่มต้น</option>${TransactionsPage._entryAccounts(false, [v.account]).map(a => option(a.name, v.account)).join('')}</select>
          ${isNew ? '<button onclick="QuickPage.addWord()" class="shrink-0 px-3 rounded-full bg-[#2196f3] text-white text-sm font-bold">เพิ่มคำ</button>' : ''}
        </div>
      </div>`;
    if (isNew) return `<div class="rounded-2xl overflow-hidden shadow-sm">${card}</div>`;
    return `
      <div class="qw-swipe relative rounded-2xl overflow-hidden shadow-sm" style="touch-action: pan-y"
        onpointerdown="QuickPage.swipeStart(event)" onpointerup="QuickPage.swipeEnd(event)">
        <button onclick="QuickPage.forget(QuickPage._wordKeys[${index}])" class="absolute inset-y-px right-px w-20 text-white text-xs font-bold flex flex-col items-center justify-center gap-1" style="background: #f43f5e; visibility: hidden">
          <i data-lucide="trash-2" class="w-5 h-5"></i><span>ลบ</span>
        </button>
        ${card}
      </div>`;
  },

  _toggleClass(type, selected) {
    if (type !== selected) return 'text-slate-500';
    return type === 'income' ? 'bg-green-600 text-white' : 'bg-red-500 text-white';
  },

  setType(id, type) {
    const input = document.getElementById(`qw-${id}-type`);
    if (input.value === type) return;
    input.value = type;
    document.querySelectorAll(`#qw-${id}-toggle button`).forEach(b => {
      b.className = `px-3 py-1 rounded-full ${this._toggleClass(b.dataset.type, type)}`;
    });
    if (id === 'new') this.fillNewCategories();
    else this.editWord(Number(id), 'type', type);
  },

  // swipe left (finger or mouse drag) uncovers the delete button, like the Transactions list
  swipeStart(e) {
    const onControl = e.pointerType === 'mouse' && e.target.closest('input, select, button');
    this._swipe = onControl ? null : { x: e.clientX, y: e.clientY };
  },

  swipeEnd(e) {
    if (!this._swipe) return;
    const dx = e.clientX - this._swipe.x;
    const dy = e.clientY - this._swipe.y;
    this._swipe = null;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    const show = (card, open) => {
      card.querySelector('.qw-content').style.transform = open ? 'translateX(-5rem)' : '';
      card.firstElementChild.style.visibility = open ? 'visible' : 'hidden';
    };
    document.querySelectorAll('.qw-swipe').forEach(card => show(card, false));
    if (dx < 0) show(e.currentTarget, true);
  },

  _renderWords() {
    const list = document.getElementById('quick-words-list');
    if (!list) return;
    const words = this.words();
    this._wordKeys = Object.keys(words).sort((a, b) => a.localeCompare(b, 'th'));
    list.innerHTML = (this._syncNote ? `<p class="bg-amber-50 text-amber-800 text-sm rounded-xl px-3 py-2">${this._syncNote}</p>` : '')
      + '<button onclick="QuickPage.openSuggestions()" class="w-full py-2 rounded-full border border-[#2196f3] text-[#2196f3] bg-white font-bold">สร้างจากประวัติ</button>'
      + this._wordCard('', { type: 'expense', category: '', account: '' }, null)
      + (this._wordKeys.length
        ? this._wordKeys.map((w, i) => this._wordCard(w, words[w], i)).join('')
        : '<p class="text-center text-slate-400 py-8">ยังไม่มีคำที่จำไว้</p>');
    lucide.createIcons();
  },

  fillNewCategories() {
    const type = document.getElementById('qw-new-type').value;
    document.getElementById('qw-new-category').innerHTML = this._categoryOptions(type);
  },

  async addWord() {
    const get = key => document.getElementById(`qw-new-${key}`).value.trim();
    const word = get('word').toLowerCase();
    if (!word || !get('category')) return Toast.show('กรุณาใส่คำและเลือกหมวด', 'warning');
    await this.remember(word, { type: get('type'), category: get('category'), account: get('account') });
    this._renderWords();
  },

  startRename(index) {
    const box = document.getElementById(`qw-${index}-name`);
    document.getElementById(`qw-${index}-toggle`).classList.add('hidden');
    box.innerHTML = `
      <input class="flex-1 min-w-0 border border-slate-200 rounded-lg px-2 py-2 text-sm" aria-label="ชื่อคำ"
        onkeydown="if (event.key === 'Enter') QuickPage.rename(${index})">
      <button onclick="QuickPage.rename(${index})" class="px-3 py-2 rounded-full bg-[#2196f3] text-white text-sm font-bold">บันทึก</button>
      <button onclick="QuickPage._renderWords()" class="px-3 py-2 rounded-full border border-slate-300 text-slate-600 text-sm font-bold">ยกเลิก</button>`;
    const input = box.querySelector('input');
    input.value = this._wordKeys[index];
    input.focus();
  },

  async rename(index) {
    const old = this._wordKeys[index];
    const name = document.querySelector(`#qw-${index}-name input`).value.trim().toLowerCase();
    if (name === old) return this._renderWords();
    if (!name) return Toast.show('กรุณาใส่คำ', 'warning');
    if (/[0-9]/.test(name)) return Toast.show('คำเรียกต้องไม่มีตัวเลข', 'warning');
    if (this.words()[name]) return Toast.show(`คำซ้ำ: ${name}`, 'warning');
    if (this.words()[old].local === false) {
      if (!(await this._signedIn())) return Toast.show('ต้องเข้าสู่ระบบก่อนจึงจะแก้ชื่อได้', 'error');
      const { error } = await window.sb.from('quick_word').delete().eq('word', old);
      if (error) return Toast.show('แก้ชื่อไม่สำเร็จ: ' + error.message, 'error');
    }
    const words = this.words();
    const { type, category, account } = words[old];
    delete words[old];
    this._storeWords(words);
    await this.remember(name, { type, category, account });
    Toast.show('บันทึกแล้ว', 'success');
    this._renderWords();
  },

  async editWord(index, key, value) {
    const word = this._wordKeys[index];
    const v = { ...this.words()[word], [key]: value };
    // a word needs a category, so changing the type waits for the new category before saving
    if (key === 'type') {
      document.getElementById(`qw-${index}-category`).innerHTML = this._categoryOptions(value);
      return;
    }
    v.type = document.getElementById(`qw-${index}-type`).value;
    v.category = document.getElementById(`qw-${index}-category`).value;
    if (!v.category) return;
    await this.remember(word, v);
    Toast.show('บันทึกแล้ว', 'success');
    this._renderWords();
  },

  // Suggestions from the last 12 months of notes; nothing is remembered until the user ticks and confirms
  openSuggestions() {
    const since = new Date();
    since.setFullYear(since.getFullYear() - 1);
    const rows = DB._query('SELECT i_e, category, account, notes FROM income_or_expense WHERE used = 1 AND date >= ?', [since.getTime()])
      .filter(r => !DB.isTransferCategory(r.category));
    const accounts = TransactionsPage._entryAccounts().map(a => a.name);
    const categories = { expense: this._categories('expense'), income: this._categories('income') };
    const usable = i => ({ ...i, account: accounts.includes(i.account) ? i.account : '' });
    this._ideas = QuickRules.suggest(rows, this.words(), categories).map(usable);
    this._tops = QuickRules.topCategories(rows, categories).map(usable);
    const esc = v => TransactionsPage._esc(v);
    document.getElementById('quick-words-list').innerHTML = `
      <button onclick="QuickPage._renderWords()" class="text-sm text-[#2196f3] font-bold px-1">กลับไปคำที่จำไว้</button>
      <p class="text-sm text-slate-500 px-1">หมวดที่ใช้บ่อยใน 12 เดือน ใส่คำเรียกเฉพาะอันที่ต้องการ</p>
      ${this._tops.map((t, n) => {
        const has = Object.entries(this.words()).filter(([, v]) => v.category === t.category && v.type === t.type).map(([w]) => w);
        return `
        <div class="bg-white rounded-2xl p-3 shadow-sm space-y-1">
          <div class="flex items-center gap-2">
            <p class="flex-1 min-w-0 truncate font-bold text-slate-800">${t.type === 'income' ? 'รายรับ · ' : ''}${esc(t.category)}</p>
            <span class="shrink-0 text-xs text-slate-400">${t.count} ครั้ง</span>
          </div>
          <p class="text-sm text-slate-500 truncate">${esc(t.account || 'บัญชีค่าเริ่มต้น')}${has.length ? ` · มีคำแล้ว: ${esc(has.join(', '))}` : ''}</p>
          <input class="quick-alias w-full border border-slate-200 rounded-lg px-2 py-2 text-sm" data-n="${n}" placeholder="คำเรียก" oninput="QuickPage.countIdeas()">
        </div>`;
      }).join('') || '<p class="text-center text-slate-400 py-4">ยังไม่มีประวัติ</p>'}
      ${this._ideas.length ? '<p class="text-sm text-slate-500 px-1 pt-3">โน้ตที่ใช้ตั้งแต่ 3 ครั้ง เลือกคำที่ต้องการให้จำ</p>' : ''}
      ${this._ideas.map((i, n) => `
        <label class="flex items-center gap-3 bg-white rounded-2xl p-3 shadow-sm">
          <input type="checkbox" class="quick-idea w-5 h-5 shrink-0" value="${n}" onchange="QuickPage.countIdeas()">
          <span class="flex-1 min-w-0">
            <span class="block font-bold text-slate-800 truncate">${esc(i.word)}</span>
            <span class="block text-sm text-slate-500 truncate">${i.type === 'income' ? 'รายรับ · ' : ''}${esc(i.category)} · ${esc(i.account || 'บัญชีค่าเริ่มต้น')}</span>
          </span>
          <span class="shrink-0 text-xs ${i.match < i.count ? 'text-amber-600 font-bold' : 'text-slate-400'}">${i.match < i.count ? `${i.match} จาก ${i.count} ครั้ง` : `${i.count} ครั้ง`}</span>
        </label>`).join('')}
      ${this._ideas.length || this._tops.length ? '<div class="sticky bottom-0 py-2"><button id="quick-add-ideas" onclick="QuickPage.addIdeas()" disabled class="w-full py-3 rounded-full bg-[#2196f3] text-white font-bold shadow-lg">เพิ่มคำที่เลือก (0)</button></div>' : ''}`;
  },

  _chosenIdeas() {
    const ticked = [...document.querySelectorAll('.quick-idea:checked')].map(box => this._ideas[Number(box.value)]);
    const named = [...document.querySelectorAll('.quick-alias')]
      .map(input => ({ ...this._tops[Number(input.dataset.n)], word: input.value.trim().toLowerCase() }))
      .filter(i => i.word);
    return [...ticked, ...named];
  },

  countIdeas() {
    const n = this._chosenIdeas().length;
    const btn = document.getElementById('quick-add-ideas');
    btn.disabled = !n;
    btn.textContent = `เพิ่มคำที่เลือก (${n})`;
  },

  async addIdeas() {
    const chosen = this._chosenIdeas();
    if (!chosen.length) return;
    const names = chosen.map(i => i.word);
    if (names.some(w => /[0-9]/.test(w))) return Toast.show('คำเรียกต้องไม่มีตัวเลข', 'warning');
    const words = this.words();
    const taken = names.filter((w, n) => words[w] || names.indexOf(w) !== n);
    if (taken.length) return Toast.show(`คำซ้ำ: ${taken.join(', ')}`, 'warning');
    chosen.forEach(i => { words[i.word] = { type: i.type, category: i.category, account: i.account }; });
    this._storeWords(words);
    await this.syncWords();
    Toast.show(`เพิ่ม ${chosen.length} คำแล้ว`, 'success');
    this._renderWords();
  },

  async approve(id) {
    const d = this.drafts().find(x => x.id === id);
    if (!d || this._saving || !this._ready(d)) return;
    this._saving = true;
    try {
      const { error } = d.type === 'transfer'
        ? await DB.saveTransfer({ from: d.account, to: d.to, amount: d.amount, note: d.note, date: d.date })
        : await DB.saveEntry({ type: d.type, amount: d.amount, category: d.category, account: d.account, from_or_to: d.from_or_to, note: d.note, date: d.date });
      if (error) return Toast.show('บันทึกไม่สำเร็จ: ' + error.message, 'error');
      if (d.label && d.type !== 'transfer') await this.remember(d.label.toLowerCase(), d);
      if (d.fromKey) {
        this._rememberSlip(d);
        await this.syncSlipAccounts();
      }
      this._store(this.drafts().filter(x => x.id !== id));
      Toast.show('บันทึกรายการสำเร็จ', 'success');
      await TransactionsPage._ensureLookups(true);
      await TransactionsPage._afterWrite();
      this._renderList();
    } catch (err) {
      Toast.show('บันทึกไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      this._saving = false;
    }
  }
};
