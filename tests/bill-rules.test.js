import assert from 'node:assert';
import { readFileSync } from 'node:fs';
// browser script: load it the way a page would
const window = {};
new Function('window', 'module', readFileSync(new URL('../js/bill-rules.js', import.meta.url), 'utf8'))(window, undefined);
const { BillRules } = window;

const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime();

assert.equal(BillRules.lastCheck(at(2, 7, 59)), at(1, 20), 'before 08:00 the slot started yesterday 20:00');
assert.equal(BillRules.lastCheck(at(2, 8)), at(2, 8));
assert.equal(BillRules.lastCheck(at(2, 19, 59)), at(2, 8));
assert.equal(BillRules.lastCheck(at(2, 20)), at(2, 20));
assert.equal(BillRules.lastCheck(at(2, 23, 30)), at(2, 20));
assert.equal(BillRules.lastCheck(at(1, 3)), new Date(2026, 11, 31, 20).getTime(), 'crosses the year');

console.log('bill-rules ok');
