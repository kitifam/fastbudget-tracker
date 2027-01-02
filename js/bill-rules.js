// Pure date rules for bill reminders (shared by the Bills page and, later, the push cron). Dates are 'YYYY-MM-DD' strings.
const BillRules = {
  PAID_GRACE_DAYS: 3,    // a transfer to the card this many days before the due date already counts for it
  OVERDUE_CARD_DAYS: 5,  // an unpaid card stays "overdue" this long after its payment day

  _days(s) {
    const [y, m, d] = s.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
  },

  _str(days) {
    return new Date(days * 86400000).toISOString().slice(0, 10);
  },

  daysBetween(from, to) {
    return this._days(to) - this._days(from);
  },

  // Start of the current 08:00 / 20:00 slot; an acknowledge on Overview lasts until the next one
  lastCheck(now) {
    const d = new Date(now);
    const h = d.getHours();
    d.setHours(h >= 20 ? 20 : h >= 8 ? 8 : -4, 0, 0, 0);
    return d.getTime();
  },

  addDays(s, n) {
    return this._str(this._days(s) + n);
  },

  // day-of-month clamped to the month length; month may be out of 0..11
  _clamped(y, m, day) {
    const first = new Date(Date.UTC(y, m, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
  },

  // Next occurrence after `date`; month and year steps keep the original day (anchorDay), clamped to month end. null = one-off.
  nextDate(date, period, every = 1, anchorDay = null) {
    if (period === 'once') return null;
    if (period === 'day') return this.addDays(date, every);
    if (period === 'week') return this.addDays(date, 7 * every);
    const [y, m, d] = date.split('-').map(Number);
    const months = period === 'year' ? 12 * every : every;
    return this._clamped(y, m - 1 + months, anchorDay || d);
  },

  // Payment day of a credit card (1..31) as the previous and next date around `today`
  cardDueDates(payDay, today) {
    if (!payDay || payDay <= 0) return null;
    const [y, m, d] = today.split('-').map(Number);
    const here = this._clamped(y, m - 1, payDay);
    const next = here >= today ? here : this._clamped(y, m, payDay);
    const prev = here < today ? here : this._clamped(y, m - 2, payDay);
    return { prev, next };
  },

  // Statement period named after the month it ends in, like Fast Budget's Account transactions:
  // from the starting day of the month before up to the day before the starting day of this month (starting day 1 = the month itself)
  statementPeriod(startDay, year, month0) {
    if (!(startDay > 1)) return { start: this._clamped(year, month0, 1), end: this.addDays(this._clamped(year, month0 + 1, 1), -1) };
    return { start: this._clamped(year, month0 - 1, startDay), end: this.addDays(this._clamped(year, month0, startDay), -1) };
  },

  // The statement a bill due on `due` pays: the latest one that has closed before that date
  statementForDue(startDay, due) {
    const [y, m] = due.split('-').map(Number);
    const period = this.statementPeriod(startDay, y, m - 1);
    if (period.end < due) return period;
    const prev = new Date(Date.UTC(y, m - 2, 1));
    return this.statementPeriod(startDay, prev.getUTCFullYear(), prev.getUTCMonth());
  },

  // [year, month0] naming the statement period that contains `today`
  statementMonthOf(startDay, today) {
    const [y, m] = today.split('-').map(Number);
    const rolled = startDay > 1 && today >= this._clamped(y, m - 1, startDay);
    const first = new Date(Date.UTC(y, m - 1 + (rolled ? 1 : 0), 1));
    return [first.getUTCFullYear(), first.getUTCMonth()];
  },

  // paymentDates: dates (YYYY-MM-DD) of transfers made to the card
  cardPaid(due, paymentDates) {
    const from = this.addDays(due, -this.PAID_GRACE_DAYS);
    return paymentDates.some(p => p >= from);
  },

  // The one due date to show for a card: the recent unpaid one if overdue, else the coming one; null when settled or nothing owed
  cardReminderDate(payDay, today, outstanding, paymentDates) {
    const dates = this.cardDueDates(payDay, today);
    if (!dates || !(outstanding > 0)) return null;
    const lateBy = this.daysBetween(dates.prev, today);
    if (lateBy <= this.OVERDUE_CARD_DAYS && !this.cardPaid(dates.prev, paymentDates)) return dates.prev;
    return this.cardPaid(dates.next, paymentDates) ? null : dates.next;
  },

  // rows: { date, signed } -> overdue (before today) and upcoming groups, each sorted by date with a signed total
  group(rows, today) {
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name)));
    const make = list => ({ items: list, total: list.reduce((s, r) => s + (r.signed || 0), 0) });
    return { overdue: make(sorted.filter(r => r.date < today)), upcoming: make(sorted.filter(r => r.date >= today)) };
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = BillRules;
else window.BillRules = BillRules;
