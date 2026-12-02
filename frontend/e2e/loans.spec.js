/**
 * Loans end to end: an employee asks for a salary advance; HR sees it waiting on them and forwards it;
 * the Super Admin approves it with a transfer reference; the ledger shows it with names on the review
 * trail; a repayment is recorded; the employee sees what they still owe.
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

async function review(page, decision, comment, extra) {
  await page.goto('/loans/approvals');
  const row = page.locator('li').filter({ hasText: 'Kamran Colleague' });
  await row.getByRole('button', { name: 'Review' }).click();
  const dlg = page.getByRole('dialog', { name: /Review ADV-/ });
  if (extra) await extra(dlg);
  await dlg.getByLabel('Note for the record').fill(comment);
  await dlg.getByRole('button', { name: decision }).click();
  await expect(dlg).toHaveCount(0);
}

test.describe.serial('Loans E2E', () => {
  test('employee asks for a salary advance and sees it in review', async ({ page }) => {
    await login(page, 'colleague');
    await page.goto('/loans');
    await expect(page.getByRole('heading', { level: 1, name: 'My loans & advances' })).toBeVisible();
    await expect(page.getByText('What you can borrow')).toBeVisible();

    await page.getByRole('button', { name: 'Apply for borrowing' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Apply for borrowing' });
    await dlg.locator('#loan-amount').fill('20000');
    await dlg.locator('#loan-tenure').selectOption('2');
    await expect(dlg.getByText('PKR 10,000', { exact: true })).toBeVisible(); // deducted each month
    // Typed key by key: the field must keep focus while the form re-renders
    await dlg.locator('#loan-reason').click();
    await page.keyboard.type('Hospital bill for my father');
    await expect(dlg.locator('#loan-reason')).toHaveValue('Hospital bill for my father');
    await expect(dlg.locator('#loan-reason')).toBeFocused();
    await dlg.getByRole('button', { name: 'Send request' }).click();
    await expect(dlg).toHaveCount(0);

    await expect(page.getByRole('heading', { name: 'In review' })).toBeVisible();
    await page.getByRole('button', { name: /ADV-/ }).click();
    await expect(page.getByRole('button', { name: 'Withdraw request' })).toBeVisible();
  });

  test('HR finds it waiting on them and forwards it', async ({ page }) => {
    await login(page, 'hr');
    await review(page, 'Forward', 'Salary and attendance verified');
    await expect(page.getByText('Nothing is waiting on you')).toBeVisible();
  });

  test('Super Admin approves it with a transfer reference', async ({ page }) => {
    await login(page, 'sa');
    await review(page, /Approve PKR 20,000/, 'Approved', async (dlg) => {
      await expect(dlg.getByText('HR (Hira HR): Salary and attendance verified')).toBeVisible();
      await dlg.getByLabel(/Transfer reference/).fill('IBFT-LN-E2E');
    });
  });

  test('the ledger shows the loan, names the reviewers, and records a repayment', async ({ page }) => {
    await login(page, 'sa');
    await page.goto('/loans/ledger');
    await expect(page.getByRole('heading', { level: 1, name: 'Company ledger' })).toBeVisible();
    await expect(page.getByText('Lending and recovery')).toBeVisible();
    await expect(page.getByText('Expected recoveries')).toBeVisible();

    const row = page.locator('tbody tr').filter({ hasText: 'Kamran Colleague' });
    await expect(row).toContainText('Repaying');
    await row.getByRole('button', { name: /Details of/ }).click();
    const detail = page.getByRole('dialog', { name: 'Kamran Colleague' });
    await detail.getByRole('tab', { name: 'Review trail' }).click();
    await expect(detail.getByText('Hira HR')).toBeVisible();
    await detail.getByRole('tab', { name: 'Borrower' }).click();
    await expect(detail.getByText(/IBFT-LN-E2E/)).toBeVisible();
    await page.keyboard.press('Escape');

    await row.getByRole('button', { name: 'Record repayment' }).click();
    const pay = page.getByRole('dialog', { name: 'Record a repayment' });
    await pay.getByRole('button', { name: 'One installment' }).click();
    await pay.locator('#prepay-ref').fill('FT-LN-E2E');
    await pay.getByRole('button', { name: 'Record PKR 10,000' }).click();
    await expect(pay).toHaveCount(0);
    await expect(row).toContainText('50%');
  });

  test('the employee sees what they still owe', async ({ page }) => {
    await login(page, 'colleague');
    await page.goto('/loans');
    await expect(page.getByText('You owe the company')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Being repaid' })).toBeVisible();
    await expect(page.getByText('50% repaid')).toBeVisible();
    // Employees have no access to the ledger
    await page.goto('/loans/ledger');
    await expect(page.getByRole('heading', { level: 1, name: 'Company ledger' })).toHaveCount(0);
  });
});
