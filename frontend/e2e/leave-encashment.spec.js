/**
 * Leave Encashment: RBAC/PBAC visibility and the full claim lifecycle, in a real browser.
 * Needs the isolated e2e backend (seeded users below) on :5055. See playwright.config.js.
 */
import { test, expect } from '@playwright/test';

const PASSWORD = 'E2e-Pass-2026!';
const ENCASH_LINK = 'a[href="/leaves/encashment"]';

async function login(page, who) {
  await page.goto('/login');
  await page.locator('#email').fill(`${who}@e2e.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 }); // remote DB + cold dev server can be slow on the first sign-in
}

async function openEncashment(page) {
  await page.goto('/leaves/encashment');
  await expect(page.getByRole('heading', { level: 1, name: 'Leave Encashment' })).toBeVisible();
  // wait for the registry to settle (table or empty state)
  await expect(page.locator('table, h4').first()).toBeVisible();
}

const rowFor = (page, text) => page.locator('tbody tr').filter({ hasText: text });

test.describe.serial('Leave Encashment E2E', () => {
  test('Employee: can request with the real salary rate, sees only own claims, never Approve/Reject, can withdraw', async ({ page }) => {
    await login(page, 'emp');
    await page.goto('/leaves/my');
    await expect(page.locator(ENCASH_LINK).first()).toBeAttached();

    await openEncashment(page);
    await expect(page.getByRole('button', { name: 'Request Encashment' })).toBeVisible();
    await expect(page.getByText('Kamran Colleague')).toHaveCount(0); // a colleague's claims are not visible
    await expect(page.getByRole('button', { name: /^Approve$/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Request Encashment' }).click();
    await expect(page.getByRole('heading', { name: 'Request Leave Encashment' })).toBeVisible();
    // Basic 90,000 / 30 = PKR 3,000 per day (from the active salary structure, not a made-up rate)
    await expect(page.getByText('PKR 3,000', { exact: true })).toBeVisible();
    await page.locator('input[type="number"]').fill('2');
    await page.getByRole('button', { name: 'Submit Encashment Claim' }).click();
    await expect(page.getByRole('heading', { name: 'Request Leave Encashment' })).toBeHidden();

    const mine = rowFor(page, 'Ehsan Employee');
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText('PKR 6,000');
    await expect(mine.getByRole('button', { name: /Approve/ })).toHaveCount(0);

    await mine.getByRole('button', { name: /Withdraw/ }).click();
    await page.locator('textarea').last().fill('Will take the leave instead');
    await page.getByRole('button', { name: 'Confirm Withdrawal' }).click();
    await page.getByRole('button', { name: /Withdrawn/ }).click();
    await expect(rowFor(page, 'Ehsan Employee')).toContainText(/Withdrawn|Cancelled/i);
  });

  test('HR Manager: sees everyone, can approve and reject others, but not their own claim', async ({ page }) => {
    await login(page, 'hr');
    await openEncashment(page);

    await expect(rowFor(page, 'Kamran Colleague')).toHaveCount(2);
    const own = rowFor(page, 'Hira HR');
    await expect(own).toHaveCount(1);
    await expect(own.getByRole('button', { name: /Approve/ })).toHaveCount(0);
    await expect(own.getByRole('button', { name: /Reject/ })).toHaveCount(0);

    // Approve the 2-day claim
    const twoDay = rowFor(page, 'Kamran Colleague').filter({ hasText: '2 days' });
    await twoDay.getByRole('button', { name: /Approve/ }).click();
    await expect(rowFor(page, 'Kamran Colleague').filter({ hasText: '2 days' })).toHaveCount(0); // left the Pending tab

    // Reject the 1-day claim: a reason is mandatory
    const oneDay = rowFor(page, 'Kamran Colleague').filter({ hasText: '1 day' });
    await oneDay.getByRole('button', { name: /Reject/ }).click();
    await expect(page.getByText('Reject Leave Encashment Claim')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Rejection' }).click();
    await expect(page.getByText(/at least 5 characters/i)).toBeVisible(); // blocked without a reason
    await page.locator('[role="alertdialog"] textarea').fill('Budget freeze this quarter');
    await page.getByRole('button', { name: 'Confirm Rejection' }).click();
    await expect(page.getByText('Reject Leave Encashment Claim')).toBeHidden();

    await page.getByRole('button', { name: /^Approved$/ }).click();
    await expect(rowFor(page, 'Kamran Colleague')).toContainText('PKR 4,000'); // 60,000/30 x 2
    await page.getByRole('button', { name: /^Rejected$/ }).click();
    await expect(rowFor(page, 'Kamran Colleague')).toHaveCount(1);
  });

  test('Super Admin: no Request button (exempt), can decide pending claims including HR’s', async ({ page }) => {
    await login(page, 'sa');
    await openEncashment(page);
    await expect(page.getByRole('button', { name: 'Request Encashment' })).toHaveCount(0);
    const hrClaim = rowFor(page, 'Hira HR');
    await expect(hrClaim.getByRole('button', { name: /Approve/ })).toBeVisible();
    await expect(hrClaim.getByRole('button', { name: /Reject/ })).toBeVisible();
  });

  test('Department Manager: can request own encashment, cannot decide or see others', async ({ page }) => {
    await login(page, 'mgr');
    await openEncashment(page);
    await expect(page.getByRole('button', { name: 'Request Encashment' })).toBeVisible();
    await page.getByRole('button', { name: /All Claims/ }).click();
    await expect(page.getByText('Kamran Colleague')).toHaveCount(0);
    await expect(page.getByText('Hira HR')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Approve$/ })).toHaveCount(0);
  });

  test('Permission OFF (no leave.encash): no sidebar link, no My Leaves shortcut, page blocked', async ({ page }) => {
    await login(page, 'noenc');
    await page.goto('/leaves/my');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator(ENCASH_LINK)).toHaveCount(0);

    await page.goto('/leaves/encashment');
    await expect(page.getByRole('heading', { level: 1, name: 'Leave Encashment' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Request Encashment' })).toHaveCount(0);
    await expect(page.locator('table')).toHaveCount(0);
  });

  test('Narrowed approver (leave.approve:all but encash only own): no one else’s claims, no Approve/Reject', async ({ page }) => {
    await login(page, 'narrow');
    await openEncashment(page);
    await page.getByRole('button', { name: /All Claims/ }).click();
    await expect(page.getByText('Kamran Colleague')).toHaveCount(0);
    await expect(page.getByText('Hira HR')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Approve$/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Reject$/ })).toHaveCount(0);
  });

  test('Not signed in: the page redirects to login', async ({ page }) => {
    await page.goto('/leaves/encashment');
    await expect(page).toHaveURL(/\/login/);
  });
});
