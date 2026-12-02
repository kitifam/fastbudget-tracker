// FbSync — import .bak to Supabase, and pull Supabase data into a local sql.js DB (cached in IndexedDB)
const FbSync = {
  PAGE: 1000,
  PARALLEL: 4,
  BUCKET: 'fb-templates',

  async uid() {
    const session = await Auth.getOnlineSession();
    if (!session) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
    return session.user.id;
  },

  check({ data, error }) {
    if (error) throw new Error(error.message);
    return data;
  },

  // ---------- IndexedDB cache ----------
  idb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('fastbudget-cache', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async cacheGet(key) {
    const db = await this.idb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('kv').objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  },

  async cacheSet(key, value) {
    const db = await this.idb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // ---------- Supabase reads ----------
  async getMeta() {
    return this.check(await window.sb.from('fb_meta').select('*').maybeSingle());
  },

  async fetchTable(table, since = null) {
    const base = () => {
      let q = window.sb.from(table).select('*', { count: 'exact', head: true });
      return since ? q.gt('updated_at', since) : q;
    };
    const { count, error } = await base();
    if (error) throw new Error(`${table}: ${error.message}`);

    const pages = [];
    for (let from = 0; from < count; from += this.PAGE) pages.push(from);

    const rows = [];
    for (let i = 0; i < pages.length; i += this.PARALLEL) {
      const batch = pages.slice(i, i + this.PARALLEL).map(from => {
        let q = window.sb.from(table).select('*').order('_id').range(from, from + this.PAGE - 1);
        if (since) q = q.gt('updated_at', since);
        return q;
      });
      for (const res of await Promise.all(batch)) rows.push(...this.check(res));
    }
    return rows;
  },

  async downloadTemplate(uid) {
    const blob = this.check(await window.sb.storage.from(this.BUCKET).download(`${uid}/template.bak`));
    return new Uint8Array(await blob.arrayBuffer());
  },

  // ---------- local DB writes ----------
  toTableData(db, table, rows) {
    const columns = FbBackup.columnsOf(db, table);
    return { columns, values: rows.map(r => columns.map(c => (r[c] === undefined ? null : r[c]))) };
  },

  applyDelta(db, table, rows) {
    const columns = FbBackup.columnsOf(db, table);
    const colList = columns.map(c => `"${c}"`).join(', ');
    const ph = columns.map(() => '?').join(', ');
    const upsert = db.prepare(`INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${ph})`);
    const del = db.prepare(`DELETE FROM "${table}" WHERE _id = ?`);
    try {
      for (const r of rows) {
        if (r.deleted_at) del.run([r._id]);
        else upsert.run(columns.map(c => (r[c] === undefined ? null : r[c])));
      }
    } finally {
      upsert.free();
      del.free();
    }
  },

  maxUpdatedAt(rowsByTable, fallback) {
    let max = fallback;
    for (const rows of Object.values(rowsByTable)) {
      for (const r of rows) if (!max || r.updated_at > max) max = r.updated_at;
    }
    return max;
  },

  async saveCache(uid, importId, since, db) {
    await this.cacheSet(`db:${uid}`, { importId, since, bytes: db.export() });
  },

  // ---------- load (full or delta) ----------
  async load(SQL, onProgress = () => {}) {
    const uid = await this.uid();
    const meta = await this.getMeta();
    if (!meta) return null;
    if (meta.status !== 'ready') throw new Error('การ import ครั้งก่อนไม่สำเร็จ กรุณา import ไฟล์ .bak ใหม่');

    onProgress('กำลังโหลด template...');
    const template = await this.downloadTemplate(uid);
    const cache = await this.cacheGet(`db:${uid}`);
    const tables = this.tablesOf(SQL, template);

    let db;
    let since;
    if (cache && cache.importId === meta.import_id) {
      onProgress('กำลังซิงก์ข้อมูลล่าสุด...');
      db = new SQL.Database(cache.bytes);
      const rowsByTable = await this.fetchAll(tables, cache.since);
      db.run('BEGIN');
      for (const [table, rows] of Object.entries(rowsByTable)) this.applyDelta(db, table, rows);
      FbBackup.recomputeBalances(db);
      db.run('COMMIT');
      since = this.maxUpdatedAt(rowsByTable, cache.since);
    } else {
      onProgress('กำลังดาวน์โหลดข้อมูลทั้งหมด...');
      db = new SQL.Database(template);
      const rowsByTable = await this.fetchAll(tables, null);
      db.run('BEGIN');
      for (const [table, rows] of Object.entries(rowsByTable)) {
        FbBackup.writeTable(db, table, this.toTableData(db, table, rows.filter(r => !r.deleted_at)));
      }
      FbBackup.recomputeBalances(db);
      db.run('COMMIT');
      since = this.maxUpdatedAt(rowsByTable, meta.imported_at);
    }

    await this.saveCache(uid, meta.import_id, since, db);
    this.state = { uid, importId: meta.import_id, since, tables };
    return { db, template, meta };
  },

  // Apply rows returned by a write RPC to the open DB and persist the cache.
  // `since` is not advanced, so the next sync still sees changes from other devices.
  async applyChanges(changes) {
    const db = window.sqliteDB;
    if (!db || !this.state) throw new Error('ยังไม่ได้โหลดข้อมูลออนไลน์');
    db.run('BEGIN');
    for (const [table, rows] of Object.entries(changes || {})) this.applyDelta(db, table, rows);
    db.run('COMMIT');
    await this.saveCache(this.state.uid, this.state.importId, this.state.since, db);
  },

  // Pull changes from other devices into the open DB.
  async sync() {
    const db = window.sqliteDB;
    if (!db || !this.state) return 0;
    const meta = await this.getMeta();
    if (!meta || meta.import_id !== this.state.importId) return -1;
    const rowsByTable = await this.fetchAll(this.state.tables, this.state.since);
    const total = Object.values(rowsByTable).reduce((n, rows) => n + rows.length, 0);
    if (!total) return 0;
    db.run('BEGIN');
    for (const [table, rows] of Object.entries(rowsByTable)) this.applyDelta(db, table, rows);
    FbBackup.recomputeBalances(db);
    db.run('COMMIT');
    this.state.since = this.maxUpdatedAt(rowsByTable, this.state.since);
    await this.saveCache(this.state.uid, this.state.importId, this.state.since, db);
    return total;
  },

  tablesOf(SQL, template) {
    const db = new SQL.Database(template);
    try { return FbBackup.dataTables(db); } finally { db.close(); }
  },

  async fetchAll(tables, since) {
    const entries = await Promise.all(tables.map(async t => [t, await this.fetchTable(t, since)]));
    return Object.fromEntries(entries);
  },

  // ---------- import ----------
  async backupCurrent(SQL, uid, onProgress, label = 'before_import') {
    const meta = await this.getMeta();
    if (!meta || meta.status !== 'ready') return null;
    onProgress('กำลังสำรองข้อมูลออนไลน์เดิม...');
    const current = await this.load(SQL);
    const bytes = FbBackup.build(SQL, current.template, FbBackup.readAll(current.db));
    current.db.close();
    const path = `${uid}/backups/${FbBackup.fileName().replace('FastBudget_Export_', `${label}_`)}`;
    this.check(await window.sb.storage.from(this.BUCKET).upload(path, new Blob([bytes]), {
      contentType: 'application/octet-stream'
    }));
    return path;
  },

  // Deletes every online row of this user. The data is saved to Storage first; if that fails nothing is deleted.
  async clearAll(SQL, onProgress = () => {}) {
    const uid = await this.uid();
    const backupPath = await this.backupCurrent(SQL, uid, onProgress, 'before_clear');
    onProgress('กำลังลบข้อมูลออนไลน์...');
    this.check(await window.sb.rpc('fb_clear_user_data'));
    this.check(await window.sb.from('fb_meta').delete().eq('user_id', uid));
    await window.sb.storage.from(this.BUCKET).remove([`${uid}/template.bak`]);
    await this.cacheSet(`db:${uid}`, null);
    return { backupPath };
  },

  async insertTable(table, data, onRows) {
    for (let i = 0; i < data.values.length; i += this.PAGE) {
      const chunk = data.values.slice(i, i + this.PAGE).map(row =>
        Object.fromEntries(data.columns.map((c, j) => [c, row[j]]))
      );
      this.check(await window.sb.from(table).insert(chunk));
      onRows(chunk.length);
    }
  },

  async importBak(SQL, fileBytes, fileName, onProgress = () => {}) {
    const uid = await this.uid();
    const backupPath = await this.backupCurrent(SQL, uid, onProgress);

    const src = new SQL.Database(fileBytes);
    try {
      const data = FbBackup.readAll(src);
      const total = Object.values(data).reduce((n, t) => n + t.values.length, 0);

      this.check(await window.sb.from('fb_meta').upsert({
        user_id: uid, import_id: null, status: 'importing', source_file: fileName
      }));
      onProgress('กำลังล้างข้อมูลออนไลน์เดิม...');
      this.check(await window.sb.rpc('fb_clear_user_data'));

      let done = 0;
      for (const [table, tableData] of Object.entries(data)) {
        await this.insertTable(table, tableData, n => {
          done += n;
          onProgress(`กำลังอัปโหลด ${done.toLocaleString()} / ${total.toLocaleString()} แถว...`);
        });
      }

      onProgress('กำลังอัปโหลด template...');
      this.check(await window.sb.storage.from(this.BUCKET).upload(`${uid}/template.bak`, new Blob([fileBytes]), {
        contentType: 'application/octet-stream', upsert: true
      }));

      const importId = crypto.randomUUID();
      const meta = this.check(await window.sb.from('fb_meta').upsert({
        user_id: uid, import_id: importId, status: 'ready', source_file: fileName
      }).select().single());

      await this.saveCache(uid, importId, meta.imported_at, src);
      return { total, backupPath };
    } finally {
      src.close();
    }
  }
};

window.FbSync = FbSync;
