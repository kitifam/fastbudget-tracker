// Made-up data for dev mode and the user manual. Loaded only when dev mode starts.
// Every name and amount here is invented; nothing is read from a real database.
(function (window) {
  const SCHEMA = [
    'CREATE TABLE account (_id integer primary key autoincrement, name text not null, value real, initial_funds real, creation_date integer, notes text, use_account integer, position integer, currency text not null, exchange_rate real, onlineId text, syncState integer, automatic_exrate_update int DEFAULT 0, creation_time_ms int DEFAULT 0, last_edit_time_ms int DEFAULT 0, bank_sync_id text, bank_sync_connection_id text)',
    'CREATE TABLE credit_cards (_id integer primary key autoincrement, name text not null, associated_account text not null, amount_limit real, interest_rate real, starting_day integer, payment_day integer, last_payment_date integer, position integer, currency text, exchange_rate real, notes text, creation_date integer, onlineId text, syncState integer, use_account int DEFAULT 1, creation_time_ms int DEFAULT 0, last_edit_time_ms int DEFAULT 0, value real DEFAULT 0, limit_and_scheduled_tr integer DEFAULT 0, card_type int DEFAULT 0)',
    'CREATE TABLE income_or_expense (_id integer primary key autoincrement, i_e integer, value real, category text, account text not null, date integer, from_or_to text, notes text, photo text, exchange_rate real, used integer, onlineId text, syncState integer, added_from text, creation_time_ms int DEFAULT 0, last_edit_time_ms int DEFAULT 0, bank_sync_id text, bs_category text, bs_state int DEFAULT 0, value_date int DEFAULT 0, checked int DEFAULT 0, is_refund int DEFAULT 0, multi_category text)',
    "CREATE TABLE budget (_id integer primary key autoincrement, category text not null, value real, time int, position int, name text not null, icon_name text, icon_id int, date_from real, date_to real, duration_in_days int, repeat int, stop_days int, onlineId text, syncState integer, creation_time_ms int DEFAULT 0, last_edit_time_ms int DEFAULT 0, account text DEFAULT '', old_periods text DEFAULT '')",
    'CREATE TABLE recurrent_income_or_expense (_id integer primary key autoincrement, i_e integer, name text, value real not null, category text, account text, from_or_to text, notes text, position integer, onlineId text, syncState integer, creation_time_ms int DEFAULT 0, last_edit_time_ms int DEFAULT 0, multi_category text)',
    'CREATE TABLE scheduled_transaction (_id integer primary key autoincrement, i_e integer, repeat_every integer, period integer, number_of_repeat integer, next_date integer, value real, category text not null, account text not null, from_or_to text, notes text, photo text, reminder integer, onlineId text, syncState integer, creation_time_ms int DEFAULT 0, last_edit_time_ms int DEFAULT 0, linked_obj_id int DEFAULT 0, is_refund int DEFAULT 0, multi_category text, creation_policy int DEFAULT 0, is_subs int DEFAULT 0, recurring_day int DEFAULT 0)',
    'CREATE TABLE categories_table (_id integer PRIMARY KEY AUTOINCREMENT, name text NOT NULL, ei integer, icon_name text NOT NULL, icon_in_apk integer, parent_id integer, position integer, creation_time_ms integer, last_edit_time_ms integer, onlineId text UNIQUE, syncState integer)'
  ];

  // [name, value shown today, use_account: 1 visible, 2 hidden, 0 closed]
  const ACCOUNTS = [
    ['Wallet', 2815.4, 1], ['Bank account', 343774.8, 1], ['Savings', 120000, 1], ['Deposit 24M', 100000, 1], ['Overdraft', -1850, 1],
    ['R1 Retirement fund', null, 1], ['FND Equity fund', null, 1], ['ST DEMO', null, 1], ['Gold saving', null, 1], ['Fund mgt', null, 1],
    ['Travel fund', 15000, 2], ['Old account', 0, 0]
  ];
  // [name, limit, statement day, payment day, use_account]
  const CARDS = [['Credit card', 20000, 1, 20, 1], ['Shopping card', 50000, 16, 5, 1], ['Fuel card', 30000, 25, 15, 1], ['Old card', 10000, 1, 10, 0]];

  // [name, icon, subcategories]
  const EXPENSES = [
    ['Eating out', 'ic_plate_fork_knife', []], ['Food/Drinks', 'ic_shopping_cart', ['Groceries', 'Bar']],
    ['Transportation', 'ic_footprint', ['Bus', 'Fuel', 'Express way']], ['Home', 'ic_home', ['Rent', 'Energy bill', 'Water bill']],
    ['Shopping', 'ic_shopping_cart', ['Clothing', 'Shoes', 'Technology']], ['Entertainment', 'ic_party_hat', []],
    ['Health', 'ic_health', []], ['Insurance', 'ic_umbrella', []], ['Gifts', 'ic_gift', []], ['Books/Magazines', 'ic_book', []],
    ['Car', 'ic_car', []], ['Taxes', 'ic_bank', []], ['Education', 'ic_school', []], ['Pets', 'ic_pet', []],
    ['Travel', 'ic_plane', []], ['Other (Expenses)', 'ic_base_expenses', []], ['Investment', 'ic_piggy_bank', []], ['Investment-', 'ic_piggy_bank', []], ['Modified Bal-', 'ic_base_expenses', []]
  ];
  const INCOMES = [
    ['Salary', 'ic_workbag', []], ['Odd jobs', 'ic_workbag', []], ['Cashback', 'ic_base_incomes', []], ['Interest', 'ic_piggy_bank', []],
    ['Other (Income)', 'ic_base_incomes', []], ['Investment+', 'ic_piggy_bank', []], ['Modified Bal+', 'ic_base_incomes', []]
  ];

  // [category, account, min, max, chance per day, payee]
  const DAILY = [
    ['Eating out', 'Wallet', 40, 320, 0.55, 'Noodle shop'], ['Eating out', 'Credit card', 150, 500, 0.15, 'Restaurant'],
    ['Bar', 'Wallet', 40, 100, 0.35, 'Coffee corner'], ['Bus', 'Wallet', 40, 60, 0.4, ''],
    ['Groceries', 'Credit card', 320, 1300, 0.16, 'Market'], ['Fuel', 'Fuel card', 600, 900, 0.1, 'Gas station'],
    ['Express way', 'Wallet', 50, 130, 0.1, ''], ['Entertainment', 'Wallet', 160, 500, 0.12, 'Cinema'],
    ['Clothing', 'Shopping card', 300, 1900, 0.06, 'Mall'], ['Shoes', 'Bank account', 900, 1500, 0.015, 'Mall'],
    ['Technology', 'Shopping card', 600, 2400, 0.025, 'Online store'], ['Health', 'Credit card', 200, 900, 0.04, 'Pharmacy'],
    ['Gifts', 'Wallet', 150, 500, 0.04, ''], ['Books/Magazines', 'Wallet', 60, 250, 0.04, ''],
    ['Car', 'Wallet', 100, 400, 0.03, ''], ['Pets', 'Wallet', 80, 350, 0.04, 'Pet shop'],
    ['Other (Expenses)', 'Wallet', 40, 340, 0.08, ''], ['Education', 'Bank account', 800, 2500, 0.01, '']
  ];

  const pad = n => String(n).padStart(2, '0');
  const dayStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // Seeded by the date, so a past day keeps the same rows however often the data is rebuilt
  const randomFor = text => {
    let a = [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };


  // Everything that differs between the demo roles. `monthly` and `extras` get the helpers of the day being built.
  // Templates: [i_e, name, value, category, account]; budgets: [category, limit, repeat 0 monthly 2 weekly, name, icon, account];
  // scheduled: [i_e, value, category, account, from_or_to, days ahead, period 0 day 1 week 2 month 3 year, every, times (0 = forever), note];
  // bills: [name, direction, amount, account, category, days ahead, period]
  const FAMILY = {
    accounts: ACCOUNTS, cards: CARDS, expenses: EXPENSES, incomes: INCOMES, daily: DAILY,
    monthly({ day, d, tx, spend, transfer, between, ms }) {
      if (day === 1) {
        spend('Rent', 'Bank account', 6500, { from_or_to: 'Landlord' });
        transfer('Bank account', 'Wallet', 7000, ms, 'Transfer between accounts', 'Cash for the month');
      }
      if (day === 7) spend('Entertainment', 'Credit card', 240, { notes: 'Music subscription' });
      if (day === 12) spend('Water bill', 'Bank account', between(150, 300));
      if (day === 17) spend('Entertainment', 'Credit card', 280, { notes: 'Video subscription' });
      if (day === 23) spend('Energy bill', 'Bank account', between(900, 1600));
      if (day === 24) tx(1, between(500, 1500), 'Odd jobs', 'Bank account', ms, { from_or_to: 'Neighbour' });
      if (day === 26) tx(1, between(40, 200), 'Cashback', 'Credit card', ms);
      if (day === 28) {
        tx(1, 30000, 'Salary', 'Bank account', ms, { from_or_to: 'Company', checked: 1 });
        transfer('Bank account', 'Savings', 3000, ms);
      }
      if (day === 15 && d.getMonth() % 6 === 2) spend('Insurance', 'Bank account', 4900, { from_or_to: 'Insurer' });
      if (day === 20 && d.getMonth() === 2) spend('Taxes', 'Bank account', 4940);
      if (day === 18 && d.getMonth() % 5 === 0) tx(1, between(150, 600), 'Interest', 'Savings', ms);
    },
    // Cases that should be visible in the current period
    extras({ tx, at }) {
      tx(1, 350, 'Other (Income)', 'Credit card', at(0), { notes: 'Refund', is_refund: 1, from_or_to: 'Online store' });
      tx(0, 125, 'Modified Bal-', 'Wallet', at(-1), { notes: 'Balance correction' });
      tx(1, 60, 'Modified Bal+', 'Wallet', at(-2), { notes: 'Balance correction' });
      tx(0, 2000, 'Investment', 'Bank account', at(-3));
      tx(0, 5000, 'Shopping', 'Credit card', at(0), { from_or_to: 'Furniture store', notes: 'Sofa' });
      tx(0, 900, 'Shopping', 'Old account', at(-40), { notes: 'Closed account, not counted' });
      tx(0, 450, 'Shopping', 'Old card', at(-200));
      tx(1, 1850, 'Other (Income)', 'Travel fund', at(-90));

      // Investments: units go in the notes, bonds are income rows named by the bond
      [['R1 Retirement fund', 100.5, 2000], ['FND Equity fund', 250, 3000], ['ST DEMO', 100, 3500], ['Gold saving', 0.5, 21000]]
        .forEach(([account, units, cost]) => [-300, -180, -60].forEach(off => tx(1, cost, 'Investment+', account, at(off), { notes: `--units ${units}` })));
      tx(0, 700, 'Investment-', 'FND Equity fund', at(-20), { notes: '--units -50' });
      tx(1, 10000, 'Investment+', 'Fund mgt', at(-400), { notes: 'Demo bond A --expire' });
      tx(1, 20000, 'Investment+', 'Fund mgt', at(-100), { notes: 'Demo bond B' });
    },
    budgets: [
      ['Entertainment', 600, 2, 'Entertainment', 'ic_party_hat', ''],
      ['Eating out', 2000, 0, 'Eating out', 'ic_plate_fork_knife', ''],
      ['Bus,Fuel,Express way', 2400, 0, 'Travel to work', 'ic_fuel', ''],
      ['Shopping,Clothing,Shoes,Technology', 3000, 0, 'Shopping', 'ic_shopping_cart', ''],
      ['_all_categories_', 30000, 0, 'All spending', 'ic_base_expenses', ''],
      ['Groceries', 4000, 0, 'Groceries on card', 'ic_shopping_cart', 'Credit card'],
      ['Travel', 5000, 0, 'Holiday', 'ic_plane', '']
    ],
    scheduled: [
      [0, 240, 'Entertainment', 'Credit card', '', 3, 2, 1, 0, 'Music subscription'],
      [0, 600, 'Technology', 'Bank account', '', 7, 2, 1, 5, 'Phone instalment'],
      [0, 280, 'Entertainment', 'Bank account', '', 13, 2, 1, 0, 'Video subscription'],
      [0, 1000, 'Energy bill', 'Bank account', '', 21, 2, 1, 0, ''],
      [0, 740, 'Transportation', 'Wallet', '', 32, 1, 2, 0, ''],
      [0, 1200, 'Home', 'Bank account', '', 100, 3, 1, 0, 'Yearly fee'],
      [1, 30000, 'Salary', 'Bank account', 'Company', 24, 2, 1, 0, ''],
      [2, 3000, 'Transfer between accounts', 'Bank account', 'Savings', 24, 2, 1, 0, ''],
      [0, 500, 'Gifts', 'Wallet', '', -2, 0, 1, 1, 'One time, overdue']
    ],
    templates: [
      [0, 'ซื้อของเข้าบ้าน', 800, 'Groceries', 'Wallet'], [0, 'อาหารนอกบ้าน', 400, 'Eating out', 'Wallet'],
      [0, 'ค่าไฟ', 1200, 'Energy bill', 'Bank account'], [0, 'ค่าน้ำ', 200, 'Water bill', 'Bank account'],
      [0, 'ค่าอินเทอร์เน็ต', 600, 'Home', 'Bank account'], [0, 'ค่าน้ำมัน', 500, 'Fuel', 'Fuel card'],
      [0, 'ค่าเล่าเรียนบุตร', 2500, 'Education', 'Bank account'], [0, 'ค่ายา / หมอ', 300, 'Health', 'Credit card'],
      [1, 'เงินเดือน', 30000, 'Salary', 'Bank account'], [1, 'ค่าเช่า', 2500, 'Other (Income)', 'Bank account']
    ],
    bills: [
      ['Internet', 'expense', 599, 'Bank account', 'Home', -3, 'month'],
      ['Phone', 'expense', 399, 'Credit card', 'Home', 2, 'month'],
      ['Room rent income', 'income', 2500, 'Bank account', 'Other (Income)', 6, 'month'],
      ['Car insurance', 'expense', 12000, 'Bank account', 'Insurance', 25, 'year'],
      ['Passport renewal', 'expense', 1000, 'Wallet', 'Other (Expenses)', 60, 'once']
    ]
  };

  const STUDENT = {
    accounts: [['Wallet', 1250.5, 1], ['Bank account', 8420, 1], ['Savings', 15000, 1]],
    cards: [],
    expenses: [
      ['Eating out', 'ic_plate_fork_knife', []], ['Food/Drinks', 'ic_shopping_cart', ['Bar']], ['Transportation', 'ic_footprint', ['Bus']],
      ['Education', 'ic_school', []], ['Books/Magazines', 'ic_book', []], ['Entertainment', 'ic_party_hat', []],
      ['Shopping', 'ic_shopping_cart', ['Clothing']], ['Home', 'ic_home', ['Phone']], ['Health', 'ic_health', []], ['Gifts', 'ic_gift', []],
      ['Other (Expenses)', 'ic_base_expenses', []], ['Modified Bal-', 'ic_base_expenses', []]
    ],
    incomes: [
      ['Allowance', 'ic_base_incomes', []], ['Odd jobs', 'ic_workbag', []], ['Interest', 'ic_piggy_bank', []],
      ['Other (Income)', 'ic_base_incomes', []], ['Modified Bal+', 'ic_base_incomes', []]
    ],
    daily: [
      ['Eating out', 'Wallet', 40, 120, 0.85, 'Canteen'], ['Bar', 'Wallet', 20, 60, 0.5, 'Cafe'], ['Bus', 'Wallet', 20, 40, 0.7, ''],
      ['Education', 'Wallet', 50, 300, 0.06, 'Stationery'], ['Books/Magazines', 'Wallet', 80, 300, 0.04, ''],
      ['Entertainment', 'Wallet', 100, 300, 0.1, 'Cinema'], ['Clothing', 'Bank account', 300, 900, 0.03, 'Mall'],
      ['Gifts', 'Wallet', 50, 200, 0.03, ''], ['Health', 'Wallet', 50, 250, 0.02, 'Pharmacy'], ['Other (Expenses)', 'Wallet', 20, 150, 0.1, '']
    ],
    monthly({ day, d, tx, spend, transfer, between, ms }) {
      if (day === 1) {
        tx(1, 7000, 'Allowance', 'Bank account', ms, { from_or_to: 'Parents', checked: 1 });
        transfer('Bank account', 'Wallet', 4500, ms, 'Transfer between accounts', 'Cash for the month');
      }
      if (day === 5) spend('Phone', 'Bank account', 199, { notes: 'Mobile package' });
      if (day === 9) spend('Entertainment', 'Bank account', 149, { notes: 'Music subscription' });
      if (day === 20) tx(1, between(300, 800), 'Odd jobs', 'Bank account', ms, { from_or_to: 'Tutoring' });
      if (day === 28) transfer('Bank account', 'Savings', 500, ms);
      if (day === 18 && d.getMonth() % 5 === 0) tx(1, between(20, 80), 'Interest', 'Savings', ms);
    },
    extras({ tx, at }) {
      tx(0, 125, 'Modified Bal-', 'Wallet', at(-1), { notes: 'Balance correction' });
      tx(1, 60, 'Modified Bal+', 'Wallet', at(-2), { notes: 'Balance correction' });
      tx(0, 890, 'Shopping', 'Bank account', at(0), { from_or_to: 'Online store', notes: 'Headphones' });
      tx(1, 500, 'Other (Income)', 'Wallet', at(-5), { from_or_to: 'Grandma', notes: 'Gift money' });
    },
    budgets: [
      ['Eating out,Bar', 3000, 0, 'Food', 'ic_plate_fork_knife', ''],
      ['Entertainment', 600, 2, 'Entertainment', 'ic_party_hat', ''],
      ['Bus', 700, 0, 'Travel to school', 'ic_footprint', ''],
      ['_all_categories_', 6000, 0, 'All spending', 'ic_base_expenses', '']
    ],
    scheduled: [
      [0, 199, 'Phone', 'Bank account', '', 3, 2, 1, 0, 'Mobile package'],
      [0, 149, 'Entertainment', 'Bank account', '', 9, 2, 1, 0, 'Music subscription'],
      [1, 7000, 'Allowance', 'Bank account', 'Parents', 12, 2, 1, 0, ''],
      [2, 500, 'Transfer between accounts', 'Bank account', 'Savings', 24, 2, 1, 0, ''],
      [0, 300, 'Gifts', 'Wallet', '', -2, 0, 1, 1, 'One time, overdue']
    ],
    templates: [
      [0, 'ข้าวกลางวัน', 50, 'Eating out', 'Wallet'], [0, 'ขนม / เครื่องดื่ม', 30, 'Bar', 'Wallet'],
      [0, 'ค่ารถ / เดินทาง', 40, 'Bus', 'Wallet'], [0, 'อุปกรณ์การเรียน', 100, 'Education', 'Wallet'],
      [0, 'ค่าเน็ตมือถือ', 200, 'Phone', 'Bank account'], [0, 'ดูหนัง / เล่นเกม', 150, 'Entertainment', 'Wallet'],
      [1, 'เงินค่าขนม', 500, 'Allowance', 'Wallet'], [1, 'งานพิเศษ', 300, 'Odd jobs', 'Wallet']
    ],
    bills: [
      ['Mobile package', 'expense', 199, 'Bank account', 'Phone', 4, 'month'],
      ['Allowance', 'income', 7000, 'Bank account', 'Allowance', 8, 'month'],
      ['Online course', 'expense', 590, 'Bank account', 'Education', 20, 'month'],
      ['Exam fee', 'expense', 1500, 'Wallet', 'Education', 45, 'once']
    ]
  };

  const PROFILES = { family: FAMILY, student: STUDENT };

  function build(SQL, FbBackup, today = new Date(), profile = 'family') {
    const p = PROFILES[profile] || FAMILY;
    const db = new SQL.Database();
    SCHEMA.forEach(sql => db.run(sql));

    const year = today.getFullYear(), month = today.getMonth(), date = today.getDate();
    const at = (offsetDays, hour = 9) => new Date(year, month, date + offsetDays, hour, 0, 0).getTime();
    const insert = (table, row) => {
      const keys = Object.keys(row);
      db.run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, keys.map(k => row[k]));
    };
    const created = at(-430);
    const closed = new Set([...p.accounts.filter(a => a[2] === 0).map(a => a[0]), ...p.cards.filter(c => c[4] === 0).map(c => c[0])]);

    const tx = (i_e, value, category, account, ms, extra = {}) => insert('income_or_expense', {
      i_e, value: Math.round(value * 100) / 100, category, account, date: ms, from_or_to: '', notes: '', exchange_rate: 1,
      used: closed.has(account) ? 0 : 1, checked: 0, is_refund: 0, creation_time_ms: ms, ...extra
    });
    // Same two-row shape the app stores for transfers and card payments
    const transfer = (from, to, value, ms, category = 'Transfer between accounts', notes = '') => {
      tx(0, value, category, from, ms, { from_or_to: to, notes });
      tx(1, value, category, to, ms, { from_or_to: from, notes });
    };

    [[p.expenses, 0], [p.incomes, 1]].forEach(([list, ei]) => list.forEach(([name, icon, children], position) => {
      insert('categories_table', { name, ei, icon_name: icon, parent_id: 0, position });
      const parent = db.exec('SELECT last_insert_rowid()')[0].values[0][0];
      children.forEach((child, i) => insert('categories_table', { name: child, ei, icon_name: icon, parent_id: parent, position: i }));
    }));

    const cardSpend = {};
    for (let offset = -430; offset <= 0; offset++) {
      const ms = at(offset), d = new Date(ms), day = d.getDate();
      const rnd = randomFor(dayStr(d));
      const between = (min, max) => Math.round((min + rnd() * (max - min)) / 10) * 10;
      const spend = (category, account, value, extra) => {
        tx(0, value, category, account, ms, extra);
        const card = p.cards.find(c => c[0] === account);
        if (card) {
          // statements are named after the month they end in
          const next = card[2] > 1 && d.getDate() >= card[2] ? 1 : 0;
          const key = `${account}|${d.getFullYear() * 12 + d.getMonth() + next}`;
          cardSpend[key] = (cardSpend[key] || 0) + value;
        }
      };

      let count = 0;
      p.daily.forEach(([category, account, min, max, chance, payee]) => {
        if (rnd() >= chance) return;
        spend(category, account, between(min, max), { from_or_to: payee, checked: rnd() < 0.05 ? 1 : 0 });
        count++;
      });
      if (!count) spend('Eating out', 'Wallet', between(40, 320), { from_or_to: 'Noodle shop' });

      p.monthly({ day, d, tx, spend, transfer, between, ms });

      // Each payment day settles the statement that ended last (this month's if it closed before the payment day)
      p.cards.forEach(([name, , startDay, payDay]) => {
        const closedThisMonth = startDay > 1 && startDay - 1 < payDay;
        const due = cardSpend[`${name}|${d.getFullYear() * 12 + d.getMonth() - (closedThisMonth ? 0 : 1)}`];
        if (day !== payDay || !due) return;
        transfer('Bank account', name, due, ms, 'CCARD_Manual_Bill');
      });
    }

    p.extras({ tx, at });

    p.accounts.forEach(([name, , use_account], position) => insert('account', {
      name, value: 0, initial_funds: 0, creation_date: created, use_account, position, currency: 'THB', exchange_rate: 1, creation_time_ms: created
    }));
    p.cards.forEach(([name, amount_limit, starting_day, payment_day, use_account], position) => insert('credit_cards', {
      name, associated_account: 'Bank account', amount_limit, interest_rate: 16, starting_day, payment_day, position,
      currency: 'THB', exchange_rate: 1, creation_date: created, creation_time_ms: created, use_account
    }));

    p.budgets.forEach(([category, value, repeat, name, icon_name, account], position) => insert('budget', {
      category, value, time: 1, repeat, name, icon_name, account, position, old_periods: '', creation_time_ms: created
    }));

    p.scheduled.forEach(([i_e, value, category, account, from_or_to, ahead, period, repeat_every, number_of_repeat, notes]) => insert('scheduled_transaction', {
      i_e, value, category, account, from_or_to, notes, period, repeat_every, number_of_repeat, next_date: at(ahead), reminder: 0, creation_time_ms: created
    }));

    p.templates.forEach(([i_e, name, value, category, account], position) => insert('recurrent_income_or_expense', {
      i_e, name, value, category, account, from_or_to: '', notes: '', position
    }));

    // Work backwards from the balance each account should show today
    FbBackup.recomputeBalances(db);
    p.accounts.filter(a => a[1] !== null).forEach(([name, target]) =>
      db.run('UPDATE account SET initial_funds = ROUND(? - value, 2) WHERE name = ?', [target, name]));
    FbBackup.recomputeBalances(db);
    return db;
  }

  // Bill reminders live online in the real app, so dev mode and the demo serve these instead
  function bills(today = new Date(), profile = 'family') {
    const due = days => dayStr(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
    return (PROFILES[profile] || FAMILY).bills.map(([name, direction, amount, account, category, days, period], i) => ({
      id: i + 1, kind: 'bill', name, direction, amount, account, category, note: '', next_date: due(days),
      period, every: 1, anchor_day: Number(due(days).slice(8)), days_before: 3
    })).sort((a, b) => a.next_date.localeCompare(b.next_date));
  }

  window.MockData = { build, bills, profiles: Object.keys(PROFILES) };
})(window);
