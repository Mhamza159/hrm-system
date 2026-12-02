/**
 * Expenses end to end: an employee claims a taxi with a receipt and a meal without one, then
 * withdraws the meal; HR reviews the taxi with the receipt beside it, approves less than claimed
 * and pays it; the report and the categories page reflect it; the employee sees it paid.
 * Needs the isolated e2e backend (node src/scripts/e2eEncashmentServer.js).
 */
import { test, expect } from '@playwright/test';

const PASSWORD = 'E2e-Pass-2026!';
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function login(page, who) {
  await page.goto('/login');
  await page.locator('#email').fill(`${who}@e2e.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
}

async function newClaim(page, { category, amount, description, receipt }) {
  await page.getByRole('button', { name: 'New claim' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'New expense claim' });
  await dlg.getByText(category, { exact: true }).click();
  await dlg.locator('#expense-amount').fill(String(amount));
  // Typed key by key: the field must keep focus while the form re-renders
  await dlg.locator('#expense-description').click();
  await page.keyboard.type(description);
  await expect(dlg.locator('#expense-description')).toBeFocused();
  if (receipt) await dlg.locator('#expense-receipt').setInputFiles({ name: 'taxi.png', mimeType: 'image/png', buffer: PNG });
  await dlg.getByRole('button', { name: /^Submit/ }).click();
  await expect(dlg).toHaveCount(0);
}

test.describe.serial('Expenses E2E', () => {
  test('employee claims a taxi with a receipt, a meal without one, and withdraws the meal', async ({ page }) => {
    await login(page, 'emp');
    await page.goto('/expenses');
    await expect(page.getByRole('heading', { level: 1, name: 'My expenses' })).toBeVisible();
    await expect(page.getByText('Your limits this month')).toBeVisible();

    // A receipt is required for Travel: the form refuses to send without one
    await page.getByRole('button', { name: 'New claim' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'New expense claim' });
    await dlg.getByText('Travel', { exact: true }).click();
    await dlg.locator('#expense-amount').fill('5000');
    await dlg.locator('#expense-description').fill('Taxi to client office');
    await dlg.getByRole('button', { name: /^Submit/ }).click();
    await expect(dlg.getByText('A receipt is required for Travel.')).toBeVisible();
    await page.keyboard.press('Escape');

    await newClaim(page, { category: 'Travel', amount: 5000, description: 'Taxi to client office in Gulberg', receipt: true });
    await newClaim(page, { category: 'Team meals', amount: 1800, description: 'Lunch with the vendor team' });

    await page.getByRole('button', { name: /Open EXP-/ }).filter({ hasText: 'Team meals' }).click();
    await page.getByRole('button', { name: 'Withdraw claim' }).click();
    await page.getByLabel('Reason for withdrawing (optional)').fill('Vendor paid for it');
    await page.getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(page.getByRole('button', { name: /Open EXP-/ }).filter({ hasText: 'Team meals' })).toContainText('Withdrawn');
  });

  test('HR reviews the taxi next to its receipt, approves less than claimed and pays it', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/expenses/approvals');
    await expect(page.getByRole('heading', { level: 1, name: 'Expense approvals' })).toBeVisible();
    const row = page.locator('li').filter({ hasText: 'Ehsan Employee' }).filter({ hasText: 'Travel' });
    await row.getByRole('button', { name: 'Review' }).click();

    const dlg = page.getByRole('dialog', { name: /Review EXP-/ });
    await expect(dlg.getByRole('img', { name: /Receipt for EXP-/ })).toBeVisible(); // loaded through the private endpoint
    await dlg.locator('#approve-amount').fill('4500');
    await dlg.getByLabel('Note').fill('Return leg was personal');
    await dlg.getByRole('button', { name: 'Approve PKR 4,500' }).click();
    await expect(dlg).toHaveCount(0);

    await page.getByRole('tab', { name: /To pay/ }).click();
    const payRow = page.locator('li').filter({ hasText: 'Ehsan Employee' }).filter({ hasText: 'Travel' });
    await payRow.getByRole('button', { name: 'Pay' }).click();
    const pay = page.getByRole('dialog', { name: /Pay EXP-/ });
    await pay.getByLabel('Payment reference').fill('IBFT-EXP-E2E');
    await pay.getByRole('button', { name: 'Mark PKR 4,500 as paid' }).click();
    await expect(pay).toHaveCount(0);
  });

  test('the report and the categories page reflect the claims', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/expenses/reports?from=' + new Date().toISOString().slice(0, 7));
    await expect(page.getByRole('heading', { level: 1, name: 'Expense reports' })).toBeVisible();
    await expect(page.getByText('Spending by month')).toBeVisible();
    await expect(page.getByText('Where claims stand')).toBeVisible();
    const claims = page.locator('#expense-claims');
    await expect(claims.locator('tbody tr').filter({ hasText: 'Ehsan Employee' }).filter({ hasText: 'Travel' })).toContainText('Paid');
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeEnabled();

    await page.goto('/expenses/categories');
    await expect(page.getByRole('heading', { level: 1, name: 'Categories and limits' })).toBeVisible();
    await page.getByRole('button', { name: 'Open Travel' }).click();
    await expect(page.getByRole('dialog', { name: 'Travel' }).getByText('Claimed this month')).toBeVisible();
  });

  test('the employee sees the taxi paid and cannot open approvals', async ({ page }) => {
    await login(page, 'emp');
    await page.goto('/expenses');
    await expect(page.getByText('Paid back')).toBeVisible();
    await page.getByRole('tab', { name: /^Paid/ }).click();
    await page.getByRole('button', { name: /Open EXP-/ }).filter({ hasText: 'Travel' }).click();
    const detail = page.getByRole('dialog', { name: 'Travel claim' });
    await expect(detail.getByText(/of the PKR 5,000 claimed was not approved/)).toBeVisible();
    await detail.getByRole('tab', { name: 'Details' }).click();
    await expect(detail.getByText('IBFT-EXP-E2E')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/expenses/approvals');
    await expect(page.getByRole('heading', { level: 1, name: 'Expense approvals' })).toHaveCount(0);
  });
});
