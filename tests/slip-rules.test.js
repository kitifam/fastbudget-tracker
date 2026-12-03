import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const window = {};
new Function('window', readFileSync(new URL('../js/slip-rules.js', import.meta.url), 'utf8'))(window);
const { SlipRules } = window;

// made-up numbers, laid out and misread the way real OCR output is
const AM = 'ํา';
const tfb = `o จ่ายบิลส${AM}เร็จ
18.ค.69 09:26 u.
ธ.กสิกรไทย
XXX-X-X1111-X
อิออน ธนสินทรัพย์
00000000000000000000
จ${AM}นวน:
123.45 บาท
ค่าธรรมเนียม:     rt
0.00 บาท
บันทึกชวยจ${AM}: ๐60 Aeon`;
const bay = `จ่ายบัลส${AM}เร็จ
25 พ.ย. 2569 20:36:54
XXX-1-22222-X
บัตรเครดิตโลตัส
XXX-0-33333-X
จ${AM}นวนเงิน      2,247.00 THB
ค่าธรรมเนียม      0.00 THB
KSA00000000000000000
บันทึกช่วยจ${AM}          cr9 lotus`;
const ktb = `Krungthai
กรุงไทย
XXX-X-XX444-4
ไปยัง
กรุงไทย
XXX-X-XX555-5
จ${AM}นวนเงิน      1.025.00 บาท
ค่าธรรมเนียม      0.00 บาท
วันที่ท${AM}รายการ   03 ธ.ค. 2569 - 06:56
บันทึกชวยจ${AM}       ค่าของ`;

const ctx = {
  accounts: ['03 KTB', '04 TFB', '05 BAY', 'NB2 KTB Next 1.5% Max1M', 'Cr0 Rabbit AEON', 'Cr9 Lotus'],
  fileDate: '2026-12-03',
  learned: { from: {}, to: {} }
};
const read = (text, extra) => SlipRules.parse(text, { ...ctx, ...extra }).draft;
const pick = d => [d.bank, d.type, d.amount, d.date, d.account, d.to, d.note];

assert.deepStrictEqual(pick(read(tfb)), ['TFB', 'transfer', 123.45, '2026-12-01', '04 TFB', 'Cr0 Rabbit AEON', 'Cr0 Aeon']);
assert.match(read(tfb).warnings[0], /ตรวจวันที่/);
assert.deepStrictEqual(pick(read(bay)), ['BAY', 'transfer', 2247, '2026-11-25', '05 BAY', 'Cr9 Lotus', 'cr9 lotus']);
assert.deepStrictEqual(read(bay).warnings, []);
assert.deepStrictEqual(pick(read(ktb)), ['KTB', 'expense', 1025, '2026-12-03', 'NB2 KTB Next 1.5% Max1M', '', 'ค่าของ']);

const learned = { from: { 'KTB:4444': '03 KTB' }, to: { 'KTB:5555': '04 TFB' } };
assert.deepStrictEqual(pick(read(ktb, { learned })).slice(1, 6), ['transfer', 1025, '2026-12-03', '03 KTB', '04 TFB']);

const noDate = read(ktb.replace('03 ธ.ค. 2569', '??'));
assert.deepStrictEqual([noDate.date, noDate.warnings.length], ['2026-12-03', 1]);
assert.match(read(ktb.replace('0.00 บาท', '10.00 บาท')).warnings[0], /ค่าธรรมเนียม 10/);
assert.strictEqual(read(bay.replace('พ.ย.', 'พ.ุย.')).date, '2026-11-25');
assert.strictEqual(read(bay.replace('cr9 lotus', '๐69 lotus')).to, 'Cr9 Lotus');
assert.strictEqual(read(bay.replace('cr9 lotus', '๐9 lotus')).note, 'Cr9 lotus');
assert.ok(SlipRules.parse('อ่านไม่ออก', ctx).error);

const gsb = `รายการช${AM}ระบิลส${AM}เร็อ
จ${AM}นวนเงิน
316.00
0.00 ค่าธรรมเนียม
1ธ.ค.2569 20:45
จาก
ธนาคารออมสิน
0200xxxx1111
ถึง
CARD
# 7บันทึกช่วยจ${AM}
cr2 gsb`;
const uob = `หมายเลขอ้างอิง 0000000000000000     TMRW
THB 989.50
ฟรีค่าธรรมเนียม
TMRW Everyday Account
|    XXX xxx 111 1
ยูโอบี 361 คาร์ด
18 Nov 2026
02:56 PM
โน้ตช่วยจ${AM}
๐66 Grab`;
const more = { accounts: ['09 GSB Ake', 'NB4 TMRW+x', 'Cr2 GSB', 'Cr6,9 Citi'] };
assert.deepStrictEqual(pick(read(gsb, more)), ['GSB', 'transfer', 316, '2026-12-01', '09 GSB Ake', 'Cr2 GSB', 'cr2 gsb']);
assert.deepStrictEqual(pick(read(uob, more)), ['UOB', 'transfer', 989.5, '2026-11-18', 'NB4 TMRW+x', 'Cr6,9 Citi', 'Cr6 Grab']);
assert.deepStrictEqual([read(gsb, more).fromKey, read(uob, more).fromKey], ['GSB:02001111', 'UOB:1111']);

const wrong = uob.replace('989.50', '9289.50');
const both = SlipRules.parseBoth(wrong, uob, { ...ctx, ...more }).draft;
assert.strictEqual(both.amount, 989.5);
assert.match(both.warnings[0], /9289\.5 และ 989\.5/);
assert.strictEqual(SlipRules.parseBoth(gsb, gsb.replace('316.00', '816.00'), { ...ctx, ...more }).draft.amount, 316);
assert.strictEqual(SlipRules.parseBoth('อ่านไม่ออก', uob, { ...ctx, ...more }).draft.amount, 989.5);

console.log('slip-rules ok');
