// playwright-cli -s=manual open http://localhost:3000/dashboard?dev=1
// playwright-cli -s=manual run-code --filename=docs/manual/capture.js
async page => {
  const dir = 'docs/manual/images';
  await page.setViewportSize({ width: 420, height: 900 });
  const load = async () => {
    await page.goto('about:blank');
    await page.goto('http://localhost:3000/dashboard?dev=1#overview');
    await page.click('#mock-data-button');
    await page.getByRole('heading', { name: 'Summary' }).waitFor();
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#mock-data-button{display:none!important}' });
  };
  const shot = (name, options = {}) => page.screenshot({ path: `${dir}/${name}.png`, ...options });
  const card = async (name, title) => {
    const box = page.locator(`xpath=//h4[normalize-space()="${title}" or starts-with(normalize-space(),"${title}")]/ancestor::div[contains(@class,"rounded-")][1]`).first();
    await box.scrollIntoViewIfNeeded();
    // keep the card clear of the fixed top bar and the add button
    await box.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(500);
    await box.screenshot({ path: `${dir}/${name}.png`, style: 'header, button[class*="md:w-16"] { visibility: hidden !important; transition: none !important }' });
  };

  await load();
  await shot('overview-top');
  await page.locator('xpath=//h2[.="Periodic"]/ancestor::div[contains(@class,"rounded-3xl")][1]').screenshot({ path: `${dir}/overview-header.png` });
  await card('overview-summary', 'Summary');
  await page.evaluate(() => window.scrollTo(0, 0));
  // a finished month fills the charts; early in a month they are nearly empty
  await page.getByRole('button', { name: 'Previous period' }).click();
  await page.waitForTimeout(2000);
  await card('overview-bills', 'Upcoming bills');
  await card('overview-accounts', 'Accounts');
  await card('overview-chart', 'Expenses - Last');
  await card('overview-budgets', 'Budgets');
  await card('overview-effvol', 'Efficiency');
  await card('overview-trend', 'Trend Analysis');
  await card('overview-alloc', 'Net Allocation');
  await card('overview-catrank', 'Category Rankings');
  await card('overview-accweight', 'Account Weights');
  await card('overview-table', 'Related Transactions');
  await page.getByRole('button', { name: 'Groceries' }).first().click();
  await page.waitForTimeout(1500);
  await card('overview-table-filtered', 'Related Transactions');

  await load();
  await page.getByRole('button', { name: 'Options' }).first().click();
  await shot('overview-menu');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await shot('overview-edit-summary');
  await page.getByRole('button', { name: 'CANCEL' }).click();

  await load();
  await page.locator('header button').first().click();
  await page.waitForTimeout(600);
  await shot('overview-sidebar');

  await load();
  await page.locator('button[class*="md:w-16"]').click();
  await page.waitForTimeout(600);
  await shot('overview-add');
}
