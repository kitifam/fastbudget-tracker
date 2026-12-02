// Reads an Easy Bills Reminder backup (.xml) and turns each active repeating bill into one reminder candidate.
const BillImport = {
  // shortcut: RepeatPeriod 2 = month is the only value seen in real data; other values are read as month and flagged, check when one appears
  PERIODS: { 2: 'month' },

  _decode(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  },

  _rows(xml, tag) {
    return [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => m[1]);
  },

  _field(row, name) {
    const m = row.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
    return m ? this._decode(m[1]).trim() : '';
  },

  // Credit cards are read from the Credit Cards page, and a few names are plain alerts: these are only the default choices
  defaultKind(name) {
    if (/^(Cr\d*\s|ICBC)/i.test(name)) return 'skip';
    if (/UnionPay|วงเงิน/i.test(name)) return 'alert';
    return 'bill';
  },

  parse(xml) {
    if (!/<export-data[^>]*name='EasyBillsDB'/.test(xml)) throw new Error('ไม่ใช่ไฟล์สำรองของ Easy Bills Reminder');
    const rules = new Map(this._rows(xml, 'RepeatedBillRow').map(r => [this._field(r, 'RepeatedBillId'), r]));
    const unpaid = this._rows(xml, 'BillRow').filter(b => this._field(b, 'Status') !== '2' && this._field(b, 'RepeatedBillId') !== '0');
    const byRule = new Map();
    for (const b of unpaid) {
      const id = this._field(b, 'RepeatedBillId');
      if (!byRule.has(id) || this._field(b, 'DueDate') < this._field(byRule.get(id), 'DueDate')) byRule.set(id, b);
    }
    return [...byRule.entries()].map(([id, b]) => {
      const rule = rules.get(id);
      const name = this._field(b, 'BillName');
      const date = this._field(b, 'DueDate');
      const period = rule ? this.PERIODS[this._field(rule, 'RepeatPeriod')] : null;
      return {
        ruleId: id, name, next_date: date, kind: this.defaultKind(name),
        direction: this._field(b, 'Type') === '1' ? 'income' : 'expense',
        amount: Number(this._field(b, 'Amount')) || 0,
        period: period || 'month', periodUnknown: !period,
        every: Math.max(1, parseInt(rule ? this._field(rule, 'RepeatFrequency') : '1', 10) || 1),
        anchor_day: Number(date.slice(8, 10)) || null,
        days_before: Math.min(30, Math.max(0, parseInt(this._field(b, 'NotificationDays'), 10) || 0)),
        note: this._field(b, 'Note') || null
      };
    }).sort((a, b) => a.next_date.localeCompare(b.next_date) || a.name.localeCompare(b.name));
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = BillImport;
else window.BillImport = BillImport;
