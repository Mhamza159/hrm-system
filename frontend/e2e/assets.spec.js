/**
 * Assets end to end, with permission checks in the UI:
 * - HR registers a laptop and a monitor and hands the laptop to Adeel; sees the register figures
 * - Adeel (employee, asset.view own) is sent from the register to My equipment, reports a problem
 *   with the laptop and asks for a monitor; he sees no allocate or decline buttons
 * - Asma (department manager, asset.view department, no asset.create / asset.manage) sees the
 *   register without "Register an asset" and requests without allocate buttons
 * - HR allocates the monitor and resolves the problem; Adeel sees both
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

async function register(page, { type, name, tag, serial, cost }) {
  await page.getByRole('button', { name: 'Register an asset' }).click();
  const dlg = page.getByRole('dialog', { name: 'Register an asset' });
  await dlg.getByText(type, { exact: true }).click();
  await dlg.locator('#asset-name').fill(name);
  await dlg.locator('#asset-tag').fill(tag);
  await dlg.locator('#asset-serial').fill(serial);
  await dlg.locator('#asset-cost').fill(String(cost));
  await dlg.locator('#asset-bought').fill(new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10));
  await dlg.getByRole('button', { name: 'Add to register' }).click();
  await expect(dlg).toHaveCount(0);
}

test.describe.serial('Assets E2E', () => {
  test('HR registers equipment and hands a laptop over', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/assets');
    await expect(page.getByRole('heading', { level: 1, name: 'Asset register' })).toBeVisible();
    await register(page, { type: 'Laptop', name: 'ThinkPad T14', tag: 'E2E-LPT-1', serial: 'SN-E2E-LPT-1', cost: 300000 });
    await register(page, { type: 'Monitor', name: 'Dell 27 inch', tag: 'E2E-MON-1', serial: 'SN-E2E-MON-1', cost: 60000 });

    await expect(page.getByText('What the company owns')).toBeVisible();
    const row = page.locator('tbody tr').filter({ hasText: 'E2E-LPT-1' });
    await row.getByRole('button', { name: 'Hand over' }).click();
    const dlg = page.getByRole('dialog', { name: 'Hand over' });
    await dlg.getByRole('button', { name: /Search by name/ }).click();
    await dlg.getByPlaceholder(/Search by name, code, dept/).fill('Adeel');
    await dlg.getByText('Adeel Field').first().click();
    await dlg.getByRole('button', { name: /Hand to Adeel/ }).click();
    await expect(dlg).toHaveCount(0);
    await expect(row).toContainText('With employee');
  });

  test('the employee is kept out of the register, reports a problem and asks for a monitor', async ({ page }) => {
    await login(page, 'aemp');
    await page.goto('/assets');
    await expect(page).toHaveURL(/\/assets\/my$/);
    await expect(page.getByRole('heading', { level: 1, name: 'My equipment' })).toBeVisible();

    await page.getByRole('button', { name: 'Report a problem' }).first().click();
    const report = page.getByRole('dialog', { name: 'Report a problem' });
    await report.locator('#issue-desc').click();
    await page.keyboard.type('Battery drains in an hour');
    await report.getByRole('button', { name: 'Report problem' }).click();
    await expect(report).toHaveCount(0);
    await expect(page.getByText('Problem already reported')).toBeVisible();

    await page.getByRole('button', { name: 'Request equipment' }).click();
    const ask = page.getByRole('dialog', { name: 'Request equipment' });
    await expect(ask.getByText('Who is it for?')).toHaveCount(0); // own scope: only for himself
    await ask.getByText('Monitor', { exact: true }).click();
    await ask.locator('#request-why').fill('Second screen for route planning');
    await ask.getByRole('button', { name: 'Send request' }).click();
    await expect(ask).toHaveCount(0);

    await page.goto('/assets/requests');
    await expect(page.getByRole('heading', { level: 1, name: 'Equipment requests' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Allocate' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Withdraw' })).toBeVisible();
  });

  test('the department manager sees the register without managing it, and no allocate buttons', async ({ page }) => {
    await login(page, 'amgr');
    await page.goto('/assets');
    await expect(page.getByRole('heading', { level: 1, name: 'Asset register' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Register an asset' })).toHaveCount(0);
    await expect(page.getByText('What the company owns')).toHaveCount(0); // analytics are for asset.manage
    await expect(page.locator('tbody tr').filter({ hasText: 'E2E-LPT-1' })).toBeVisible();

    await page.goto('/assets/requests');
    await expect(page.locator('main li').filter({ hasText: 'Adeel Field' })).toContainText('Waiting for HR');
    await expect(page.getByRole('button', { name: 'Allocate' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Decline' })).toHaveCount(0);
  });

  test('HR allocates the monitor and resolves the problem', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/assets/requests');
    const req = page.locator('main li').filter({ hasText: 'Adeel Field' }).filter({ hasText: 'Monitor' });
    await req.getByRole('button', { name: 'Allocate' }).click();
    const dlg = page.getByRole('dialog', { name: /Allocate a monitor/ });
    await dlg.getByText('Dell 27 inch').click();
    await dlg.getByRole('button', { name: 'Hand over E2E-MON-1' }).click();
    await expect(dlg).toHaveCount(0);
    await page.getByRole('tab', { name: /Allocated/ }).click();
    await expect(page.locator('main li').filter({ hasText: 'Adeel Field' })).toContainText('E2E-MON-1');

    await page.goto('/assets?issues=open');
    await page.getByRole('button', { name: 'Open E2E-LPT-1' }).click();
    const detail = page.getByRole('dialog', { name: 'ThinkPad T14' });
    await detail.getByRole('tab', { name: /Problems/ }).click();
    await detail.getByRole('button', { name: 'Respond' }).click();
    const resolve = page.getByRole('dialog', { name: 'Reported problem' });
    await resolve.getByText('Resolved', { exact: true }).click();
    await resolve.locator('#issue-notes').fill('Battery replaced under warranty');
    await resolve.getByRole('button', { name: 'Resolve' }).click();
    await expect(resolve).toHaveCount(0);
  });

  test('the employee sees the monitor and the resolved problem', async ({ page }) => {
    await login(page, 'aemp');
    await page.goto('/assets/my');
    await expect(page.getByRole('button', { name: 'Open Dell 27 inch' })).toBeVisible();
    await expect(page.getByText('Dell 27 inch (E2E-MON-1)')).toBeVisible(); // the request shows what was allocated
    await expect(page.getByText('Battery replaced under warranty')).toBeVisible();
    await expect(page.getByText('Resolved', { exact: true })).toBeVisible();
  });
});
