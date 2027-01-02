const { useState, useEffect, useMemo, useCallback } = React;
const {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, ComposedChart, Line, Area, AreaChart, ReferenceLine
} = Recharts;

// 11 ring slices on Net Allocation; 'Others' is always grey
const RING_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#eab308', '#6366f1', '#84cc16', '#0ea5e9'];
// tiles around the ring: top row, both sides, bottom row
const RING_SLOTS = [[1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [4, 2], [1, 3], [4, 3], [1, 4], [2, 4], [3, 4], [4, 4]];
const BLUE_PALETTE = ['#3a1070', '#4a148c', '#6229b0', '#6a30bb', '#7239c4', '#8455d0', '#9670dc', '#b89bea', '#d5c2f3', '#e9defa'];
const ORANGE_PALETTE = ['#E65100', '#EF6C00', '#F57C00', '#FB8C00', '#FF9800', '#FFA726', '#FFB74D', '#FFCC80', '#FFE0B2', '#FFF3E0'];
const OVERVIEW_TX_RULES = window.TransactionRules;

// Use local date methods to avoid UTC offset shifting the date string (toISOString converts to UTC)
const toLocalDateStr = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Period for one Summary card slot (today based, like the Fast Budget app)
const summaryRange = (key, now) => {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const monthTitle = (dt) => dt.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  switch (key) {
    case 'today': return { title: 'Today', from: toLocalDateStr(now), to: toLocalDateStr(now) };
    case 'yesterday': { const t = toLocalDateStr(new Date(y, m, d - 1)); return { title: 'Yesterday', from: t, to: t }; }
    case 'last7': return { title: 'Last 7 days', from: toLocalDateStr(new Date(y, m, d - 6)), to: toLocalDateStr(now) };
    case 'last31': return { title: 'Last 31 days', from: toLocalDateStr(new Date(y, m, d - 30)), to: toLocalDateStr(now) };
    case 'lastMonth': { const t = new Date(y, m - 1, 1); return { title: monthTitle(t), from: toLocalDateStr(t), to: toLocalDateStr(new Date(y, m, 0)) }; }
    case 'thisYear': return { title: 'This year', from: `${y}-01-01`, to: `${y}-12-31` };
    case 'lastYear': return { title: 'Last year', from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case 'total': return { title: 'Total', from: null, to: null };
    default: return { title: monthTitle(now), from: toLocalDateStr(new Date(y, m, 1)), to: toLocalDateStr(new Date(y, m + 1, 0)) };
  }
};

// Income / expenses of a period; transfers and closed accounts are left out like the app's Summary
const summaryTotals = ({ title, from, to }) => {
  let sql = `SELECT i_e, COALESCE(SUM(value), 0) AS v FROM income_or_expense
             WHERE used = 1 AND category NOT IN (${DB.TRANSFER_CATEGORIES.map(() => '?').join(',')})`;
  const params = [...DB.TRANSFER_CATEGORIES];
  if (from) { sql += ' AND date >= ?'; params.push(DB._dateToStartMs(from)); }
  if (to) { sql += ' AND date <= ?'; params.push(DB._dateToEndMs(to)); }
  const ex = DB.excludeSql();
  if (ex.cond) { sql += ' AND ' + ex.cond; params.push(...ex.params); }
  const sums = {};
  DB._query(sql + ' GROUP BY i_e', params).forEach(r => { sums[r.i_e] = r.v; });
  const income = sums[1] || 0, expense = sums[0] || 0;
  return { title, from, to, income, expense, total: income - expense };
};

const OverviewDashboard = ({ userId, initialTransactions = [], allAccounts, allCategories }) => {
  const [transactions, setTransactions] = useState(initialTransactions);
  const savedView = useMemo(() => window.OverviewPage.takeSavedView(), []);
  const [viewMode, setViewMode] = useState(savedView?.viewMode || 'monthly'); // 'weekly', 'monthly', 'yearly'
  const [selectedDate, setSelectedDate] = useState(savedView ? new Date(savedView.selectedDate) : new Date());
  useEffect(() => {
    window.OverviewPage.savedView = { viewMode, selectedDate: selectedDate.getTime(), scroll: 0 };
  }, [viewMode, selectedDate]);
  const [currentMetric, setCurrentMetric] = useState('Net'); // Default to 'Net'
  const [drillDown, setDrillDown] = useState({ category: null, account: null, date: null, type: null });

  const [sortConfig, setSortConfig] = useState({ key: 'date', direction: 'desc' });
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [showTransfers, setShowTransfers] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState({ loaded: 0, total: 0 });
  const [prevYearTransactions, setPrevYearTransactions] = useState([]);
  const [prevMonthTransactions, setPrevMonthTransactions] = useState([]);
  const [monthlyBudget, setMonthlyBudget] = useState(0);

  useEffect(() => {
    if (window.lucide) lucide.createIcons();
  }, [viewMode, selectedDate, transactions, showTransfers, isMenuOpen]);

  // Date Range Logic
  const dateRange = useMemo(() => {
    const d = new Date(selectedDate);
    if (viewMode === 'yearly') {
      const start = new Date(d.getFullYear(), 0, 1);
      const end = new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999);
      return { start, end };
    } else if (viewMode === 'monthly') {
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      return { start, end };
    } else {
      // Weekly: Find start of week (Monday)
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust to Monday
      const start = new Date(d.setDate(diff));
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
  }, [selectedDate, viewMode]);

  // ดึงข้อมูลเมื่อ Date Range เปลี่ยน (รวมรอบแรก เพื่อให้ได้ข้อมูลเดือนก่อน/งบประมาณของโหมด Monthly)
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const dateFrom = toLocalDateStr(dateRange.start);
        const dateTo = toLocalDateStr(dateRange.end);
        
        const fetchTasks = [
          DB.getTransactions(userId, { dateFrom, dateTo, sortBy: 'date', limit: 10000, onProgress: (loaded, total) => setLoadProgress({ loaded, total }) })
        ];

        // ถ้าเป็นโหมด Yearly ให้ดึงข้อมูลปีก่อนหน้ามาเทียบด้วย
        if (viewMode === 'yearly') {
          const prevYearStart = new Date(dateRange.start);
          prevYearStart.setFullYear(prevYearStart.getFullYear() - 1);
          const prevYearEnd = new Date(dateRange.end);
          prevYearEnd.setFullYear(prevYearEnd.getFullYear() - 1);

          fetchTasks.push(DB.getTransactions(userId, {
            dateFrom: toLocalDateStr(prevYearStart),
            dateTo: toLocalDateStr(prevYearEnd),
            sortBy: 'date',
            limit: 10000
          }));
        }

        // ถ้าเป็นโหมด Monthly ให้ดึงข้อมูลเดือนก่อนหน้ามาเทียบด้วย
        if (viewMode === 'monthly') {
          const prevMonthStart = new Date(dateRange.start);
          prevMonthStart.setMonth(prevMonthStart.getMonth() - 1);
          const prevMonthEnd = new Date(dateRange.end);
          prevMonthEnd.setMonth(prevMonthEnd.getMonth() - 1);

          fetchTasks.push(DB.getTransactions(userId, {
            dateFrom: toLocalDateStr(prevMonthStart),
            dateTo: toLocalDateStr(prevMonthEnd),
            sortBy: 'date',
            limit: 10000
          }));

          // ดึงงบประมาณเฉพาะโหมด Monthly (ใช้แสดง BudgetPace ใน Trend chart)
          fetchTasks.push(DB.getBudgets(userId));
        }

        const results = await Promise.all(fetchTasks);
        setTransactions(results[0].data || []);

        if (viewMode === 'yearly') {
          setPrevYearTransactions(results[1]?.data || []);
          setPrevMonthTransactions([]);
        } else if (viewMode === 'monthly') {
          setPrevMonthTransactions(results[1]?.data || []);
          setPrevYearTransactions([]);
          const budgets = results[2] || [];
          const totalMonthlyBudget = budgets
            .filter(b => b.period === 'monthly')
            .reduce((s, b) => s + parseFloat(b.amount), 0);
          setMonthlyBudget(totalMonthlyBudget);
        } else {
          // weekly: ไม่ต้องการข้อมูล prev period หรือ budget
          setPrevYearTransactions([]);
          setPrevMonthTransactions([]);
        }

      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [dateRange, userId, viewMode]);

  // Reset drillDown and showAll when viewMode changes
  useEffect(() => {
    setDrillDown({ category: null, account: null, date: null, type: null });
    setShowAllTransactions(false);
  }, [viewMode]);

  // Available Years for Year Selector
  const availableYears = useMemo(() => {
    const yearSet = {};
    transactions.forEach(t => {
      const y = new Date(t.date).getFullYear();
      yearSet[y] = true;
    });
    const currentYear = new Date().getFullYear();
    yearSet[currentYear] = true;
    const years = Object.keys(yearSet).map(Number).sort();
    return years;
  }, [transactions]);

  const label = useMemo(() => {
    const start = dateRange.start;
    const end = dateRange.end;
    const year = end.getFullYear();

    if (viewMode === 'yearly') return year.toString();

    if (viewMode === 'monthly') {
      return start.toLocaleString('en-US', { month: 'short', year: 'numeric' });
    }

    // Weekly mode:
    const sMonth = start.toLocaleString('en-US', { month: 'short' });
    const eMonth = end.toLocaleString('en-US', { month: 'short' });
    const sDay = start.getDate();
    const eDay = end.getDate();

    if (sMonth === eMonth) {
      return `${sMonth} ${sDay} - ${eDay}, ${year}`;
    }
    return `${sMonth} ${sDay} - ${eMonth} ${eDay}, ${year}`;
  }, [dateRange, viewMode]);

  const changePeriod = (offset) => {
    const nextDate = new Date(selectedDate);
    if (viewMode === 'yearly') {
      nextDate.setFullYear(nextDate.getFullYear() + offset);
    } else if (viewMode === 'monthly') {
      nextDate.setMonth(nextDate.getMonth() + offset);
    } else {
      nextDate.setDate(nextDate.getDate() + (offset * 7));
    }
    setSelectedDate(nextDate);
    setDrillDown({ category: null, account: null, date: null, type: null });
  };

  // The mobile header's < > buttons call this, so the period can change while scrolled down
  useEffect(() => {
    window.OverviewPage.changePeriod = changePeriod;
    window.OverviewPage.setViewMode = setViewMode;
    return () => { window.OverviewPage.changePeriod = null; window.OverviewPage.setViewMode = null; };
  });
  useEffect(() => {
    document.querySelectorAll('[data-view-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.viewMode === viewMode));
  }, [viewMode]);
  useEffect(() => {
    const el = document.getElementById('mobile-period-label');
    if (el) el.textContent = label.replace(/, \d{4}$/, '');   // weekly range: no year, the top bar is narrow
  }, [label]);

  const handleResetFilters = () => {
    setPicked(null);
    setDrillDown({ category: null, account: null, date: null, type: null });
    setShowAllTransactions(false);
    setShowTransfers(false);
  };

  const baseFilteredData = useMemo(() => {
    return OVERVIEW_TX_RULES.filterVisible(transactions, showTransfers);
  }, [transactions, showTransfers]);

  const prevYearFilteredData = useMemo(() => {
    let data = prevYearTransactions;
    data = OVERVIEW_TX_RULES.filterVisible(data, showTransfers);
    if (drillDown.category) {
      data = data.filter(t => {
        const cat = (t.categories && t.categories.name) ? t.categories.name : 'อื่นๆ';
        return cat === drillDown.category;
      });
    }
    if (drillDown.account) {
      data = data.filter(t => {
        const acc = (t.accounts && t.accounts.name) ? t.accounts.name : null;
        return acc === drillDown.account;
      });
    }
    return data;
  }, [prevYearTransactions, drillDown.category, drillDown.account, showTransfers]);

  const prevMonthFilteredData = useMemo(() => {
    let data = prevMonthTransactions;
    data = OVERVIEW_TX_RULES.filterVisible(data, showTransfers);
    if (drillDown.category) {
      data = data.filter(t => {
        const cat = (t.categories && t.categories.name) ? t.categories.name : 'อื่นๆ';
        return cat === drillDown.category;
      });
    }
    if (drillDown.account) {
      data = data.filter(t => {
        const acc = (t.accounts && t.accounts.name) ? t.accounts.name : null;
        return acc === drillDown.account;
      });
    }
    return data;
  }, [prevMonthTransactions, drillDown.category, drillDown.account, showTransfers]);

  // Data that is filtered by Category/Account/Transfers but NOT by Date
  const globalFilteredData = useMemo(() => {
    let data = baseFilteredData;
    if (drillDown.category) {
      data = data.filter(t => {
        const cat = (t.categories && t.categories.name) ? t.categories.name : 'อื่นๆ';
        return cat === drillDown.category;
      });
    }
    if (drillDown.account) {
      data = data.filter(t => {
        const acc = (t.accounts && t.accounts.name) ? t.accounts.name : null;
        return acc === drillDown.account;
      });
    }
    return data;
  }, [baseFilteredData, drillDown.category, drillDown.account]);

  const dateFilteredData = useMemo(() => {
    let base = globalFilteredData;
    if (drillDown.date) {
      base = base.filter(t => {
        const d = new Date(t.date);
        if (viewMode === 'weekly') return t.date === drillDown.date;
        if (viewMode === 'monthly') {
          const start = new Date(dateRange.start);
          const diffDays = Math.floor(Math.abs(d - start) / (1000 * 60 * 60 * 24));
          return Math.floor(diffDays / 7) === drillDown.date;
        }
        if (viewMode === 'yearly') return d.getMonth() === drillDown.date;
        return true;
      });
    }
    if (drillDown.type) {
      base = base.filter(t => t.type === drillDown.type);
    }
    return base;
  }, [globalFilteredData, drillDown.date, drillDown.type, viewMode, dateRange]);

  const allocationData = useMemo(() => {
    const { type, group, slices } = window.OverviewCfg.cfg('alloc');
    const typeFilter = type !== 'follow' ? type : currentMetric === 'Net' ? 'expense' : currentMetric.toLowerCase();
    const map = {};
    dateFilteredData.filter(t => t.type === typeFilter).forEach(t => {
      const parent = group === 'parent' && allCategories?.find(c => c.id === t.categories?.parent_id);
      const cat = (parent || t.categories)?.name || 'อื่นๆ';
      map[cat] = (map[cat] || 0) + Math.abs(parseFloat(t.amount));
    });
    const sortedNames = Object.keys(map).sort((a, b) => map[b] - map[a]);
    const result = sortedNames.slice(0, slices).map(name => ({ name, value: map[name] }));
    const others = sortedNames.slice(slices).reduce((s, name) => s + map[name], 0);
    if (others > 0) result.push({ name: 'Others', value: others });
    return result;
  }, [dateFilteredData, currentMetric]);

  const filteredData = useMemo(() => {
    // ดึงรายชื่อหมวดหมู่ที่ติดอันดับ เพื่อใช้สำหรับกรณีคลิก 'Others'
    const topCategories = allocationData.filter(d => d.name !== 'Others').map(d => d.name);

    return dateFilteredData.filter(t => {
      if (currentMetric !== 'Net' && t.type !== currentMetric.toLowerCase()) return false;
      const cat = (t.categories && t.categories.name) ? t.categories.name : 'อื่นๆ';

      if (drillDown.category) {
        if (drillDown.category === 'Others') {
          // ถ้าเลือก 'Others' ให้แสดงรายการที่ไม่อยู่ในอันดับ
          if (topCategories.includes(cat)) return false;
        } else {
          // ถ้าเลือกหมวดหมู่ปกติ
          if (cat !== drillDown.category) return false;
        }
      }

      const accName = (t.accounts && t.accounts.name) ? t.accounts.name : null;
      if (drillDown.account && accName !== drillDown.account) return false;
      return true;
    });
  }, [dateFilteredData, drillDown, allocationData, currentMetric]);

  const sortRows = useCallback(rows => {
    let sortableData = [...rows];
    if (sortConfig.key === 'signed') {
      // income first, largest to smallest; then money out by signed value, so the biggest expense leads
      const signed = t => (t.type === 'income' ? 1 : -1) * Math.abs(parseFloat(t.amount || 0));
      sortableData.sort((a, b) => {
        const x = signed(a), y = signed(b);
        if ((x > 0) !== (y > 0)) return x > 0 ? -1 : 1;
        return x > 0 ? y - x : x - y;
      });
    } else if (sortConfig.key !== null) {
      const sign = sortConfig.direction === 'asc' ? 1 : -1;
      const value = t => {
        if (sortConfig.key === 'category') return (t.categories && t.categories.name) || 'อื่นๆ';
        if (sortConfig.key === 'account') return (t.accounts && t.accounts.name) || 'อื่นๆ';
        if (sortConfig.key === 'amount') return parseFloat(t.amount || 0);
        // ids grow with every new entry, so they give the order entries were typed in
        if (sortConfig.key === 'entry') return Number(t.id);
        return t[sortConfig.key] || '';
      };
      sortableData.sort((a, b) => {
        const x = value(a), y = value(b);
        const order = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y) : (x > y) - (x < y);
        return sign * (order || Number(a.id) - Number(b.id));
      });
    }
    return sortableData;
  }, [sortConfig]);
  const sortedFilteredData = useMemo(() => sortRows(filteredData), [filteredData, sortRows]);

  const [picked, setPicked] = useState(null);
  const tableRef = React.useRef(null);
  useEffect(() => { setPicked(null); }, [viewMode, selectedDate, showTransfers, currentMetric]);
  const tableRows = picked ? sortRows(picked.rows) : sortedFilteredData;
  // A picked chart part lists everything by amount; clearing it goes back to the latest 10
  useEffect(() => {
    setShowAllTransactions(!!picked);
    setSortConfig(picked
      ? { key: 'signed', direction: picked.rows.every(t => t.type === 'income') ? 'desc' : 'asc' }
      : { key: 'date', direction: 'desc' });
  }, [picked]);
  useEffect(() => {
    if (window.lucide) lucide.createIcons();
  }, [picked, sortConfig, showAllTransactions]);

  const requestSort = (key) => {
    let direction = ['date', 'amount', 'entry'].includes(key) ? 'desc' : 'asc';
    if (sortConfig.key === key) {
      direction = sortConfig.direction === 'asc' ? 'desc' : 'asc';
    }
    setSortConfig({ key, direction });
  };

  // Summary (2 months) + Expenses last 7 days, anchored at the end of the selected period (capped at today)
  const anchorStr = useMemo(() => {
    const today = new Date();
    return toLocalDateStr(dateRange.end > today ? today : dateRange.end);
  }, [dateRange]);

  const [recentRows, setRecentRows] = useState([]);
  useEffect(() => {
    if (window.lucide) lucide.createIcons();
  }, [recentRows]);
  useEffect(() => {
    // The Expenses chart shows 7 days, the weeks of the month, or 6 months depending on the view
    const [y, m, d] = anchorStr.split('-').map(Number);
    const fromDate = viewMode === 'yearly' ? new Date(y, m - 6, 1) : viewMode === 'monthly' ? new Date(y, m - 1, 1) : new Date(y, m - 1, d - 6);
    let cancelled = false;
    DB.getTransactions(userId, { dateFrom: toLocalDateStr(fromDate), dateTo: anchorStr, sortBy: 'date', limit: 100000 })
      .then(res => { if (!cancelled) setRecentRows(res.data || []); });
    return () => { cancelled = true; };
  }, [anchorStr, userId, viewMode]);

  const recentSummary = useMemo(() => {
    const rows = OVERVIEW_TX_RULES.filterVisible(recentRows, showTransfers);
    const [y, m, d] = anchorStr.split('-').map(Number);
    const monthKeys = [new Date(y, m - 1, 1), new Date(y, m - 2, 1)].map(dt => toLocalDateStr(dt).slice(0, 7));
    const months = monthKeys.map(key => {
      const inMonth = rows.filter(t => String(t.date).slice(0, 7) === key);
      const income = inMonth.filter(t => t.type === 'income').reduce((s, t) => s + Math.abs(parseFloat(t.amount)), 0);
      const expense = inMonth.filter(t => t.type === 'expense').reduce((s, t) => s + Math.abs(parseFloat(t.amount)), 0);
      const [ky, km] = key.split('-').map(Number);
      const title = new Date(ky, km - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
      return { key, title, income, expense, total: income - expense };
    });
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const key = toLocalDateStr(new Date(y, m - 1, d - i));
      const value = rows
        .filter(t => t.type === 'expense' && String(t.date).slice(0, 10) === key)
        .reduce((s, t) => s + Math.abs(parseFloat(t.amount)), 0);
      const income = rows
        .filter(t => t.type === 'income' && String(t.date).slice(0, 10) === key)
        .reduce((s, t) => s + Math.abs(parseFloat(t.amount)), 0);
      days.push({ key, label: `${key.slice(5, 7)}/${key.slice(8, 10)}`, value, income });
    }
    return { months, days };
  }, [recentRows, showTransfers, anchorStr]);

  // Bars of the Expenses chart: last 7 days (weekly), weeks of the selected month (monthly), last 6 months (yearly)
  const chartBars = useMemo(() => {
    const rows = OVERVIEW_TX_RULES.filterVisible(recentRows, showTransfers);
    const sum = (from, to, type) => rows
      .filter(t => t.type === type && String(t.date) >= from && String(t.date) <= to)
      .reduce((total, t) => total + Math.abs(parseFloat(t.amount)), 0);
    const bar = (label, from, to) => ({ label, from, to, value: sum(from, to, 'expense'), income: sum(from, to, 'income') });
    const [y, m] = anchorStr.split('-').map(Number);
    const pad = n => String(n).padStart(2, '0');
    if (viewMode === 'yearly') {
      return Array.from({ length: 6 }, (_, i) => {
        const first = new Date(y, m - 6 + i, 1);
        const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
        return bar(first.toLocaleString('en-US', { month: 'short' }), toLocalDateStr(first), toLocalDateStr(last));
      });
    }
    if (viewMode === 'monthly') {
      const days = new Date(y, m, 0).getDate();
      return Array.from({ length: Math.ceil(days / 7) }, (_, i) => {
        const a = i * 7 + 1, b = Math.min(a + 6, days);
        return bar(`${a}-${b}`, `${y}-${pad(m)}-${pad(a)}`, `${y}-${pad(m)}-${pad(b)}`);
      });
    }
    return recentSummary.days.map(day => ({ ...day, from: day.key, to: day.key }));
  }, [recentRows, showTransfers, anchorStr, viewMode, recentSummary]);

  const effCfg = window.OverviewCfg.cfg('effvol');
  const trendCfg = window.OverviewCfg.cfg('trend');
  const allocCfg = window.OverviewCfg.cfg('alloc');
  const rankCfg = window.OverviewCfg.cfg('catrank');
  const weightCfg = window.OverviewCfg.cfg('accweight');

  const typeOf = cfg => cfg.type !== 'follow' ? cfg.type : currentMetric === 'Net' ? 'expense' : currentMetric.toLowerCase();
  const sideName = cfg => typeOf(cfg) === 'income' ? 'Income' : 'Expense';
  const categoryOf = (t, group) => {
    const parent = group === 'parent' && allCategories?.find(c => c.id === t.categories?.parent_id);
    return parent || t.categories;
  };
  const categoryName = (t, group) => categoryOf(t, group)?.name || 'อื่นๆ';
  const accountName = t => t.accounts?.name || 'อื่นๆ';
  const cardNames = new Set(DB._query('SELECT name FROM credit_cards').map(r => r.name));
  const matchesCards = t => weightCfg.cards === 'all' || cardNames.has(t.accounts?.name) === (weightCfg.cards === 'only');
  const sumBy = (rows, keyOf) => {
    const map = {};
    rows.forEach(t => { map[keyOf(t)] = (map[keyOf(t)] || 0) + Math.abs(parseFloat(t.amount)); });
    return Object.keys(map).sort((a, b) => map[b] - map[a]).map(name => ({ name, value: map[name] }));
  };
  const rankingOf = (rows, keyOf, top) => {
    const all = sumBy(rows, keyOf);
    return { rows: all.slice(0, top), total: all.reduce((s, d) => s + d.value, 0) };
  };

  // Efficiency & Volume Data
  const efficiencyData = useMemo(() => {
    const data = [];
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    if (viewMode === 'weekly') {
      for (let i = 0; i < 7; i++) {
        const d = new Date(dateRange.start);
        d.setDate(d.getDate() + i);
        const dateStr = toLocalDateStr(d);
        const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
        const inc = globalFilteredData.filter(t => t.date === dateStr && t.type === 'income').reduce((s, t) => s + parseFloat(t.amount), 0);
        const exp = globalFilteredData.filter(t => t.date === dateStr && t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
        const netVal = inc - exp;
        const rate = inc > 0 ? (netVal / inc) * 100 : 0;
        data.push({ name: dayName, dateKey: dateStr, Income: inc, Expense: exp, Net: netVal, SavingsRate: rate });
      }
    } else if (viewMode === 'monthly') {
      let current = new Date(dateRange.start);
      let weekIdx = 0;
      while (current <= dateRange.end) {
        const wStart = new Date(current);
        const wEnd = new Date(current);
        wEnd.setDate(wEnd.getDate() + 6);
        if (wEnd > dateRange.end) wEnd.setTime(dateRange.end.getTime());
        const trans = globalFilteredData.filter(t => { const d = new Date(t.date); return d >= wStart && d <= wEnd; });
        const inc = trans.filter(t => t.type === 'income').reduce((s, t) => s + parseFloat(t.amount), 0);
        const exp = trans.filter(t => t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
        const netVal = inc - exp;
        const rate = inc > 0 ? (netVal / inc) * 100 : 0;
        data.push({ name: `W${weekIdx + 1}`, dateKey: weekIdx, Income: inc, Expense: exp, Net: netVal, SavingsRate: rate });
        current.setDate(current.getDate() + 7);
        weekIdx++;
      }
    } else {
      for (let m = 0; m < 12; m++) {
        const year = dateRange.start.getFullYear();
        const trans = globalFilteredData.filter(t => {
          const d = new Date(t.date);
          return d.getFullYear() === year && d.getMonth() === m;
        });
        const inc = trans.filter(t => t.type === 'income').reduce((s, t) => s + parseFloat(t.amount), 0);
        const exp = trans.filter(t => t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
        const netVal = inc - exp;
        const rate = inc > 0 ? (netVal / inc) * 100 : 0;
        data.push({ name: monthNames[m], dateKey: m, Income: inc, Expense: exp, Net: netVal, SavingsRate: rate });
      }
    }
    return data;
  }, [globalFilteredData, dateRange, viewMode]);

  const trendData = useMemo(() => {
    const data = [];
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    if (viewMode === 'weekly') {
      let totalExp = 0;
      for (let i = 0; i < 7; i++) {
        const d = new Date(dateRange.start);
        d.setDate(d.getDate() + i);
        const dateStr = toLocalDateStr(d);
        const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
        const exp = globalFilteredData.filter(t => t.date === dateStr && t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
        totalExp += exp;
        data.push({ name: dayName, Expense: exp, dateKey: dateStr });
      }
      const avg = totalExp / 7;
      data.forEach(item => item.Average = avg);
    } else if (viewMode === 'monthly') {
      let current = new Date(dateRange.start);
      let weekIdx = 0;
      let cumulativeExp = 0;
      let prevCumulativeExp = 0;
      const perWeek = trendCfg.mode === 'weekly';
      const totalWeeks = Math.ceil((dateRange.end - dateRange.start) / (1000 * 60 * 60 * 24 * 7));
      
      const pmStart = new Date(dateRange.start);
      pmStart.setMonth(pmStart.getMonth() - 1);

      while (current <= dateRange.end) {
        const wStart = new Date(current);
        const wEnd = new Date(current);
        wEnd.setDate(wEnd.getDate() + 6);
        
        // Previous Month Window
        const pwStart = new Date(wStart);
        pwStart.setMonth(pwStart.getMonth() - 1);
        const pwEnd = new Date(wEnd);
        pwEnd.setMonth(pwEnd.getMonth() - 1);

        const trans = globalFilteredData.filter(t => { const d = new Date(t.date); return d >= wStart && d <= wEnd; });
        const exp = trans.filter(t => t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
        cumulativeExp += exp;

        const pTrans = prevMonthFilteredData.filter(t => { const d = new Date(t.date); return d >= pwStart && d <= pwEnd; });
        const pExp = pTrans.filter(t => t.type === 'expense').reduce((s, t) => s + parseFloat(t.amount), 0);
        prevCumulativeExp += pExp;

        data.push({ 
          name: `W${weekIdx + 1}`, 
          dateKey: weekIdx,
          CumulativeExpense: perWeek ? exp : cumulativeExp,
          PrevMonthCumulative: perWeek ? pExp : prevCumulativeExp,
          BudgetPace: (monthlyBudget / totalWeeks) * (perWeek ? 1 : weekIdx + 1)
        });
        current.setDate(current.getDate() + 7);
        weekIdx++;
      }
    } else {
      const year = dateRange.start.getFullYear();
      const monthlyTotals = [];
      for (let m = 0; m < 12; m++) {
        const exp = globalFilteredData.filter(t => {
          const d = new Date(t.date);
          return d.getFullYear() === year && d.getMonth() === m && t.type === 'expense';
        }).reduce((s, t) => s + parseFloat(t.amount), 0);
        const prevExp = prevYearFilteredData.filter(t => {
          const d = new Date(t.date);
          return d.getMonth() === m && t.type === 'expense';
        }).reduce((s, t) => s + parseFloat(t.amount), 0);
        monthlyTotals.push({ name: monthNames[m], Expense: exp, PrevYearExpense: prevExp, dateKey: m });
      }
      const sorted = [...monthlyTotals].sort((a,b) => b.Expense - a.Expense);
      const topMonths = sorted.slice(0, trendCfg.top).map(m => m.name);
      monthlyTotals.forEach(m => m.isTopMonth = topMonths.includes(m.name));
      data.push(...monthlyTotals);
    }
    return data;
  }, [globalFilteredData, dateRange, viewMode, monthlyBudget, prevYearFilteredData, prevMonthFilteredData, trendCfg.mode, trendCfg.top]);

  // Chart Rankings
  const categoryRanking = rankingOf(dateFilteredData.filter(t => t.type === typeOf(rankCfg)), t => categoryName(t, rankCfg.group), rankCfg.top);
  const accountWeight = rankingOf(dateFilteredData.filter(t => t.type === typeOf(weightCfg) && matchesCards(t)), accountName, weightCfg.top);


  // On phones the outside labels of the donut were cut off at the card edge, so shrink it and shorten the names

  const renderCustomLabel = (props) => {
    const { x, y, width, height, value, index, maxLabels } = props;
    if (maxLabels && index >= maxLabels) return null;
    const formatted = value >= 1000 ? (value / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'k' : Math.round(value).toLocaleString();
    return (
      <text
        x={x + width / 2}
        y={y - 8}
        fill="#64748b"
        fontSize={9}
        fontWeight="bold"
        textAnchor="middle"
      >
        {formatted}
      </text>
    );
  };

  const renderRankingLabel = (mode, total) => (props) => {
    const { x, y, width, height, value, index } = props;
    if (index >= 5) return null;
    const amount = value >= 1000 ? (value / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'k' : Math.round(value).toLocaleString();
    const percent = Math.round((value / total) * 100) + '%';
    const formatted = mode === 'percent' ? percent : mode === 'both' ? `${amount} (${percent})` : amount;
    return (
      <text
        x={x + width + 5}
        y={y + height / 2}
        fill="#64748b"
        fontSize={9}
        fontWeight="bold"
        dominantBaseline="middle"
      >
        {formatted}
      </text>
    );
  };

  const formatMoney = (val) => '฿' + Number(Math.round(Math.abs(val))).toLocaleString();

  const handleEditTransaction = async (txId) => {
    if (window.TransactionsPage) {
      // fresh lookups so credit card names are in the account list
      await window.TransactionsPage._ensureLookups(true);
      const tx = tableRows.find(t => t.id === txId);
      if (tx) {
        window.TransactionsPage.transactions = [...transactions.filter(t => t.id !== txId), tx];
        window.TransactionsPage.openModal(txId);
      }
    } else {
      console.warn('TransactionsPage not found');
    }
  };

  const renderSavingsLabel = (props) => {
    const { x, y, value } = props;
    if (value === undefined || value === 0) return null;
    return (
      <text x={x} y={y - 10} fill="#4A148C" fontSize={10} fontWeight="bold" textAnchor="middle">
        {value.toFixed(0)}%
      </text>
    );
  };

  const hideSection = key => !!window.Prefs?.get(`overview.hide.${key}`, false);

  const rememberScroll = () => {
    if (window.OverviewPage.savedView) window.OverviewPage.savedView.scroll = window.scrollY;
  };

  const openTransactionsFromCard = () => {
    rememberScroll();
    if (window.TransactionsPage) {
      const [y, m, d] = anchorStr.split('-').map(Number);
      window.TransactionsPage.resetContextFilters({ period: 'years', selectedYear: y, selectedMonth: m - 1, selectedDay: d });
    }
    navigate('transactions');
  };

  // Opens Transactions on just what the clicked item is made of
  const openFiltered = (filters, event) => {
    event?.stopPropagation?.();
    if (!window.TransactionsPage) return;
    rememberScroll();
    window.TransactionsPage.resetContextFilters(filters);
    navigate('transactions');
  };

  const pickPeriod = async (from, to, keep, label) => {
    const { data } = await DB.getTransactions(userId, { dateFrom: from || '1900-01-01', dateTo: to || '2999-12-31', sortBy: 'date', limit: 50000 });
    pickRows((data || []).filter(t => t.used !== 0 && keep(t)), label);
  };

  const openRange = (slot, type, event) => {
    event.stopPropagation();
    pickPeriod(slot.from, slot.to, t => !DB.TRANSFER_CATEGORIES.includes(t.categories?.name)
      && (type ? t.type === type : t.type !== 'transfer'), `${slot.title}${type ? ` ${type}` : ''}`);
  };

  const openAccount = (name, event) => {
    event.stopPropagation();
    const year = anchorStr.slice(0, 4);
    pickPeriod(`${year}-01-01`, `${year}-12-31`, t => t.accounts?.name === name, `${name} ${year}`);
  };

  const openCardBill = (row, event) => {
    event?.stopPropagation();
    DB.getCreditCards(userId).then(cards => {
      const card = cards.find(c => c.id === row.id);
      if (!card) return;
      const { start, end } = BillRules.statementForDue(card.statement_date > 0 ? card.statement_date : 1, row.date);
      pickPeriod(start, end, t => t.accounts?.name === card.bank_name, `${card.bank_name} ${start} - ${end}`);
    });
  };

  const openBudget = (id, event) => {
    event.stopPropagation();
    const [y, m] = anchorStr.split('-').map(Number);
    const budget = BudgetsPage._budgetRows([y, m - 1]).find(b => String(b.id) === String(id));
    if (!budget) return;
    pickPeriod(toLocalDateStr(budget.start), toLocalDateStr(budget.end), t => t.type === 'expense'
      && (budget.cats ? budget.cats.includes(t.categories?.name) : !DB.TRANSFER_CATEGORIES.includes(t.categories?.name))
      && (!budget.account || t.accounts?.name === budget.account), `Budget ${budget.title}`);
  };

  const openRows = (rows, label) => {
    if (!rows.length) return;
    const dates = rows.map(t => String(t.date).slice(0, 10)).sort();
    openFiltered({
      dateFrom: dates[0], dateTo: dates[dates.length - 1],
      onlyIds: rows.map(t => String(t.id)), contextLabel: label
    });
  };

  // dateKey of a chart bar: the day (weekly), week number from 0 (monthly) or month 0-11 (yearly)
  const inBar = (t, key) => {
    if (viewMode === 'weekly') return t.date === key;
    const d = new Date(t.date);
    if (viewMode === 'yearly') return d.getMonth() === key;
    return Math.floor(Math.abs(d - dateRange.start) / 86400000 / 7) === key;
  };
  // A clicked chart or card part shows its rows in Related Transactions; clicking it again shows everything
  const pickRows = (rows, label) => {
    if (hideSection('table')) return openRows(rows, label);
    setPicked(picked?.label === label ? null : { label, rows });
    if (picked?.label !== label) tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const openDateBar = (bar, type) => pickRows(globalFilteredData.filter(t => t.type === type && inBar(t, bar.dateKey)), `${bar.name} ${type}`);

  const openGroupBar = (cfg, keyOf, name) =>
    pickRows(dateFilteredData.filter(t => t.type === typeOf(cfg) && keyOf(t) === name), name);
  const openSlice = name => {
    const top = allocationData.map(d => d.name);
    const keyOf = t => categoryName(t, allocCfg.group);
    pickRows(dateFilteredData.filter(t => t.type === typeOf(allocCfg)
      && (name === 'Others' ? !top.includes(keyOf(t)) : keyOf(t) === name)), name);
  };

  const handleQuickAdd = useCallback(async (type) => {
    if (window.TransactionsPage) await window.TransactionsPage.handleQuickAdd(type);
  }, []);

  const money2 = (val) => Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money0 = (val) => Math.round(Number(val)).toLocaleString('en-US');
  // Fast Budget icon names (ic_*) -> lucide icon + colour, same mapping as the rest of the app
  const catIcon = t => window.TransactionsPage ? TransactionsPage._safeIcon((t.categories && t.categories.icon) || 'tag') : 'tag';
  const catColor = t => (t.categories && t.categories.color) || (window.TransactionsPage ? TransactionsPage._categoryColor(t.categories && t.categories.icon) : '#94a3b8');

  // Signed sum of every row of the table, not only the ones shown
  const tableTotal = tableRows.reduce((sum, t) => sum + (t.type === 'income' ? 1 : -1) * Math.abs(parseFloat(t.amount || 0)), 0);
  const ringTotal = allocationData.reduce((s, d) => s + d.value, 0);
  const ringLength = 2 * Math.PI * 40;
  let ringStart = 0;
  const ringItems = allocationData.map((d, i) => {
    const others = d.name === 'Others';
    const category = !others && categoryOf(dateFilteredData.find(t => categoryName(t, allocCfg.group) === d.name), allocCfg.group);
    const length = (d.value / ringTotal) * ringLength;
    const item = {
      ...d, length, start: ringStart,
      label: others ? 'อื่นๆ' : category?.name || 'ไม่มีหมวด',
      icon: others ? 'more-horizontal' : catIcon({ categories: category }),
      color: others ? '#94a3b8' : RING_COLORS[i],
      opacity: !drillDown.category || drillDown.category === d.name ? 1 : 0.3
    };
    ringStart += length;
    return item;
  });
  const periodTotal = type => dateFilteredData.filter(t => t.type === type).reduce((s, t) => s + Math.abs(parseFloat(t.amount)), 0);

  useEffect(() => {
    if (window.lucide) lucide.createIcons();
  }, [allocationData, isLoading]);

  const MonthSummary = ({ month }) => {
    const pick = type => ({ onClick: e => openRange(month, type, e) });
    const empty = month.income === 0 && month.expense === 0;
    const pie = empty
      ? [{ name: 'empty', value: 1, color: '#e2e8f0' }]
      : [{ name: 'Income', value: month.income, color: '#4caf50' }, { name: 'Expenses', value: month.expense, color: '#f44336' }];
    return (
      <div className="flex-1 min-w-0 rounded-xl hover:bg-slate-50" onClick={e => openRange(month, null, e)}>
        <h5 className="font-bold text-slate-800 text-sm md:text-base mb-2">{month.title}</h5>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="w-6 h-12 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                <Pie data={pie} dataKey="value" cx={0} cy={24} innerRadius={13} outerRadius={24} startAngle={90} endAngle={-90} stroke="none" isAnimationActive={false}>
                  {pie.map(p => <Cell key={p.name} fill={p.color} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <dl className="flex-1 min-w-0 grid grid-cols-[auto_1fr] gap-x-1 sm:gap-x-2 gap-y-0.5 text-xs md:text-sm">
            <dt {...pick('income')} title="Income" aria-label="Income" className="flex items-center"><i key="inc" data-lucide="arrow-down-left" className="w-4 h-4 text-emerald-700"></i></dt>
            <dd {...pick('income')} className={`text-right font-medium truncate ${month.income ? 'text-emerald-700' : 'text-slate-700'}`}>{money0(month.income)}</dd>
            <dt {...pick('expense')} title="Expenses" aria-label="Expenses" className="flex items-center"><i key="exp" data-lucide="arrow-up-right" className="w-4 h-4 text-rose-700"></i></dt>
            <dd {...pick('expense')} className={`text-right font-medium truncate ${month.expense ? 'text-rose-700' : 'text-slate-700'}`}>{month.expense ? '-' : ''}{money0(month.expense)}</dd>
            <dt title="Total" aria-label="Total" className="flex items-center"><i key="tot" data-lucide="equal" className="w-4 h-4 text-slate-500"></i></dt>
            <dd className={`text-right font-bold truncate ${month.total > 0 ? 'text-emerald-700' : month.total < 0 ? 'text-rose-700' : 'text-slate-700'}`}>{money0(month.total)}</dd>
          </dl>
        </div>
      </div>
    );
  };

  const ordOf = key => window.OverviewCfg.order().indexOf(key) + 1;
  const sectionStyle = key => ({ display: hideSection(key) ? 'none' : undefined, order: ordOf(key) });
  const appCard = 'bg-white rounded-2xl shadow-sm border border-slate-100 p-4 animate-fade-in-up w-full max-w-3xl mx-auto lg:max-w-none lg:mx-0';
  const mdy = ms => { const d = new Date(ms); return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`; };

  const summaryCfg = window.OverviewCfg.cfg('summary');
  const accountsCfg = window.OverviewCfg.cfg('accounts');
  const budgetsCfg = window.OverviewCfg.cfg('budgets');
  // The Income / Expense buttons also drive this chart; on Net it shows what the card's own menu says
  const chartMode = currentMetric === 'Net' ? window.OverviewCfg.cfg('last7').show : currentMetric.toLowerCase();

  // Chip beside a card heading: shown whenever the card holds only one side
  const metricChip = name => name === 'Net' ? null : (
    <span className={`inline-block ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold normal-case tracking-normal whitespace-nowrap ${name === 'Income' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
      {name === 'Income' ? '↙' : '↗'} {name}
    </span>
  );
  // Summary and Budgets follow the selected period: anchored at its end, capped at today
  const [ay, am, ad] = anchorStr.split('-').map(Number);
  const anchorDate = new Date(ay, am - 1, ad);

  const summarySlots = useMemo(
    () => summaryCfg.slots.slice(0, summaryCfg.count).map(k => summaryTotals(summaryRange(k, anchorDate))),
    [recentRows, anchorStr, JSON.stringify(summaryCfg)]
  );

  const accountRows = useMemo(() => {
    const lastUsed = {};
    DB._query('SELECT account, MAX(date) AS d FROM income_or_expense WHERE used = 1 GROUP BY account').forEach(r => { lastUsed[r.account] = r.d; });
    const excluded = DB.excludedAccounts();
    const normal = DB._query('SELECT name, value AS balance FROM account WHERE use_account = 1 ORDER BY position ASC, name ASC')
      .filter(a => !excluded.includes(a.name));
    const names = window.OverviewCfg.pickNames(normal.map(a => a.name), accountsCfg.names, accountsCfg.count);
    return names.map(n => {
      const a = normal.find(x => x.name === n);
      return { name: n, balance: a.balance, lastUsed: lastUsed[n] };
    });
  }, [recentRows, JSON.stringify(accountsCfg)]);

  const billsCfg = window.OverviewCfg.cfg('bills');
  const [bills, setBills] = useState({ rows: [], today: '' });
  useEffect(() => {
    let live = true;
    const load = () => BillsPage.snapshot().then(data => { if (live) setBills(data); }).catch(() => {});
    // an installed app can sit in the background for days: reload bills when it comes back
    const onShow = () => { if (document.visibilityState === 'visible') load(); };
    load();
    document.addEventListener('visibilitychange', onShow);
    return () => { live = false; document.removeEventListener('visibilitychange', onShow); };
  }, []);

  const isDue = r => BillRules.daysBetween(bills.today, r.date) <= 0;
  const dueBills = bills.rows.filter(isDue);
  const dueKey = dueBills.map(r => `${r.source}-${r.id}|${r.date}`).join(',');
  const [, setAckTick] = useState(0);
  // the acknowledge lives in memory only, so every app open shows the banner again
  const ack = window.OverviewPage.billsAck;
  const showDue = dueBills.length > 0 && !(ack && ack.key === dueKey && ack.at >= BillRules.lastCheck(Date.now()));
  const ackBills = e => {
    e.stopPropagation();
    window.OverviewPage.billsAck = { key: dueKey, at: Date.now() };
    setAckTick(t => t + 1);
  };
  useEffect(() => { if (showDue && window.lucide) lucide.createIcons(); }, [showDue]);

  const budgetHtml = useMemo(() => {
    const today = new Date();
    const isCurrent = today.getFullYear() === ay && today.getMonth() === am - 1;
    const rows = BudgetsPage._budgetRows([ay, am - 1]);
    const chosen = budgetsCfg.ids.slice(0, budgetsCfg.count).map(id => rows.findIndex(b => String(b.id) === String(id)));
    const picked = [];
    for (let i = 0; i < budgetsCfg.count; i++) {
      const idx = chosen[i] >= 0 ? chosen[i] : rows.findIndex((b, j) => !chosen.includes(j) && !picked.includes(j));
      if (idx >= 0) picked.push(idx);
    }
    return picked.map(i => BudgetsPage._renderBudgetRow(rows[i], i, isCurrent ? today : null, `window.OverviewPage.openBudget('${rows[i].id}', event)`, false))
      .join('<div class="mx-1 border-t border-slate-200"></div>');
  }, [recentRows, anchorStr, JSON.stringify(budgetsCfg)]);

  useEffect(() => {
    if (window.lucide) lucide.createIcons();
  }, [budgetHtml]);

  window.OverviewPage.openBudget = openBudget;
  window.OverviewPage.viewCardBill = openCardBill;

  const menuButton = (cardKey, className) => (
    <button type="button" aria-label="Options" onClick={e => { e.stopPropagation(); window.OverviewCfg.openMenu(e.currentTarget, cardKey); }}
            className={`${className} p-1.5 rounded-full text-slate-700 hover:bg-slate-100`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
    </button>
  );

  const CardHeader = ({ title, cardKey }) => (
    <div className="relative flex items-center justify-center mb-3">
      <h4 className="text-center text-lg font-bold text-slate-800">{title}</h4>
      {menuButton(cardKey, 'absolute right-0')}
    </div>
  );

  const openBarTransactions = (bar, index, event) => {
    event?.stopPropagation?.();
    if (!bar?.from) return;
    const rows = OVERVIEW_TX_RULES.filterVisible(recentRows, showTransfers).filter(t => String(t.date) >= bar.from && String(t.date) <= bar.to
      && (chartMode === 'both' ? t.type !== 'transfer' : t.type === chartMode));
    pickRows(rows, `${chartMode === 'both' ? 'Income and expenses' : chartMode} ${bar.from} - ${bar.to}`);
  };

  const chartSpan = viewMode === 'yearly' ? 'Last 6 Months' : viewMode === 'monthly' ? `Last ${chartBars.length} Weeks` : 'Last 7 days';
  const chartTitle = chartMode === 'both'
    ? `Income and expenses - ${chartSpan}`
    : <>{chartSpan}{metricChip(chartMode === 'income' ? 'Income' : 'Expense')}</>;

  return (
    <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-[1400px] mx-auto p-2 sm:p-4 rounded-3xl min-h-[600px]" style={{ background: 'linear-gradient(180deg, #7239c4 0px, #9670dc 160px, #e9defa 380px, #f8fafc 560px)' }}>

      {/* Loading Toast (top-right) */}
      {isLoading && (
        <div className="fixed top-4 right-4 z-[200] flex items-center gap-2.5 bg-blue-600 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg shadow-blue-200 animate-fade-in" style={{ backdropFilter: 'none' }}>
          <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin flex-shrink-0"></div>
          <span>
            {loadProgress.total > 0
              ? `กำลังโหลด... ${loadProgress.loaded.toLocaleString()} / ${loadProgress.total.toLocaleString()}`
              : 'กำลังโหลดข้อมูล...'}
          </span>
        </div>
      )}

      {showDue && (
        <div onClick={() => navigate('bills')} title="ดู Bills ทั้งหมด" style={{ order: -1 }} role="alert"
             className="lg:col-span-2 flex items-center gap-3 p-4 rounded-3xl bg-red-600 text-white shadow-lg cursor-pointer">
          <i data-lucide="bell-ring" className="w-7 h-7 shrink-0"></i>
          <div className="flex-1 min-w-0">
            <p className="text-lg font-bold">บิลถึงกำหนด {dueBills.length} รายการ</p>
            <p className="text-sm">{dueBills.map(r => `${r.name} (${BillsPage.whenLabel(r, bills.today)})`).join(', ')}</p>
          </div>
          <button type="button" onClick={ackBills} className="shrink-0 px-4 py-2 rounded-full bg-white text-red-700 font-bold shadow">รับทราบ</button>
        </div>
      )}

      {/* HEADER SECTION */}
      <div className="bg-white p-4 md:p-6 rounded-3xl shadow-sm border border-purple-100 flex flex-col gap-4 md:gap-6 lg:col-span-2">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
            <div className="p-2 md:p-3 bg-purple-600 text-white rounded-2xl shadow-lg flex-shrink-0">
              <i data-lucide="layout-dashboard" className="w-5 h-5 md:w-6 md:h-6"></i>
            </div>
            <div className="min-w-0">
              <h2 className="text-base md:text-xl font-black text-[#4A148C] tracking-tight truncate">Periodic</h2>
              <p className="text-[10px] font-bold text-slate-400 uppercase md:tracking-widest leading-none truncate">Health Monitor</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 md:gap-3 flex-shrink-0">
            <div className="flex items-center gap-1 md:gap-2">
              <button
                onClick={() => setShowTransfers(!showTransfers)}
                title={showTransfers ? 'แสดงรายการโอน' : 'ซ่อนรายการโอน'}
                aria-label={showTransfers ? 'แสดงรายการโอน' : 'ซ่อนรายการโอน'}
                className={`flex items-center justify-center gap-2 rounded-xl text-xs font-bold transition-all border shadow-sm ${showTransfers
                  ? 'bg-blue-500 text-white border-blue-500 shadow-blue-100'
                  : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  } w-8 h-8 md:w-auto md:px-3`}
              >
                <span key={showTransfers ? 'on' : 'off'} className="flex"><i data-lucide={showTransfers ? "eye" : "eye-off"} className="w-4 h-4"></i></span>
                <span className="hidden md:inline whitespace-nowrap">{showTransfers ? 'แสดงรายการโอน' : 'ซ่อนรายการโอน'}</span>
              </button>

              <button
                onClick={handleResetFilters}
                title="รีเซ็ตฟิลเตอร์"
                aria-label="รีเซ็ตฟิลเตอร์"
                className="flex items-center justify-center gap-2 w-8 h-8 md:w-auto md:px-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold transition-all border border-slate-200 shadow-sm"
              >
                <i data-lucide="rotate-ccw" className="w-4 h-4"></i>
                <span className="hidden md:inline whitespace-nowrap">รีเซ็ตฟิลเตอร์</span>
              </button>
            </div>

          {/* Metric Selector (Mobile & Tablet) */}
          <div className="flex bg-slate-100 p-0.5 rounded-full border border-slate-200">
            {[
              { m: 'Income', icon: 'arrow-down-left', title: 'ดูรายรับ (Income)' },
              { m: 'Expense', icon: 'arrow-up-right', title: 'ดูรายจ่าย (Expense)' },
              { m: 'Net', icon: 'scale', title: 'ดูรายรับเทียบรายจ่าย (Net)' }
            ].map(item => (
              <button
                key={item.m}
                onClick={() => setCurrentMetric(item.m)}
                title={item.title}
                aria-label={item.title}
                aria-pressed={currentMetric === item.m}
                className={`w-7 h-7 md:w-8 md:h-8 flex items-center justify-center rounded-full transition-all ${currentMetric === item.m ? 'bg-purple-600 text-white shadow-md' : 'text-slate-500'}`}
              >
                <i data-lucide={item.icon} className="w-3.5 h-3.5 md:w-4 md:h-4"></i>
              </button>
            ))}
          </div>
          </div>
        </div>

        {/* PERIOD & VIEW SELECTORS (small screens have them in the top bar) */}
        <div className="hidden lg:flex flex-row items-center justify-between gap-2 sm:gap-4 pt-2 border-t border-slate-50">
          {/* View Mode Toggle */}
          <div className="flex bg-slate-100 p-1 rounded-full border border-slate-200 shadow-inner justify-center">
            {['weekly', 'monthly', 'yearly'].map(m => (
              <button key={m} onClick={() => setViewMode(m)} className={`px-2 sm:px-4 md:px-5 py-1.5 rounded-full text-[10px] font-black transition-all flex-1 sm:flex-none ${viewMode === m ? 'bg-white text-[#4A148C] shadow-md' : 'text-slate-500'}`}>
                {m.toUpperCase()}
              </button>
            ))}
          </div>

        {/* Date Selector */}
          <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
            {/* Phones use the same controls in the fixed top bar, so they stay reachable while scrolling */}
            <div className="hidden lg:flex items-center gap-2">
              <button onClick={() => changePeriod(-1)} className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 shadow-sm active:scale-90 transition-transform">
                <i data-lucide="chevron-left" className="w-4 h-4"></i>
              </button>

              <span className="text-[11px] md:text-sm font-black text-[#4A148C] px-2 min-w-[100px] text-center whitespace-nowrap">{label}</span>

              <button onClick={() => changePeriod(1)} className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 shadow-sm active:scale-90 transition-transform">
                <i data-lucide="chevron-right" className="w-4 h-4"></i>
              </button>
            </div>

          </div>
        </div>
      </div>

      {/* APP CARDS: Summary, Accounts, Expenses chart, Budgets (order, visibility and contents come from OverviewCfg) */}
      <div onClick={() => navigate('summary')} title="ดู Summary ทั้งหมด" style={sectionStyle('summary')}
           className={`${appCard} cursor-pointer hover:shadow-md transition-shadow`}>
        <CardHeader title="Summary" cardKey="summary" />
        <div className={`grid gap-x-3 gap-y-5 ${summarySlots.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {/* called, not mounted: a component defined in render remounts every time and loses its lucide icons */}
          {summarySlots.map((s, i) => <React.Fragment key={i}>{MonthSummary({ month: s })}</React.Fragment>)}
        </div>
      </div>

      <div onClick={() => navigate('accounts')} title="ดูบัญชีทั้งหมด" style={sectionStyle('accounts')}
           className={`${appCard} cursor-pointer hover:shadow-md transition-shadow`}>
        <CardHeader title="Accounts" cardKey="accounts" />
        {accountRows.map(a => (
          <div key={a.name} onClick={e => openAccount(a.name, e)} className="flex items-center justify-between gap-3 py-2 border-t border-slate-200 first:border-0 hover:bg-slate-50">
            <div className="min-w-0">
              <p className="text-lg text-slate-800 truncate">{a.name}</p>
              <p className="text-sm text-slate-500">Last used: {a.lastUsed ? mdy(a.lastUsed) : '-'}</p>
            </div>
            <p className={`text-xl font-medium shrink-0 ${a.balance < 0 ? 'text-red-700' : 'text-green-700'}`}>฿{money2(a.balance)}</p>
          </div>
        ))}
      </div>

      <div onClick={openTransactionsFromCard} title="ดูรายการทั้งหมด" style={sectionStyle('last7')}
           className={`${appCard} cursor-pointer hover:shadow-md transition-shadow`}>
        <CardHeader title={chartTitle} cardKey="last7" />
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartBars} margin={{ top: 20, right: 4, left: 4, bottom: 0 }}>
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: '#334155' }} tick={{ fontSize: 10, fill: '#334155' }} interval={0} />
              <Tooltip formatter={(v) => money2(v)} cursor={{ fill: '#f1f5f9' }} />
              {chartMode !== 'income' && (
                <Bar dataKey="value" name="Expenses" fill="#f44336" radius={[8, 8, 0, 0]} isAnimationActive={false} cursor="pointer" onClick={openBarTransactions}
                     label={{ position: 'top', fontSize: 10, fill: '#334155', formatter: (v) => money2(v) }} />
              )}
              {chartMode !== 'expense' && (
                <Bar dataKey="income" name="Income" fill="#4caf50" radius={[8, 8, 0, 0]} isAnimationActive={false} cursor="pointer" onClick={openBarTransactions}
                     label={chartMode === 'income' ? { position: 'top', fontSize: 10, fill: '#334155', formatter: (v) => money2(v) } : false} />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div onClick={() => navigate('budgets')} title="ดู Budgets ทั้งหมด" style={sectionStyle('budgets')}
           className={`${appCard} cursor-pointer hover:shadow-md transition-shadow`}>
        <CardHeader title="Budgets" cardKey="budgets" />
        {budgetHtml
          ? <div className="-mx-4" dangerouslySetInnerHTML={{ __html: budgetHtml }} />
          : <p className="text-center text-slate-400 py-6">ยังไม่มีงบประมาณ</p>}
      </div>

      <div onClick={() => navigate('bills')} title="ดู Bills ทั้งหมด" style={bills.rows.length ? sectionStyle('bills') : { display: 'none' }}
           className={`${appCard} cursor-pointer hover:shadow-md transition-shadow`}>
        <CardHeader title="Upcoming bills" cardKey="bills" />
        {bills.rows.length === 0
          ? <p className="text-center text-slate-400 py-6">ไม่มีรายการเตือน</p>
          : bills.rows.slice(0, billsCfg.count).map(r => (
            <div key={`${r.source}-${r.id}`} onClick={r.source === 'card' ? e => { e.stopPropagation(); BillsPage.openFromOverview(bills, r); } : undefined} className={`flex items-center justify-between gap-3 py-2 border-t border-slate-200 first:border-0 ${isDue(r) ? '-mx-2 px-2 rounded-lg bg-red-50' : 'hover:bg-slate-50'}`}>
              <div className="min-w-0">
                <p className="text-lg text-slate-800 truncate">{r.name}</p>
                <p className="text-sm text-slate-500">{r.date.replace(/-/g, '/')}<span dangerouslySetInnerHTML={{ __html: BillsPage.whenBadge(r, bills.today) }} /></p>
              </div>
              <p className={`text-lg shrink-0 ${r.direction === 'income' ? 'text-green-700' : 'text-red-700'}`}>{BillsPage.amountText(r) || <span className="text-sm text-slate-500">{r.sub}</span>}</p>
            </div>
          ))}
      </div>

      {/* CHARTS ROW 1: Efficiency & Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:col-span-2" style={sectionStyle('charts1')}>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col h-[400px]">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl shadow-inner"><i data-lucide="scale" className="w-5 h-5"></i></div>
            <div>
              <h4 className="text-[#4A148C] font-black text-sm uppercase tracking-wide">Efficiency & Volume{metricChip(currentMetric)}</h4>
              <p className="text-[10px] text-slate-400 font-bold">{currentMetric} timeline</p>
            </div>
            {menuButton('effvol', 'ml-auto')}
          </div>
          <div className="flex-1 w-full h-full min-h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={efficiencyData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                <YAxis yAxisId="money" fontSize={10} axisLine={false} tickLine={false} tickFormatter={(v) => v.toLocaleString(undefined, { notation: 'compact' })} />
                <YAxis yAxisId="percent" hide={effCfg.savings === 'hide'} orientation="right" fontSize={10} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} formatter={(val, name) => name === "SavingsRate" ? [`${Number(val).toFixed(1)}%`, "Savings Rate"] : [Number(val).toLocaleString(), name]} contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)', padding: '12px' }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', paddingTop: '15px' }} />
                {currentMetric === 'Income' || currentMetric === 'Net' ? (
                  <Bar yAxisId="money" dataKey="Income" fill="#60d394" radius={[6, 6, 0, 0]} barSize={24} onClick={(d) => openDateBar(d, 'income')} cursor="pointer">
                    {efficiencyData.map((entry, index) => {
                      const isSelected = drillDown.date === entry.dateKey && drillDown.type === 'income';
                      const hasSpecificSelection = drillDown.date !== null || drillDown.type !== null;
                      // ถ้าไม่มีการเลือกในกราฟนี้เลย ให้เข้ม 100% แต่ถ้ามีการเลือกในกราฟนี้ ให้จางส่วนที่ไม่ใช่
                      return <Cell key={`cell-inc-${index}`} fillOpacity={isSelected ? 1 : (hasSpecificSelection ? 0.3 : 1)} />;
                    })}
                  </Bar>
                ) : null}
                {currentMetric === 'Expense' || currentMetric === 'Net' ? (
                  <Bar yAxisId="money" dataKey="Expense" fill="#ff686b" radius={[6, 6, 0, 0]} barSize={24} onClick={(d) => openDateBar(d, 'expense')} cursor="pointer">
                    {efficiencyData.map((entry, index) => {
                      const isSelected = drillDown.date === entry.dateKey && drillDown.type === 'expense';
                      const hasSpecificSelection = drillDown.date !== null || drillDown.type !== null;
                      return <Cell key={`cell-exp-${index}`} fillOpacity={isSelected ? 1 : (hasSpecificSelection ? 0.3 : 1)} />;
                    })}
                  </Bar>
                ) : null}
                {effCfg.savings === 'show' && <Line yAxisId="percent" type="monotone" dataKey="SavingsRate" name="SavingsRate" stroke="#7239c4" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 3, fill: '#7239c4' }} label={renderSavingsLabel} />}
                {effCfg.net === 'show' && <Line yAxisId="money" type="monotone" dataKey="Net" stroke="#4A148C" strokeWidth={2} dot={{ r: 3, fill: '#4A148C' }} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col h-[400px]">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl shadow-inner"><i data-lucide="trending-up" className="w-5 h-5"></i></div>
            <div>
              <h4 className="text-[#4A148C] font-black text-sm uppercase tracking-wide">Trend Analysis{metricChip('Expense')}</h4>
              <p className="text-[10px] text-slate-400 font-bold">Spending pattern across period</p>
            </div>
            {menuButton('trend', 'ml-auto')}
          </div>
          <div className="flex-1 w-full h-full min-h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              {viewMode === 'weekly' ? (
                <BarChart data={trendData} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                  <YAxis fontSize={10} axisLine={false} tickLine={false} tickFormatter={(v) => v >= 1000 ? (v / 1000) + 'k' : v} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(val) => Number(val).toLocaleString()} />
                  <ReferenceLine y={trendData[0]?.Average} stroke="#fb7185" strokeDasharray="3 3" label={{ position: 'right', value: 'AVG', fill: '#fb7185', fontSize: 10, fontWeight: 'bold' }} />
                  <Bar dataKey="Expense" radius={[4, 4, 0, 0]} barSize={30} onClick={(d) => openDateBar(d, 'expense')} cursor="pointer">
                    {trendData.map((entry, index) => (
                      <Cell key={`cell-weekly-${index}`} fill={entry.Expense > entry.Average ? '#fb7185' : '#2dd4bf'} />
                    ))}
                  </Bar>
                </BarChart>
              ) : viewMode === 'monthly' ? (
                <ComposedChart data={trendData} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}
                  style={{ cursor: 'pointer' }}
                  onClick={trendCfg.mode === 'weekly' ? undefined : e => {
                    const week = trendData[e?.activeTooltipIndex];
                    if (week) openDateBar(week, 'expense');
                  }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                  <YAxis fontSize={10} axisLine={false} tickLine={false} tickFormatter={(v) => v >= 1000 ? (v / 1000) + 'k' : v} />
                  <Tooltip formatter={(val) => Number(val).toLocaleString()} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }} />
                  <defs>
                    <linearGradient id="colorCumulative" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  {trendCfg.mode === 'weekly'
                    ? <Bar dataKey="CumulativeExpense" fill="#8b5cf6" radius={[4, 4, 0, 0]} barSize={30} onClick={(d) => openDateBar(d, 'expense')} cursor="pointer" name="Current Month" />
                    : <Area type="monotone" dataKey="CumulativeExpense" stroke="#8b5cf6" strokeWidth={3} fillOpacity={1} fill="url(#colorCumulative)" name="Current Month" />}
                  {trendCfg.prev === 'show' && <Line type="monotone" dataKey="PrevMonthCumulative" stroke="#94a3b8" strokeDasharray="5 5" dot={false} strokeWidth={2} name="Prev Month" />}
                  {trendCfg.budget === 'show' && <Line type="monotone" dataKey="BudgetPace" stroke="#3b82f6" strokeDasharray="5 5" dot={false} strokeWidth={2} name="Budget Pace" />}
                </ComposedChart>
              ) : (
                <ComposedChart data={trendData} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                  <YAxis fontSize={10} axisLine={false} tickLine={false} tickFormatter={(v) => v >= 1000 ? (v / 1000) + 'k' : v} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(val) => Number(val).toLocaleString()} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }} />
                  <Bar dataKey="Expense" radius={[4, 4, 0, 0]} barSize={25} onClick={(d) => openDateBar(d, 'expense')} cursor="pointer" name="This Year">
                    {trendData.map((entry, index) => (
                      <Cell key={`cell-yearly-${index}`} fill={entry.isTopMonth ? '#f59e0b' : '#c4b5fd'} />
                    ))}
                  </Bar>
                  {trendCfg.prev === 'show' && <Line type="monotone" dataKey="PrevYearExpense" stroke="#94a3b8" strokeDasharray="5 5" dot={{ r: 2 }} strokeWidth={2} name="Prev Year" />}
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* CHARTS ROW 2: Allocation, Rankings, Weights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:col-span-2" style={sectionStyle('charts2')}>
        <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-purple-50 flex flex-col lg:h-[420px]">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-[#4A148C] font-black text-xs uppercase tracking-widest opacity-80">Allocation{metricChip(sideName(allocCfg))}</h4>
            {menuButton('alloc', '')}
          </div>
          <div className="flex-1 grid grid-cols-4 gap-1" style={{ gridTemplateRows: `repeat(${ringItems.length > 8 ? 4 : 3}, minmax(78px, 1fr))` }}>
            <div className="relative flex items-center justify-center min-w-0 min-h-0" style={{ gridColumn: '2 / 4', gridRow: '2 / 4' }}>
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full -rotate-90">
                {ringItems.length === 0 && <circle cx="50" cy="50" r="40" fill="none" stroke="#e2e8f0" strokeWidth="14" />}
                {ringItems.map(d => (
                  <circle key={d.name} cx="50" cy="50" r="40" fill="none" stroke={d.color} strokeWidth="14" opacity={d.opacity} className="cursor-pointer"
                    strokeDasharray={`${Math.max(d.length - (ringItems.length > 1 ? 1 : 0), 0.5)} ${ringLength}`} strokeDashoffset={-d.start}
                    onClick={() => openSlice(d.name)}>
                    <title>{`${d.label} ${money2(d.value)} (${Math.round((d.value / ringTotal) * 100)}%)`}</title>
                  </circle>
                ))}
              </svg>
              <div className="relative text-center leading-tight pointer-events-none">
                <div className="text-sm font-bold text-rose-700">{money0(periodTotal('expense'))}</div>
                <div className="text-sm font-bold text-emerald-700">{money0(periodTotal('income'))}</div>
              </div>
            </div>
            {ringItems.map((d, i) => (
              <button key={d.name} type="button" onClick={() => openSlice(d.name)} title={d.label}
                className="flex flex-col items-center justify-center min-w-0 rounded-xl hover:bg-slate-50"
                style={{ gridColumn: RING_SLOTS[i][0], gridRow: RING_SLOTS[i][1], opacity: d.opacity }}>
                <span className="w-full truncate text-[11px] text-slate-600">{d.label}</span>
                <span className="my-0.5 w-9 h-9 rounded-full flex items-center justify-center text-white" style={{ background: d.color }}>
                  <span key={d.icon} className="flex" dangerouslySetInnerHTML={{ __html: `<i data-lucide="${d.icon}" class="w-5 h-5"></i>` }} />
                </span>
                <span className="w-full truncate text-[11px] font-bold" style={{ color: d.color }}>{money0(d.value)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-purple-50 flex flex-col h-[420px]">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-[#4A148C] font-black text-xs uppercase tracking-widest opacity-80">Category Rankings{metricChip(sideName(rankCfg))}</h4>
            {menuButton('catrank', '')}
          </div>
          <div className="flex-1 w-full h-full min-h-[320px]">
            {categoryRanking.rows.length === 0 ? <p className="text-center text-slate-400 py-6">ไม่มีข้อมูล</p> : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryRanking.rows} layout="vertical" margin={{ right: rankCfg.label === 'both' ? 60 : 30, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f8fafc" />
                <XAxis type="number" fontSize={10} axisLine={false} tickLine={false} />
                <YAxis dataKey="name" type="category" width={100} fontSize={10} axisLine={false} tickLine={false} interval={0} tick={{ fill: '#64748b' }} />
                <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(val) => Number(val).toLocaleString()} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} onClick={(d) => openGroupBar(rankCfg, t => categoryName(t, rankCfg.group), d.name)} cursor="pointer" barSize={rankCfg.top > 10 ? 14 : 22} isAnimationActive={false} label={renderRankingLabel(rankCfg.label, categoryRanking.total)}>
                  {categoryRanking.rows.map((entry, index) => {
                    const isSelected = drillDown.category === entry.name;
                    const hasSelection = drillDown.category !== null;
                    return <Cell key={`cell-${index}`} fill={BLUE_PALETTE[index % BLUE_PALETTE.length]} fillOpacity={isSelected ? 1 : (hasSelection ? 0.3 : 1)} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-purple-50 flex flex-col h-[420px]">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-[#4A148C] font-black text-xs uppercase tracking-widest opacity-80">Account Weights{metricChip(sideName(weightCfg))}</h4>
            {menuButton('accweight', '')}
          </div>
          <div className="flex-1 w-full h-full min-h-[320px]">
            {accountWeight.rows.length === 0 ? <p className="text-center text-slate-400 py-6">ไม่มีข้อมูล</p> : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={accountWeight.rows} layout="vertical" margin={{ right: weightCfg.label === 'both' ? 60 : 30, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f8fafc" />
                <XAxis type="number" fontSize={10} axisLine={false} tickLine={false} />
                <YAxis dataKey="name" type="category" width={100} fontSize={10} axisLine={false} tickLine={false} interval={0} tick={{ fill: '#64748b' }} />
                <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(val) => Number(val).toLocaleString()} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} onClick={(d) => openGroupBar(weightCfg, accountName, d.name)} cursor="pointer" barSize={weightCfg.top > 10 ? 14 : 22} isAnimationActive={false} label={renderRankingLabel(weightCfg.label, accountWeight.total)}>
                  {accountWeight.rows.map((entry, index) => {
                    const isSelected = drillDown.account === entry.name;
                    const hasSelection = drillDown.account !== null;
                    return <Cell key={`cell-${index}`} fill={ORANGE_PALETTE[index % ORANGE_PALETTE.length]} fillOpacity={isSelected ? 1 : (hasSelection ? 0.3 : 1)} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* RELATED TRANSACTIONS TABLE */}
      <div ref={tableRef} className="scroll-mt-20 bg-white p-6 rounded-3xl shadow-sm border border-purple-100 animate-fade-in lg:col-span-2" style={sectionStyle('table')}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <button type="button" onClick={() => openRows(tableRows, picked?.label || 'Related transactions')}
            className="flex items-center gap-3 text-left min-w-0" title="ดูทั้งหมดในหน้า Transactions">
            <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl">
              <i data-lucide="list" className="w-5 h-5"></i>
            </div>
            <div>
              <h4 className="text-[#4A148C] font-black text-sm uppercase tracking-wide">Related Transactions ›{!picked && metricChip(currentMetric)}</h4>
              <p className="text-[10px] text-slate-400 font-bold">
                {showAllTransactions ? `Showing all ${tableRows.length} entries` : `Showing top ${Math.min(10, tableRows.length)} of ${tableRows.length} entries`}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {[['date', 'calendar', 'เรียงตามวันที่'], ['amount', 'banknote', 'เรียงตามจำนวนเงิน'], ['entry', 'history', 'เรียงตามที่ใส่ล่าสุด']].map(([key, icon, label]) => {
              const active = sortConfig.key === key || (key === 'amount' && sortConfig.key === 'signed');
              return (
                <button key={key} type="button" onClick={() => requestSort(key)} title={label} aria-label={label}
                  className={`h-9 px-2 rounded-xl flex items-center gap-0.5 border transition-colors ${active ? 'bg-purple-600 text-white border-purple-600' : 'bg-purple-50 text-purple-600 border-purple-100'}`}>
                  <span className="flex"><i data-lucide={icon} className="w-4 h-4"></i></span>
                  <span className="w-3 text-xs font-black">{active ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</span>
                </button>
              );
            })}

          {tableRows.length > 10 && (
            <button
              onClick={() => setShowAllTransactions(!showAllTransactions)}
              className="px-4 py-2 bg-purple-50 text-purple-600 rounded-xl text-xs font-bold hover:bg-purple-100 transition-colors border border-purple-100"
            >
              {showAllTransactions ? 'Show Top 10 Only' : `Show All (${tableRows.length})`}
            </button>
          )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 mb-3">
          {picked ? (
            <button type="button" onClick={() => setPicked(null)} title="แสดงทั้งหมด"
              className="px-3 py-1.5 rounded-full bg-purple-600 text-white text-xs font-bold min-w-0">
              {picked.label} ✕
            </button>
          ) : <span></span>}
          <p className="text-xs font-bold text-slate-500 whitespace-nowrap">
            Total: <span className={tableTotal < 0 ? 'text-rose-700' : 'text-emerald-700'}>{tableTotal < 0 ? '-' : ''}฿{money2(Math.abs(tableTotal))}</span>
          </p>
        </div>

        <div className="overflow-x-auto hidden md:block">
          <table className="w-full text-left text-sm border-separate border-spacing-y-2">
            <thead>
              <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                <th className="px-4 py-2 cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('date')}>
                  Date {sortConfig.key === 'date' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="px-4 py-2 cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('type')}>
                  Type {sortConfig.key === 'type' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="px-4 py-2 cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('category')}>
                  Category {sortConfig.key === 'category' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="px-4 py-2 cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('account')}>
                  Account {sortConfig.key === 'account' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="px-4 py-2 cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('from_or_to')}>
                  From/To {sortConfig.key === 'from_or_to' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="px-4 py-2 cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('note')}>
                  Note {sortConfig.key === 'note' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="px-4 py-2 text-right cursor-pointer hover:text-purple-600 transition-colors" onClick={() => requestSort('amount')}>
                  Amount {['amount', 'signed'].includes(sortConfig.key) && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
              </tr>
            </thead>
            <tbody>
              {tableRows.slice(0, showAllTransactions ? tableRows.length : 10).map((t, idx) => (
                <tr
                  key={t.id || idx}
                  onClick={() => handleEditTransaction(t.id)}
                  className="bg-slate-50/50 hover:bg-slate-50 transition-colors rounded-xl group cursor-pointer"
                >
                  <td className="px-4 py-3 first:rounded-l-xl">
                    <span className="font-medium text-slate-600">{new Date(t.date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${t.type === 'income' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {t.type}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg flex items-center justify-center" style={{ backgroundColor: catColor(t) }}>
                        <i key={catIcon(t)} data-lucide={catIcon(t)} className="w-3.5 h-3.5 text-white"></i>
                      </div>
                      <span className="text-slate-700 font-bold">{(t.categories && t.categories.name) || 'อื่นๆ'}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-slate-500 text-xs font-medium">{(t.accounts && t.accounts.name) || '-'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-slate-600 text-xs font-bold">{t.from_or_to || '-'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-400 text-xs truncate max-w-[150px] italic">{t.note || '-'}</p>
                  </td>
                  <td className="px-4 py-3 text-right last:rounded-r-xl">
                    <span className={`font-black ${t.type === 'income' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {t.type === 'income' ? '+' : '-'}{formatMoney(t.amount)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* MOBILE LIST VIEW */}
        <div className="md:hidden space-y-3">
          {tableRows.slice(0, showAllTransactions ? tableRows.length : 10).map((t, idx) => (
            <div
              key={t.id || idx}
              onClick={() => handleEditTransaction(t.id)}
              className="bg-slate-50/50 p-4 rounded-2xl flex items-center gap-4 relative overflow-hidden active:scale-[0.98] transition-transform"
            >
              {/* Color Strip Indicator */}
              <div className={`absolute right-0 top-0 bottom-0 w-1.5 ${t.type === 'income' ? 'bg-emerald-500' : 'bg-rose-500'}`}></div>

              {/* Icon */}
              <div className="w-12 h-12 rounded-full flex-shrink-0 flex items-center justify-center shadow-sm"
                style={{ backgroundColor: catColor(t) }}>
                <i key={catIcon(t)} data-lucide={catIcon(t)} className="w-6 h-6 text-white"></i>
              </div>

              {/* Details */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-sm font-bold text-slate-800 truncate">
                    {(t.categories && t.categories.name) || 'อื่นๆ'}
                    {t.from_or_to && <span className="text-[11px] font-bold text-blue-600 ml-1"> • {t.from_or_to}</span>}
                    {t.note && <span className="text-[10px] font-normal text-slate-400 ml-1 italic truncate"> - {t.note}</span>}
                  </h5>
                  <span className={`text-sm font-black whitespace-nowrap ${t.type === 'income' ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {t.type === 'income' ? '+' : '-'}{formatMoney(t.amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <p className="text-xs text-slate-500 font-medium truncate">
                    {(t.accounts && t.accounts.name) || '-'}
                  </p>
                  <p className="text-[10px] text-slate-400 font-bold">
                    {new Date(t.date).toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  </p>
                </div>
              </div>
            </div>
          ))}
          {tableRows.length === 0 && (
            <div className="py-12 text-center text-slate-400 italic text-sm">
              No transactions found
            </div>
          )}
        </div>
      </div>

      {/* FLOATING ACTION BUTTON (FAB) */}
      <div className="fixed bottom-6 right-6 md:bottom-10 md:right-10 flex flex-col items-end gap-4 z-[100]">
        {/* Sub-menu options */}
        {isMenuOpen && (
          <div className="flex flex-col items-end gap-4 animate-fade-in-up pb-2">
            <button
              onClick={() => { QuickPage.open(); setIsMenuOpen(false); }}
              className="group flex items-center gap-3 transition-all active:scale-95 outline-none"
            >
              <span className="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100">
                บันทึกด่วน{QuickPage.count() ? ` (${QuickPage.count()})` : ''}
              </span>
              <div className="w-14 h-14 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-lg">
                <span className="flex items-center justify-center">
                  <i data-lucide="zap" className="w-7 h-7"></i>
                </span>
              </div>
            </button>

            <button
              onClick={() => { window.TransactionsPage?.openTemplates(); setIsMenuOpen(false); }}
              className="group flex items-center gap-3 transition-all active:scale-95 outline-none"
            >
              <span className="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-violet-500 group-hover:text-white transition-all duration-200">
                แม่แบบ
              </span>
              <div className="w-14 h-14 rounded-2xl bg-violet-500 text-white flex items-center justify-center shadow-lg group-hover:bg-violet-600 transition-all duration-200">
                <span className="flex items-center justify-center">
                  <i data-lucide="star" className="w-7 h-7"></i>
                </span>
              </div>
            </button>

            {/* 1. Transfer Money */}
            <button
              onClick={() => { handleQuickAdd('transfer'); setIsMenuOpen(false); }}
              className="group flex items-center gap-3 transition-all active:scale-95 outline-none"
            >
              <span className="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-blue-500 group-hover:text-white transition-all duration-200">
                Transfer money
              </span>
              <div className="w-14 h-14 rounded-2xl bg-blue-500 text-white flex items-center justify-center shadow-lg group-hover:bg-blue-600 group-hover:shadow-blue-200 transition-all duration-200">
                <span className="flex items-center justify-center">
                  <i data-lucide="arrow-right-left" className="w-7 h-7"></i>
                </span>
              </div>
            </button>

            {/* 2. Income */}
            <button
              onClick={() => { handleQuickAdd('income'); setIsMenuOpen(false); }}
              className="group flex items-center gap-3 transition-all active:scale-95 outline-none"
            >
              <span className="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-emerald-500 group-hover:text-white transition-all duration-200">
                Income
              </span>
              <div className="w-14 h-14 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-lg group-hover:bg-emerald-600 group-hover:shadow-emerald-200 transition-all duration-200">
                <span className="flex items-center justify-center">
                  <i data-lucide="plus" className="w-8 h-8"></i>
                </span>
              </div>
            </button>

            {/* 3. Expense */}
            <button
              onClick={() => { handleQuickAdd('expense'); setIsMenuOpen(false); }}
              className="group flex items-center gap-3 transition-all active:scale-95 outline-none"
            >
              <span className="bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl text-sm font-bold text-slate-600 shadow-lg border border-slate-100 group-hover:bg-rose-500 group-hover:text-white transition-all duration-200">
                Expense
              </span>
              <div className="w-14 h-14 rounded-2xl bg-rose-500 text-white flex items-center justify-center shadow-lg group-hover:bg-rose-600 group-hover:shadow-rose-200 transition-all duration-200">
                <span className="flex items-center justify-center">
                  <i data-lucide="minus" className="w-8 h-8"></i>
                </span>
              </div>
            </button>
          </div>
        )}

        {/* Main Toggle Button */}
        <button
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          className={`w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center text-white shadow-2xl transition-all duration-300 active:scale-90 ${isMenuOpen
              ? 'bg-blue-500 rotate-0 shadow-blue-200'
              : 'bg-purple-600 rotate-0 hover:bg-purple-700'
            }`}
        >
          <span key={isMenuOpen ? "icon-x" : "icon-plus"} className="flex items-center justify-center">
            <i
              data-lucide={isMenuOpen ? "x" : "plus"}
              className={`w-8 h-8 md:w-9 md:h-9 transition-transform duration-300 ${isMenuOpen ? 'scale-110' : ''}`}
            ></i>
          </span>
        </button>

        {/* Backdrop overlay when menu is open */}
        {isMenuOpen && (
          <div
            className="fixed inset-0 bg-slate-900/20 backdrop-blur-[2px] z-[-1] transition-opacity"
            onClick={() => setIsMenuOpen(false)}
          ></div>
        )}
      </div>
    </div>
  );
};

// Expose vanilla interface
window.OverviewPage = {
  _cachedData: null,
  savedView: null,
  restoreView: false,
  billsAck: null,

  // The view (period, mode, scroll) Overview had when the user left it; only handed back once, after Back from Transactions
  takeSavedView() {
    const view = this.restoreView ? this.savedView : null;
    this.restoreView = false;
    return view;
  },
  async init(container, userId) {
    container.innerHTML = `
      <div id="overview-loading" class="flex flex-col items-center justify-center min-h-[60vh] text-slate-500">
        <div class="relative mb-6">
          <div class="w-16 h-16 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin"></div>
          <div class="absolute inset-0 flex items-center justify-center">
             <i data-lucide="database" class="w-6 h-6 text-blue-600"></i>
          </div>
        </div>
        <h3 class="text-lg font-bold text-slate-700 mb-2">กำลังเตรียมข้อมูลแดชบอร์ด</h3>
        <p class="text-sm text-slate-400 mb-4" id="overview-progress-text">กำลังเริ่มต้นดึงข้อมูล...</p>
        <div class="w-64 h-2 bg-slate-100 rounded-full overflow-hidden">
          <div id="overview-progress-bar" class="h-full bg-blue-600 transition-all duration-300" style="width: 0%"></div>
        </div>
      </div>
      <div id="overview-react-root" class="hidden"></div>
    `;

    if (window.lucide) lucide.createIcons();

    const rootElement = document.getElementById('overview-react-root');
    const loadingEl = document.getElementById('overview-loading');
    const progressText = document.getElementById('overview-progress-text');
    const progressBar = document.getElementById('overview-progress-bar');

    try {
      const today = new Date();
      const firstDay = toLocalDateStr(new Date(today.getFullYear(), today.getMonth(), 1));
      const lastDay = toLocalDateStr(new Date(today.getFullYear(), today.getMonth() + 1, 0));

      const updateProgress = (loaded, total) => {
        const percent = total > 0 ? Math.round((loaded / total) * 100) : 0;
        if (progressText) progressText.textContent = `กำลังโหลดรายการธุรกรรมเดือนนี้... ${loaded.toLocaleString()} / ${total.toLocaleString()} (${percent}%)`;
        if (progressBar) progressBar.style.width = `${percent}%`;
      };

      const [txRes, accRes, catRes] = await Promise.all([
        DB.getTransactions(userId, {
          dateFrom: firstDay,
          dateTo: lastDay,
          sortBy: 'date',
          limit: 10000,
          onProgress: updateProgress
        }),
        DB.getAccounts(userId),
        DB.getCategories(userId)
      ]);

      const transactions = txRes.data || [];
      const accounts = accRes || [];
      const categories = catRes || [];
      this._cachedData = { transactions, accounts, categories };

      if (loadingEl) loadingEl.remove();
      if (rootElement) rootElement.classList.remove('hidden');

      const scroll = this.restoreView ? this.savedView?.scroll : 0;
      const root = ReactDOM.createRoot(rootElement);
      root.render(<OverviewDashboard userId={userId} initialTransactions={transactions} allAccounts={accounts} allCategories={categories} />);

      setTimeout(() => { if (window.lucide) lucide.createIcons(); }, 100);
      if (scroll) [400, 1200].forEach(ms => setTimeout(() => window.scrollTo(0, scroll), ms));
    } catch (e) {
      console.error(e);
      container.innerHTML = `<div class="p-8 text-center text-red-700">Error loading Overview: ${e.message}</div>`;
    }
  },

  viewTxSpecial(mode, dateRange) {
    if (typeof TransactionsPage === 'undefined') return navigate('transactions');
    const toISO = (d) => toLocalDateStr(d);
    const firstDay = toISO(dateRange.start);
    const lastDay = toISO(dateRange.end);

    Object.assign(TransactionsPage.filters, {
      type: null, accountId: null, categoryId: null, search: null, showSearch: true,
      page: 1, dateFrom: firstDay, dateTo: lastDay, selectedYear: dateRange.start.getFullYear()
    });

    if (mode === 'income') TransactionsPage.filters.type = 'income';
    else if (mode === 'expense') TransactionsPage.filters.type = 'expense';
    else if (mode === 'investment') {
      const ids = (this._cachedData && this._cachedData.accounts ? this._cachedData.accounts : []).filter(a => ['investment', 'mutual_fund', 'stock', 'gold'].includes(a.type)).map(a => a.id);
      TransactionsPage.filters.accountId = ids.length ? ids : 'NONE';
    } else if (mode === 'credit') {
      const ids = (this._cachedData && this._cachedData.accounts ? this._cachedData.accounts : []).filter(a => a.type === 'credit_card').map(a => a.id);
      TransactionsPage.filters.accountId = ids.length ? ids : 'NONE';
    }
    navigate('transactions');
  }
};
