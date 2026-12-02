// Settings > Bill notifications: Web Push subscription for this device
const NotifyPage = {
    supported: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,

    _esc(v) {
        return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    async _subscription() {
        const reg = await navigator.serviceWorker.ready;
        return reg.pushManager.getSubscription();
    },

    async load() {
        const box = document.getElementById('notify-body');
        if (!box) return;
        if (!this.supported) {
            box.innerHTML = this._card('<p class="text-amber-700">เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนแบบ Push (บน Android ใช้ Chrome และติดตั้งแอปลงหน้าจอก่อน)</p>');
            return;
        }
        const sub = await this._subscription();
        let days = 1;
        if (sub && window.sb) {
            const { data } = await window.sb.from('push_subscriptions').select('card_days_before').eq('endpoint', sub.endpoint).maybeSingle();
            if (data) days = data.card_days_before;
        }
        const denied = Notification.permission === 'denied';
        box.innerHTML = this._card(`
          <p class="text-slate-600 mb-4">ส่งสรุปบิลที่ใกล้ครบกำหนดมาที่เครื่องนี้ทุกเช้า 08:00 (บิลใช้ค่า "เตือนก่อน" ของแต่ละรายการ ส่วนบัตรเครดิตใช้ค่าด้านล่าง)</p>
          ${denied ? '<p class="text-red-600 mb-4">การแจ้งเตือนถูกบล็อกในเบราว์เซอร์ ให้เปิดอนุญาตที่การตั้งค่าเว็บไซต์ก่อน</p>' : ''}
          <div class="flex items-center gap-3 mb-4">
            <span class="flex-1 text-slate-800">เตือนบัตรเครดิตก่อนครบกำหนด (วัน)</span>
            <input id="notify-days" type="number" min="0" max="30" step="1" value="${days}" ${sub ? '' : 'disabled'}
              onchange="NotifyPage.saveDays()" class="w-20 px-3 py-2 bg-slate-100 rounded-xl text-lg text-center">
          </div>
          <div class="flex gap-3">
            ${sub
                ? `<button onclick="NotifyPage.disable()" class="flex-1 py-3 rounded-full border-2 border-slate-300 text-slate-700 font-bold tracking-widest uppercase">ปิดแจ้งเตือน</button>
                   <button id="notify-test" onclick="NotifyPage.test()" class="flex-1 py-3 rounded-full bg-[#2196f3] text-white font-bold tracking-widest uppercase">ส่งทดสอบ</button>`
                : `<button onclick="NotifyPage.enable()" ${denied ? 'disabled' : ''} class="flex-1 py-3 rounded-full bg-[#2196f3] text-white font-bold tracking-widest uppercase disabled:opacity-50">เปิดแจ้งเตือน</button>`}
          </div>`);
    },

    _card(inner) {
        return `<div class="bg-white rounded-3xl shadow-sm p-5">${inner}</div>`;
    },

    _keyBytes(base64Url) {
        const raw = atob(base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '='));
        return Uint8Array.from(raw, c => c.charCodeAt(0));
    },

    async enable() {
        try {
            if (await Notification.requestPermission() !== 'granted') return Toast.show('ไม่ได้รับอนุญาตให้แจ้งเตือน', 'warning');
            const res = await fetch(`${apiBase()}/api/push?action=key`);
            const { key, error } = await res.json();
            if (!res.ok) throw new Error(error || `HTTP ${res.status}`);
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this._keyBytes(key) });
            const { p256dh, auth } = sub.toJSON().keys;
            const { error: dbError } = await window.sb.from('push_subscriptions')
                .upsert({ endpoint: sub.endpoint, p256dh, auth, card_days_before: 1 }, { onConflict: 'endpoint' });
            if (dbError) {
                await sub.unsubscribe();
                throw new Error(/push_subscriptions/.test(dbError.message) ? 'ยังไม่มีตาราง push_subscriptions: รัน supabase/schema_p7.sql ก่อน' : dbError.message);
            }
            Toast.show('เปิดแจ้งเตือนแล้ว', 'success');
        } catch (err) {
            Toast.show('เปิดแจ้งเตือนไม่สำเร็จ: ' + err.message, 'error');
        }
        await this.load();
    },

    async disable() {
        const sub = await this._subscription();
        if (sub) {
            await window.sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
            await sub.unsubscribe();
        }
        Toast.show('ปิดแจ้งเตือนแล้ว', 'success');
        await this.load();
    },

    async saveDays() {
        const days = parseInt(document.getElementById('notify-days').value, 10);
        if (!(days >= 0 && days <= 30)) return Toast.show('จำนวนวันต้องอยู่ระหว่าง 0-30', 'warning');
        const sub = await this._subscription();
        const { error } = await window.sb.from('push_subscriptions').update({ card_days_before: days }).eq('endpoint', sub.endpoint);
        if (error) return Toast.show('บันทึกไม่สำเร็จ: ' + error.message, 'error');
        Toast.show('บันทึกแล้ว', 'success');
    },

    async test() {
        const btn = document.getElementById('notify-test');
        btn.disabled = true;
        try {
            const session = await Auth.getOnlineSession();
            const res = await fetch(`${apiBase()}/api/push?action=test`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } });
            const json = await res.json().catch(() => ({}));
            const result = json.results?.[0];
            if (!res.ok || result?.error) throw new Error(json.error || result?.error || `HTTP ${res.status}`);
            if (result.errors?.length) throw new Error(result.errors[0]);
            Toast.show(result.sent ? 'ส่งแล้ว รอการแจ้งเตือนบนเครื่อง' : 'ไม่มีอุปกรณ์ที่รับการแจ้งเตือน', result.sent ? 'success' : 'warning');
        } catch (err) {
            Toast.show('ส่งทดสอบไม่สำเร็จ: ' + err.message, 'error');
        } finally {
            btn.disabled = false;
        }
    }
};
