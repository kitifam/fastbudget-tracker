import assert from 'node:assert';
import { readFileSync } from 'node:fs';
// browser script: load it the way a page would
const window = {};
new Function('window', readFileSync(new URL('../js/quick-rules.js', import.meta.url), 'utf8'))(window);
const { QuickRules } = window;

const ctx = {
  today: '2026-12-03',
  accounts: ['Ake Cash', 'NB1 SCB 0.45%', 'Cr0 Uob Cashback'],
  categories: { expense: ['F.Dialy', 'Food', 'Car Fuel'], income: ['Salary'] },
  history: [
    { i_e: 0, category: 'F.Dialy', account: 'Ake Cash', notes: 'กาแฟ', from_or_to: '' },
    { i_e: 1, category: 'Salary', account: 'NB1 SCB 0.45%', notes: 'เงินเดือน', from_or_to: '' }
  ],
  learned: {},
  balances: { 'Ake Cash': 1060 },
  pending: [],
  cashAccount: 'Ake Cash',
  cashCategory: 'F.Dialy',
  defaults: { expense: 'Ake Cash', income: 'NB1 SCB 0.45%' }
};
const one = (text, extra) => QuickRules.parse(text, { ...ctx, ...extra }).drafts[0];

assert.deepStrictEqual(
  [one('เหลือเงินสดในกระเป๋า 1000บาท').amount, one('เงินสดเหลือ 1000').category, one('เงินสดเหลือ 1000').account],
  [60, 'F.Dialy', 'Ake Cash']);
assert.strictEqual(one('เงินสดเหลือ 1,000', { pending: [{ type: 'expense', amount: 45, account: 'Ake Cash' }] }).amount, 15);
assert.match(QuickRules.parse('เงินสดเหลือ 2000', ctx).error, /มากกว่า/);

const coffee = one('กาแฟ 50 เมื่อวาน');
assert.deepStrictEqual([coffee.amount, coffee.category, coffee.account, coffee.date], [50, 'F.Dialy', 'Ake Cash', '2026-12-02']);

const two = QuickRules.parse('ข้าว 60 กาแฟ 45', ctx).drafts;
assert.deepStrictEqual(two.map(d => [d.note, d.amount, d.category]), [['ข้าว', 60, ''], ['กาแฟ', 45, 'F.Dialy']]);

const salary = one('เงินเดือน 30000 SCB');
assert.deepStrictEqual([salary.type, salary.amount, salary.account, salary.category], ['income', 30000, 'NB1 SCB 0.45%', 'Salary']);

const named = one('food 120 NB1 SCB 0.45%');
assert.deepStrictEqual([named.amount, named.account, named.category], [120, 'NB1 SCB 0.45%', 'Food']);

assert.strictEqual(one('ข้าว 60', { learned: { 'ข้าว': { category: 'Food', type: 'expense' } } }).category, 'Food');
assert.ok(QuickRules.parse('กาแฟ', ctx).error);

const row = (notes, category, i_e = 0) => ({ notes, category, i_e, account: 'Ake Cash' });
const rows = [row('Coffee', 'F.Dialy'), row('coffee', 'F.Dialy'), row('coffee', 'Food'),
  row('ทางด่วน', 'Car Fuel'), row('ทางด่วน', 'Car Fuel'), row('ทางด่วน', 'Car Fuel'), row('ทางด่วน', 'Car Fuel'),
  row('rare', 'Food'), row('บิล 12', 'Food'), row('บิล 12', 'Food'), row('บิล 12', 'Food'),
  row('', 'Food'), row('', 'Food'), row('', 'Food')];
const ideas = QuickRules.suggest(rows, {}, ctx.categories);
assert.deepStrictEqual(ideas.map(i => [i.word, i.category, i.count, i.match]), [['ทางด่วน', 'Car Fuel', 4, 4], ['coffee', 'F.Dialy', 3, 2]]);
assert.strictEqual(QuickRules.suggest(rows, { coffee: {} }, ctx.categories).length, 1);

assert.deepStrictEqual(QuickRules.topCategories(rows, ctx.categories).map(c => [c.category, c.account]),
  [['Food', 'Ake Cash'], ['Car Fuel', 'Ake Cash'], ['F.Dialy', 'Ake Cash']]);

const banks = ['Ake Cash', '03 KTB', '04 TFB', 'Cr4 TFB Shopee', 'NB2 KTB Next 1.5% Max1M'];
const move = text => {
  const d = one(text, { accounts: banks });
  return [d.type, d.account, d.to, d.amount];
};
assert.deepStrictEqual(move('โอนจาก KTB 400'), ['transfer', '03 KTB', 'Ake Cash', 400]);
assert.deepStrictEqual(move('โอนจาก NB KTB 400'), ['transfer', 'NB2 KTB Next 1.5% Max1M', 'Ake Cash', 400]);
assert.deepStrictEqual(move('โอนจาก NB KTB ไป TFB 400'), ['transfer', 'NB2 KTB Next 1.5% Max1M', '04 TFB', 400]);
assert.deepStrictEqual(move('โอนเงินจาก NB2 KTB Next 1.5% Max1M ไป Cr4 TFB Shopee 1,500บาท'),
  ['transfer', 'NB2 KTB Next 1.5% Max1M', 'Cr4 TFB Shopee', 1500]);
assert.deepStrictEqual(move('โอนจาก xyz ไป abc 10'), ['transfer', '', '', 10]);
assert.ok(QuickRules.parse('โอนจาก KTB', ctx).error);
assert.strictEqual(one('เงินสดเหลือ 1000', { pending: [{ type: 'transfer', account: '03 KTB', to: 'Ake Cash', amount: 400 }] }).amount, 460);

console.log('quick-rules ok');
