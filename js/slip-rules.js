// SlipRules — turn the OCR text of a Thai bank slip into a draft (nothing is saved here)
const SlipRules = {
  MONTHS: ['ม.ค', 'ก.พ', 'มี.ค', 'เม.ย', 'พ.ค', 'มิ.ย', 'ก.ค', 'ส.ค', 'ก.ย', 'ต.ค', 'พ.ย', 'ธ.ค'],
  MONEY: /(\d{1,3}(?:[.,]\d{3})+|\d+)[.,](\d{2})(?!\d)/,
  // start of the account name each bank's slips are paid from by default
  SOURCES: { KTB: 'NB2 KTB', TFB: '04 TFB', BAY: '05 BAY', GSB: '09 GSB', UOB: 'NB4 TMRW' },
  BILLERS: [{ match: /อิออน/, account: 'Cr0 Rabbit AEON' }],
  // the user's own slip notes that stand for an account with another name
  NOTES: { 'cr6 grab': 'Cr6,9 Citi' },
  EN_MONTHS: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'],

  _bank(text) {
    if (/KSA\d{6,}/.test(text)) return 'BAY';
    if (/krungthai/i.test(text)) return 'KTB';
    if (text.includes('กสิกร')) return 'TFB';
    if (text.includes('ธนาคารออมสิน')) return 'GSB';
    if (/TMRW\s*Everyday/i.test(text)) return 'UOB';
    return text.includes('กรุงไทย') ? 'KTB' : '';
  },

  // the value sits on the label's line or just below it; OCR may read the thousands comma as a dot
  _money(lines, label) {
    const at = lines.findIndex(line => label.test(line));
    if (at < 0) return null;
    for (const line of lines.slice(at, at + 4)) {
      const found = line.match(this.MONEY);
      if (found) return Number(`${found[1].replace(/[.,]/g, '')}.${found[2]}`);
    }
    return null;
  },

  _ymd(day, month, year, buddhist = true) {
    const y = buddhist ? (year.length === 2 ? 2500 + Number(year) : Number(year)) - 543 : Number(year);
    const date = new Date(Date.UTC(y, month, Number(day)));
    return date.getUTCMonth() === month ? date.toISOString().slice(0, 10) : '';
  },

  _date(raw) {
    // OCR sometimes adds a lower vowel ("พ.ุย."); no month abbreviation has one
    const text = raw.replace(/[ุู]/g, '');
    const months = this.MONTHS.map(m => m.replace(/\./g, '\\.?')).join('|');
    const clean = text.match(new RegExp(`(\\d{1,2})\\s*(${months})\\.?\\s*(25\\d\\d|\\d\\d)`));
    if (clean) {
      const month = this.MONTHS.findIndex(m => m.replace(/\./g, '') === clean[2].replace(/\./g, ''));
      return { date: this._ymd(clean[1], month, clean[3]), repaired: false };
    }
    const english = text.match(new RegExp(`(\\d{1,2})\\s*(${this.EN_MONTHS.join('|')})[a-z]*\\.?\\s*(20\\d\\d)`, 'i'));
    if (english) {
      return { date: this._ymd(english[1], this.EN_MONTHS.indexOf(english[2].toLowerCase()), english[3], false), repaired: false };
    }
    // seen on real slips: "1 ธ.ค." read as "18.ค."
    const broken = text.match(/(\d{1,2})\s*8\s*\.ค\.\s*(25\d\d|\d\d)/);
    return broken ? { date: this._ymd(broken[1], 11, broken[2]), repaired: true } : { date: '', repaired: false };
  },

  _memo(lines) {
    const label = /(?:บันทึก|โน้ต)ช.{0,2}วยจำ\s*[:：]?/;
    const at = lines.findIndex(l => label.test(l));
    if (at < 0) return '';
    // some banks put the note on the line below the label
    const below = lines.slice(at + 1).find(l => l.trim()) || '';
    const memo = (lines[at].split(label)[1].trim() || below).replace(/\s+/g, ' ').trim();
    // OCR reads a card code such as "Cr0" as "๐60", and "Cr9" as "๐9" or "๐69"
    return memo.replace(/^๐6?(?=\d)/, 'Cr');
  },

  // Both readings of one image: UOB slips read right from the original, the others from the grey one
  parseBoth(gray, original, ctx) {
    const a = this.parse(gray, ctx);
    const b = this.parse(original, ctx);
    const useOriginal = a.error || (!b.error && [a.draft.bank, b.draft?.bank].includes('UOB'));
    const best = useOriginal ? b : a;
    if (best.error || a.error || b.error) return best;
    if (a.draft.amount !== b.draft.amount) {
      best.draft.warnings.push(`ตรวจยอด อ่านได้สองค่า ${a.draft.amount} และ ${b.draft.amount}`);
    }
    return best;
  },

  // ctx = { accounts, fileDate, learned: { from: {key: account}, to: {key: account} } }
  parse(raw, ctx) {
    // OCR returns sara am as two characters
    const text = String(raw || '').replace(/ํา/g, 'ำ');
    const lines = text.split(/\r?\n/);
    const bank = this._bank(text);
    const baht = text.match(new RegExp(`THB\\s*${this.MONEY.source}`));
    const amount = this._money(lines, /จำนวน/) || (baht && Number(`${baht[1].replace(/[.,]/g, '')}.${baht[2]}`));
    if (!amount) return { error: 'อ่านจำนวนเงินจากสลิปไม่ได้' };

    const warnings = [];
    const read = this._date(text);
    if (!read.date) warnings.push('อ่านวันที่ไม่ได้ ใช้วันที่ของไฟล์');
    else if (read.repaired) warnings.push('ตรวจวันที่ อ่านได้ไม่ชัด');
    const fee = this._money(lines, /ค่าธรรมเนียม/);
    if (fee > 0) warnings.push(`มีค่าธรรมเนียม ${fee} บาท ยังไม่ได้รวม`);

    // only the visible digits of the masked numbers are kept, to remember which account they belong to
    const masked = (text.match(/X{3}-[\dX]-[\dX]{5}-[\dX]|\d{4}x{4}\d{4}|XXX\s*xxx\s*\d{3}\s*\d/g) || [])
      .map(n => `${bank}:${n.replace(/\D/g, '')}`);
    const fromKey = masked[0] || bank;
    const biller = this.BILLERS.find(b => b.match.test(text));
    const note = this._memo(lines);
    const toKey = masked[1] || (biller ? `${bank}:${biller.account}` : note ? `${bank}:${note.toLowerCase()}` : '');

    const owned = name => (ctx.accounts.includes(name) ? name : '');
    const prefix = this.SOURCES[bank];
    const account = owned(ctx.learned?.from?.[fromKey]) || (prefix && ctx.accounts.find(a => a.startsWith(prefix))) || '';
    const to = owned(ctx.learned?.to?.[toKey])
      || ctx.accounts.find(a => a.toLowerCase() === note.toLowerCase())
      || owned(this.NOTES[note.toLowerCase()])
      || owned(biller?.account);
    const transfer = !!to && to !== account;

    return {
      draft: {
        type: transfer ? 'transfer' : 'expense', amount, account, to: transfer ? to : '', category: '', note, label: '',
        date: read.date || ctx.fileDate, bank, fromKey, toKey, warnings
      }
    };
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = SlipRules;
else window.SlipRules = SlipRules;
