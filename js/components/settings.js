// Settings — like Fast Budget: user, Backup (import/export .bak + automatic backups), accounts & cards
const SettingsPage = {
  card(icon, title, body) {
    return `
      <div class="bg-white rounded-xl shadow-sm border border-slate-100 p-5">
        <div class="flex items-center gap-2 mb-3">
          <i data-lucide="${icon}" class="w-5 h-5 text-blue-500"></i>
          <h2 class="font-semibold text-slate-800">${title}</h2>
        </div>
        ${body}
      </div>`;
  },

  dataSummary() {
    if (!window.sqliteDB) {
      return '<p class="text-sm text-amber-600">ยังไม่มีข้อมูลออนไลน์ กรุณา Import ไฟล์ .bak ด้านล่าง</p>';
    }
    const count = window.sqliteDB.exec('SELECT count(*) FROM income_or_expense')[0].values[0][0];
    const meta = window.onlineMeta || {};
    const when = meta.imported_at ? new Date(meta.imported_at).toLocaleString('th-TH') : '-';
    return `
      <dl class="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-sm">
        <dt class="text-slate-500">ไฟล์ที่ import</dt><dd class="text-slate-800 break-all">${meta.source_file || '-'}</dd>
        <dt class="text-slate-500">Import เมื่อ</dt><dd class="text-slate-800">${when}</dd>
        <dt class="text-slate-500">จำนวนรายการ</dt><dd class="text-slate-800">${count.toLocaleString()}</dd>
      </dl>`;
  },

  view: 'main',

  _row(icon, title, subtitle, fn) {
    return `
      <button onclick="${fn}" class="w-full flex items-center gap-5 px-5 py-4 text-left hover:bg-slate-50">
        <i data-lucide="${icon}" class="w-7 h-7 text-slate-800 shrink-0"></i>
        <span class="flex-1 min-w-0">
          <span class="block text-xl text-slate-800">${title}</span>
          ${subtitle ? `<span class="block text-base text-slate-500">${subtitle}</span>` : ''}
        </span>
        <i data-lucide="chevron-right" class="w-7 h-7 text-slate-800 shrink-0"></i>
      </button>`;
  },

  _group(title, inner) {
    return `<div class="bg-white rounded-3xl shadow-sm overflow-hidden">
      <p class="px-5 pt-5 pb-1 text-xl text-slate-800">${title}</p><div class="divide-y divide-slate-200">${inner}</div></div>`;
  },

  async go(view) {
    this.view = view;
    const content = document.getElementById('page-content');
    content.innerHTML = await this.render();
    if (window.lucide) lucide.createIcons();
    window.scrollTo(0, 0);
  },

  async render() {
    if (!window.sqliteDB && this.view === 'accounts') this.view = 'main';
    if (this.view === 'backup') setTimeout(() => { this.loadBackups(); this.loadGfs(); }, 0);
    if (this.view === 'notify') setTimeout(() => NotifyPage.load(), 0);
    const titles = { main: 'Settings', backup: 'Backup', notify: 'Bill notifications', accounts: 'Accounts & credit cards' };
    const sub = this.view !== 'main';
    const body = this.view === 'backup' ? this._renderBackup()
      : this.view === 'notify' ? '<div id="notify-body"></div>'
      : this.view === 'accounts' ? this._renderAccounts()
      : await this._renderMain();
    return `
      <div class="page-transition max-w-2xl mx-auto">
        <div class="bg-[#7239c4] -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 -mt-2 sm:-mt-4 md:-mt-6 lg:mt-0 lg:rounded-t-2xl shadow-md">
          <div class="flex items-center gap-3 px-4 py-3">
            ${sub ? `<button onclick="SettingsPage.go('main')" class="p-1 text-white hover:bg-white/20 rounded-full" aria-label="Back"><i data-lucide="arrow-left" class="w-6 h-6"></i></button>` : ''}
            <h1 class="text-white text-xl font-medium">${titles[this.view]}</h1>
          </div>
        </div>
        <div class="bg-slate-100 -mx-2 sm:-mx-4 md:-mx-6 lg:mx-0 lg:rounded-b-2xl min-h-[60vh] p-3 space-y-4">${body}</div>
      </div>`;
  },

  async _renderMain() {
    const session = await Auth.getOnlineSession();
    const email = session?.user?.email || '-';
    const demo = await isDemoSession();
    const meta = window.onlineMeta || {};
    const backupSub = window.sqliteDB
      ? `ข้อมูลออนไลน์จาก ${this.esc(meta.source_file || '-')} · Import / Export ไฟล์ .bak`
      : '<span class="text-amber-600">ยังไม่มีข้อมูล กด Import ไฟล์ .bak จาก Fast Budget</span>';
    return `
      ${this._group('User', `
        <div class="flex items-center gap-5 px-5 py-4">
          <i data-lucide="circle-user" class="w-7 h-7 text-slate-800 shrink-0"></i>
          <span class="flex-1 min-w-0 text-lg text-slate-800 break-all">${this.esc(email)}</span>
          <button onclick="toggleAuth()" class="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200">
            <i data-lucide="log-out" class="w-4 h-4"></i> ออกจากระบบ</button>
        </div>`)}
      ${demo ? this._group('Demo', DEMO_ROLES.map(([key, label, icon]) =>
        this._row(icon, label, key === demoRole() ? 'ชุดข้อมูลที่ใช้อยู่' : 'สลับชุดข้อมูลและ template', `switchDemoRole('${key}')`)).join('') +
        this._row('rotate-ccw', 'รีเซ็ตข้อมูลตัวอย่าง', 'คืนข้อมูลเป็นค่าเริ่มต้นของชุดนี้', 'resetDemo()')) : ''}
      ${this._group('General settings',
        this._row('cloud-upload', 'Backup', backupSub, "SettingsPage.go('backup')") +
        (session ? this._row('bell-ring', 'Bill notifications', 'แจ้งเตือนบิลและบัตรเครดิตที่ใกล้ครบกำหนดบนเครื่องนี้', "SettingsPage.go('notify')") : '') +
        (AppLock.supported() ? this._lockRow() : '') +
        (window.sqliteDB ? this._row('landmark', 'Accounts & credit cards', 'เพิ่มบัญชี/บัตร และเปิดใช้บัญชีที่ปิด (Archive) แล้ว', "SettingsPage.go('accounts')") : ''))}
      ${session ? this._group('Danger zone', `
        <button onclick="SettingsPage.askClearAll()" class="w-full flex items-center gap-5 px-5 py-4 text-left hover:bg-red-50">
          <i data-lucide="trash-2" class="w-7 h-7 text-red-700 shrink-0"></i>
          <span class="flex-1 min-w-0">
            <span class="block text-xl text-red-700">Clear all data</span>
            <span class="block text-base text-slate-500">ลบข้อมูลออนไลน์ทั้งหมดใน Supabase (ต้องใส่รหัสผ่าน)</span>
          </span>
        </button>`) : ''}
      ${this._group('Other', `
        <div class="flex items-center gap-5 px-5 py-4">
          <i data-lucide="info" class="w-7 h-7 text-slate-800 shrink-0"></i>
          <span class="flex-1 min-w-0">
            <span class="block text-xl text-slate-800">${this.esc(AppConfig?.name || 'FastBudget Online')} ${this.esc(AppConfig?.version || '')}</span>
            <span class="block text-base text-slate-500">ใช้ไฟล์ .bak รูปแบบเดียวกับแอป Fast Budget · สกุลเงิน THB</span>
          </span>
        </div>`)}`;
  },

  _renderAccounts() {
    return `
      ${this.card('landmark', 'บัญชี', this.manageList('account', DB.getManageAccounts()))}
      ${this.card('credit-card', 'บัตรเครดิต', this.manageList('card', DB.getManageCards()))}`;
  },

  _renderBackup() {
    const btn = 'flex flex-col items-center justify-center gap-1 py-4 rounded-2xl bg-slate-800 hover:bg-slate-900 text-white';
    const label = (icon, title) => `<i data-lucide="${icon}" class="w-6 h-6"></i>
      <span class="text-sm font-bold tracking-widest leading-none">${title}</span>
      <span class="text-[10px] tracking-widest text-white/60 leading-none">DATABASE (.bak)</span>`;
    return `
      <div class="bg-white rounded-3xl shadow-sm p-5 space-y-5">
        <div class="grid grid-cols-2 gap-3">
          <button onclick="SettingsPage.exportBak()" class="${btn} ${window.sqliteDB ? '' : 'opacity-40 pointer-events-none'}">
            ${label('download', 'EXPORT')}</button>
          <label for="settings-import-input" class="${btn} cursor-pointer">
            ${label('upload', 'IMPORT')}</label>
        </div>
        <input id="settings-import-input" type="file" accept=".bak,.db,.sqlite,.sqlite3" class="hidden" onchange="SettingsPage.onImport(this)">
        <div id="settings-drop" ondragover="SettingsPage.onDragOver(event)" ondragleave="SettingsPage.onDragLeave(event)" ondrop="SettingsPage.onDrop(event)"
             class="p-4 rounded-xl border-2 border-dashed border-slate-200 text-center text-sm text-slate-400 transition-colors">
          หรือลากไฟล์ .bak มาวางที่นี่
        </div>
        <div id="settings-import-confirm" class="hidden"></div>
        <p id="settings-progress" class="hidden text-sm text-blue-600"></p>
        <div>
          <p class="font-bold text-lg text-slate-800 mb-1">Export</p>
          <p class="text-sm text-slate-500">สร้างไฟล์ .bak จากข้อมูลออนไลน์ล่าสุด นำไป Restore ในแอป Fast Budget ได้</p>
        </div>
        <div>
          <p class="font-bold text-lg text-slate-800 mb-1">Import</p>
          <p class="text-sm text-slate-500">แทนที่ข้อมูลออนไลน์ทั้งหมดด้วยไฟล์ .bak ที่ Backup จากแอป Fast Budget ระบบจะสำรองข้อมูลเดิมไว้ก่อนอัตโนมัติ</p>
        </div>
      </div>
      <div class="bg-white rounded-3xl shadow-sm p-5">
        <p class="font-bold text-lg text-slate-800 mb-2">ข้อมูลออนไลน์</p>
        ${this.dataSummary()}
      </div>
      <div class="bg-white rounded-3xl shadow-sm p-5">
        <div class="flex items-center justify-between gap-3">
          <p class="font-bold text-lg text-slate-800">GFS automatic backup</p>
          <button id="gfs-run" onclick="SettingsPage.backupNow()" class="px-4 py-2 rounded-full text-xs font-bold tracking-widest text-white bg-slate-800 hover:bg-slate-900 shrink-0">BACKUP NOW</button>
        </div>
        <p class="text-sm text-slate-500 mt-1 mb-3">สำรองข้อมูลทั้งหมดอัตโนมัติทุกคืนเวลา 23:30 · <b>Daily</b> เก็บ 7 ชุดล่าสุดที่สำรองสำเร็จ · <b>Weekly</b> (วันอาทิตย์) เก็บ 4 ชุด · <b>Monthly</b> (วันสิ้นเดือน) เก็บ 12 ชุด · ส่ง Weekly และ Monthly ไปที่อีเมล ${this.BACKUP_EMAIL} · ไฟล์เดียวเป็นได้หลายสถานะโดยไม่สำรองซ้ำ · <b>Manual</b> (ปุ่ม BACKUP NOW) เก็บ 5 ชุด</p>
        <div id="settings-gfs" class="divide-y divide-slate-100"><p class="text-sm text-slate-400 py-2">กำลังโหลดรายการ...</p></div>
      </div>
      <div class="bg-white rounded-3xl shadow-sm p-5">
        <p class="font-bold text-lg text-slate-800">Automatic backups</p>
        <p class="text-sm text-slate-500 mb-3">ก่อน Import ทุกครั้ง ระบบจะเก็บข้อมูลออนไลน์เดิมเป็นไฟล์ .bak ไว้ใน Supabase Storage (ใช้ได้จากทุกเครื่อง) ดาวน์โหลดไป Restore ในแอป หรือกู้คืนกลับขึ้นออนไลน์ได้</p>
        <div id="settings-backups" class="divide-y divide-slate-100"><p class="text-sm text-slate-400 py-2">กำลังโหลดรายการ...</p></div>
      </div>`;
  },

  async loadBackups() {
    const box = document.getElementById('settings-backups');
    if (!box) return;
    try {
      const uid = (await Auth.getOnlineSession())?.user?.id;
      if (!uid || !window.sb) { box.innerHTML = '<p class="text-sm text-slate-400 py-2">ต้องเข้าสู่ระบบก่อน</p>'; return; }
      const { data, error } = await window.sb.storage.from(FbSync.BUCKET).list(`${uid}/backups`, { limit: 100, sortBy: { column: 'name', order: 'desc' } });
      if (error) throw error;
      const files = (data || []).filter(f => f.name.endsWith('.bak'));
      this._backups = files.map(f => `${uid}/backups/${f.name}`);
      box.innerHTML = files.length ? files.map((f, i) => `
        <div class="flex items-center gap-3 py-3">
          <i data-lucide="file-archive" class="w-6 h-6 text-slate-500 shrink-0"></i>
          <span class="flex-1 min-w-0">
            <span class="block text-sm text-slate-800 truncate">${this.esc(f.name)}</span>
            <span class="block text-xs text-slate-400">${f.created_at ? new Date(f.created_at).toLocaleString('th-TH') : ''} · ${((f.metadata?.size || 0) / 1048576).toFixed(1)} MB</span>
          </span>
          <button onclick="SettingsPage.downloadBackup(${i})" aria-label="Download" title="Download" class="p-2 rounded-full text-blue-600 hover:bg-blue-50 shrink-0"><i data-lucide="download" class="w-4 h-4"></i></button>
          <button onclick="SettingsPage.restoreBackup(${i})" aria-label="Restore (กู้คืนทับข้อมูลออนไลน์)" title="Restore (กู้คืนทับข้อมูลออนไลน์)" class="p-2 rounded-full text-amber-600 hover:bg-amber-50 shrink-0"><i data-lucide="history" class="w-4 h-4"></i></button>
          <button onclick="SettingsPage.emailBackup(this, ${i}, 'import')" aria-label="Send by e-mail" title="ส่งไฟล์นี้ไปที่ ${this.BACKUP_EMAIL}" class="p-2 rounded-full text-emerald-700 hover:bg-emerald-50 shrink-0"><i data-lucide="mail" class="w-4 h-4"></i></button>
          <button onclick="SettingsPage.deleteBackup(${i})" aria-label="Delete" title="ลบชุดสำรองนี้" class="p-2 rounded-full text-rose-700 hover:bg-rose-50 shrink-0"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>`).join('') : '<p class="text-sm text-slate-400 py-2">ยังไม่มีไฟล์สำรอง</p>';
      if (window.lucide) lucide.createIcons();
    } catch (err) {
      box.innerHTML = `<p class="text-sm text-red-700 py-2">โหลดรายการไม่สำเร็จ: ${this.esc(err.message)}</p>`;
    }
  },

  // ===== GFS backups (written nightly by /api/backup) =====

  BACKUP_EMAIL: 'kitifam.yt@gmail.com',
  GFS_TAGS: { daily: ['Daily', 'bg-sky-600 text-white', 'sun'], weekly: ['Weekly', 'bg-violet-600 text-white', 'calendar-days'], monthly: ['Monthly', 'bg-amber-500 text-white', 'calendar-range'], manual: ['Manual', 'bg-emerald-600 text-white', 'hand'] },

  async loadGfs() {
    const box = document.getElementById('settings-gfs');
    if (!box) return;
    try {
      const uid = (await Auth.getOnlineSession())?.user?.id;
      if (!uid || !window.sb) { box.innerHTML = '<p class="text-sm text-slate-400 py-2">ต้องเข้าสู่ระบบก่อน</p>'; return; }
      const data = await this._fresh(`${uid}/gfs/index.json`).catch(() => null);
      const entries = data ? JSON.parse(await data.text()) : [];
      this._gfs = entries.map(e => ({ ...e, path: `${uid}/gfs/${e.file}` }));
      box.innerHTML = entries.length ? this._gfs.map((e, i) => `
        <div class="flex items-center gap-3 py-3">
          <i data-lucide="database-backup" class="w-6 h-6 text-slate-500 shrink-0"></i>
          <span class="flex-1 min-w-0">
            <span class="block text-sm text-slate-800">${new Date(e.date + 'T00:00:00').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${e.created_at ? ` · ${new Date(e.created_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.` : ''}
              <span class="text-xs text-slate-400">· ${((e.size || 0) / 1048576).toFixed(1)} MB</span></span>
            <span class="flex flex-wrap gap-1 mt-1">${e.tags.map(t => `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${this.GFS_TAGS[t][1]}"><i data-lucide="${this.GFS_TAGS[t][2]}" class="w-3 h-3"></i>${this.GFS_TAGS[t][0]}${(t === 'weekly' || t === 'monthly') && e.emailed?.[t] ? ' ✉' : ''}</span>`).join('')}</span>
          </span>
          <button onclick="SettingsPage.downloadGfs(${i})" aria-label="Download" title="Download" class="p-2 rounded-full text-blue-600 hover:bg-blue-50 shrink-0"><i data-lucide="download" class="w-4 h-4"></i></button>
          <button onclick="SettingsPage.restoreGfs(${i})" aria-label="Restore (กู้คืนทับข้อมูลออนไลน์)" title="Restore (กู้คืนทับข้อมูลออนไลน์)" class="p-2 rounded-full text-amber-600 hover:bg-amber-50 shrink-0"><i data-lucide="history" class="w-4 h-4"></i></button>
          <button onclick="SettingsPage.emailBackup(this, ${i}, 'gfs')" aria-label="Send by e-mail" title="ส่งไฟล์นี้ไปที่ ${this.BACKUP_EMAIL}" class="p-2 rounded-full text-emerald-700 hover:bg-emerald-50 shrink-0"><i data-lucide="mail" class="w-4 h-4"></i></button>
          <button onclick="SettingsPage.deleteGfs(${i})" aria-label="Delete" title="ลบชุดสำรองนี้" class="p-2 rounded-full text-rose-700 hover:bg-rose-50 shrink-0"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>`).join('') : '<p class="text-sm text-slate-400 py-2">ยังไม่มีชุดสำรอง (ระบบจะสำรองครั้งแรกคืนนี้ หรือกด BACKUP NOW)</p>';
      if (window.lucide) lucide.createIcons();
    } catch (err) {
      box.innerHTML = `<p class="text-sm text-red-700 py-2">โหลดรายการไม่สำเร็จ: ${this.esc(err.message)}</p>`;
    }
  },

  async backupNow() {
    const btn = document.getElementById('gfs-run');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'กำลังสำรอง...';
    try {
      const session = await Auth.getOnlineSession();
      const res = await fetch(`${apiBase()}/api/backup?force=1`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } });
      const json = await res.json().catch(() => ({}));
      const result = json.results?.[0];
      if (!res.ok || result?.error) throw new Error(json.error || result?.error || `HTTP ${res.status}`);
      Toast.show(`สำรองข้อมูลแล้ว ${result.file}`, 'success');
      await this.loadGfs();
    } catch (err) {
      Toast.show('สำรองไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  },

  // GFS files are rewritten under the same name; a plain download can come from the browser cache (stale list after BACKUP NOW)
  async _fresh(path) {
    const { data, error } = await window.sb.storage.from(FbSync.BUCKET).createSignedUrl(path, 60);
    if (error) throw error;
    const res = await fetch(data.signedUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.blob();
  },

  async _pathBytes(path) {
    return new Uint8Array(await (await this._fresh(path)).arrayBuffer());
  },

  async downloadGfs(i) {
    try {
      FbBackup.download(await this._pathBytes(this._gfs[i].path), this._gfs[i].file);
    } catch (err) {
      Toast.show('ดาวน์โหลดไม่สำเร็จ: ' + err.message, 'error');
    }
  },

  restoreGfs(i) {
    this._guardRestore(() => this._doRestoreGfs(i));
  },

  async deleteGfs(i) {
    const entry = this._gfs[i];
    if (!confirm(`ลบชุดสำรอง ${entry.file} (${entry.tags.join(', ')})?\nลบแล้วกู้คืนไม่ได้`)) return;
    try {
      const uid = (await Auth.getOnlineSession())?.user?.id;
      const bucket = window.sb.storage.from(FbSync.BUCKET);
      const left = this._gfs.filter((_, k) => k !== i).map(({ path, ...e }) => e);
      const saved = await bucket.upload(`${uid}/gfs/index.json`, new Blob([JSON.stringify(left)], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
      if (saved.error) throw saved.error;
      const removed = await bucket.remove([entry.path]);
      if (removed.error) throw removed.error;
      Toast.show('ลบชุดสำรองแล้ว', 'success');
    } catch (err) {
      Toast.show('ลบไม่สำเร็จ: ' + err.message, 'error');
    }
    await this.loadGfs();
  },

  async _doRestoreGfs(i) {
    try {
      this.askImport(new File([await this._pathBytes(this._gfs[i].path)], this._gfs[i].file));
      document.getElementById('settings-import-confirm')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (err) {
      Toast.show('โหลดไฟล์สำรองไม่สำเร็จ: ' + err.message, 'error');
    }
  },

  // ===== Clear all data =====

  // Only a guard against a wrong tap: the password is checked in the browser, so it is not real access control
  CLEAR_PASSWORD: 'Audit#123',

  askClearAll() {
    this.modalShell('Clear all data', `
      <p class="text-sm text-slate-600">ลบข้อมูลออนไลน์ทั้งหมดใน Supabase (รายการ บัญชี บัตร งบ ฯลฯ) ระบบจะสำรองข้อมูลปัจจุบันไว้ใน Storage ก่อน หลังลบต้อง Import หรือ Restore ไฟล์ .bak ใหม่</p>
      ${this.field('รหัสผ่าน', '<input id="f-clear-pw" type="password" autocomplete="off" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-200">')}`,
      `<button onclick="SettingsPage.closeForm()" class="flex-1 py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50">ยกเลิก</button>
       <button id="f-clear-btn" onclick="SettingsPage.confirmClearAll()" class="flex-1 py-2.5 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-700 text-white">ลบข้อมูลทั้งหมด</button>`);
    document.getElementById('f-clear-pw')?.focus();
  },

  async confirmClearAll() {
    if (this.value('f-clear-pw') !== this.CLEAR_PASSWORD) return Toast.show('รหัสผ่านไม่ถูกต้อง', 'error');
    if (!confirm('ยืนยันลบข้อมูลทั้งหมดใน Supabase?\nระบบจะสำรองข้อมูลไว้ใน Storage ก่อนลบ')) return;
    const btn = document.getElementById('f-clear-btn');
    btn.disabled = true;
    try {
      const { backupPath } = await FbSync.clearAll(await getSqlJs(), text => { btn.textContent = text; });
      this.closeForm();
      Toast.show(backupPath ? 'ลบข้อมูลแล้ว (สำรองไว้ที่ ' + backupPath.split('/').pop() + ')' : 'ลบข้อมูลแล้ว', 'success');
      setTimeout(() => location.reload(), 1200);
    } catch (err) {
      console.error('Clear all error:', err);
      btn.disabled = false;
      btn.textContent = 'ลบข้อมูลทั้งหมด';
      Toast.show('ลบไม่สำเร็จ: ' + err.message, 'error');
    }
  },

  async _backupBytes(i) {
    const { data, error } = await window.sb.storage.from(FbSync.BUCKET).download(this._backups[i]);
    if (error) throw error;
    return new Uint8Array(await data.arrayBuffer());
  },

  async downloadBackup(i) {
    try {
      FbBackup.download(await this._backupBytes(i), this._backups[i].split('/').pop());
    } catch (err) {
      Toast.show('ดาวน์โหลดไม่สำเร็จ: ' + err.message, 'error');
    }
  },

  // Restoring over existing online data asks for the same password as Clear all data
  _guardRestore(action) {
    if (!window.sqliteDB) return action();
    this.requirePassword('Restore ทับข้อมูลเดิม', 'ข้อมูลออนไลน์ปัจจุบันจะถูกแทนที่ด้วยชุดสำรองนี้ (ระบบสำรองข้อมูลเดิมไว้ก่อนอัตโนมัติ) ใส่รหัสผ่านเพื่อดำเนินการต่อ', action);
  },

  requirePassword(title, text, action) {
    this._afterPassword = action;
    this.modalShell(title, `
      <p class="text-sm text-slate-600">${text}</p>
      ${this.field('รหัสผ่าน', '<input id="f-pw" type="password" autocomplete="off" onkeydown="if (event.key === \'Enter\') SettingsPage.submitPassword()" class="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-200">')}`,
      `<button onclick="SettingsPage.closeForm()" class="flex-1 py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50">ยกเลิก</button>
       <button onclick="SettingsPage.submitPassword()" class="flex-1 py-2.5 rounded-lg text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white">ยืนยัน</button>`);
    document.getElementById('f-pw')?.focus();
  },

  submitPassword() {
    if (this.value('f-pw') !== this.CLEAR_PASSWORD) return Toast.show('รหัสผ่านไม่ถูกต้อง', 'error');
    const action = this._afterPassword;
    this._afterPassword = null;
    this.closeForm();
    action();
  },

  restoreBackup(i) {
    this._guardRestore(() => this._doRestoreBackup(i));
  },

  // Sends one stored backup to the backup e-mail through /api/backup (needs RESEND_API_KEY on Vercel)
  async emailBackup(btn, i, list) {
    const path = list === 'gfs' ? this._gfs[i].path : this._backups[i];
    btn.disabled = true;
    btn.classList.add('opacity-40');
    try {
      const session = await Auth.getOnlineSession();
      const res = await fetch(`${apiBase()}/api/backup?action=email&path=${encodeURIComponent(path)}`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      Toast.show(`ส่ง ${json.sent} ไปที่ ${json.to} แล้ว`, 'success');
    } catch (err) {
      Toast.show('ส่งอีเมลไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('opacity-40');
    }
  },

  async deleteBackup(i) {
    const name = this._backups[i].split('/').pop();
    if (!confirm(`ลบชุดสำรอง ${name}?\nลบแล้วกู้คืนไม่ได้`)) return;
    const { error } = await window.sb.storage.from(FbSync.BUCKET).remove([this._backups[i]]);
    if (error) return Toast.show('ลบไม่สำเร็จ: ' + error.message, 'error');
    Toast.show('ลบชุดสำรองแล้ว', 'success');
    await this.loadBackups();
  },

  async _doRestoreBackup(i) {
    const name = this._backups[i].split('/').pop();
    try {
      const bytes = await this._backupBytes(i);
      this.askImport(new File([bytes], name));
      document.getElementById('settings-import-confirm')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (err) {
      Toast.show('โหลดไฟล์สำรองไม่สำเร็จ: ' + err.message, 'error');
    }
  },

  // ===== Accounts & credit cards management =====

  STATUS: { 1: 'แสดง', 2: 'ซ่อน', 0: 'ปิดบัญชี', '-1': 'ปิดบัญชี' },

  esc(value) {
    return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  },

  _lockRow() {
    const on = AppLock.enabled();
    return `
      <button onclick="SettingsPage.toggleLock()" role="switch" aria-checked="${on}" class="w-full flex items-center gap-5 px-5 py-4 text-left hover:bg-slate-50">
        <i data-lucide="fingerprint" class="w-7 h-7 text-slate-800 shrink-0"></i>
        <span class="flex-1 min-w-0">
          <span class="block text-xl text-slate-800">ล็อกด้วยลายนิ้วมือ</span>
          <span class="block text-base text-slate-500">สแกนทุกครั้งที่เปิดแอป และเมื่อกลับมาหลังออกไปเกิน 5 นาที (เฉพาะเครื่องนี้)</span>
        </span>
        <span class="w-12 h-7 rounded-full p-1 shrink-0 transition-colors ${on ? 'bg-[#7239c4]' : 'bg-slate-300'}">
          <span class="block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}"></span>
        </span>
      </button>`;
  },

  async toggleLock() {
    if (AppLock.enabled()) {
      AppLock.disable();
      Toast.show('ปิดการล็อกด้วยลายนิ้วมือแล้ว', 'success');
      return this.go('main');
    }
    try {
      await AppLock.enable();
      Toast.show('เปิดการล็อกด้วยลายนิ้วมือแล้ว', 'success');
    } catch (err) {
      Toast.show(err.name === 'NotAllowedError' ? 'ยกเลิกการลงทะเบียนลายนิ้วมือ' : 'เปิดการล็อกไม่สำเร็จ: ' + err.message, 'warning');
    }
    this.go('main');
  },

  statusBadge(use) {
    const cls = use === 1 ? 'bg-emerald-50 text-emerald-700' : use === 2 ? 'bg-slate-100 text-slate-500' : 'bg-rose-50 text-rose-700';
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${cls}">${this.STATUS[use] || use}</span>`;
  },

  manageRow(kind, row) {
    return `
      <button onclick="SettingsPage.${kind === 'card' ? 'openCardForm' : 'openAccountForm'}(${row.id})"
        class="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-slate-50 text-left">
        <span class="text-sm text-slate-700 truncate">${this.esc(row.name)}</span>
        <span class="flex items-center gap-2 shrink-0">
          <span class="text-xs font-number text-slate-400">${Format.money(row.value)}</span>
          ${this.statusBadge(row.use_account)}
        </span>
      </button>`;
  },

  manageList(kind, rows) {
    const open = rows.filter(r => r.use_account >= 1);
    const closed = rows.filter(r => r.use_account < 1);
    const addLabel = kind === 'card' ? 'เพิ่มบัตร' : 'เพิ่มบัญชี';
    const addFn = kind === 'card' ? 'openCardForm' : 'openAccountForm';
    return `
      <button onclick="SettingsPage.${addFn}()" class="mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100">
        <i data-lucide="plus" class="w-4 h-4"></i> ${addLabel}
      </button>
      <div class="max-h-80 overflow-y-auto divide-y divide-slate-50">${open.map(r => this.manageRow(kind, r)).join('')}</div>
      ${closed.length ? `
        <details class="mt-2">
          <summary class="cursor-pointer text-xs text-slate-400">ปิดแล้ว (${closed.length})</summary>
          <div class="divide-y divide-slate-50">${closed.map(r => this.manageRow(kind, r)).join('')}</div>
        </details>` : ''}`;
  },

  modalShell(title, body, footer) {
    const modal = document.getElementById('account-modal');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="absolute inset-0 bg-black/40" onclick="SettingsPage.closeForm()"></div>
      <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col">
        <div class="p-5 border-b border-slate-100 flex items-center justify-between">
          <h2 class="text-lg font-bold text-slate-800">${title}</h2>
          <button onclick="SettingsPage.closeForm()" class="p-2 hover:bg-slate-50 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="p-5 space-y-4 overflow-y-auto">${body}</div>
        <div class="p-5 border-t border-slate-100 flex gap-3">${footer}</div>
      </div>`;
    lucide.createIcons();
  },

  field(label, input) {
    return `<label class="block"><span class="block text-sm font-medium text-slate-700 mb-1">${label}</span>${input}</label>`;
  },

  input(id, value, type = 'text', extra = '') {
    return `<input id="${id}" type="${type}" value="${this.esc(value)}" ${extra}
      class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">`;
  },

  statusSelect(use) {
    const current = use < 1 ? 0 : use;
    return `<select id="f-use" class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white">
      ${[[1, 'แสดง'], [2, 'ซ่อน (ยังใช้งาน แต่ไม่แสดงในหน้าบัญชี)'], [0, 'ปิดบัญชี (ไม่นับในการค้นหาของ Fast Budget)']]
        .map(([v, l]) => `<option value="${v}" ${current === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select>`;
  },

  formFooter(kind, id) {
    const btn = 'flex-1 py-2.5 rounded-lg text-sm font-medium';
    return `
      ${id ? `<button onclick="SettingsPage.deleteItem('${kind}', ${id})" class="${btn} border border-rose-200 text-rose-700 hover:bg-rose-50">ลบ</button>` : ''}
      <button onclick="SettingsPage.closeForm()" class="${btn} border border-slate-200 text-slate-600 hover:bg-slate-50">ยกเลิก</button>
      <button id="f-save" onclick="SettingsPage.save${kind === 'card' ? 'Card' : 'Account'}(${id || 'null'})" class="${btn} bg-blue-500 hover:bg-blue-600 text-white">บันทึก</button>`;
  },

  openAccountForm(id = null) {
    const a = id ? DB.getManageAccounts().find(r => r.id === Number(id)) : null;
    const body = `
      ${this.field('ชื่อบัญชี', this.input('f-name', a?.name || ''))}
      ${a ? '<p class="text-xs text-amber-600 -mt-2">เปลี่ยนชื่อแล้ว รายการเก่าทั้งหมดจะเปลี่ยนชื่อบัญชีตามด้วย</p>' : ''}
      ${this.field('ยอดเริ่มต้น (initial funds)', this.input('f-initial', a?.initial_funds ?? 0, 'number', 'step="0.01"'))}
      ${a ? `<p class="text-sm text-slate-500">ยอดคงเหลือปัจจุบัน: <b class="font-number text-slate-800">${Format.money(a.value)}</b> (= ยอดเริ่มต้น + รายรับ - รายจ่าย)</p>` : ''}
      ${this.field('สถานะ', this.statusSelect(a?.use_account ?? 1))}
      ${a ? `<label class="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
        <input id="f-exclude" type="checkbox" class="w-4 h-4" ${AccountPrefs.get(a.id).excludeSum ? 'checked' : ''}>
        ไม่นับรวมยอด (เช่น บัญชีที่ดูแลแทนคนอื่น)</label>` : ''}
      ${this.field('หมายเหตุ', this.input('f-notes', a?.notes || ''))}`;
    this.modalShell(a ? 'แก้ไขบัญชี' : 'เพิ่มบัญชี', body, this.formFooter('account', a?.id));
  },

  openCardForm(id = null) {
    const c = id ? DB.getManageCards().find(r => r.id === Number(id)) : null;
    const accounts = DB.getManageAccounts().filter(a => a.use_account === 1 || a.name === c?.associated_account);
    const body = `
      ${this.field('ชื่อบัตร', this.input('f-name', c?.name || ''))}
      ${c ? '<p class="text-xs text-amber-600 -mt-2">เปลี่ยนชื่อแล้ว รายการเก่าทั้งหมดจะเปลี่ยนชื่อบัตรตามด้วย</p>' : ''}
      ${this.field('บัญชีที่ใช้จ่ายบัตร', `<select id="f-assoc" class="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white">
        <option value="">เลือกบัญชี</option>
        ${accounts.map(a => `<option value="${this.esc(a.name)}" ${a.name === c?.associated_account ? 'selected' : ''}>${this.esc(a.name)}</option>`).join('')}
      </select>`)}
      ${this.field('วงเงิน', this.input('f-limit', c?.amount_limit ?? 0, 'number', 'step="0.01"'))}
      <div class="grid grid-cols-2 gap-3">
        ${this.field('วันตัดรอบ', this.input('f-start', c?.starting_day ?? 1, 'number', 'min="1" max="31"'))}
        ${this.field('วันครบกำหนดชำระ', this.input('f-pay', c?.payment_day ?? 1, 'number', 'min="1" max="31"'))}
      </div>
      ${this.field('ดอกเบี้ย (%)', this.input('f-interest', c?.interest_rate ?? 0, 'number', 'step="0.01"'))}
      ${this.field('สถานะ', this.statusSelect(c?.use_account ?? 1))}
      ${this.field('หมายเหตุ', this.input('f-notes', c?.notes || ''))}`;
    this.modalShell(c ? 'แก้ไขบัตรเครดิต' : 'เพิ่มบัตรเครดิต', body, this.formFooter('card', c?.id));
  },

  closeForm() {
    const modal = document.getElementById('account-modal');
    modal.className = 'hidden fixed inset-0 z-50';
    modal.innerHTML = '';
  },

  value(id) {
    return document.getElementById(id).value;
  },

  async runSave(request, okText) {
    const btn = document.getElementById('f-save');
    if (btn) btn.disabled = true;
    try {
      const { error } = await request;
      if (error) return Toast.show(error.message, 'error');
      Toast.show(okText, 'success');
      this.closeForm();
      await navigate(window.location.hash.substring(1) || 'settings', false);
    } catch (err) {
      console.error('Save error:', err);
      Toast.show('บันทึกไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  saveAccount(id) {
    const name = this.value('f-name').trim();
    if (!name) return Toast.show('กรุณาใส่ชื่อบัญชี', 'error');
    const exclude = document.getElementById('f-exclude');
    if (id && exclude) AccountPrefs.set(id, { excludeSum: exclude.checked });
    return this.runSave(DB.saveAccount({
      id, name,
      initial_funds: parseFloat(this.value('f-initial')) || 0,
      use_account: Number(this.value('f-use')),
      notes: this.value('f-notes').trim()
    }), 'บันทึกบัญชีแล้ว');
  },

  saveCard(id) {
    const name = this.value('f-name').trim();
    if (!name) return Toast.show('กรุณาใส่ชื่อบัตร', 'error');
    if (!this.value('f-assoc')) return Toast.show('กรุณาเลือกบัญชีที่ใช้จ่ายบัตร', 'error');
    return this.runSave(DB.saveCard({
      id, name,
      associated_account: this.value('f-assoc'),
      amount_limit: parseFloat(this.value('f-limit')) || 0,
      starting_day: parseInt(this.value('f-start'), 10) || 1,
      payment_day: parseInt(this.value('f-pay'), 10) || 1,
      interest_rate: parseFloat(this.value('f-interest')) || 0,
      use_account: Number(this.value('f-use')),
      notes: this.value('f-notes').trim()
    }), 'บันทึกบัตรแล้ว');
  },

  async deleteItem(kind, id) {
    if (!confirm('ลบรายการนี้? (ลบได้เฉพาะบัญชี/บัตรที่ยังไม่มีรายการใช้งาน)')) return;
    await this.runSave(DB.deleteAccountRow(kind === 'card' ? 'credit_cards' : 'account', id), 'ลบแล้ว');
  },

  onImport(input) {
    const file = input.files[0];
    input.value = '';
    if (file) this.askImport(file);
  },

  _dropZone(active) {
    const zone = document.getElementById('settings-drop');
    if (!zone) return;
    zone.classList.toggle('border-blue-400', active);
    zone.classList.toggle('bg-blue-50', active);
    zone.classList.toggle('border-slate-200', !active);
  },

  onDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    this._dropZone(true);
  },

  onDragLeave(e) {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    this._dropZone(false);
  },

  onDrop(e) {
    e.preventDefault();
    this._dropZone(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (!/\.(bak|db|sqlite3?)$/i.test(file.name)) return Toast.show('กรุณาเลือกไฟล์ .bak', 'error');
    this.askImport(file);
  },

  askImport(file) {
    this._pendingFile = file;
    const box = document.getElementById('settings-import-confirm');
    box.innerHTML = `
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm">
        <p class="text-slate-700">Import <b>${this.esc(file.name)}</b> (${(file.size / 1048576).toFixed(1)} MB) ขึ้นออนไลน์?</p>
        <p class="text-slate-500 mt-1">ข้อมูลออนไลน์เดิมจะถูกแทนที่ทั้งหมด (มีการสำรองไว้ใน Supabase Storage ก่อน)</p>
        <div class="flex gap-2 mt-3">
          <button onclick="SettingsPage.confirmImport()" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-500 hover:bg-blue-600">Import</button>
          <button onclick="SettingsPage.cancelImport()" class="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200">ยกเลิก</button>
        </div>
      </div>`;
    box.classList.remove('hidden');
  },

  cancelImport() {
    this._pendingFile = null;
    document.getElementById('settings-import-confirm')?.classList.add('hidden');
  },

  async confirmImport() {
    const file = this._pendingFile;
    this.cancelImport();
    if (!file) return;

    const progress = document.getElementById('settings-progress');
    const show = text => { progress.textContent = text; progress.classList.remove('hidden'); };
    try {
      const SQL = await getSqlJs();
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await FbSync.importBak(SQL, bytes, file.name, show);
      Toast.show(`Import สำเร็จ ${result.total.toLocaleString()} แถว`, 'success');
      await startOnline();
    } catch (err) {
      console.error('Import error:', err);
      show('Import ไม่สำเร็จ: ' + err.message);
      progress.classList.replace('text-blue-600', 'text-red-700');
    }
  },

  exportBak() {
    if (!window.sqliteDB || !window.sqliteTemplateBytes) {
      return Toast.show('ยังไม่มีข้อมูลให้ Export', 'warning');
    }
    try {
      const bytes = FbBackup.build(window.SQL, window.sqliteTemplateBytes, FbBackup.readAll(window.sqliteDB));
      FbBackup.download(bytes, FbBackup.fileName());
      Toast.show('Export .bak สำเร็จ', 'success');
    } catch (err) {
      console.error('Export error:', err);
      Toast.show('Export ไม่สำเร็จ: ' + err.message, 'error');
    }
  },

  // ===== Category management =====

  categoryList(type) {
    const cats = DB.getManageCategories();
    const list = cats[type] || [];
    const addLabel = type === 'expense' ? 'เพิ่มหมวดรายจ่าย' : 'เพิ่มหมวดรายรับ';
    const ei = type === 'expense' ? 0 : 1;
    const rows = list.map(top => `
      <div class="border border-slate-100 rounded-lg overflow-hidden">
        <div class="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50">
          <span class="text-sm font-medium text-slate-700 truncate">${this.esc(top.name)}</span>
          <span class="flex items-center gap-1 shrink-0">
            <button onclick="SettingsPage.openCategoryForm(${top.id},${ei},0)"
              class="p-1 hover:bg-blue-50 rounded text-slate-400 hover:text-blue-500" title="แก้ไข">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
            <button onclick="SettingsPage.openCategoryForm(null,${ei},${top.id})"
              class="p-1 hover:bg-emerald-50 rounded text-slate-400 hover:text-emerald-700" title="เพิ่มหมวดย่อย">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i></button>
          </span>
        </div>
        ${top.children.length ? `<div class="divide-y divide-slate-50">` +
          top.children.map(c => `
          <div class="flex items-center justify-between gap-2 pl-6 pr-3 py-1.5 hover:bg-slate-50">
            <span class="text-sm text-slate-600 truncate">${this.esc(c.name)}</span>
            <button onclick="SettingsPage.openCategoryForm(${c.id},${ei},${top.id})"
              class="p-1 hover:bg-blue-50 rounded text-slate-400 hover:text-blue-500" title="แก้ไข">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
          </div>`).join('') + `</div>` : ''}
      </div>`).join('');

    return `
      <button onclick="SettingsPage.openCategoryForm(null,${ei},0,null)"
        class="mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100">
        <i data-lucide="plus" class="w-4 h-4"></i> ${addLabel}
      </button>
      <div class="space-y-1 max-h-96 overflow-y-auto">${rows}</div>`;
  },

  categoryCard() {
    if (!window.sqliteDB) return '';
    const tab = this._catTab || 'expense';
    return this.card('tag', 'หมวดหมู่', `
      <div class="flex gap-2 mb-3">
        ${['expense','income'].map(t => `
          <button onclick="SettingsPage._catTab='${t}'; navigate(window.location.hash.substring(1) || 'settings', false)"
            class="px-3 py-1 rounded-lg text-sm font-medium transition-colors ${tab === t
              ? 'bg-blue-500 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
            ${t === 'expense' ? 'รายจ่าย' : 'รายรับ'}
          </button>`).join('')}
      </div>
      ${this.categoryList(tab)}`);
  },

  openCategoryForm(id, ei, parentId) {
    const isNew = id === null;
    const cats = DB.getManageCategories();
    const typeKey = ei === 0 ? 'expense' : 'income';
    const allCats = [...cats[typeKey], ...cats[typeKey].flatMap(c => c.children)];
    const current = id ? allCats.find(c => c.id === id) : null;
    const parentCat = parentId > 0 ? cats[typeKey].find(c => c.id === parentId) : null;
    const typeLabel = ei === 0 ? 'รายจ่าย' : 'รายรับ';
    const title = isNew
      ? (parentCat ? `เพิ่มหมวดย่อยใน "${this.esc(parentCat.name)}"` : `เพิ่มหมวด${typeLabel}`)
      : 'แก้ไขชื่อหมวดหมู่';
    const body = `
      ${!isNew ? '<p class="text-xs text-amber-600">เปลี่ยนชื่อแล้ว รายการทั้งหมดในหมวดนี้จะเปลี่ยนชื่อตามด้วย</p>' : ''}
      ${this.field('ชื่อหมวดหมู่', this.input('f-cat-name', current?.name || ''))}`;
    const btn = 'flex-1 py-2.5 rounded-lg text-sm font-medium';
    const footer = `
      ${!isNew ? `<button onclick="SettingsPage.deleteCategory(${id},${ei})" class="${btn} border border-rose-200 text-rose-700 hover:bg-rose-50">ลบ</button>` : ''}
      <button onclick="SettingsPage.closeForm()" class="${btn} border border-slate-200 text-slate-600 hover:bg-slate-50">ยกเลิก</button>
      <button id="f-save" onclick="SettingsPage.saveCategory(${id},${ei},${parentId})" class="${btn} bg-blue-500 hover:bg-blue-600 text-white">บันทึก</button>`;
    this.modalShell(title, body, footer);
  },

  saveCategory(id, ei, parentId) {
    const name = this.value('f-cat-name').trim();
    if (!name) return Toast.show('กรุณาใส่ชื่อหมวดหมู่', 'error');
    return this.runSave(DB.saveCategory({ id, name, ei, parent_id: parentId }), 'บันทึกหมวดหมู่แล้ว');
  },

  async deleteCategory(id, ei) {
    const typeLabel = ei === 0 ? 'รายจ่าย' : 'รายรับ';
    if (!confirm(`ลบหมวดหมู่${typeLabel}นี้? (ลบได้เฉพาะที่ไม่มีรายการใช้งาน)`)) return;
    await this.runSave(DB.deleteCategory(id), 'ลบหมวดหมู่แล้ว');
  }
};

window.SettingsPage = SettingsPage;
