# Roadmap: FastBudget Online v1.0 -> บันทึกออนไลน์ (Supabase) + Import/Export .bak

อัปเดตล่าสุด: 2026-12-01 (หน้าตา/การทำงานแบบแอป Fast Budget ครบทุกหน้า, push + deploy Vercel แล้ว)

วิธีทำต่อ: เปิด Claude Code ในโฟลเดอร์นี้ แล้วพิมพ์ "อ่าน ROADMAP_ONLINE.md แล้วทำงานที่เหลือต่อ"

## สถานะปัจจุบัน (2026-12-01)
- commit ล่าสุดที่ push แล้ว: `d3d8f31` (app-style pages) deploy บน Vercel แล้ว
- เปิดแอปครั้งแรก (แท็บใหม่ / PWA) จะเริ่มที่ Overview เสมอ; refresh ในแท็บเดิมอยู่หน้าเดิม (ยังไม่ commit)
- ข้อมูลออนไลน์ของ `kitifam.yt@gmail.com` = `2026-11-27_DB.bak` (39,147 รายการ) ตรงกับแอปบน Android emulator
- ใช้ Android emulator (`emulator-5554`, adb ที่ `%LOCALAPPDATA%\Android\Sdk\platform-tools`) เทียบหน้าจอ/ตัวเลขกับแอปจริงได้
- Supabase migrations ที่ apply แล้ว: p1, p2, p3, p5a, p5b, p5c, p5d (budget), p5e (template)

## งานที่เหลือ
ต้องให้ผู้ใช้ทำ / ทดสอบ
- [ ] ปิด Supabase > Authentication > Sign In / Providers > "Allow new users to sign up" (ตอนนี้มี user 2 คนที่ข้อมูลชุดเดียวกัน)
- [ ] ทดสอบบนมือถือผ่าน Vercel ว่า login Google และเห็นข้อมูลเดียวกับคอม
- [ ] ทดสอบฟังก์ชันที่เขียนข้อมูลจริงแต่ยังไม่ได้กดทดสอบ: วงกลม Checked ในหน้า Transactions, สวิตช์ Normal/Hidden, Archive, Delete บัญชี/บัตร
- [ ] Export .bak จากเว็บแล้ว Restore ในแอป เพื่อยืนยันว่างบ/template ที่สร้างจากเว็บแสดงในแอปถูกต้อง

ยังไม่ได้ทำ (เลือกทำต่อได้)
- [ ] Transactions: ตัวกรองโอนเงินเดิม `i_e=2` ใน `DB.getTransactions` (ไม่มีแถว i_e=2 จริง) และ category filter แบบ multi_category
- [ ] Accounts: Reorder account
- [ ] แก้ไขรายการจากหน้า drill-down ของ Summary (ตอนนี้ดูได้อย่างเดียว) และปุ่ม sort / กราฟแท่งในหน้าโดนัท
- [ ] Settings: Language / Currency / Date, Preferences: Page colors / Dark mode, Customize Budgets/Charts/Calendar (ข้ามไว้ เพราะ THB อย่างเดียวและเว็บยังไม่มีระบบธีม)
- [ ] Schedules (scheduled transactions) ยังเป็นหน้าแบบเดิม ยังไม่ได้ปรับให้เหมือนแอป
- [ ] Investment tracking (ดึง NAV กองทุน 9 ตัว) ตาม `Note_ทำงานต่อ.txt` ต้องให้ผู้ใช้เล่าบริบทใหม่ เพราะ memory เดิมไม่มีแล้ว
- [ ] โค้ดที่ไม่ได้ใช้แล้วใน `creditcards.js` (`_openPaymentModal_disabled`, `_savePayment_disabled`, `_save_disabled`) และ `budgets.js` `openModal` เดิม ลบได้

## เป้าหมาย
- บันทึก รายรับ / รายจ่าย / โอนเงิน / จ่ายบัตรเครดิต ได้แบบแอป Fast Budget (APK 7.1.5)
- เก็บข้อมูลออนไลน์บน Supabase ใช้ได้ทั้งคอมและมือถือ (PWA เดิมบน Vercel)
- Import / Export ไฟล์ SQLite `.bak` โครงสร้างเดียวกับ Fast Budget (ตัวอย่าง `2026-11-26 DB.bak`) เพื่อนำกลับไป restore ในแอปได้
- สกุลเงิน THB อย่างเดียว

## ค่าที่ตกลงแล้ว (ใช้ค่าแนะนำ)
- เว็บเป็นที่บันทึกหลัก แล้ว export กลับไป Fast Budget
- Import = แทนที่ข้อมูลทั้งหมด โดย backup อัตโนมัติก่อน
- ใช้ Supabase project เดิมชื่อ `expense-tracker` (restore แล้วล้างตารางเก่า) **ต้องขออนุญาตก่อนแตะ Supabase**
- Login ด้วย email + password
- v1 ไม่รองรับบันทึกตอน offline

## สถาปัตยกรรม
- Supabase = ข้อมูลหลัก ตารางเลียนแบบ FB (ชื่อตาราง/คอลัมน์เดิม, quote ชื่อตัวพิมพ์ผสม, value เป็น double precision) + `user_id`, `updated_at`, `deleted_at` + RLS
- เบราว์เซอร์ = sql.js สำเนาใน IndexedDB ทำให้ query เดิมใน `js/db.js` ใช้ต่อได้; ดึงครั้งแรกแบบแบ่งหน้า แล้ว sync ส่วนต่างด้วย `updated_at` + tombstone
- การเขียน = Postgres RPC หนึ่งตัวต่อหนึ่งการกระทำ (แถวคู่ เช่นโอนเงิน อยู่ในทรานแซกชันเดียว)
- ยอดบัญชีคำนวณจากสูตร แล้วเขียนลง `value` ตอน export
- Export = template (.bak ล่าสุดที่ import เก็บไว้ใน Supabase Storage) + แทนข้อมูลตาราง
- `sw.js` ห้าม cache API ของ Supabase

## กติกาข้อมูล Fast Budget (หลักฐานจาก decompile APK + ไฟล์ .bak)
- `income_or_expense.i_e` มีแค่ 0 = จ่าย, 1 = รับ; `value` เก็บค่าบวกเสมอ; `value_date` = `date` (ms)
- `used` = 1 ถ้าบัญชีเปิดใช้; `syncState` = 0; `onlineId` ว่าง (ไม่ใช้ cloud sync)
- โอนเงิน = 2 แถว category `Transfer between accounts`; `from_or_to` = บัญชีอีกฝั่ง; notes ตามที่พิมพ์ (ห้ามแก้)
- หาแถวคู่ = i_e ตรงข้าม + account/from_or_to สลับกัน + category เดียวกัน + date เท่ากันทุก ms
- จ่ายบัตร = category `CCARD_Manual_Bill`: i_e=0 ที่บัญชีธนาคาร (from_or_to = บัตร) และ i_e=1 ที่บัตร (from_or_to = บัญชีธนาคาร)
- `account.value = initial_funds + sum(รับ) - sum(จ่าย)`; `credit_cards.value = sum(รับ) - sum(จ่าย)` (ตรงทุกบัญชีในไฟล์จริง)
- ไฟล์ .bak: `user_version` 49, android_metadata `en_THA`

## เฟสและความคืบหน้า

### P0 Round-trip Import/Export (ไม่ใช้ Supabase) - เสร็จ
- [x] `js/fb-backup.js` สร้าง .bak จาก template + ข้อมูลตาราง และคำนวณยอดบัญชีใหม่
- [x] `js/config.js` เก็บ `window.SQL` และ `window.sqliteTemplateBytes` ตอนเปิดไฟล์
- [x] `dashboard.html` ปุ่ม Export (ไอคอน download มุมซ้ายล่าง) + `exportFbBackup()`
- [x] ทดสอบ diff ครบ 17 ตาราง ตรงกัน, schema/user_version/integrity ตรงกัน
- [x] ผู้ใช้ทดสอบ restore ในแอป Fast Budget บนมือถือ ผ่าน (2026-11-27)
- [x] แก้ปุ่มมุมซ้ายล่างกดไม่ได้ (แถบติดตั้ง PWA บัง) และเปลี่ยนเป็นกดโลโก้มุมซ้ายบนเพื่อติดตั้ง PWA เอง

### P1 Supabase schema + RLS + Login - เสร็จฝั่งโค้ด (รอผู้ใช้สร้าง user)
- [x] Restore project `expense-tracker` (ref `uvqvscadftgyohbbjhct`), ลบตาราง/ฟังก์ชัน/enum/trigger เก่า และ user เก่าทั้ง 4 (ผู้ใช้อนุมัติ 2026-11-27)
- [x] Migration `fastbudget_mirror_schema` = `supabase/schema_p1.sql`: 15 ตารางเลียนแบบ FB + user_id, updated_at (trigger), deleted_at, PK (user_id, _id)
- [x] RLS ทุกตาราง `user_id = auth.uid()` ทดสอบแล้ว anon อ่านได้ [] และ insert ถูกปฏิเสธ; security advisor ไม่มีข้อเตือน
- [x] Storage bucket `fb-templates` (private, โฟลเดอร์ต่อ user)
- [x] `js/auth.js` login email+password (ไม่ login = โหมดไฟล์ local เหมือนเดิม), `js/config.js` สร้าง `window.sb`
- [x] `dashboard.html` แถบสถานะ login มุมซ้ายล่าง + หน้าต่าง login, โหลด supabase-js 2.119.2
- [x] `sw.js` ไม่ cache คำขอไป *.supabase.co, CACHE_NAME v5.2.3
- [x] เพิ่มปุ่ม "เข้าสู่ระบบด้วย Google" (ใช้ user Google ที่มีอยู่แล้ว) redirectTo = dashboard.html ของ host ปัจจุบัน
- [x] Redirect URLs ใน Supabase: `http://127.0.0.1:5500/dashboard.html`, `https://expense-tracker-sk-ten.vercel.app/dashboard.html` (ทดสอบ local ต้องใช้ 127.0.0.1 ไม่ใช่ localhost)
- [ ] ผู้ใช้: ปิด Authentication > Sign In / Providers > "Allow new users to sign up"
- [x] ผู้ใช้: ทดสอบ login ด้วย Google เห็น email แล้ว (2026-11-27)

### P2 Import .bak ขึ้น Supabase + Sync ลงเครื่อง - เสร็จฝั่งโค้ด (รอผู้ใช้ทดสอบ import จริง)
- [x] Migration `supabase/schema_p2.sql`: ตาราง `fb_meta` (import_id, status, imported_at จากเวลา server), RPC `fb_clear_user_data()` (security invoker)
- [x] `js/fb-sync.js`: importBak (สำรองข้อมูลออนไลน์เดิมไป Storage `<uid>/backups/` > ล้าง > อัปโหลดทีละ 1000 แถว > อัปโหลด `<uid>/template.bak` > ตั้ง status ready)
- [x] `js/fb-sync.js`: load = โหลดเต็มเมื่อ import_id เปลี่ยนหรือไม่มี cache, ไม่งั้นดึงเฉพาะแถว `updated_at` ใหม่ (รองรับ deleted_at); cache sqlite ใน IndexedDB `fastbudget-cache`
- [x] `dashboard.html`: หน้าเริ่มมีปุ่ม "เข้าสู่ระบบ" + "เปิดไฟล์ .bak (ออฟไลน์)"; login แล้วโหลดข้อมูลออนไลน์อัตโนมัติ; login แล้วเลือกไฟล์ = import (มี confirm); logout = reload
- [x] `js/config.js`: `getSqlJs()` โหลด sql.js ครั้งเดียว
- [x] ทดสอบ Node กับ mock Supabase + ไฟล์จริง 39,141 แถว: import, โหลดจาก cache, โหลดเต็ม (ยอดบัญชีต่างไม่เกิน 3e-9), delta แก้/ลบ/เพิ่ม, import ซ้ำพร้อม backup ผ่านทั้งหมด; ชนิดข้อมูลทุกคอลัมน์ตรงกับ Postgres
- [ ] ผู้ใช้: login แล้ว import `2026-11-26 DB.bak` จริง และเปิดจากอีกเครื่อง/มือถือให้เห็นข้อมูลเดียวกัน
- [x] ผู้ใช้ import จริงบนคอมสำเร็จ; commit `b02074f` push ขึ้น Vercel แล้ว (https://fastbudget-tracker.vercel.app/dashboard.html)
- [x] ปรับตามผู้ใช้: หน้าแรกมีแค่ปุ่ม "เข้าสู่ระบบด้วย Google" (ตัด email/password และโหมดเปิดไฟล์ออฟไลน์); Import/Export ย้ายไปหน้า Settings (`js/components/settings.js` ใหม่ แทนไฟล์เก่าที่ไม่ได้ใช้ ดูของเดิมได้ที่ `git show b02074f:js/components/settings.js`); ยังไม่มีข้อมูล = เปิดหน้า Settings
- [ ] ผู้ใช้: ทดสอบบนมือถือผ่าน Vercel (ต้องเพิ่ม Redirect URL `https://fastbudget-tracker.vercel.app/dashboard.html` ใน Supabase)
- หมายเหตุ: ทดสอบด้วย user ทดสอบใน Supabase จริงไม่ได้ (ไม่ได้รับอนุญาตให้สร้าง user ผ่าน SQL)

### P3 บันทึกรายการ - เสร็จฝั่งโค้ด (รอผู้ใช้ทดสอบจริง)
- [x] `supabase/schema_p3.sql` (apply แล้ว): RPC `fb_save_tx`, `fb_save_transfer`, `fb_delete_tx`, `fb_set_checked` (security invoker + RLS)
  - _id = max+1 ภายใต้ advisory lock (นับรวมแถวที่ลบ), ค่า default ตาม FB (`added_from` '', `used` จากบัญชี, `value_date` = `date`, `syncState` 0)
  - โอน/จ่ายบัตร = 2 แถว from_or_to = อีกฝั่ง notes ตามที่พิมพ์; หาแถวคู่ตามกฎ ih0.i1; แก้/ลบทั้งคู่ใน transaction เดียว
  - ลบ = soft delete (`deleted_at`) เพื่อให้เครื่องอื่น sync รู้; คำนวณยอด account/credit_cards ใหม่ทุกครั้ง
  - ทดสอบใน transaction ที่ rollback (role authenticated): รายจ่าย/แก้ไข/จ่ายบัตร/แก้โอนผ่านฝั่งรับ/ลบคู่/กันโอนบัญชีเดียวกัน ผ่าน
- [x] `js/db.js`: `saveEntry`, `saveTransfer` (ปลายทางเป็นบัตร = `CCARD_Manual_Bill`), `deleteEntry`, `bulkUpdateTransactions` (checked) ผ่าน RPC แล้วอัปเดต DB ในเครื่องจากแถวที่ RPC ส่งกลับ; เวลา: วันเดิมเก็บ ms เดิม, วันใหม่ใช้เวลาปัจจุบันของวัน
- [x] `js/fb-sync.js`: `applyChanges`, `sync()` (ดึงการเปลี่ยนแปลงจากเครื่องอื่นเมื่อกลับมาที่แท็บ), คำนวณยอดใหม่หลัง delta
- [x] `js/components/transactions.js`: เลือกบัญชีรวมบัตรเครดิต, ปุ่ม Pay card, เปิดรายการโอนเดิมเป็นฟอร์มโอน (หาอีกฝั่งจาก from_or_to), ปุ่ม DELETE ในฟอร์มแก้ไข, แจ้ง error จริง, แก้ id string/number, วันที่ใช้เวลาท้องถิ่นแทน UTC
- [x] `js/components/creditcards.js`: ปุ่มจ่ายบัตรเปิดฟอร์ม Pay card
- [x] ทดสอบ UI (Playwright + stub RPC): payload รายจ่าย/จ่ายบัตร/แก้โอน/ลบ ถูกต้อง, แถวใหม่เข้า DB ในเครื่อง
- [x] ผู้ใช้ทดสอบจริง: รายจ่าย/รายรับ/จ่ายบัตร/ลบ (_id 40277-40280) และโอน+แก้จำนวนเงิน (40281-40282) ตรวจแถวใน Supabase ครบทุกช่อง ยอดบัญชีตรงสูตร; commit `6b4b614` deploy Vercel แล้ว
- ยังไม่ทำใน P3: เปิด/ปิด account (`openTransferModal` ในหน้า Accounts/Investments ยังเป็น stub), scheduled, template ฝั่ง server (อยู่ P5)

### P4 Export .bak จาก Supabase - เสร็จ
- [x] ปุ่ม Export ในหน้า Settings ใช้ `FbBackup.build()` กับ template จาก Storage + ข้อมูลออนไลน์ล่าสุด (ไม่รวมแถวที่ลบ, คำนวณยอดใหม่)
- [x] ผู้ใช้ Export แล้ว restore ในแอป Fast Budget บนมือถือ รายการที่บันทึกจากเว็บเปิดในแอปได้ (2026-11-27)

### P5 ฟีเจอร์เสริม
- [x] P5c Template, Schedules, Budgets (โค้ดเสร็จ รอผู้ใช้ทดสอบ)
  - `supabase/schema_p5c.sql` (apply แล้ว): `fb_save_schedule`, `fb_delete_schedule`, `fb_save_budget`, `fb_delete_budget`, `fb_save_recurrent`, `fb_delete_recurrent`
  - `js/db.js`: `getCategoriesByType`, `_getDateRange`, `getSchedules`, `getBudgets`, `getRecurrent` (จาก sqlite), และ CRUD methods ผ่าน RPC
  - `js/components/templates.js` (ใหม่): TemplatesPage สำหรับ recurrent_income_or_expense
  - `dashboard.html`: nav + route cases + script tags สำหรับ Schedules, Budgets, Templates
  - หมายเหตุ: budget.repeat/period mapping: 0=monthly,1=yearly,2=weekly; scheduled_transaction.period: 0=daily,1=weekly,2=monthly,3=yearly
- [x] P5a จัดการบัญชี + บัตรเครดิต (โค้ดเสร็จ รอผู้ใช้ทดสอบจริง)
  - `supabase/schema_p5a.sql` (apply แล้ว): `fb_save_account`, `fb_save_card`, `fb_delete_account`
  - เปลี่ยนชื่อ = แก้ตามใน income_or_expense.account, from_or_to (เฉพาะโอน/จ่ายบัตร), credit_cards.associated_account, scheduled/recurrent (account, from_or_to), account_values_cache, debts, pending_conf_trs, budget.account (list ", "); ไม่แตะ notes
  - ชื่อห้ามซ้ำกันระหว่าง account กับ credit_cards; สถานะ 1 แสดง / 2 ซ่อน / 0 ปิดบัญชี และปรับ `used` ของรายการตามทุกครั้ง
  - ลบได้เฉพาะเมื่อไม่มีรายการ/บัตร/schedule/template อ้างถึง ไม่งั้นให้ปิดบัญชี; ยอด = initial_funds + รายการ (แก้ได้แค่ initial_funds)
  - ทดสอบ rollback: rename Ake Cash (11,239 + 504 แถว + 33 บัตร) 0.44 วินาที ไม่เหลือชื่อเก่า ยอดไม่เปลี่ยน; ชื่อชนบัตรถูกปฏิเสธ; ปิด/ซ่อนปรับ used ครบ; ลบบัญชีที่มีรายการ/บัตรผูกถูกปฏิเสธ
  - UI: Settings มีส่วน "บัญชี" และ "บัตรเครดิต" (เพิ่ม/แก้/ลบ, รายการที่ปิดแล้วพับไว้); ปุ่มดินสอบนการ์ดในหน้า Accounts
- [x] P5b จัดการหมวดหมู่ (เสร็จ ทดสอบผ่าน push `0ae76bd`)
  - `supabase/schema_p5b.sql` (apply แล้ว): `fb_save_category`, `fb_delete_category`, `fb_rename_category_refs`, `fb_category_in_use`
  - rename cascade: income_or_expense (กรอง i_e=ei), multi_category, budget, scheduled, recurrent, rules_table
  - ชื่อซ้ำแม่-ลูก (Clothing 22+73): rename แม่ → ลูกชื่อเดียวกันเปลี่ยนด้วยอัตโนมัติ
  - ลบได้เฉพาะหมวดที่ไม่มีรายการอ้างอิง; ลบแม่จะลบลูกทั้งหมดด้วย (ถ้าไม่มีรายการ)
  - UI: Settings card "หมวดหมู่" แบบ Expense/Income tabs, hierarchy แม่-ลูก, เพิ่ม/แก้/ลบ

### P6 Mobile UI + เปลี่ยนชื่อโปรแกรม - เสร็จ (`f2729e3`)
- [x] ศึกษา UI ของแอป Fast Budget Android 7.1.5 ผ่าน ADB screenshot + uiautomator dump
- [x] P6-1 FAB speed-dial re-enable: `js/components/transactions.js` v8→v9; fixed z-index (z-30/z-40); toggle `flex` class คู่กับ `hidden`; ปุ่ม รายรับ/รายจ่าย
- [x] P6-2 Dynamic mobile header title: `dashboard.html` เพิ่ม `id="mobile-page-title"` + `navigate()` อัปเดต title จาก `_pageTitles` map
- [x] P6-3 Month navigation: `transactions.js` เพิ่ม `filters.selectedMonth`, `changeMonth()`, `_monthLabel()`, `toggleAllYears()` อัปเดต; แถบ `< พ.ย. 2569 >` บน Transactions
- [x] P6-4 Blue page headers บนมือถือ: `accounts.js` v9→v10, `creditcards.js` v7→v8, `budgets.js` v1→v2, `schedules.js` v1→v2, `templates.js` v1→v2 (pattern: `lg:hidden bg-blue-600 ...`)
- [x] P6-5 Bottom-sheet form: ทำงานแล้วในแอป (ไม่ต้องแก้)
- [x] เปลี่ยนชื่อโปรแกรม "FastBudget Tracker v5.2" → "FastBudget Online v1.0"
  - `js/config.js` v14: `name='FastBudget Online'`, `version='v1.0'`; comment ระบุ 4 ไฟล์ที่ต้องอัปเดตด้วยมือ
  - `manifest.webmanifest`: `"name": "FastBudget Online v1.0"`
  - `index.html`, `dashboard.html`: `<title>FastBudget Online v1.0</title>`
  - `sw.js`: `CACHE_NAME = "fastbudget-pwa-v1.0.0"`
  - `dashboard.html`: bump `config.js?v=13` → `v14`

### หลัง P5: ปรับปรุงจากแผนเดิม
- [ ] ขั้น 1: แก้ตัวกรองโอนเงิน `i_e=2` (`js/db.js` ราว บรรทัด 265) ที่ทำให้ผลว่าง; category filter รองรับ multi_category
- [x] ขั้น 2 (ผู้ใช้อนุมัติ 2026-12-01): `isTransferLike` ใน `js/transaction-rules.js` ใช้ `DB.isTransferCategory` จึงนับ `CCARD_Manual_Bill` / `CCARD_Monthly_Bill` เป็น transfer-like (พ.ย. 2569 รายรับ/รายจ่ายลดลงฝั่งละ 33,036.79)
- [x] ขั้น 3 (ผู้ใช้อนุมัติ 2026-12-01): `filterVisible` ตัดเฉพาะรายการโอน/จ่ายบัตร เหมือน Summary ของแอป (ไม่ซ่อน `Investment*` / `Modified Bal*` แล้ว) ตรวจกับแอปบน emulator: พ.ย. 2569 รายรับ 430,982.30 รายจ่าย 57,891.95 ตรงกัน
  - เพิ่ม: ตัดแถวของบัญชีที่ปิดแล้ว (`income_or_expense.used = 0`) เหมือนแอป; `DB.getTransactions` ส่ง `used` มาด้วย
- [x] หน้า Summary (`js/components/summary.js`, route `#summary`, กดการ์ด Summary ใน Overview): แท็บ SUMMARY รายเดือนถึง ม.ค. ปีก่อน + Load more ทีละ 12 เดือน; แท็บ CATEGORIES (Type, Account, From/To, preset 8 แบบเหมือนแอป, เปรียบเทียบช่วงก่อนหน้า, หมวดย่อยกางได้) ตรวจกับแอปบน emulator ตรงทุกเดือนที่เทียบ (ม.ค. 2568-พ.ย. 2569)
  - หน้า Transactions แบบแอป (กดการ์ด Expenses - Last 7 days): แถบ `< ปี >` (Period Years/Months/Days), จัดกลุ่มตามเดือน/วันพร้อม Total, Filter (Checked/Not checked, Order by Date/Value, Type รวม/ไม่รวมโอน), Search (Category, Period, Value, From/To, Notes), เมนู ⋮ (Go to today, Export CSV, Reset filters); กดวงกลม ✓ บันทึก checked ทันที (ยังไม่ได้ทดสอบกับข้อมูลจริง)
  - หน้า Accounts แบบแอป: สรุปแถวเดียว เงินสด + ฝากประจำ = Total; การ์ดบัญชีแถวละ 1 (สี/กลุ่มเดิม) มีสวิตช์ Normal/Hidden, ปุ่มโอน, Details (ยอด/ใช้ล่าสุด/ยอดเริ่มต้น/วันสร้าง + กราฟยอดคงเหลือ Months/Weeks/Days + รายการตามช่วง), Options (Add income/expense, Edit, Archive, Delete); กดการ์ด = รายการของบัญชีรายเดือน. ยังไม่ทำ: Reorder, Recalculate balance (ยอดคำนวณอัตโนมัติอยู่แล้ว); สวิตช์/Archive/Delete ยังไม่ได้ทดสอบกับข้อมูลจริง
  - Investments / Credit Cards: สรุปแถวเดียว (หุ้น + กองทุนรวม + ทองคำ = Total; ยอดค้างชำระ | เครดิตคงเหลือ), การ์ดแถวละ 1 สีเดิม; บัตรเครดิตแสดงวันครบกำหนด + อีกกี่วัน (คำนวณรอบตัด/วันจ่ายแบบแอป) ปุ่ม + Add expense, Payment, Details (ข้อมูลบัตร + กราฟรายจ่าย 7 เดือน), Options (Transfer, Edit, Archive, Delete); กดการ์ด = รายการของบัตรรายเดือน. วันสร้างบัญชี/บัตรใช้ `creation_time_ms` เมื่อ `creation_date` ว่าง (ตรงกับแอป)
  - Budgets แบบแอป: แก้ `getBudgets` (เดิม query `b.deleted_at` ซึ่งไม่มีใน sqlite ในเครื่อง ทำให้ไม่มีงบแสดง), หน้า "Monthly budgets" เลื่อนเดือนได้ ยอดใช้ = รายจ่ายในหมวดที่ระบุ (คั่นด้วย comma, `_all_categories_` = ทุกหมวดยกเว้นโอน) และบัญชีถ้ากำหนด ตรงกับแอปทุกงบเดือน พ.ย. 2569; กดงบ = Budget options (Transactions, Edit วงเงิน, Delete); เพิ่ม `#budget-modal` ที่หายไป
  - P5d (ผู้ใช้อนุมัติ 2026-12-01, apply แล้ว `supabase/schema_p5d.sql`): `fb_save_budget` รับ name, categories (array หรือ `_all_categories_`), account, icon_name, amount; ตั้ง `time`=1 และเขียน `old_periods` แบบแอป ("เดือนที่:วงเงิน#...!yyyymmdd" นับเดือนจาก `creation_time_ms`); `fb_reorder_budget(ids[])`. UI: ฟอร์ม Create/Edit budget แบบแอป, Reorder, วงเงินย้อนหลังตาม `old_periods` (ตรวจกับแอป Child all มิ.ย./พ.ค. 2568 = 15,000/10,000 ตรงกัน). ทดสอบสร้าง/แก้/จัดลำดับ/ลบงบทดสอบ `_id` 6 แล้ว (soft delete)
  - หน้า Preferences (`js/components/preferences.js`, route `#preferences`, เมนูก่อน Settings) แบบแอป: Categories management (ย้ายมาจาก Settings), Transaction templates (แท็บ Income/Expenses, Alphabetical order, การ์ดรายละเอียด + Options: Edit/Reorder/Delete, ปุ่ม +), Customize pages: Overview (ซ่อน/แสดงการ์ด), New transactions (บัญชีเริ่มต้นรายรับ/รายจ่าย, Checked เริ่มต้น), Transactions (Hide empty periods). ค่าตั้งเก็บใน localStorage `fb_prefs` (ต่อเครื่อง). ลบ `js/components/templates.js` และเมนู Templates (route `#templates` เปิด Transaction templates แทน). ไม่ทำ Page colors / Dark mode / Charts / Calendar (เว็บยังไม่มีระบบธีม/หน้าเหล่านั้น)
  - P5e (ผู้ใช้อนุมัติ 2026-12-01, apply แล้ว `supabase/schema_p5e.sql`): `fb_save_recurrent` รับบัญชีเป็นบัตรเครดิตได้ (ส่งชื่อ `account`) และหมวดตามชื่อ; `fb_reorder_recurrent(ids[])` ตำแหน่งเริ่ม 0 แยกตามประเภทแบบแอป. ทดสอบสร้าง/แก้/จัดลำดับ/ลบ template ทดสอบ `_id` 12 แล้ว ลำดับเดิมกลับคืนครบ
  - Settings แบบแอป: เมนู User (email/ออกจากระบบ), General settings: Backup (EXPORT/IMPORT DATABASE + ลากไฟล์ + ข้อมูลออนไลน์ + Automatic backups = ไฟล์ `before_import_*.bak` ใน Storage `<uid>/backups/` ดาวน์โหลด/Restore ได้), Accounts & credit cards (เพิ่ม/เปิดใช้บัญชีที่ปิด), Other: เวอร์ชัน. ไม่มีข้อมูล = เปิดหน้า Backup ทันที. ไม่ทำ Language/Currency/Date/Security/Reminder (THB อย่างเดียว, ไม่จำเป็นบนเว็บ)
  - Drill-down: กดเดือน > Options (Transactions / Categories - Income / Categories - Expenses); Categories = โดนัท + legend + เลื่อนเดือน; กดหมวด (ทั้งจาก legend และแท็บ CATEGORIES) > รายการของหมวด + กราฟยอดสะสม + ค้นหา; ปุ่มย้อนกลับไล่ทีละชั้น
- [x] ขั้น 4: `getBudgets` / `getSchedules` คืนข้อมูลจริง (เสร็จใน P5c)

## เรื่องค้าง / ข้อควรระวัง
- commit ล่าสุดที่ push แล้ว: `d3d8f31`; ต้องถามก่อน commit ทุกครั้ง; push จาก Claude Code อาจค้างถ้า Git ต้อง login ใหม่ ให้ผู้ใช้รัน `git push origin main` เอง
- แอป Fast Budget ในมือถือ: ไฟล์ .bak เป็น version 49 ส่วน APK 7.1.5 เป็น version 48
- ทดสอบหน้าเว็บ: `npx serve . -p 3000` แล้วเปิด http://127.0.0.1:3000/dashboard (ต้องใช้ 127.0.0.1 ให้ตรง Redirect URL ของ Google login); โหมดทดสอบไม่ต้อง login: http://127.0.0.1:3000/dashboard?dev=1 (เฉพาะ localhost)
- เปลี่ยนไฟล์ js แล้วต้อง bump `?v=` ใน `dashboard.html` เพราะ service worker เป็น cache-first สำหรับไฟล์ asset
- Supabase function ใหม่ต้องขออนุญาตผู้ใช้ก่อน apply ทุกครั้ง (project `uvqvscadftgyohbbjhct`)
- กติกายอดรวมแบบแอป: ไม่นับรายการโอน/จ่ายบัตร (`DB.TRANSFER_CATEGORIES`) และแถวของบัญชีที่ปิด (`used = 0`)
- Vercel: https://fastbudget-tracker.vercel.app/dashboard.html (deploy อัตโนมัติเมื่อ push main; ชื่อ domain ยังเก่า แต่โปรแกรมข้างในเปลี่ยนชื่อเป็น FastBudget Online v1.0 แล้ว)
