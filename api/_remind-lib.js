// Daily bill digest: what is due soon for one user, and the push message for it (files starting with "_" are not API routes)
import fs from 'node:fs';

export const OVERDUE_BILL_DAYS = 7;   // an unpaid stored bill is reminded for this many days after its date
const PAGE = 1000;
// CCARD_Monthly_Bill is posted automatically on the payment day whether or not the card was paid, so it is not a payment
const PAYMENT_CATEGORIES = ['Transfer between accounts', 'CCARD_Manual_Bill'];
const TRANSFER_CATEGORIES = ['Transfer between accounts', 'CCARD_Manual_Bill', 'CCARD_Monthly_Bill'];

export function loadBillRules() {
  const src = fs.readFileSync(new URL('../js/bill-rules.js', import.meta.url), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'window', src)(mod, {});
  return mod.exports;
}

// Bangkok calendar date of an epoch-ms timestamp (the app stores local times)
export const bkkDate = ms => new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);

// items: { name, date, source: 'bill' | 'card', daysBefore }
export function pickDue(items, today, R, cardDays) {
  return items
    .map(i => ({ ...i, left: R.daysBetween(today, i.date) }))
    .filter(i => i.left < 0 ? (i.source === 'card' || -i.left <= OVERDUE_BILL_DAYS) : i.left <= (i.source === 'card' ? cardDays : i.daysBefore))
    .sort((a, b) => a.left - b.left || a.name.localeCompare(b.name));
}

const when = left => left === 0 ? 'วันนี้' : left === 1 ? 'พรุ่งนี้' : left > 1 ? `อีก ${left} วัน` : `เลยมา ${-left} วัน`;

export function digest(due) {
  if (!due.length) return null;
  const money = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lines = due.slice(0, 5).map(i => `${i.name}: ${when(i.left)}${i.amount > 0 ? ` ฿${money(i.amount)}` : ''}`);
  if (due.length > 5) lines.push(`และอีก ${due.length - 5} รายการ`);
  return { title: `FastBudget: ${due.length} รายการใกล้ครบกำหนด`, body: lines.join('\n'), url: './dashboard.html#bills' };
}

async function fetchAll(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// Same outstanding amount as the Credit Cards page: expenses after the latest "--cutoff" note, else the stored value
async function cardOutstanding(sb, uid, card, cutoffs) {
  const cutoff = cutoffs.get(card.name);
  if (cutoff === undefined) return Math.abs(card.value || 0);
  const rows = await fetchAll(() => sb.from('income_or_expense').select('value').eq('user_id', uid).is('deleted_at', null)
    .eq('account', card.name).eq('i_e', 0).neq('category', 'Transfer between accounts').gt('date', cutoff).order('_id'));
  return rows.reduce((s, r) => s + (r.value || 0), 0);
}

// Net of a card's own income and expenses in a statement period (card payments left out), as the Credit Cards page counts it
async function statementNet(sb, uid, name, period) {
  const from = Date.parse(`${period.start}T00:00:00+07:00`), to = Date.parse(`${period.end}T23:59:59.999+07:00`);
  const rows = await fetchAll(() => sb.from('income_or_expense').select('i_e,value,used,category').eq('user_id', uid).is('deleted_at', null)
    .eq('account', name).in('i_e', [0, 1]).gte('date', from).lte('date', to).order('_id'));
  return rows.filter(r => r.used !== 0 && !TRANSFER_CATEGORIES.includes(r.category))
    .reduce((s, r) => s + (r.i_e === 1 ? r.value : -r.value), 0);
}

export async function collectItems(sb, uid, today, R) {
  const items = [];
  const bills = await fetchAll(() => sb.from('bill_reminder').select('*').eq('user_id', uid).order('id'));
  for (const b of bills) items.push({ name: b.name, date: b.next_date, source: 'bill', daysBefore: b.days_before, amount: Number(b.amount) || 0 });

  const cards = await fetchAll(() => sb.from('credit_cards').select('name,payment_day,starting_day,value').eq('user_id', uid).is('deleted_at', null)
    .eq('use_account', 1).gt('payment_day', 0).order('_id'));
  if (!cards.length) return items;

  const skipRows = await fetchAll(() => sb.from('card_reminder_skip').select('card,due').eq('user_id', uid).order('due'));
  const skipped = new Set(skipRows.map(r => `${r.card}|${r.due}`));

  const since = Date.parse(`${today}T00:00:00Z`) - 70 * 86400000;
  // A payment is a pair of rows; the card's side is the income row (i_e = 1) in a transfer category
  const transfers = await fetchAll(() => sb.from('income_or_expense').select('account,date').eq('user_id', uid).is('deleted_at', null)
    .eq('i_e', 1).in('category', PAYMENT_CATEGORIES).gte('date', since).order('_id'));
  const paid = new Map();
  for (const t of transfers) paid.set(t.account, [...(paid.get(t.account) || []), bkkDate(t.date)]);

  const marks = await fetchAll(() => sb.from('income_or_expense').select('account,date').eq('user_id', uid).is('deleted_at', null)
    .ilike('notes', '%--cutoff%').order('_id'));
  const cutoffs = new Map();
  for (const m of marks) cutoffs.set(m.account, Math.max(cutoffs.get(m.account) ?? 0, m.date));

  for (const card of cards) {
    const owed = await cardOutstanding(sb, uid, card, cutoffs);
    const date = R.cardReminderDate(card.payment_day, today, owed, paid.get(card.name) || []);
    if (!date || skipped.has(`${card.name}|${date}`)) continue;
    // the amount is what the statement closed before this due date came to; nothing to pay means no reminder
    const period = R.statementForDue(card.starting_day > 0 ? card.starting_day : 1, date);
    const amount = Math.max(0, -await statementNet(sb, uid, card.name, period));
    if (amount > 0) items.push({ name: card.name, date, source: 'card', daysBefore: 0, amount });
  }
  return items;
}

// Sends the digest to every subscription of one user; dead subscriptions (404 / 410) are deleted. send(sub, payload) throws with statusCode on failure.
export async function runUser(sb, uid, { today, R, send, test = false }) {
  const { data: subs, error } = await sb.from('push_subscriptions').select('*').eq('user_id', uid);
  if (error) throw new Error(`push_subscriptions: ${error.message}`);
  if (!subs.length) return { uid, subscriptions: 0, due: 0, sent: 0, removed: 0 };

  const items = await collectItems(sb, uid, today, R);
  const result = { uid, subscriptions: subs.length, due: 0, sent: 0, removed: 0, errors: [] };
  for (const sub of subs) {
    const due = pickDue(items, today, R, sub.card_days_before);
    result.due = Math.max(result.due, due.length);
    const payload = digest(due) || (test ? { title: 'FastBudget', body: 'ทดสอบการแจ้งเตือน: ตอนนี้ไม่มีบิลใกล้ครบกำหนด', url: './dashboard.html#bills' } : null);
    if (!payload) continue;
    try {
      await send(sub, payload);
      result.sent++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await sb.from('push_subscriptions').delete().eq('id', sub.id);
        result.removed++;
      } else {
        result.errors.push(`${sub.id}: ${err.message}`);
      }
    }
  }
  return result;
}
