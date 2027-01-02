// Fingerprint / screen lock when the app opens (WebAuthn platform authenticator); set per device
const AppLock = {
    KEY: 'fb_lock',            // its own key: Prefs sync across devices, a credential id must not
    IDLE_MS: 5 * 60 * 1000,    // back from another app after this long locks again
    _busy: false,
    _hiddenAt: 0,

    // WebAuthn refuses IP hosts such as 127.0.0.1 ("This is an invalid domain."); localhost and real domains work
    supported() {
        return !!window.PublicKeyCredential && window.isSecureContext && !/^[\d.]+$|^\[/.test(location.hostname);
    },

    _id() {
        return localStorage.getItem(this.KEY);
    },

    enabled() {
        return !!this._id();
    },

    _b64(buf) {
        return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },

    _bytes(s) {
        const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
        return Uint8Array.from(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')), c => c.charCodeAt(0));
    },

    async enable() {
        if (!await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) {
            throw new Error('เครื่องนี้ไม่มีตัวสแกนลายนิ้วมือหรือการล็อกหน้าจอที่ใช้ได้');
        }
        const cred = await navigator.credentials.create({ publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            rp: { name: 'FastBudget Online' },
            user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'FastBudget lock', displayName: 'FastBudget lock' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
            authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
            timeout: 60000
        }});
        localStorage.setItem(this.KEY, this._b64(cred.rawId));
    },

    disable() {
        localStorage.removeItem(this.KEY);
    },

    // shortcut: the check runs in this browser only (no server verifies the signature); it keeps out someone holding the phone, the data itself stays behind the Google login
    async _verify() {
        await navigator.credentials.get({ publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            allowCredentials: [{ type: 'public-key', id: this._bytes(this._id()) }],
            userVerification: 'required',
            timeout: 60000
        }});
    },

    show() {
        if (!this.enabled() || document.getElementById('app-lock')) return;
        document.body.insertAdjacentHTML('beforeend', `
          <div id="app-lock" class="fixed inset-0 z-[1000] bg-[#7239c4] text-white flex flex-col items-center justify-center gap-6 p-6">
            <img src="icons/icon-192.png" alt="" class="w-20 h-20 rounded-3xl shadow-lg">
            <p class="text-xl font-medium">FastBudget Online ถูกล็อก</p>
            <button onclick="AppLock.unlock()" class="flex items-center gap-3 px-6 py-3 rounded-full bg-white text-[#7239c4] text-lg font-bold shadow-lg">
              <i data-lucide="fingerprint" class="w-6 h-6"></i> ปลดล็อก</button>
            <button onclick="AppLock.signOut()" class="text-sm text-white/80 underline">ปลดล็อกไม่ได้? ออกจากระบบ</button>
          </div>`);
        if (window.lucide) lucide.createIcons();
        this.unlock();
    },

    async unlock() {
        if (this._busy) return;
        this._busy = true;
        try {
            await this._verify();
            document.getElementById('app-lock')?.remove();
        } catch (err) {
            console.warn('Unlock failed:', err);
        } finally {
            this._busy = false;
        }
    },

    // way out when the fingerprint no longer works: drop the lock and sign in with Google again
    async signOut() {
        if (!confirm('ออกจากระบบและปิดการล็อกบนเครื่องนี้?')) return;
        this.disable();
        try { await Auth.signOut(); } finally { location.reload(); }
    },

    init() {
        this.show();
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') return void (this._hiddenAt = Date.now());
            if (!this._busy && this._hiddenAt && Date.now() - this._hiddenAt > this.IDLE_MS) this.show();
        });
    }
};

if (typeof document !== 'undefined') AppLock.init();
