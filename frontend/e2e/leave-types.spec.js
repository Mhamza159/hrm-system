/**
 * Leave Types: RBAC/PBAC visibility and the add → edit → archive → restore → delete lifecycle,
 * plus the rule that a type used by history (here: Annual Leave, which has encashments) can't be deleted.
 * Needs the isolated e2e backend (backend: npm run e2e:server).
 */
import { test, expect } from '@playwright/test';

const PASSWORD = 'E2e-Pass-2026!';
const RUN = Date.now() % 100000;
const NAME = `E2E Study Leave ${RUN}`;
const CODE = `STUDY${RUN}`;

async function login(page, who) {
  await page.goto('/login');
  await page.locator('#email').fill(`${who}@e2e.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
}

async function openTypes(page) {
  await page.goto('/leave-types');
  await expect(page.getByRole('heading', { level: 1, name: 'Leave Types' })).toBeVisible();
  await expect(page.locator('tbody tr').first()).toBeVisible();
}

const row = (page, text) => page.locator('tbody tr').filter({ hasText: text });

test.describe.serial('Leave Types E2E', () => {
  test('HR (leave.settings:all): add, edit, archive, restore and delete an unused type', async ({ page }) => {
    await login(page, 'hr');
    await openTypes(page);

    await page.getByRole('button', { name: 'Add leave type' }).click();
    await expect(page.getByRole('heading', { name: 'Add a leave type' })).toBeVisible();
    await page.locator('#lt-name').fill(NAME);
    await page.locator('#lt-code').fill(`study ${RUN}`); // typed lower-case with a space
    await expect(page.locator('#lt-code')).toHaveValue(`STUDY_${RUN}`);
    await page.locator('#lt-code').fill(CODE);
    await page.locator('#lt-days').fill('5');
    await page.getByRole('radio', { name: 'Unpaid' }).click();
    await page.getByRole('radio', { name: 'Women' }).click();
    await page.getByRole('checkbox').check();
    await page.locator('#lt-min-days').fill('2');
    await page.getByRole('button', { name: 'Add leave type' }).last().click();
    await expect(page.getByRole('heading', { name: 'Add a leave type' })).toBeHidden();

    const r = row(page, NAME);
    await expect(r).toContainText('Unpaid');
    await expect(r).toContainText('Women only');
    await expect(r).toContainText('Document if 2+ days');

    // Edit: days 5 -> 7
    await r.getByRole('button', { name: `Edit ${NAME}` }).click();
    await page.locator('#lt-days').fill('7');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(row(page, NAME)).toContainText('7days');

    // Archive (amber), then restore
    await row(page, NAME).getByRole('button', { name: `Archive ${NAME}` }).click();
    const dlg = page.getByRole('alertdialog');
    await expect(dlg.getByText('Archive this leave type?')).toBeVisible();
    await dlg.getByRole('button', { name: 'Archive leave type' }).click();
    await expect(row(page, NAME)).toHaveCount(0);
    await page.getByRole('tab', { name: /Archive/ }).click();
    await row(page, NAME).getByRole('button', { name: 'Restore' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restore leave type' }).click();
    await expect(row(page, NAME)).toHaveCount(0);
    await page.getByRole('tab', { name: /^All/ }).click();
    await expect(row(page, NAME)).toHaveCount(1);

    // Archive again and delete forever (typing DELETE)
    await row(page, NAME).getByRole('button', { name: `Archive ${NAME}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Archive leave type' }).click();
    await page.getByRole('tab', { name: /Archive/ }).click();
    await row(page, NAME).getByRole('button', { name: `Delete ${NAME} permanently` }).click();
    const del = page.getByRole('alertdialog');
    await expect(del.getByRole('button', { name: 'Delete forever' })).toBeDisabled();
    await del.locator('input[type="text"]').fill('DELETE');
    await del.getByRole('button', { name: 'Delete forever' }).click();
    await expect(row(page, NAME)).toHaveCount(0);
  });

  test('HR: a type used by history (Annual Leave has encashments) cannot be deleted, only archived/restored', async ({ page }) => {
    await login(page, 'hr');
    await openTypes(page);
    await row(page, 'Annual Leave').getByRole('button', { name: 'Archive Annual Leave' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Archive leave type' }).click();
    await page.getByRole('tab', { name: /Archive/ }).click();
    const annual = row(page, 'Annual Leave');
    await expect(annual.getByRole('button', { name: 'Delete Annual Leave permanently' })).toBeDisabled();
    await annual.getByRole('button', { name: 'Restore' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restore leave type' }).click();
    await page.getByRole('tab', { name: /^All/ }).click();
    await expect(row(page, 'Annual Leave')).toHaveCount(1);
  });

  test('HR: a duplicate code is refused with a clear message', async ({ page }) => {
    await login(page, 'hr');
    await openTypes(page);
    await page.getByRole('button', { name: 'Add leave type' }).click();
    await page.locator('#lt-name').fill('Another Annual');
    await page.locator('#lt-code').fill('ANNUAL');
    await page.getByRole('button', { name: 'Add leave type' }).last().click();
    await expect(page.getByRole('alert')).toContainText(/already exists/);
  });

  for (const who of ['emp', 'narrow', 'mgr']) {
    test(`${who}: reads leave types but sees no Add, Edit, Archive, usage or Archive tab`, async ({ page }) => {
      await login(page, who);
      await openTypes(page);
      await expect(row(page, 'Annual Leave')).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Add leave type' })).toHaveCount(0);
      await expect(page.getByRole('tab', { name: /Archive/ })).toHaveCount(0);
      await expect(page.getByRole('columnheader', { name: 'Actions' })).toHaveCount(0);
      await expect(page.getByRole('columnheader', { name: 'In use' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0);
    });
  }
});
