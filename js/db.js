// DB — SQLite adapter for Fast Budget data (reads local sql.js, writes via Supabase RPC)
// All methods mirror the previous Supabase interface so components need minimal changes.

const DB = {

  // =========================
  // INTERNAL HELPERS
  // =========================

  get _sql() { return window.sqliteDB || null; },

  _query(sql, params = []) {
    if (!this._sql) return [];
    try {
      const stmt = this._sql.prepare(sql);
      if (params.length) stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      stmt.free();
      return rows;
    } catch (e) {
      console.error('SQLite query error:', e.message, '\nSQL:', sql);
      return [];
    }
  },

  _queryOne(sql, params = []) {
    return this._query(sql, params)[0] || null;
  },

  // 'YYYY-MM-DD' -> ms at start of that day (local time)
  _dateToStartMs(dateStr) {
    if (!dateStr) return 0;
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  },

  // 'YYYY-MM-DD' -> ms at end of that day (local time)
  _dateToEndMs(dateStr) {
    if (!dateStr) return Date.now();
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  },

  // ms timestamp -> 'YYYY-MM-DD' (local date)
  _msToDate(ms) {
    if (!ms) return null;
    const d = new Date(ms);
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    return `${y}-${mo}-${dy}`;
  },

  // Compute outstanding balance for a credit card from the last --cutoff transaction.
  // Sums all non-transfer expense transactions recorded after the cutoff date.
  // Returns null when no --cutoff transaction exists (caller falls back to stored value).
  _getCardOutstanding(cardName) {
    const cutoffRow = this._queryOne(
      `SELECT date FROM income_or_expense
       WHERE account = ? AND LOWER(notes) LIKE '%--cutoff%'
       ORDER BY date DESC LIMIT 1`,
      [cardName]
    );
    if (!cutoffRow) return null;
    const sumRow = this._queryOne(
      `SELECT SUM(value) as total
       FROM income_or_expense
       WHERE account = ?
         AND i_e = 0
         AND category != 'Transfer between accounts'
         AND date > ?`,
      [cardName, cutoffRow.date]
    );
    return sumRow ? (sumRow.total || 0) : 0;
  },

  // Classify account type from name
  // Investment accounts: "Fund mgt", "หุ้น", names starting with R + digit (e.g. R1 SCB RMF)
  // Gold accounts: names that clearly indicate gold portfolios (Thai/English variants)
  // Credit cards live in the credit_cards table only — not in the account table
  _accountType(name) {
    const n = (name || '').trim();
    if (n.startsWith('FND ')) return 'mutual_fund';
    if (n.startsWith('ST ')) return 'stock';
    const normalized = n.toLowerCase().replace(/[\s()\-_.]/g, '');
    if (n === 'Fund mgt') return 'mutual_fund';
    if (n === 'หุ้น') return 'stock';
    if (n.includes('ทองคำ')) return 'gold';
    if (normalized.includes('gold') || normalized.includes('xau')) return 'gold';
    if (/^R\d/i.test(n)) return 'mutual_fund';
    return 'bank';
  },

  // =========================
  // ACCOUNTS
  // =========================

  async getAccounts(_userId) {
    const rows = this._query(`
      SELECT _id as id, name, value as balance, initial_funds, notes, currency, use_account, position
      FROM account
      WHERE use_account >= 1
      ORDER BY position ASC, name ASC
    `);
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      type: this._accountType(r.name),
      balance: r.balance || 0,
      currency: r.currency || 'THB',
      color: null,
      initial_funds: r.initial_funds || 0,
      notes: r.notes || '',
      use_account: r.use_account,
      investments: []
    }));
  },

  // Accounts left out of every total (Accounts > Options > ไม่นับรวมยอด); their rows still list on Transactions
  excludedAccounts() {
    if (!window.AccountPrefs) return [];
    return this._query('SELECT _id, name FROM account').filter(r => AccountPrefs.get(r._id).excludeSum).map(r => r.name);
  },

  // SQL condition that drops excluded accounts' rows: { cond, params }, cond is '' when none are excluded
  excludeSql(col = 'account') {
    const names = this.excludedAccounts();
    return { cond: names.length ? `${col} NOT IN (${names.map(() => '?').join(',')})` : '', params: names };
  },

  getInvestmentLots(accountName) {
    const rows = this._query(
      `SELECT value, date, notes, from_or_to, i_e
       FROM income_or_expense
       WHERE (
         (i_e = 2 AND (account = ? OR from_or_to = ?))
         OR (i_e != 2 AND account = ?)
       ) AND (notes LIKE '%--units%' OR notes LIKE '%--unit-%')
       ORDER BY date ASC`,
      [accountName, accountName, accountName]
    );

    // หา --units-total ล่าสุด: ล้าง lots ก่อนหน้า เริ่มนับจากยอดนั้น + --units ที่ตามมา
    let checkpointIdx = -1;
    let checkpointUnits = 0;
    let checkpointDate = null;
    rows.forEach((row, i) => {
      const m = (row.notes || '').match(/--units?-total\s+([\d.]+)/);
      if (m) { checkpointIdx = i; checkpointUnits = parseFloat(m[1]); checkpointDate = row.date; }
    });

    const result = [];
    if (checkpointIdx >= 0) {
      // synthetic lot ตัวแทน units ก่อน checkpoint (cost=0 เพราะไม่รู้ต้นทุนเก่า)
      result.push({ date: this._msToDate(checkpointDate), cost: 0, units: checkpointUnits, type: 'buy', _isCheckpoint: true });
      for (const r of rows.slice(checkpointIdx + 1)) {
        const m = (r.notes || '').match(/--units?\s+([-\d.]+)/);
        const units = m ? parseFloat(m[1]) : 0;
        if (units !== 0) result.push({ date: this._msToDate(r.date), cost: r.value || 0, units, type: units >= 0 ? 'buy' : 'sell', from_or_to: r.from_or_to || '', i_e: r.i_e });
      }
    } else {
      for (const r of rows) {
        const m = (r.notes || '').match(/--units?\s+([-\d.]+)/);
        const units = m ? parseFloat(m[1]) : 0;
        result.push({ date: this._msToDate(r.date), cost: r.value || 0, units, type: units >= 0 ? 'buy' : 'sell', from_or_to: r.from_or_to || '', i_e: r.i_e });
      }
    }
    return result;
  },

  // คำนวณ net balance จาก transactions รวม transfer (ใช้เมื่อ account.value = 0)
  // income(i_e=1) = +, expense(i_e=0) = -, transfer ออก(account=X,i_e=2) = -, transfer เข้า(from_or_to=X,i_e=2) = +
  getAccountNetBalance(accountName) {
    const row = this._queryOne(
      `SELECT SUM(
          CASE
            WHEN i_e = 1 THEN value
            WHEN i_e = 0 THEN -value
            WHEN i_e = 2 AND account = ? THEN -value
            WHEN i_e = 2 AND from_or_to = ? THEN value
            ELSE 0
          END
        ) as bal
       FROM income_or_expense
       WHERE account = ? OR (i_e = 2 AND from_or_to = ?)`,
      [accountName, accountName, accountName, accountName]
    );
    return Math.max(0, row?.bal ?? 0);
  },

  // หุ้นกู้: buy = income (notes=ชื่อหุ้นกู้)
  // ครบกำหนด/ขาย: แก้ Notes ของ transaction ซื้อให้เพิ่ม --expire ต่อท้าย
  getAccountBondHoldings(accountName) {
    const rows = this._query(
      `SELECT value, date, notes FROM income_or_expense
       WHERE account = ? AND i_e = 1
         AND notes IS NOT NULL AND notes != ''
         AND LOWER(notes) NOT LIKE '%bfixed%'
         AND LOWER(notes) NOT LIKE '%กองทุนรวม%'
       ORDER BY date ASC`,
      [accountName]
    );
    const map = {};
    for (const row of rows) {
      const raw = (row.notes || '').trim();
      const matured = /--expire/i.test(raw);
      const name = raw.replace(/\s*--expire.*/i, '').trim();
      if (!name) continue;
      if (!map[name]) map[name] = { name, totalValue: 0, firstBuyDate: this._msToDate(row.date), matured };
      map[name].totalValue += row.value || 0;
      if (matured) map[name].matured = true;
    }
    return Object.values(map).sort((a, b) => a.matured === b.matured ? 0 : a.matured ? 1 : -1);
  },

  // =========================
  // CATEGORIES
  // =========================

  async getCategories(_userId) {
    const rows = this._query(`
      SELECT _id as id, name, ei, icon_name, parent_id, position
      FROM categories_table
      ORDER BY position ASC, name ASC
    `);
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      type: r.ei === 1 ? 'income' : 'expense',
      icon: r.icon_name || 'tag',
      color: null,
      parent_id: r.parent_id || null,
      is_default: true
    }));
  },

  buildCategoryTree(categories) {
    const roots = categories.filter(c => !c.parent_id || c.parent_id === 0);
    const subs = categories.filter(c => c.parent_id && c.parent_id !== 0);
    return roots.map(root => ({
      ...root,
      children: subs
        .filter(s => s.parent_id === root.id)
        .sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name))
    }));
  },

  async getCategoriesByType(_userId, type) {
    const ei = type === 'income' ? 1 : 0;
    const rows = this._query(
      `SELECT _id as id, name, ei, icon_name, parent_id, position
       FROM categories_table WHERE ei = ? ORDER BY position ASC, name ASC`,
      [ei]
    );
    return rows.map(r => ({
      id: r.id,
      name: r.name,
      type,
      icon: r.icon_name || 'tag',
      color: '#94a3b8',
      parent_id: r.parent_id || null,
      is_default: true
    }));
  },

  _getDateRange(period, _startDate) {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    if (period === 'yearly') {
      const y = now.getFullYear();
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    }
    if (period === 'weekly') {
      const day = now.getDay();
      const mon = new Date(now); mon.setDate(now.getDate() - ((day + 6) % 7));
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return { from: this._msToDate(mon.getTime()), to: this._msToDate(sun.getTime()) };
    }
    // monthly (default)
    const y = now.getFullYear(), m = now.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    return { from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(lastDay)}` };
  },

  // =========================
  // TRANSACTIONS
  // =========================

  async getTransactions(_userId, options = {}) {
    const {
      limit = 50,
      offset = 0,
      id = null,
      accountId = null,
      excludeCategories = null,
      categoryId = null,
      type = null,
      dateFrom = null,
      dateTo = null,
      accountType = null,
      search = null,
      sortBy = 'date',
      ascending = false,
      includeExcluded = false,
      onProgress = null
    } = options;

    const conditions = ['1=1'];
    const params = [];

    if (!includeExcluded && id === null && !accountId) {
      const ex = this.excludeSql('e.account');
      if (ex.cond) { conditions.push(ex.cond); params.push(...ex.params); }
    }

    if (id !== null) {
      conditions.push('e._id = ?');
      params.push(id);
    }

    if (type === 'income') {
      conditions.push('e.i_e = 1');
    } else if (type === 'expense') {
      conditions.push('e.i_e = 0');
    } else if (type === 'transfer') {
      conditions.push(`e.category IN (${this.TRANSFER_CATEGORIES.map(() => '?').join(',')})`);
      params.push(...this.TRANSFER_CATEGORIES);
    }

    // accountId: numeric ID or array of IDs — resolved via JOIN
    if (accountId) {
      if (accountId === 'NONE') {
        conditions.push('1=0');
      } else if (Array.isArray(accountId)) {
        const ph = accountId.map(() => '?').join(',');
        conditions.push(`a._id IN (${ph})`);
        params.push(...accountId);
      } else {
        conditions.push('a._id = ?');
        params.push(accountId);
      }
    }

    // categoryId: numeric ID resolved via JOIN
    if (categoryId) {
      conditions.push('c._id = ?');
      params.push(categoryId);
    }

    if (excludeCategories && Array.isArray(excludeCategories) && excludeCategories.length > 0) {
      const normalized = excludeCategories
        .filter(Boolean)
        .map(cat => String(cat).toLowerCase());
      if (normalized.length > 0) {
        const ph = normalized.map(() => '?').join(',');
        conditions.push(`(e.category IS NULL OR LOWER(e.category) NOT IN (${ph}))`);
        params.push(...normalized);
      }
    }

    // accountType filter: match accounts by type heuristic
    if (accountType) {
      if (accountType === 'investment') {
        const allAccounts = await this.getAccounts(null);
        const matchedIds = allAccounts
          .filter(a => ['mutual_fund', 'stock', 'gold', 'investment'].includes(a.type))
          .map(a => a.id);
        if (matchedIds.length) {
          const ph = matchedIds.map(() => '?').join(',');
          conditions.push(`a._id IN (${ph})`);
          params.push(...matchedIds);
        } else {
          conditions.push('1=0');
        }
      } else if (accountType === 'credit_card') {
        const creditCards = await this.getCreditCards(null);
        const cardNames = creditCards.map(c => c.bank_name).filter(Boolean);
        if (cardNames.length) {
          const ph = cardNames.map(() => '?').join(',');
          conditions.push(`e.account IN (${ph})`);
          params.push(...cardNames);
        } else {
          conditions.push('1=0');
        }
      } else {
        const allAccounts = await this.getAccounts(null);
        const matchedIds = allAccounts
          .filter(a => a.type === accountType)
          .map(a => a.id);
        if (matchedIds.length) {
          const ph = matchedIds.map(() => '?').join(',');
          conditions.push(`a._id IN (${ph})`);
          params.push(...matchedIds);
        } else {
          conditions.push('1=0');
        }
      }
    }

    if (dateFrom) {
      conditions.push('e.date >= ?');
      params.push(this._dateToStartMs(dateFrom));
    }

    if (dateTo) {
      conditions.push('e.date <= ?');
      params.push(this._dateToEndMs(dateTo));
    }

    if (search) {
      conditions.push('(e.notes LIKE ? OR e.from_or_to LIKE ? OR e.account LIKE ? OR e.category LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const where = conditions.join(' AND ');

    let orderClause;
    if (sortBy === 'amount') {
      orderClause = `e.value ${ascending ? 'ASC' : 'DESC'}, e.date DESC`;
    } else if (sortBy === 'account_name') {
      orderClause = `e.account ${ascending ? 'ASC' : 'DESC'}, e.date DESC`;
    } else if (sortBy === 'category_name') {
      orderClause = `e.category ${ascending ? 'ASC' : 'DESC'}, e.date DESC`;
    } else {
      orderClause = `e.date ${ascending ? 'ASC' : 'DESC'}`;
    }

    // categories_table can have duplicate names (parent + child with same name).
    // Using MIN(_id) subquery ensures each transaction matches exactly one category row,
    // preventing row multiplication in the JOIN.
    const categoryJoin = `LEFT JOIN categories_table c ON c._id = (SELECT MIN(_id) FROM categories_table WHERE name = e.category)`;
    const accountJoin  = `LEFT JOIN account a ON a.name = e.account`;

    const countRow = this._queryOne(
      `SELECT COUNT(*) as cnt FROM income_or_expense e
       ${categoryJoin} ${accountJoin}
       WHERE ${where}`,
      params
    );
    const totalCount = countRow ? (countRow.cnt || 0) : 0;

    const actualLimit = Math.min(limit, 50000);
    const dataRows = this._query(
      `SELECT e._id as id, e.i_e, e.value, e.category, e.account, e.date, e.from_or_to, e.notes,
              e.is_refund, e.exchange_rate, e.checked, e.used,
              c._id as cat_id, c.icon_name as cat_icon, c.ei as cat_ei, c.parent_id as cat_parent_id,
              a._id as acc_id, a.currency as acc_currency, a.use_account as acc_use
       FROM income_or_expense e
       ${categoryJoin} ${accountJoin}
       WHERE ${where}
       ORDER BY ${orderClause}
       LIMIT ? OFFSET ?`,
      [...params, actualLimit, offset]
    );

    if (onProgress) onProgress(dataRows.length, totalCount);

    const data = dataRows.map(r => {
      const tx = {
        id: r.id,
        type: r.i_e === 0 ? 'expense' : r.i_e === 1 ? 'income' : 'transfer',
        amount: r.value || 0,
        account_id: r.acc_id,
        category_id: r.cat_id,
        date: this._msToDate(r.date),
        date_ms: r.date,
        note: r.notes || '',
        from_or_to: r.from_or_to || '',
        is_refund: !!r.is_refund,
        is_checked: !!r.checked,
        used: r.used,
        exchange_rate: r.exchange_rate || 1,
        accounts: {
          id: r.acc_id,
          name: r.account,
          type: this._accountType(r.account),
          currency: r.acc_currency || 'THB',
          color: null
        },
        categories: {
          id: r.cat_id,
          name: r.category,
          icon: r.cat_icon || 'tag',
          color: null,
          parent_id: r.cat_parent_id || null,
          type: r.cat_ei === 1 ? 'income' : 'expense'
        }
      };

      if (window.TransactionRules) {
        tx.is_transfer_related = window.TransactionRules.isTransferLike(tx);
        tx.is_modified_balance = window.TransactionRules.isModifiedBalance(tx);
        tx.is_hidden_from_summary = window.TransactionRules.isHiddenFromSummary(tx);
      } else {
        tx.is_transfer_related = false;
        tx.is_modified_balance = false;
        tx.is_hidden_from_summary = false;
      }

      return tx;
    });

    return { data, count: totalCount };
  },

  // Transactions after a given date — used for running-balance calculation
  getRawTransactionsSince(dateStr) {
    const ms = this._dateToEndMs(dateStr);
    return this._query(
      `SELECT value as amount, i_e FROM income_or_expense WHERE date > ?`,
      [ms]
    ).map(r => ({
      amount: r.amount || 0,
      type: r.i_e === 0 ? 'expense' : r.i_e === 1 ? 'income' : 'transfer'
    }));
  },

  // =========================
  // CREDIT CARDS
  // =========================

  async getCreditCards(_userId) {
    const rows = this._query(`
      SELECT cc._id as id, cc.name, cc.associated_account, cc.amount_limit,
             cc.interest_rate, cc.starting_day, cc.payment_day, cc.value,
             cc.use_account, cc.card_type,
             a._id as acc_id, a.currency as acc_currency
      FROM credit_cards cc
      LEFT JOIN account a ON a.name = cc.associated_account
      WHERE cc.use_account >= 1
      ORDER BY cc.position ASC, cc.name ASC
    `);

    return rows.map(r => {
      const cutoffOutstanding = this._getCardOutstanding(r.name);
      const outstanding = cutoffOutstanding !== null ? cutoffOutstanding : Math.abs(r.value || 0);
      return {
        id: r.id,
        bank_name: r.name,
        account_id: r.id,
        due_date: r.payment_day || 0,
        statement_date: r.starting_day || 0,
        credit_limit: r.amount_limit || 0,
        outstanding_balance: outstanding,
        interest_rate: r.interest_rate || 0,
        last_four: null,
        associated_account: r.associated_account,
        use_account: r.use_account,
        accounts: {
          id: r.acc_id,
          name: r.associated_account,
          balance: -outstanding,
          color: null,
          currency: r.acc_currency || 'THB'
        }
      };
    });
  },

  // =========================
  // ANALYTICS
  // =========================

  async getSpendingByCategory(_userId, dateFrom, dateTo) {
    const ex = this.excludeSql('e.account');
    const params = [this._dateToStartMs(dateFrom), this._dateToEndMs(dateTo), ...ex.params];
    const rows = this._query(`
      SELECT e.category, SUM(e.value) as total, COUNT(*) as txCount,
             c._id as cat_id, c.icon_name as cat_icon, c.parent_id as cat_parent_id
      FROM income_or_expense e
      LEFT JOIN categories_table c ON c._id = (SELECT MIN(_id) FROM categories_table WHERE name = e.category)
      WHERE e.i_e = 0 AND e.date >= ? AND e.date <= ?${ex.cond ? ' AND ' + ex.cond : ''}
      GROUP BY e.category
      ORDER BY total DESC
    `, params);

    return rows.map(r => ({
      category_id: r.cat_id,
      categories: {
        id: r.cat_id,
        name: r.category,
        icon: r.cat_icon || 'tag',
        color: null,
        parent_id: r.cat_parent_id || null
      },
      total: r.total || 0,
      txCount: r.txCount || 0
    }));
  },

  async getHistoricalSpendingByCategory(userId, dateFrom, dateTo) {
    return this.getSpendingByCategory(userId, dateFrom, dateTo);
  },

  async getTransactionYearRange(_userId) {
    const row = this._queryOne(
      `SELECT MIN(date) as min_ms, MAX(date) as max_ms FROM income_or_expense WHERE date > 0`
    );
    if (!row || !row.min_ms) {
      const y = new Date().getFullYear();
      return { min_year: y, max_year: y };
    }
    return {
      min_year: new Date(row.min_ms).getFullYear(),
      max_year: new Date(row.max_ms).getFullYear()
    };
  },

  async getAnnualSpendingByCategory(_userId, yearFrom, yearTo) {
    const fromMs = new Date(yearFrom, 0, 1).getTime();
    const toMs = new Date(yearTo, 11, 31, 23, 59, 59, 999).getTime();
    const ex = this.excludeSql('e.account');

    const rows = this._query(`
      SELECT e.category, SUM(e.value) as total, COUNT(*) as tx_count,
             c._id as cat_id, c.icon_name as cat_icon, c.parent_id as cat_parent_id,
             e.date as tx_date
      FROM income_or_expense e
      LEFT JOIN categories_table c ON c._id = (SELECT MIN(_id) FROM categories_table WHERE name = e.category)
      WHERE e.i_e = 0 AND e.date >= ? AND e.date <= ?${ex.cond ? ' AND ' + ex.cond : ''}
      GROUP BY e.category
      ORDER BY total DESC
    `, [fromMs, toMs, ...ex.params]);

    return rows.map(r => ({
      year: yearFrom,
      category_id: r.cat_id,
      categories: {
        id: r.cat_id,
        name: r.category,
        icon: r.cat_icon || 'tag',
        color: null,
        parent_id: r.cat_parent_id || null
      },
      total: r.total || 0,
      txCount: r.tx_count || 0
    }));
  },

  // =========================
  // DEBUG (ลบทิ้งหลังใช้งาน)
  // =========================

  debugAccount(accountName) {
    const acct = this._queryOne(`SELECT _id, name, value, initial_funds FROM account WHERE name = ?`, [accountName]);
    const tx = this._queryOne(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN i_e = 1 THEN value ELSE 0 END) as income,
        SUM(CASE WHEN i_e = 0 THEN value ELSE 0 END) as expense,
        SUM(CASE WHEN i_e = 2 AND account = ? THEN value ELSE 0 END) as transfer_out,
        SUM(CASE WHEN i_e = 2 AND from_or_to = ? THEN value ELSE 0 END) as transfer_in
      FROM income_or_expense
      WHERE account = ? OR (i_e = 2 AND from_or_to = ?)
    `, [accountName, accountName, accountName, accountName]);
    console.table({ ...acct });
    console.table({ ...tx });
    console.log('net (i_e 0+1 only):', (tx.income || 0) - (tx.expense || 0));
    console.log('net (incl transfer):', (tx.income || 0) - (tx.expense || 0) - (tx.transfer_out || 0) + (tx.transfer_in || 0));
    return { acct, tx };
  },

  // =========================
  // STUB METHODS (removed features)
  // =========================

  async getProfile(_userId) { return null; },

  async getSchedules(_userId) {
    const rows = this._query(`
      SELECT s._id as id, s.i_e, s.value, s.category, s.account, s.from_or_to, s.notes,
             s.period, s.repeat_every, s.number_of_repeat, s.next_date,
             (SELECT icon_name FROM categories_table WHERE name = s.category AND ei = s.i_e ORDER BY _id LIMIT 1) as cat_icon
      FROM scheduled_transaction s
      ORDER BY s.next_date ASC, s._id ASC
    `);
    return rows.map(r => ({
      id: r.id,
      type: r.i_e === 2 ? 'transfer' : r.i_e === 1 ? 'income' : 'expense',
      amount: r.value || 0,
      category: r.category || '',
      icon: r.cat_icon || null,
      account: r.account || '',
      from_or_to: r.from_or_to || '',
      note: r.notes || '',
      period: r.period ?? 2,
      repeat_every: r.repeat_every || 1,
      number_of_repeat: r.number_of_repeat || 0,
      next_ms: r.next_date,
      next_run_date: r.next_date ? this._msToDate(r.next_date) : ''
    }));
  },

  async getBudgets(_userId) {
    const rows = this._query(`
      SELECT b._id as id, b.category, b.value, b.repeat, b.date_from, b.name as bname,
             c._id as cat_id, c.icon_name as cat_icon
      FROM budget b
      LEFT JOIN categories_table c ON c._id = (
        SELECT MIN(_id) FROM categories_table
        WHERE name = TRIM(CASE WHEN INSTR(b.category, ',') > 0
          THEN SUBSTR(b.category, 1, INSTR(b.category, ',') - 1)
          ELSE b.category END)
      )
      ORDER BY b.position ASC, b._id ASC
    `);
    const periodMap = { 0: 'monthly', 1: 'yearly', 2: 'weekly' };
    const pad = n => String(n).padStart(2, '0');
    const now = new Date();
    const defaultStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
    return rows.map(r => ({
      id: r.id,
      category_id: r.cat_id || null,
      amount: r.value || 0,
      period: periodMap[r.repeat] || 'monthly',
      start_date: r.date_from ? this._msToDate(r.date_from) : defaultStart,
      alert_threshold: 80,
      categories: {
        name: r.category || r.bname || '',
        icon: r.cat_icon || 'target',
        color: '#94a3b8'
      }
    }));
  },
  // =========================
  // WRITES (Supabase RPC -> local DB)
  // =========================

  TRANSFER_CATEGORIES: ['Transfer between accounts', 'CCARD_Manual_Bill', 'CCARD_Monthly_Bill'],

  isTransferCategory(name) {
    return this.TRANSFER_CATEGORIES.includes(name);
  },

  isCardName(name) {
    return !!this._queryOne('SELECT 1 AS x FROM credit_cards WHERE name = ?', [name]);
  },

  // 'YYYY-MM-DD' -> ms. Keeps the time of day from keepMs (edit) or now (new), like Fast Budget.
  toEntryMs(dateStr, keepMs = null) {
    if (keepMs && this._msToDate(keepMs) === dateStr) return keepMs;
    const t = new Date(keepMs || Date.now());
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds()).getTime();
  },

  async _rpc(fn, args) {
    if (!window.sb) return { data: null, error: { message: 'ยังไม่ได้เชื่อมต่อ Supabase' } };
    const { data, error } = await window.sb.rpc(fn, args);
    if (error) return { data: null, error };
    await FbSync.applyChanges(data);
    return { data, error: null };
  },

  // entry = { id?, type: 'income'|'expense', amount, category, account, from_or_to, note, date, date_ms?, checked }
  async saveEntry(entry) {
    return this._rpc('fb_save_tx', { p: {
      id: entry.id || null,
      i_e: entry.type === 'income' ? 1 : 0,
      value: entry.amount,
      category: entry.category,
      account: entry.account,
      from_or_to: entry.from_or_to || '',
      notes: entry.note || '',
      date: this.toEntryMs(entry.date, entry.date_ms),
      checked: entry.checked ? 1 : 0
    } });
  },

  // transfer = { id?, from, to, amount, note, date, date_ms?, checked, category? }
  async saveTransfer(transfer) {
    const category = transfer.category && this.isTransferCategory(transfer.category)
      ? transfer.category
      : (this.isCardName(transfer.to) ? 'CCARD_Manual_Bill' : 'Transfer between accounts');
    return this._rpc('fb_save_transfer', { p: {
      id: transfer.id || null,
      from: transfer.from,
      to: transfer.to,
      value: transfer.amount,
      category,
      notes: transfer.note || '',
      date: this.toEntryMs(transfer.date, transfer.date_ms),
      checked: transfer.checked ? 1 : 0
    } });
  },

  async deleteEntry(id) {
    return this._rpc('fb_delete_tx', { p_id: Number(id) });
  },

  async bulkUpdateTransactions(updates) {
    return this._rpc('fb_set_checked', { p: updates.map(u => ({ id: Number(u.id), checked: u.is_checked ? 1 : 0 })) });
  },
  // Accounts / cards for management (all statuses: 1 visible, 2 hidden, 0/-1 closed)
  getManageAccounts() {
    return this._query(`SELECT _id AS id, name, value, initial_funds, notes, use_account, position
                        FROM account ORDER BY position ASC, name ASC`);
  },

  getManageCards() {
    return this._query(`SELECT _id AS id, name, associated_account, amount_limit, interest_rate, starting_day,
                               payment_day, notes, use_account, value
                        FROM credit_cards ORDER BY position ASC, name ASC`);
  },

  // RPCs that may touch many rows (rename cascade): pull the delta instead of returning rows
  async _rpcSync(fn, args) {
    if (!window.sb) return { data: null, error: { message: 'ยังไม่ได้เชื่อมต่อ Supabase' } };
    const { data, error } = await window.sb.rpc(fn, args);
    if (error) return { data: null, error };
    await FbSync.sync();
    return { data, error: null };
  },

  async saveAccount(account) {
    return this._rpcSync('fb_save_account', { p: account });
  },

  async saveCard(card) {
    return this._rpcSync('fb_save_card', { p: card });
  },

  async deleteAccountRow(table, id) {
    return this._rpcSync('fb_delete_account', { p_table: table, p_id: Number(id) });
  },

  // Categories for management: { expense: [{id, name, ei, children:[...]}], income: [...] }
  getManageCategories() {
    const rows = this._query(
      `SELECT _id AS id, name, ei, parent_id FROM categories_table ORDER BY position ASC, name ASC`
    );
    const buildTree = (ei) => {
      const tops = rows.filter(r => r.ei === ei && (r.parent_id === 0 || r.parent_id === null));
      return tops.map(top => ({
        ...top,
        children: rows.filter(r => r.ei === ei && r.parent_id === top.id)
      }));
    };
    return { expense: buildTree(0), income: buildTree(1) };
  },

  async saveCategory(cat) {
    return this._rpcSync('fb_save_category', { p: cat });
  },

  async deleteCategory(id) {
    return this._rpcSync('fb_delete_category', { p_id: Number(id) });
  },

  async getRecurrent(_userId) {
    const rows = this._query(`
      SELECT r._id as id, r.i_e, r.name, r.value, r.category, r.account, r.from_or_to, r.notes,
             c._id as cat_id, c.icon_name as cat_icon,
             a._id as acc_id
      FROM recurrent_income_or_expense r
      LEFT JOIN categories_table c ON c._id = (SELECT MIN(_id) FROM categories_table WHERE name = r.category)
      LEFT JOIN account a ON a.name = r.account
      ORDER BY r.position ASC, r._id ASC
    `);
    return rows.map(r => ({
      id: r.id,
      type: r.i_e === 1 ? 'income' : 'expense',
      name: r.name || '',
      amount: r.value || 0,
      category: r.category || '',
      category_id: r.cat_id,
      account: r.account || '',
      account_id: r.acc_id,
      from_or_to: r.from_or_to || '',
      note: r.notes || '',
      categories: { name: r.category || '', icon: r.cat_icon || 'tag', color: '#94a3b8' },
      accounts: { name: r.account || '' }
    }));
  },

  // Posts every due scheduled occurrence on the server; returns how many were posted
  async processSchedules() {
    const { data, error } = await this._rpc('fb_run_schedules', {});
    if (error) { console.error('Schedules error:', error); return 0; }
    return (data.income_or_expense || []).filter(r => r.i_e === 0 || !this.isTransferCategory(r.category)).length;
  },
  async createSchedule(data) { return this._rpc('fb_save_schedule', { p: data }); },
  async updateSchedule(id, data) { return this._rpc('fb_save_schedule', { p: { ...data, id: Number(id) } }); },
  async deleteSchedule(id) { return this._rpc('fb_delete_schedule', { p_id: Number(id) }); },

  // Bill reminders live in their own Supabase table (not in the .bak), so they go straight through the client
  async getBills() {
    if (!window.sb) return { rows: [], error: null };
    const { data, error } = await window.sb.from('bill_reminder').select('*').order('next_date');
    return { rows: data || [], error };
  },
  async saveBill(bill) {
    if (!window.sb) return { error: { message: 'ยังไม่ได้เชื่อมต่อ Supabase' } };
    const { id, ...fields } = bill;
    const table = window.sb.from('bill_reminder');
    return id ? table.update(fields).eq('id', id) : table.insert(fields);
  },
  async addBills(rows) {
    if (!window.sb) return { error: { message: 'ยังไม่ได้เชื่อมต่อ Supabase' } };
    return window.sb.from('bill_reminder').insert(rows);
  },
  async deleteBill(id) {
    if (!window.sb) return { error: { message: 'ยังไม่ได้เชื่อมต่อ Supabase' } };
    return window.sb.from('bill_reminder').delete().eq('id', id);
  },
  // Card due dates the user chose to skip; own Supabase table (not in the .bak). Set of "card|YYYY-MM-DD"
  async getCardSkips() {
    if (!window.sb) return new Set();
    const { data } = await window.sb.from('card_reminder_skip').select('card,due');
    return new Set((data || []).map(r => `${r.card}|${r.due}`));
  },
  async skipCardDue(card, due) {
    if (!window.sb) return { error: { message: 'ยังไม่ได้เชื่อมต่อ Supabase' } };
    return window.sb.from('card_reminder_skip').upsert({ card, due });
  },
  // Net of a card's own income and expenses between two days (card payments left out); an expense-only statement is negative
  getCardPeriodNet(cardName, fromDate, toDate) {
    const ph = this.TRANSFER_CATEGORIES.map(() => '?').join(',');
    const row = this._queryOne(
      `SELECT COALESCE(SUM(CASE WHEN i_e = 1 THEN value ELSE -value END), 0) AS net FROM income_or_expense
       WHERE account = ? AND i_e IN (0, 1) AND COALESCE(used, 1) != 0 AND category NOT IN (${ph}) AND date >= ? AND date <= ?`,
      [cardName, ...this.TRANSFER_CATEGORIES, this._dateToStartMs(fromDate), this._dateToEndMs(toDate)]);
    return row ? row.net : 0;
  },
  // dates (YYYY-MM-DD) of transfers made to a credit card since the given day
  getCardPaymentDates(cardName, sinceDate) {
    // A payment is stored as a pair of rows (see fb_save_transfer); the card's side is the income row (i_e = 1).
    // The app's automatic "Monthly credit card bill" (CCARD_Monthly_Bill) is posted on the payment day whether or not the card was paid, so it does not count.
    return this._query(`SELECT date FROM income_or_expense WHERE account = ? AND i_e = 1 AND category IN ('CCARD_Manual_Bill', 'Transfer between accounts') AND date >= ?`,
      [cardName, this._dateToStartMs(sinceDate)])
      .map(r => this._msToDate(r.date));
  },

  async createBudget(data) { return this._rpc('fb_save_budget', { p: data }); },
  async updateBudget(id, data) { return this._rpc('fb_save_budget', { p: { ...data, id: Number(id) } }); },
  async deleteBudget(id) { return this._rpc('fb_delete_budget', { p_id: Number(id) }); },
  async saveBudgetFull(p) { return this._rpc('fb_save_budget', { p }); },
  async reorderBudgets(ids) { return this._rpc('fb_reorder_budget', { p_ids: ids }); },

  async saveRecurrent(rec) { return this._rpc('fb_save_recurrent', { p: rec }); },
  async deleteRecurrent(id) { return this._rpc('fb_delete_recurrent', { p_id: Number(id) }); },
  async reorderRecurrent(ids) { return this._rpc('fb_reorder_recurrent', { p_ids: ids }); }
};
