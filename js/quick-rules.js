// QuickRules — turn a short typed or dictated Thai/English sentence into draft entries (nothing is saved here)
const QuickRules = {
  CASH: /(?:เงินสด[^\d]*?เหลือ|เหลือ\s*เงินสด)[^\d]*(\d[\d,]*(?:\.\d+)?)\s*(?:บาท)?/,
  INCOME: /เงินเดือน|รายรับ|ได้เงิน|รับเงิน|ดอกเบี้ย|ปันผล/,
  AMOUNT: /(\d[\d,]*(?:\.\d+)?)\s*(?:บาท)?/g,

  // short names for transfers -> start of the account name (rates at the end of a name change over time)
  ALIASES: {
    'ktb': '03 KTB', 'กรุงไทย': '03 KTB', 'tfb': '04 TFB', 'กสิกร': '04 TFB', 'bay': '05 BAY', 'กรุงศรี': '05 BAY',
    'scb': '01 SCB', 'ไทยพาณิชย์': '01 SCB', 'gsb': '09 GSB', 'ออมสิน': '09 GSB', 'tmb': '06 TMB', 'bbl': '13 BBL', 'icbc': '12 ICBC',
    'nbktb': 'NB2 KTB', 'nbscb': 'NB1 SCB', 'nbbay': 'NB7 BAY', 'nbkkp': 'NB5 KKP', 'dime': 'NB5 KKP', 'nbcimb': 'NB3 CIMB'
  },

  _findAccount(part, marks, accounts) {
    const key = part.replace(/บัญชี/g, '').replace(/\s+/g, '').toLowerCase();
    const named = marks.find(m => m.mark === key);
    if (named) return named.name;
    const prefix = this.ALIASES[key];
    return (prefix && accounts.find(name => name.startsWith(prefix))) || '';
  },

  // "โอนจาก X [ไป Y] 400"; without "ไป" the money goes to the cash account
  _transfer(text, date, ctx) {
    // only full account names are marked here, so that their digits are not read as the amount
    const marks = ctx.accounts.map((name, i) => ({ name, mark: String.fromCharCode(0xE000 + i) }));
    let rest = text.trim().replace(/^โอน(เงิน)?/, ' ').toLowerCase();
    [...marks].sort((a, b) => b.name.length - a.name.length)
      .forEach(m => { rest = rest.split(m.name.toLowerCase()).join(` ${m.mark} `); });

    const amounts = [...rest.matchAll(this.AMOUNT)];
    const amount = amounts.length === 1 ? Number(amounts[0][1].replace(/,/g, '')) : 0;
    if (!amount) return { drafts: [], error: 'คำสั่งโอนต้องมีจำนวนเงินหนึ่งจำนวน' };

    const [from, to] = rest.replace(amounts[0][0], ' ').replace('จาก', ' ').split('ไป');
    return { drafts: [{
      type: 'transfer', amount, category: '', note: '', label: '', date,
      account: this._findAccount(from, marks, ctx.accounts),
      to: to === undefined ? ctx.cashAccount : this._findAccount(to, marks, ctx.accounts)
    }] };
  },

  addDays(ymd, n) {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  },

  _date(text, today) {
    if (text.includes('เมื่อวานซืน')) return { text: text.replace(/เมื่อวานซืน/g, ' '), date: this.addDays(today, -2) };
    if (text.includes('เมื่อวาน')) return { text: text.replace(/เมื่อวาน(นี้)?/g, ' '), date: this.addDays(today, -1) };
    return { text: text.replace(/วันนี้/g, ' '), date: today };
  },

  // Account names hold digits ("NB1 SCB 0.45%"), so swap them for one private-use character before reading amounts
  _markAccounts(text, accounts) {
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const marks = accounts.map((name, i) => ({ name, mark: String.fromCharCode(0xE000 + i) }));
    [...marks].sort((a, b) => b.name.length - a.name.length).forEach(m => {
      text = text.replace(new RegExp(esc(m.name), 'gi'), ` ${m.mark} `);
    });
    // a single word such as "SCB" counts when only one account has it
    text = text.replace(/[A-Za-z]{3,}/g, word => {
      const hit = marks.filter(m => m.name.toLowerCase().split(/[^a-z]+/).includes(word.toLowerCase()));
      return hit.length === 1 ? ` ${hit[0].mark} ` : word;
    });
    return { text, marks };
  },

  _takeAccount(part, marks) {
    let account = null;
    const label = part.replace(/[-]/g, ch => {
      account = marks.find(m => m.mark === ch)?.name || account;
      return ' ';
    });
    return { account, label: label.replace(/บาท/g, ' ').replace(/\s+/g, ' ').trim() };
  },

  _mostCommon(rows, key) {
    const count = new Map();
    rows.forEach(r => count.set(r[key], (count.get(r[key]) || 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  },

  // learned correction, then notes of past entries, then category names
  _guess(label, ctx) {
    const key = label.toLowerCase();
    if (!key) return {};
    if (ctx.learned?.[key]) return ctx.learned[key];

    const text = r => [r.notes, r.from_or_to].map(v => String(v || '').trim().toLowerCase());
    let rows = ctx.history.filter(r => text(r).includes(key));
    if (!rows.length && key.length >= 3) rows = ctx.history.filter(r => text(r).some(v => v.includes(key)));
    if (rows.length) {
      const category = this._mostCommon(rows, 'category');
      const same = rows.filter(r => r.category === category);
      return { category, type: same[0].i_e === 1 ? 'income' : 'expense', account: this._mostCommon(same, 'account') };
    }

    for (const type of ['expense', 'income']) {
      const category = ctx.categories[type].find(name => {
        const plain = name.toLowerCase();
        return plain === key || (key.length >= 3 && plain.includes(key)) || (plain.length >= 3 && key.includes(plain));
      });
      if (category) return { category, type };
    }
    return {};
  },

  // Words worth remembering: notes used at least `min` times; notes with digits would be read as amounts when typed
  suggest(rows, known = {}, categories, min = 3, limit = 50) {
    const groups = new Map();
    rows.forEach(r => {
      const word = String(r.notes || '').trim().toLowerCase();
      const type = r.i_e === 1 ? 'income' : 'expense';
      if (!word || word.length > 40 || /[0-9]/.test(word) || known[word] || !categories[type].includes(r.category)) return;
      if (!groups.has(word)) groups.set(word, []);
      groups.get(word).push(r);
    });
    return [...groups.entries()].filter(([, list]) => list.length >= min)
      .sort((a, b) => b[1].length - a[1].length).slice(0, limit)
      .map(([word, list]) => {
        const category = this._mostCommon(list, 'category');
        const same = list.filter(r => r.category === category);
        return {
          word, category, type: same[0].i_e === 1 ? 'income' : 'expense', account: this._mostCommon(same, 'account'),
          count: list.length, match: same.length
        };
      });
  },

  // Most used categories with the account used most for each; the user names them
  topCategories(rows, categories, limit = 15) {
    const groups = new Map();
    rows.forEach(r => {
      const type = r.i_e === 1 ? 'income' : 'expense';
      if (!categories[type].includes(r.category)) return;
      const key = `${type}|${r.category}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    return [...groups.values()].sort((a, b) => b.length - a.length).slice(0, limit).map(list => ({
      category: list[0].category, type: list[0].i_e === 1 ? 'income' : 'expense',
      account: this._mostCommon(list, 'account'), count: list.length
    }));
  },

  _cash(stated, date, ctx) {
    const account = ctx.cashAccount;
    if (!(account in ctx.balances)) return { drafts: [], error: `ไม่พบบัญชีเงินสด ${account}` };
    // entries still waiting for approval already explain part of the difference
    const waiting = ctx.pending.reduce((sum, d) => {
      if (d.type === 'transfer' && d.to === account) return sum + d.amount;
      if (d.account !== account) return sum;
      return sum + (d.type === 'income' ? d.amount : -d.amount);
    }, 0);
    const book = ctx.balances[account] + waiting;
    const spent = Math.round((book - stated) * 100) / 100;
    if (spent === 0) return { drafts: [], error: 'ยอดเงินสดตรงกับในแอปแล้ว' };
    if (spent < 0) return { drafts: [], error: `เงินสดมากกว่าในแอป ${-spent} บาท กรุณาบันทึกเป็นรายรับหรือโอนเอง` };
    const category = ctx.categories.expense.includes(ctx.cashCategory) ? ctx.cashCategory : '';
    return { drafts: [{ type: 'expense', amount: spent, category, account, note: '', label: '', date }] };
  },

  // ctx = { today, accounts, categories: {expense, income}, history, learned, balances, pending, cashAccount, cashCategory, defaults: {expense, income} }
  parse(input, ctx) {
    const { text, date } = this._date(String(input || ''), ctx.today);
    const cash = text.match(this.CASH);
    if (cash) return this._cash(Number(cash[1].replace(/,/g, '')), date, ctx);
    if (text.trim().startsWith('โอน')) return this._transfer(text, date, ctx);

    const marked = this._markAccounts(text, ctx.accounts);
    const parts = [];
    let last = 0;
    for (const m of marked.text.matchAll(this.AMOUNT)) {
      parts.push({ before: marked.text.slice(last, m.index), amount: Number(m[1].replace(/,/g, '')) });
      last = m.index + m[0].length;
    }
    if (!parts.length) return { drafts: [], error: 'ไม่พบจำนวนเงิน' };
    const tail = this._takeAccount(marked.text.slice(last), marked.marks);

    const drafts = parts.filter(p => p.amount > 0).map((p, i, all) => {
      const own = this._takeAccount(p.before, marked.marks);
      const isLast = i === all.length - 1;
      const label = own.label || (isLast ? tail.label : '');
      const guess = this._guess(label, ctx);
      const type = guess.type || (this.INCOME.test(label) ? 'income' : 'expense');
      const guessed = ctx.accounts.includes(guess.account) ? guess.account : null;
      const account = own.account || (isLast ? tail.account : null) || guessed || ctx.defaults[type] || '';
      const category = ctx.categories[type].includes(guess.category) ? guess.category : '';
      return { type, amount: p.amount, category, account, note: label, label, date };
    });
    return drafts.length ? { drafts } : { drafts, error: 'ไม่พบจำนวนเงิน' };
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = QuickRules;
else window.QuickRules = QuickRules;
