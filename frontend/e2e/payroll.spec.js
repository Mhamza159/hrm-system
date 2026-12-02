/**
 * Payroll Overview + Salary Structures: year summary from the server, stage tabs, archive/restore,
 * salary coverage (employees without pay), assign → revise → history, no self-revision, and
 * the pages being closed to employees. Needs the isolated e2e backend (backend: npm run e2e:server).
 */
import { test, expect } from '@playwright/test';

const PASSWORD = 'E2e-Pass-2026!';
const YEAR = new Date().getFullYear();

async function login(page, who) {
  await page.goto('/login');
  await page.locator('#email').fill(`${who}@e2e.test`);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 45_000 });
}

const row = (page, text) => page.locator('tbody tr').filter({ hasText: text });

test.describe.serial('Payroll E2E', () => {
  test('HR: overview shows the year from the server, stage tabs filter, a draft run archives and restores', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/payroll/runs');
    await expect(page.getByRole('heading', { level: 1, name: 'Payroll Overview' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();

    // One sidebar entry for the overview (the old duplicate "Payroll Runs" link is gone)
    await expect(page.locator('a[href="/payroll/runs"]')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Payroll Runs' })).toHaveCount(0);

    await expect(page.getByText(`Paid out in ${YEAR}`)).toBeVisible();
    await expect(page.getByText('PKR 800K')).toBeVisible(); // paid net, across all runs of the year
    await expect(page.getByText('PKR 890K')).toBeVisible(); // waiting to be paid (draft + approved)
    await expect(page.getByText(`March ${YEAR}`).first()).toBeVisible(); // latest run

    await page.getByRole('tab', { name: /^Paid/ }).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(row(page, `January ${YEAR}`)).toHaveCount(1);

    await page.getByRole('tab', { name: /^Draft/ }).click();
    await row(page, `February ${YEAR}`).getByRole('button', { name: `Archive February ${YEAR}` }).click();
    const dlg = page.getByRole('alertdialog');
    await expect(dlg.getByText('Archive this payroll run?')).toBeVisible();
    await dlg.getByRole('button', { name: 'Archive run' }).click();
    await expect(row(page, `February ${YEAR}`)).toHaveCount(0);

    await page.getByRole('tab', { name: /^Archive/ }).click();
    await expect(row(page, `February ${YEAR}`)).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Delete February/ })).toHaveCount(0); // permanent delete is Super Admin only
    await row(page, `February ${YEAR}`).getByRole('button', { name: 'Restore' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restore run' }).click();
    await expect(row(page, `February ${YEAR}`)).toHaveCount(0);
  });

  test('HR: coverage lists who has no salary; assign → revise → history; no Revise on own salary', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/payroll/salary-structures');
    await expect(page.getByRole('heading', { level: 1, name: 'Salary Structures' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();

    const missing = page.getByRole('region', { name: /won’t be paid/ });
    await expect(missing.getByText('Nida Newbie')).toBeVisible();

    // HR cannot revise their own pay
    const own = row(page, 'Hira HR');
    await expect(own).toContainText('(you)');
    await expect(own.getByRole('button', { name: /Revise salary/ })).toHaveCount(0);

    // Assign from the coverage list: the modal opens locked on that person
    await missing.locator('li').filter({ hasText: 'Nida Newbie' }).getByRole('button', { name: 'Assign' }).click();
    const modal = page.getByRole('dialog', { name: 'Assign salary' });
    await expect(modal.getByText('Nida Newbie')).toBeVisible();
    await modal.locator('#sal-basicSalary').fill('50000');
    await modal.locator('#sal-houseRentAllowance').fill('10000');
    await expect(modal.getByText('PKR 60,000')).toBeVisible();
    await modal.getByRole('button', { name: 'Assign salary' }).click();
    await expect(modal).toBeHidden();
    await expect(missing.getByText('Nida Newbie')).toHaveCount(0); // she leaves the "won't be paid" list
    await expect(row(page, 'Nida Newbie')).toContainText('PKR 60,000');

    // Revise: +5,000 basic, reason required
    await row(page, 'Nida Newbie').getByRole('button', { name: 'Revise salary of Nida Newbie' }).click();
    const rev = page.getByRole('dialog', { name: /Revise salary/ });
    await rev.locator('#sal-basicSalary').fill('55000');
    await expect(rev.getByText(/\+PKR 5,000/)).toBeVisible();
    await rev.getByRole('button', { name: 'Save revision' }).click();
    await expect(rev.getByRole('alert')).toContainText(/why/); // reason is required
    await rev.locator('#sal-reason').fill('Probation completed');
    // Effective date must be after the current one: use tomorrow
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await rev.locator('#sal-effective').fill(tomorrow);
    await rev.getByRole('button', { name: 'Save revision' }).click();
    await expect(rev).toBeHidden();
    await expect(row(page, 'Nida Newbie')).toContainText('PKR 65,000');

    // A revision dated tomorrow is upcoming: history says when it starts, payroll keeps today's salary
    await row(page, 'Nida Newbie').getByRole('button', { name: 'Salary history of Nida Newbie' }).click();
    const hist = page.getByRole('dialog', { name: 'Nida Newbie' });
    await expect(hist.getByText(/Changes to\s*PKR 65,000/)).toBeVisible();
    await expect(hist.getByText(/Probation completed/)).toBeVisible();
  });

  const openRun = async (page, tab, label) => {
    await page.goto('/payroll/runs');
    await page.getByRole('tab', { name: new RegExp('^' + tab) }).click();
    await row(page, label).getByRole('button', { name: 'Open' }).click();
    await expect(page.getByRole('heading', { level: 1, name: label + ' payroll' })).toBeVisible();
  };

  test('HR: a run in review shows the checks and Adjust; HR cannot approve or record payment', async ({ page }) => {
    await login(page, 'hr');
    await openRun(page, 'Draft', 'February ' + YEAR);
    await expect(page.getByText('Before you approve')).toBeVisible();
    await expect(page.getByText('Bank accounts on file').or(page.getByText(/without a bank account/))).toBeVisible();
    await expect(page.getByText(/on January/)).toBeVisible(); // compared with the previous month
    await expect(page.getByRole('button', { name: 'Approve & freeze' })).toHaveCount(0); // no payroll.approve
    await expect(row(page, 'Ehsan Employee').getByRole('button', { name: 'Adjust' })).toBeVisible();
    await expect(row(page, 'Ehsan Employee')).toContainText('•••• 7890');

    await openRun(page, 'Approved', 'March ' + YEAR);
    await expect(page.getByText(/Waiting for someone with payroll approval rights/)).toBeVisible();
    await expect(row(page, 'Ehsan Employee').getByRole('button', { name: 'Adjust' })).toHaveCount(0);
  });

  test('Super Admin: records the disbursement with a reference, then sees the receipt and the slip', async ({ page }) => {
    await login(page, 'sa');
    await openRun(page, 'Approved', 'March ' + YEAR);
    const submit = page.getByRole('button', { name: 'Mark as disbursed' });
    await expect(page.getByText('Record disbursement')).toBeVisible();
    await expect(submit).toBeDisabled(); // a bank transfer needs its reference
    await page.getByLabel('Transaction reference').fill('IBFT-E2E-7788');
    await submit.click();
    const dlg = page.getByRole('alertdialog');
    await expect(dlg.getByText('IBFT-E2E-7788')).toBeVisible();
    await dlg.getByRole('button', { name: 'Mark as disbursed' }).click();

    await expect(page.getByText(/disbursed to 1 employees/)).toBeVisible();
    await expect(page.getByText('IBFT-E2E-7788')).toBeVisible();
    await expect(page.getByText('Bank transfer').first()).toBeVisible();

    await row(page, 'Ehsan Employee').getByRole('button', { name: 'View slip' }).click();
    const slip = page.getByRole('dialog', { name: /Salary slip/ });
    await expect(slip.getByText('35202-*******-1')).toBeVisible();
    await expect(slip.getByText('Meezan Bank')).toBeVisible();
    await expect(slip.getByText('IBFT-E2E-7788')).toBeVisible();
    await expect(slip.getByText('Net pay', { exact: true })).toBeVisible();
    await expect(slip.getByText(/Rupees/i)).toBeVisible(); // amount in words
    await expect(slip.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(slip).toHaveCount(0);
  });

  test('HR: the slip template shows a sample with the company details', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/payroll/runs');
    await page.getByRole('link', { name: 'Slip template' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Salary slip template' })).toBeVisible();
    await expect(page.getByText('Ayesha Khan')).toBeVisible();
    await expect(page.getByText('Sample', { exact: true })).toBeVisible();
    await expect(page.getByText('Where each part comes from')).toBeVisible();
  });

  test('Employee: sees released slips only, opens one, and cannot open the template', async ({ page }) => {
    await login(page, 'emp');
    await page.goto('/payroll/my-payslips');
    await expect(page.getByText('February ' + YEAR)).toHaveCount(0); // draft slip stays hidden
    const jan = page.locator('tbody tr').filter({ hasText: 'January' });
    await jan.getByRole('button', { name: 'View' }).click();
    const slip = page.getByRole('dialog', { name: /Salary slip/ });
    await expect(slip.getByText('Ehsan Employee').first()).toBeVisible();
    await expect(slip.getByText('IBFT-E2E-0001')).toBeVisible();
    await expect(slip.getByText('Year to date, ' + YEAR)).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/payroll/payslip-template');
    await expect(page.getByRole('heading', { level: 1, name: 'Salary slip template' })).toHaveCount(0);
  });

  test('HR: reports show released payroll only, with chart, register, statutory and runs, and export CSV', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/payroll/reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Payroll reports' })).toBeVisible();

    // Jan (paid) + Mar (released) slips for Ehsan: 2 × 135,000; February's draft slip is left out
    await expect(page.getByText('PKR 270,000').first()).toBeVisible();
    await page.getByRole('button', { name: 'Table' }).click();
    await expect(page.getByRole('cell', { name: `January ${YEAR}` })).toBeVisible();
    await expect(page.getByText('Earnings by type')).toBeVisible();
    await expect(page.getByText('House rent')).toBeVisible();

    await page.getByRole('tab', { name: 'Payroll register' }).click();
    await page.getByLabel('Register month').fill(`${YEAR}-01`);
    await expect(row(page, 'Ehsan Employee')).toContainText('128,630'); // net pay
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    expect((await download).suggestedFilename()).toBe(`payroll_register_${YEAR}-01.csv`);

    await page.getByRole('tab', { name: 'Tax & statutory' }).click();
    await expect(page.getByRole('heading', { name: 'Withholding by employee' })).toBeVisible();
    await expect(row(page, 'Ehsan Employee')).toContainText('12,000'); // 2 × 6,000 income tax

    await page.getByRole('tab', { name: 'Runs & payments' }).click();
    await expect(row(page, `January ${YEAR}`)).toContainText('IBFT-E2E-0001');
    await expect(row(page, `February ${YEAR}`)).toContainText('Draft');
    await expect(page).toHaveURL(/tab=runs/);
  });

  test('Employee: payroll pages are closed and not in the sidebar', async ({ page }) => {
    await login(page, 'emp');
    await page.goto('/payroll/my-payslips');
    await expect(page.locator('a[href="/payroll/runs"]')).toHaveCount(0);
    await expect(page.locator('a[href="/payroll/salary-structures"]')).toHaveCount(0);

    await page.goto('/payroll/runs');
    await expect(page.getByRole('heading', { level: 1, name: 'Payroll Overview' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Run payroll' })).toHaveCount(0);

    await page.goto('/payroll/salary-structures');
    await expect(page.getByRole('heading', { level: 1, name: 'Salary Structures' })).toHaveCount(0);
    await expect(page.locator('table')).toHaveCount(0);

    await page.goto('/payroll/reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Payroll reports' })).toHaveCount(0);
  });
});
