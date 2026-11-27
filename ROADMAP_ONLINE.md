# Roadmap: FastBudget Tracker v5.2 -> บันทึกออนไลน์ (Supabase) + Import/Export .bak

อัปเดตล่าสุด: 2026-11-27 (P3)

วิธีทำต่อ: เปิด Claude Code ในโฟลเดอร์นี้ แล้วพิมพ์ "อ่าน ROADMAP_ONLINE.md แล้วทำเฟสถัดไปต่อ"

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
- [ ] ผู้ใช้: ทดสอบจริงบนคอม บันทึก 1 รายจ่าย 1 โอน 1 จ่ายบัตร แล้วแก้/ลบ และดูยอดบัญชีเปลี่ยนถูก แล้ว Export .bak ไปเปิดใน Fast Budget
- ยังไม่ทำใน P3: เปิด/ปิด account (`openTransferModal` ในหน้า Accounts/Investments ยังเป็น stub), scheduled, template ฝั่ง server (อยู่ P5)

### P4 Export .bak จาก Supabase - ยังไม่เริ่ม
- [ ] ใช้ `FbBackup.build()` เดิม กับ template จาก Storage + ข้อมูลจาก Supabase
- [ ] ทดสอบ restore ในมือถืออีกครั้ง

### P5 ฟีเจอร์เสริม - ยังไม่เริ่ม
- [ ] Template รายการ, scheduled, budget
- [ ] จัดการบัญชี / หมวดหมู่ (rename ต้องเปลี่ยนชื่อในรายการทั้งหมดด้วย)

### หลัง P5: ปรับปรุงจากแผนเดิม
- [ ] ขั้น 1: แก้ตัวกรองโอนเงิน `i_e=2` (`js/db.js` ราว บรรทัด 265) ที่ทำให้ผลว่าง; category filter รองรับ multi_category
- [ ] ขั้น 2 (ต้องขออนุมัติ เพราะยอดรวมจะเปลี่ยน): นับ `CCARD_Manual_Bill` / `CCARD_Monthly_Bill` เป็น transfer-like ใน `js/transaction-rules.js` ไม่ให้นับซ้ำเป็นค่าใช้จ่าย (ปี 2025 ซ้ำ 664,860 บาท)
- [ ] ขั้น 4: `getBudgets` / `getSchedules` คืนข้อมูลจริง; `getSpendingByCategory` ตัดโอน/จ่ายบัตรออก

## เรื่องค้าง / ข้อควรระวัง
- งานยังไม่ได้ commit (ต้องถามก่อน commit)
- แอป Fast Budget ในมือถือ: ไฟล์ .bak เป็น version 49 ส่วน APK 7.1.5 เป็น version 48
- ทดสอบหน้าเว็บ: `python -m http.server 5500 --bind 127.0.0.1` แล้วเปิด http://localhost:5500/dashboard.html (มี `playwright-cli` ติดตั้งแล้ว ใช้ `--browser=msedge`)
- เปลี่ยนไฟล์ js แล้วต้อง bump `?v=` ใน `dashboard.html` เพราะ service worker เป็น cache-first สำหรับไฟล์ asset
