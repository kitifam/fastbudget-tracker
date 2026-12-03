// Quick entry: sentences become drafts kept on this device; nothing is saved until the user approves each one
window.QuickPage = {
  STORE: 'fb_quick_drafts',
  LEARNED: 'fb_quick_learned',
  CASH_ACCOUNT: 'Ake Cash',
  CASH_CATEGORY: 'F.Dialy',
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
          <button onclick="QuickPage.openWords()" class="px-3 py-1.5 rounded-full bg-white/20 text-sm font-bold">คำที่จำไว้</button>
        </div>
        <div class="flex-1 overflow-y-auto">
          <div class="max-w-xl mx-auto p-3 space-y-3">
            <div class="bg-white rounded-2xl p-3 shadow-sm space-y-2">
              <textarea id="quick-text" rows="2" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-lg"
                placeholder="เช่น กาแฟ 50 หรือ เงินสดเหลือ 1000"></textarea>
              <button onclick="QuickPage.add()" class="w-full py-2 rounded-full bg-[#2196f3] text-white font-bold">สร้างรายการรออนุมัติ</button>
            </div>
            <div id="quick-list" class="space-y-3"></div>
          </div>
        </div>
      </div>`);
    this._renderList();
    document.getElementById('quick-text').focus();
    await this.syncWords();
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
      defaults: { expense: preset('expense'), income: preset('income') }
    };
  },

  add() {
    const input = document.getElementById('quick-text');
    if (!input.value.trim()) return;
    const { drafts, error } = QuickRules.parse(input.value, this._context());
    if (error) return Toast.show(error, 'warning');
    this._store([...this.drafts(), ...drafts.map((d, i) => ({ ...d, id: `${Date.now()}-${i}` }))]);
    input.value = '';
    this._renderList();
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
          <p class="self-center font-bold text-[#2196f3]">โอนเงิน</p>
          <input type="number" inputmode="decimal" class="${field} text-right font-bold" value="${d.amount}" ${set('amount')} aria-label="จำนวนเงิน">
          ${accounts('account', 'จาก')}${accounts('to', 'ไป')}
          <input type="date" class="${field}" value="${d.date}" ${set('date')} aria-label="วันที่">
          <input type="text" class="${field}" value="${esc(d.note)}" placeholder="โน้ต" ${set('note')} aria-label="โน้ต">
        </div>
        ${this._cardButtons(d.id, ready)}
      </div>`;
    }
    return `
      <div class="bg-white rounded-2xl p-3 shadow-sm border-l-4 ${d.type === 'income' ? 'border-green-500' : 'border-red-500'} space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <select class="${field}" ${set('type')} aria-label="ประเภท">${option('expense', d.type, 'รายจ่าย')}${option('income', d.type, 'รายรับ')}</select>
          <input type="number" inputmode="decimal" class="${field} text-right font-bold" value="${d.amount}" ${set('amount')} aria-label="จำนวนเงิน">
          <select class="${field} ${d.category ? '' : '!border-red-500'}" ${set('category')} aria-label="หมวด">
            ${this._categoryOptions(d.type, d.category)}</select>
          <div><select class="${field}" ${set('account')} aria-label="บัญชี">${TransactionsPage._entryAccounts().map(a => option(a.name, d.account)).join('')}</select>${balance(d.account)}</div>
          <input type="date" class="${field}" value="${d.date}" ${set('date')} aria-label="วันที่">
          <input type="text" class="${field}" value="${esc(d.note)}" placeholder="โน้ต" ${set('note')} aria-label="โน้ต">
        </div>
        ${this._cardButtons(d.id, ready)}
      </div>`;
  },

  _cardButtons(id, ready) {
    return `
        <div class="flex gap-2">
          <button onclick="QuickPage.discard('${id}')" class="flex-1 py-2 rounded-full border border-slate-300 text-slate-600 font-bold">ทิ้ง</button>
          <button onclick="QuickPage.approve('${id}')" ${ready ? '' : 'disabled'} class="flex-1 py-2 rounded-full bg-green-600 text-white font-bold">อนุมัติ</button>
        </div>`;
  },

  _ready(d) {
    const filled = d.type === 'transfer' ? d.to && d.to !== d.account : d.category;
    return !!(d.amount > 0 && d.account && d.date && filled);
  },

  _renderList() {
    const list = document.getElementById('quick-list');
    if (!list) return;
    const drafts = this.drafts();
    list.innerHTML = drafts.length
      ? `<p class="text-sm text-slate-500 px-1">รออนุมัติ ${drafts.length} รายการ (ยังไม่ถูกบันทึก)</p>${drafts.map(d => this._card(d)).join('')}`
      : '<p class="text-center text-slate-400 py-8">ไม่มีรายการรออนุมัติ</p>';
    lucide.createIcons();
  },

  update(id, key, value) {
    const list = this.drafts();
    const d = list.find(x => x.id === id);
    if (!d) return;
    d[key] = key === 'amount' ? Number(value) : value;
    if (key === 'type') d.category = '';
    this._store(list);
    this._renderList();
  },

  discard(id) {
    this._store(this.drafts().filter(d => d.id !== id));
    this._renderList();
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
        : await DB.saveEntry({ type: d.type, amount: d.amount, category: d.category, account: d.account, note: d.note, date: d.date });
      if (error) return Toast.show('บันทึกไม่สำเร็จ: ' + error.message, 'error');
      if (d.label) await this.remember(d.label.toLowerCase(), d);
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
