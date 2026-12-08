# คู่มือการใช้งาน FastBudget Online

ตรงกับ version: **v2.12**

ภาพทุกภาพใช้ข้อมูลสมมติ (Mock data) ชื่อและยอดเงินไม่ใช่ข้อมูลจริง

## สารบัญ

| หน้า | สถานะ |
|---|---|
| [Overview](01-overview.md) | เสร็จแล้ว |
| [Transactions (รวมบันทึกด่วนและสลิป)](02-transactions.md) | เสร็จแล้ว |
| [Accounts](03-accounts.md) | เสร็จแล้ว |
| [Investments](04-investments.md) | เสร็จแล้ว |
| [Credit Cards](05-creditcards.md) | เสร็จแล้ว |
| [Schedules](06-schedules.md) | เสร็จแล้ว |
| [Bills](07-bills.md) | เสร็จแล้ว |
| [Budgets](08-budgets.md) | เสร็จแล้ว |
| [Summary](09-summary.md) | เสร็จแล้ว |
| [Reports](10-reports.md) | เสร็จแล้ว |
| [Forecast](11-forecast.md) | เสร็จแล้ว |
| [Preferences](12-preferences.md) | เสร็จแล้ว |
| [Settings](13-settings.md) | เสร็จแล้ว |

## ถ่ายภาพใหม่

เปิดเว็บที่ port 3000 ไว้ แล้วรันใน PowerShell จากโฟลเดอร์โปรเจกต์ ทีละบรรทัด

```powershell
playwright-cli -s=manual open "http://localhost:3000/dashboard?dev=1"
```

```powershell
playwright-cli -s=manual run-code --filename=docs/manual/capture.js
```

```powershell
playwright-cli -s=manual run-code --filename=docs/manual/capture-pages.js
```

ข้อมูลสมมติอิงวันที่ปัจจุบัน ถ่ายใหม่คนละวัน ตัวเลขและวันที่ในภาพจะเปลี่ยน
