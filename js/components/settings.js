// Settings — account, import/export Fast Budget .bak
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

  async render() {
    const session = await Auth.getOnlineSession();
    const email = session?.user?.email || '-';
    const btn = 'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors';
    return `
      <div class="mb-6"><h1 class="text-2xl font-bold text-slate-800">Settings</h1></div>
      <div class="grid gap-4 max-w-2xl">
        ${this.card('user', 'บัญชีผู้ใช้', `
          <div class="flex items-center justify-between gap-3">
            <p class="text-sm text-slate-700 break-all">${email}</p>
            <button onclick="toggleAuth()" class="${btn} text-slate-600 bg-slate-100 hover:bg-slate-200">
              <i data-lucide="log-out" class="w-4 h-4"></i> ออกจากระบบ
            </button>
          </div>`)}
        ${this.card('database', 'ข้อมูลออนไลน์', this.dataSummary())}
        ${this.card('upload', 'Import ไฟล์ .bak จาก Fast Budget', `
          <p class="text-sm text-slate-500 mb-3">แทนที่ข้อมูลออนไลน์ทั้งหมดด้วยไฟล์ที่เลือก ระบบจะสำรองข้อมูลเดิมไว้ใน Supabase Storage ก่อนอัตโนมัติ</p>
          <label for="settings-import-input" class="${btn} cursor-pointer text-white bg-blue-500 hover:bg-blue-600">
            <i data-lucide="folder-open" class="w-4 h-4"></i> เลือกไฟล์ .bak
          </label>
          <input id="settings-import-input" type="file" accept=".bak,.db,.sqlite,.sqlite3" class="hidden" onchange="SettingsPage.onImport(this)">
          <p id="settings-progress" class="hidden mt-3 text-sm text-blue-600"></p>`)}
        ${this.card('download', 'Export ไฟล์ .bak สำหรับ Fast Budget', `
          <p class="text-sm text-slate-500 mb-3">สร้างไฟล์ .bak จากข้อมูลออนไลน์ล่าสุด นำไป Restore ในแอป Fast Budget ได้</p>
          <button onclick="SettingsPage.exportBak()" class="${btn} text-white bg-emerald-500 hover:bg-emerald-600">
            <i data-lucide="download" class="w-4 h-4"></i> Export .bak
          </button>`)}
      </div>`;
  },

  async onImport(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const ok = confirm(`Import "${file.name}" ขึ้นออนไลน์?\n\nข้อมูลออนไลน์เดิมจะถูกแทนที่ทั้งหมด (มีการสำรองไว้ใน Supabase Storage ก่อน)`);
    if (!ok) return;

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
      progress.classList.replace('text-blue-600', 'text-red-500');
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
  }
};

window.SettingsPage = SettingsPage;
