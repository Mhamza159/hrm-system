/**
 * Projects & Timesheets permissions in the UI, one role at a time:
 * - Asma (department manager, Field Ops) sees only Field Ops projects and may create them
 * - Adeel (employee on Route Planner) sees his project without its budget, his task without
 *   manager controls, can log time, and is kept out of profitability
 * - Hira (HR) sees every project but not profitability (salary-based, Super Admin only)
 * - Sana (Super Admin) sees profitability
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
const main = (page) => page.locator('main');

test.describe('Projects permissions', () => {
  test('a department manager sees and creates projects in their own department only', async ({ page }) => {
    await login(page, 'amgr');
    await page.goto('/projects');
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await expect(main(page).getByText('Route Planner').first()).toBeVisible();
    await expect(main(page).getByText('HR Portal')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'New project' }).first()).toBeVisible();
  });

  test('an employee sees their project and task without manager controls or budget', async ({ page }) => {
    await login(page, 'aemp');
    await page.goto('/projects');
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await expect(main(page).getByText('Route Planner').first()).toBeVisible();
    await expect(main(page).getByText('HR Portal')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Export' })).toHaveCount(0);
    await expect(main(page).getByText(/500,000|5,00,000/)).toHaveCount(0);

    await page.goto('/projects/tasks');
    await expect(main(page).getByText('Map delivery zones').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0);

    await page.goto('/timesheets/my');
    await expect(page.getByRole('heading', { level: 1, name: 'My timesheet' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log time' }).first()).toBeVisible();

    await page.goto('/reports/profitability');
    await expect(main(page).getByText('Revenue, cost and margin')).toHaveCount(0);
  });

  test('HR sees every project but not profitability', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/projects');
    await expect(main(page).getByText('Route Planner').first()).toBeVisible();
    await expect(main(page).getByText('HR Portal').first()).toBeVisible();
    await page.goto('/reports/profitability');
    await expect(main(page).getByText('Revenue, cost and margin')).toHaveCount(0);
  });

  test('the Super Admin sees profitability', async ({ page }) => {
    await login(page, 'sa');
    await page.goto('/reports/profitability');
    await expect(main(page).getByText('Revenue, cost and margin')).toBeVisible({ timeout: 20_000 });
    // No approved hours yet, so the chart is empty; every project is listed in the table
    await main(page).getByRole('button', { name: 'Table' }).click();
    await expect(main(page).getByText('Route Planner').first()).toBeVisible();
    await expect(main(page).getByText('HR Portal').first()).toBeVisible();
  });
});
