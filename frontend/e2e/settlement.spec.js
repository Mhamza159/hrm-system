/**
 * Exit settlement end to end: HR prepares a settlement for someone on notice (amounts from the
 * server), adds a reasoned adjustment and sends it; HR cannot approve; Super Admin approves with
 * a clearance override and records payment; the employee sees their settlement.
 * Needs the isolated e2e backend (node src/scripts/e2eEncashmentServer.js).
 */
import { test, expect } from '@playwright/test';

const PASSWORD = 'E2e-Pass-2026!';
async function login(page, who) {
  await page.goto('/login');
  await page.locator('#email').fill(`${who}@e2e.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
}

test.describe.serial('Exit settlement E2E', () => {
  test('HR prepares a settlement from the ready list, adjusts it and sends it for approval', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/payroll/settlement');
    await expect(page.getByRole('heading', { level: 1, name: 'Exit settlements' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();

    const ready = page.locator('li').filter({ hasText: 'Lina Leaver' });
    await expect(ready).toContainText('Resignation');
    await expect(ready).toContainText('Not started'); // no offboarding checklist yet
    await ready.getByRole('button', { name: 'Start settlement' }).click();

    const dlg = page.getByRole('dialog', { name: 'Settle Lina Leaver' });
    await expect(dlg.getByText('Waive the notice period')).toBeVisible();
    await dlg.getByRole('button', { name: 'Prepare settlement' }).click();

    await expect(page).toHaveURL(/\/payroll\/settlement\/[a-f0-9]{24}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Lina Leaver' })).toBeVisible();
    await expect(page.getByText('Settlement statement')).toBeVisible();
    await expect(page.getByText('Notice period not served')).toBeVisible();
    await expect(page.getByText('Gratuity', { exact: true })).toBeVisible();

    // A manual line needs a reason
    await page.getByLabel('Name', { exact: true }).fill('Income tax on gratuity');
    await page.getByLabel('Amount in PKR').fill('2500');
    const add = page.getByRole('button', { name: 'Add', exact: true });
    await expect(add).toBeDisabled();
    await page.getByLabel('Reason', { exact: true }).fill('Advised by finance');
    await add.click();
    await expect(page.getByText('Adjustment by Hira HR')).toBeVisible();

    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page.getByText('Awaiting approval').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0); // HR has no payroll.approve
    await expect(page.getByText(/Figures are locked/)).toBeVisible();
  });

  test('Super Admin approves with a clearance override and records the payment', async ({ page }) => {
    await login(page, 'sa');
    await page.goto('/payroll/settlement');
    await page.getByLabel('Search settlements').fill('Lina');
    const row = page.locator('tbody tr').filter({ hasText: 'Lina Leaver' });
    await expect(row).toContainText('Awaiting approval');
    await row.getByRole('link', { name: /Open/ }).click();

    await page.getByRole('button', { name: 'Approve' }).click();
    const dlg = page.getByRole('dialog', { name: /Approve PKR/ });
    await expect(dlg.getByText('Clearance is not complete')).toBeVisible();
    const approve = dlg.getByRole('button', { name: 'Approve' });
    await expect(approve).toBeDisabled();
    await dlg.getByLabel('Reason for approving without full clearance').fill('Laptop returned in person');
    await approve.click();
    await expect(page.getByText('Approved, unpaid').first()).toBeVisible();
    await expect(page.getByText(/Approved without full clearance/)).toBeVisible();

    const pay = page.getByRole('button', { name: 'Mark as paid' });
    await expect(pay).toBeDisabled(); // bank transfer needs a reference
    await page.getByLabel('Reference').fill('IBFT-FS-E2E');
    await pay.click();
    await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('IBFT-FS-E2E', { exact: true })).toBeVisible();    await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  });

  test('the employee sees their paid settlement on My Payslips', async ({ page }) => {
    await login(page, 'leaver');
    await page.goto('/payroll/my-payslips');
    await expect(page.getByText('Your final settlement')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Statement' })).toBeVisible();
    await page.goto('/payroll/settlement');
    await expect(page.getByRole('heading', { level: 1, name: 'Exit settlements' })).toHaveCount(0);
  });
});
