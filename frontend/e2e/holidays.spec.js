/**
 * Public Holidays: RBAC/PBAC visibility and the add → edit → archive → restore → delete lifecycle.
 * Needs the isolated e2e backend (backend: npm run e2e:server).
 */
import { test, expect } from '@playwright/test';

const PASSWORD = 'E2e-Pass-2026!';
const RUN = Date.now() % 100000;
const NAME = `E2E Founders Day ${RUN}`;
const DUP = `E2E Duplicate Day ${RUN}`;

async function login(page, who) {
  await page.goto('/login');
  await page.locator('#email').fill(`${who}@e2e.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
}

async function openHolidays(page) {
  await page.goto('/holidays');
  await expect(page.getByRole('heading', { level: 1, name: 'Public Holidays' })).toBeVisible();
}

const row = (page, text) => page.locator('tbody tr').filter({ hasText: text });

test.describe.serial('Public Holidays E2E', () => {
  test('HR (leave.settings:all): add, edit, archive, restore and delete forever', async ({ page }) => {
    await login(page, 'hr');
    await openHolidays(page);

    await page.getByRole('button', { name: 'Add holiday' }).click();
    await expect(page.getByRole('heading', { name: 'Add a holiday' })).toBeVisible();
    await page.locator('#holiday-name').fill(NAME);
    await page.locator('#holiday-date').fill('2026-12-28');
    await expect(page.getByText('Monday', { exact: true })).toBeVisible(); // weekday preview
    await page.getByRole('radio', { name: /Optional/ }).click();
    await page.locator('#holiday-notes').fill('Line one\nLine two');
    await page.getByRole('button', { name: 'Add holiday' }).last().click();
    await expect(page.getByRole('heading', { name: 'Add a holiday' })).toBeHidden();
    await expect(row(page, NAME)).toContainText('Optional');

    // Edit: change type to Gazetted
    await row(page, NAME).getByRole('button', { name: `Edit ${NAME}` }).click();
    await page.getByRole('radio', { name: /Gazetted/ }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(row(page, NAME)).toContainText('Gazetted');

    // Archive: amber dialog shows the holiday summary
    await row(page, NAME).getByRole('button', { name: `Archive ${NAME}` }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText('Archive this holiday?')).toBeVisible();
    await expect(dialog.getByText(NAME)).toBeVisible();
    await dialog.getByRole('button', { name: 'Archive holiday' }).click();
    await expect(row(page, NAME)).toHaveCount(0);

    await page.getByRole('tab', { name: /Archive/ }).click();
    await expect(row(page, NAME)).toContainText('Archived');
    await row(page, NAME).getByRole('button', { name: 'Restore' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restore holiday' }).click();
    await expect(row(page, NAME)).toHaveCount(0);

    // Archive again, then delete forever (needs typing DELETE)
    await page.getByRole('tab', { name: /^All/ }).click();
    await row(page, NAME).getByRole('button', { name: `Archive ${NAME}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Archive holiday' }).click();
    await page.getByRole('tab', { name: /Archive/ }).click();
    await row(page, NAME).getByRole('button', { name: `Delete ${NAME} permanently` }).click();
    const del = page.getByRole('alertdialog');
    await expect(del.getByRole('button', { name: 'Delete forever' })).toBeDisabled();
    await del.locator('input[type="text"]').fill('DELETE');
    await del.getByRole('button', { name: 'Delete forever' }).click();
    await expect(row(page, NAME)).toHaveCount(0);
  });

  test('HR: a duplicate name on the same date is refused with a clear message', async ({ page }) => {
    await login(page, 'hr');
    await openHolidays(page);
    for (let i = 0; i < 2; i += 1) {
      await page.getByRole('button', { name: 'Add holiday' }).click();
      await page.locator('#holiday-name').fill(DUP);
      await page.locator('#holiday-date').fill('2026-12-29');
      await page.getByRole('button', { name: 'Add holiday' }).last().click();
    }
    await expect(page.getByRole('alert')).toContainText(/already exists/);
  });

  for (const who of ['emp', 'narrow']) {
    test(`${who}: sees the calendar but no Add, Edit, Archive, seed or Archive tab`, async ({ page }) => {
      await login(page, who);
      await openHolidays(page);
      await expect(row(page, DUP)).toHaveCount(1); // active holidays are visible to everyone
      await expect(page.getByRole('button', { name: 'Add holiday' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add official holidays' })).toHaveCount(0);
      await expect(page.getByRole('tab', { name: /Archive/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0);
      await expect(page.getByRole('columnheader', { name: 'Actions' })).toHaveCount(0);
    });
  }
});
