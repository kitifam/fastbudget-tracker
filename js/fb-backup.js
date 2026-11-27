// FbBackup — build a Fast Budget compatible .bak from a template .bak + table data
const FbBackup = {

  dataTables(db) {
    const res = db.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'android_metadata'"
    );
    return res.length ? res[0].values.map(r => r[0]) : [];
  },

  columnsOf(db, table) {
    const res = db.exec(`PRAGMA table_info("${table}")`);
    return res.length ? res[0].values.map(r => r[1]) : [];
  },

  readAll(db) {
    const data = {};
    for (const table of this.dataTables(db)) {
      const res = db.exec(`SELECT * FROM "${table}"`);
      data[table] = res.length
        ? { columns: res[0].columns, values: res[0].values }
        : { columns: this.columnsOf(db, table), values: [] };
    }
    return data;
  },

  writeTable(db, table, src) {
    const cols = this.columnsOf(db, table).filter(c => src.columns.includes(c));
    db.run(`DELETE FROM "${table}"`);
    if (!cols.length || !src.values.length) return;

    const idx = cols.map(c => src.columns.indexOf(c));
    const colList = cols.map(c => `"${c}"`).join(', ');
    const ph = cols.map(() => '?').join(', ');
    const stmt = db.prepare(`INSERT INTO "${table}" (${colList}) VALUES (${ph})`);
    try {
      for (const row of src.values) {
        stmt.run(idx.map(i => (row[i] === undefined ? null : row[i])));
      }
    } finally {
      stmt.free();
    }
  },

  recomputeBalances(db) {
    const sum = table => `(SELECT COALESCE(SUM(CASE WHEN e.i_e = 1 THEN e.value ELSE -e.value END), 0)
                           FROM income_or_expense e WHERE e.account = ${table}.name)`;
    db.run(`UPDATE account SET value = COALESCE(initial_funds, 0) + ${sum('account')}`);
    db.run(`UPDATE credit_cards SET value = ${sum('credit_cards')}`);
  },

  build(SQL, templateBytes, data) {
    const out = new SQL.Database(templateBytes);
    try {
      out.run('BEGIN');
      for (const table of this.dataTables(out)) {
        if (data[table]) this.writeTable(out, table, data[table]);
      }
      this.recomputeBalances(out);
      out.run('COMMIT');
      return out.export();
    } finally {
      out.close();
    }
  },

  fileName(date = new Date()) {
    const p = n => String(n).padStart(2, '0');
    return `FastBudget_Export_${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}.bak`;
  },

  download(bytes, fileName) {
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = FbBackup;
else window.FbBackup = FbBackup;
