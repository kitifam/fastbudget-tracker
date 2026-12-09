import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';

const window = {};
new Function('window', readFileSync(new URL('../js/fb-backup.js', import.meta.url), 'utf8'))(window);
const { FbBackup } = window;
new Function('window', readFileSync(new URL('../js/mock-data.js', import.meta.url), 'utf8'))(window);
const { MockData } = window;
const SQL = await initSqlJs();

// the 1st of a month is the day with the least current-month data
for (const today of [new Date(2026, 11, 1), new Date(2027, 2, 31)]) {
  const db = MockData.build(SQL, FbBackup, today);
  const one = sql => db.exec(sql)[0]?.values[0][0] ?? 0;
  const has = (sql, label) => assert.ok(one(sql) > 0, label);

  assert.equal(one("SELECT ROUND(value + 0, 2) FROM account WHERE name = 'Wallet'"), 2815.4);
  assert.equal(one("SELECT ROUND(value + 0, 2) FROM account WHERE name = 'Bank account'"), 343774.8);
  has("SELECT COUNT(*) FROM account WHERE value < 0", 'negative account');
  has("SELECT COUNT(*) FROM income_or_expense WHERE account = 'Fund mgt' AND notes LIKE 'Demo bond%'", 'bond holdings');
  has('SELECT COUNT(*) FROM account WHERE use_account = 0', 'closed account');
  has("SELECT COUNT(*) FROM account WHERE name LIKE '%24M'", 'fixed deposit');
  has('SELECT COUNT(*) FROM account WHERE use_account = 2', 'hidden account');
  has('SELECT COUNT(*) FROM income_or_expense WHERE used = 0', 'rows left out');
  has('SELECT COUNT(*) FROM income_or_expense WHERE checked = 1', 'checked rows');
  has('SELECT COUNT(*) FROM income_or_expense WHERE is_refund = 1', 'refund');
  has("SELECT COUNT(*) FROM income_or_expense WHERE category = 'Transfer between accounts'", 'transfer');
  has("SELECT COUNT(*) FROM income_or_expense WHERE category = 'CCARD_Manual_Bill'", 'card payment');
  has("SELECT COUNT(*) FROM income_or_expense WHERE category LIKE 'Modified Bal%'", 'balance correction');
  has("SELECT COUNT(*) FROM income_or_expense WHERE notes LIKE '%--units%'", 'unit lots');
  has("SELECT COUNT(*) FROM income_or_expense WHERE notes LIKE '%--expire%'", 'matured bond');
  has('SELECT COUNT(*) FROM categories_table WHERE parent_id > 0', 'subcategories');
  has("SELECT COUNT(*) FROM budget WHERE category = '_all_categories_'", 'all-category budget');
  has('SELECT COUNT(*) FROM budget WHERE repeat = 2', 'weekly budget');
  has("SELECT COUNT(*) FROM budget WHERE account <> ''", 'account budget');
  assert.ok(one('SELECT MIN(date) FROM income_or_expense') < new Date(today.getFullYear() - 1, today.getMonth(), 1).getTime(), 'a year of history');
  assert.ok(one('SELECT MAX(date) FROM income_or_expense') < today.getTime() + 86400000, 'nothing in the future');
  assert.equal(one('SELECT COUNT(*) FROM income_or_expense WHERE account NOT IN (SELECT name FROM account UNION SELECT name FROM credit_cards)'), 0);
  assert.equal(one("SELECT COUNT(*) FROM income_or_expense WHERE category NOT IN ('Transfer between accounts','CCARD_Manual_Bill') AND category NOT IN (SELECT name FROM categories_table)"), 0);

  const again = MockData.build(SQL, FbBackup, today);
  assert.deepEqual(again.exec('SELECT * FROM income_or_expense'), db.exec('SELECT * FROM income_or_expense'), 'repeatable');
}
for (const profile of MockData.profiles) {
  for (const today of [new Date(2026, 11, 1), new Date(2027, 2, 31)]) {
    const db = MockData.build(SQL, FbBackup, today, profile);
    const rows = sql => db.exec(sql)[0]?.values ?? [];
    const accounts = new Set([...rows('SELECT name FROM account'), ...rows('SELECT name FROM credit_cards')].map(r => r[0]));
    const categories = new Set(rows('SELECT name FROM categories_table').map(r => r[0]));
    const known = new Set(['Transfer between accounts', 'CCARD_Manual_Bill']);

    const templates = rows('SELECT name, category, account FROM recurrent_income_or_expense');
    assert.ok(templates.length >= 8, `${profile} templates`);
    templates.forEach(([name, category, account]) => {
      assert.ok(categories.has(category), `${profile} template ${name}: category ${category}`);
      assert.ok(accounts.has(account), `${profile} template ${name}: account ${account}`);
    });
    rows('SELECT category, account FROM income_or_expense').forEach(([category, account]) => {
      assert.ok(known.has(category) || categories.has(category), `${profile} category ${category}`);
      assert.ok(accounts.has(account), `${profile} account ${account}`);
    });
    rows('SELECT category, account FROM scheduled_transaction').forEach(([category, account]) => {
      assert.ok(known.has(category) || categories.has(category), `${profile} scheduled ${category}`);
      assert.ok(accounts.has(account), `${profile} scheduled ${account}`);
    });
    MockData.bills(today, profile).forEach(b => {
      assert.ok(categories.has(b.category), `${profile} bill category ${b.category}`);
      assert.ok(accounts.has(b.account), `${profile} bill account ${b.account}`);
    });
    assert.ok(rows('SELECT COUNT(*) FROM income_or_expense')[0][0] > 500, `${profile} history`);
    assert.ok(rows('SELECT MAX(date) FROM income_or_expense')[0][0] < today.getTime() + 86400000, `${profile} nothing in the future`);
    assert.ok(rows('SELECT COUNT(*) FROM budget')[0][0] >= 3, `${profile} budgets`);
  }
}
const student = MockData.build(SQL, FbBackup, new Date(2026, 11, 1), 'student');
assert.equal(student.exec("SELECT ROUND(value, 2) FROM account WHERE name = 'Wallet'")[0].values[0][0], 1250.5);
assert.ok(student.exec("SELECT name FROM recurrent_income_or_expense WHERE name = 'ข้าวกลางวัน'")[0], 'student templates');
assert.ok(MockData.build(SQL, FbBackup, new Date(2026, 11, 1), 'family').exec("SELECT name FROM recurrent_income_or_expense WHERE name = 'ค่าไฟ'")[0], 'family templates');

assert.ok(MockData.bills(new Date(2026, 11, 1)).some(b => b.direction === 'income'));
console.log('mock-data ok');
