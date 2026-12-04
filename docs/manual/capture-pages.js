// playwright-cli -s=manual open http://localhost:3000/dashboard?dev=1
// playwright-cli -s=manual run-code --filename=docs/manual/capture-pages.js
async page => {
  const dir = 'docs/manual/images';
  await page.setViewportSize({ width: 420, height: 900 });
  const load = async name => {
    await page.goto('about:blank');
    await page.goto('http://localhost:3000/dashboard?dev=1#overview');
    await page.click('#mock-data-button');
    await page.waitForTimeout(2500);
    await page.addStyleTag({ content: '#mock-data-button{display:none!important}' });
    await page.evaluate(n => navigate(n, false), name);
    await page.waitForTimeout(2000);
  };
  const failed = [];
  // [image name, page, script that opens the view]
  const views = [
    ...['transactions', 'accounts', 'investments', 'creditcards', 'schedules', 'bills', 'budgets', 'summary', 'reports', 'forecast', 'preferences', 'settings'].map(p => [p, p, '']),
    ['transactions-search', 'transactions', 'TransactionsPage.openSearch()'],
    ['transactions-filter', 'transactions', 'TransactionsPage.openFilter()'],
    ['transactions-more', 'transactions', 'TransactionsPage.toggleMoreMenu()'],
    ['transactions-edit', 'transactions', "document.querySelector('[onclick*=handleRowClick]').click()"],
    ['transactions-add', 'transactions', 'TransactionsPage.toggleQuickAddMenu()'],
    // mock data has no 'Ake Cash'; the sample card message is made up
    ['transactions-quick', 'transactions', "QuickPage.CASH_ACCOUNT = 'Wallet'; localStorage.removeItem(QuickPage.STORE); QuickPage.open().then(() => { document.getElementById('quick-text').value = 'Your credit card 1111 spends 940 THB at 02/12,18:55 at BANGCHAK DEMO    CITY        THA.'; QuickPage.add(); })"],
    ['accounts-options', 'accounts', "document.querySelector('[onclick*=openOptions]').click()"],
    ['accounts-details', 'accounts', "document.querySelector('[onclick*=openDetails]').click()"],
    ['investments-detail', 'investments', "InvestmentsPage.openBondModal(10)"],
    ['creditcards-options', 'creditcards', "document.querySelector('[onclick*=openOptions]').click()"],
    ['creditcards-details', 'creditcards', "document.querySelector('[onclick*=openDetails]').click()"],
    ['creditcards-payment', 'creditcards', "document.querySelector('[onclick*=openPaymentModal]').click()"],
    ['schedules-details', 'schedules', 'SchedulesPage.openDetails(1)'],
    ['schedules-form', 'schedules', 'SchedulesPage.openForm()'],
    ['bills-options', 'bills', 'BillsPage.openOptions(0)'],
    ['bills-form', 'bills', 'BillsPage.openForm()'],
    ['budgets-options', 'budgets', 'BudgetsPage.openBudgetOptions(1)'],
    ['budgets-form', 'budgets', 'BudgetsPage.openBudgetForm()'],
    ['budgets-recommend', 'budgets', "BudgetsPage.switchTab('recommend')"],
    ['budgets-compare', 'budgets', "BudgetsPage.switchTab('compare')"],
    ['summary-categories', 'summary', "SummaryPage.setTab('categories')"],
    ['summary-month', 'summary', 'SummaryPage.showMonthOptions(2026, 10)'],
    ['preferences-categories', 'preferences', "PreferencesPage.go('categories')"],
    ['preferences-templates', 'preferences', "PreferencesPage.go('templates')"],
    ['preferences-overview', 'preferences', "PreferencesPage.go('overview')"],
    ['preferences-newtx', 'preferences', "PreferencesPage.go('newtx')"],
    ['preferences-transactions', 'preferences', "PreferencesPage.go('transactions')"],
    ['settings-backup', 'settings', "SettingsPage.go('backup')"],
    ['settings-accounts', 'settings', "SettingsPage.go('accounts')"]
  ];
  for (const [name, p, script] of views) {
    try {
      await load(p);
      if (script) await page.evaluate(s => { (0, eval)(s); }, script);
      await page.waitForTimeout(1200);
      // the backup page prints the owner's e-mail address
      await page.evaluate(() => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) walk.currentNode.nodeValue = walk.currentNode.nodeValue.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, 'your-email@example.com');
      });
      await page.screenshot({ path: `${dir}/${name}.png` });
    } catch (e) { failed.push(`${name}: ${e.message.slice(0, 150)}`); }
  }
  return failed;
}
