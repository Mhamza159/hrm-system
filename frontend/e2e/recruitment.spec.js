/**
 * Recruitment end to end, with permission checks in the UI:
 * - HR publishes a new opening, then takes Zara (screened by the keyword engine, since e2e runs
 *   with no AI key) from Applied to hired: books and scores a round, makes an offer, records the
 *   acceptance and hires her
 * - Asma (department manager: candidate.view/screen for her department, no stage rights) sees only
 *   Field Ops candidates, can re-run screening, cannot move or reject, and asks for headcount for
 *   her own department only
 * - Ehsan (employee) follows his referral without seeing any score, refers someone else, and is
 *   kept out of the pipeline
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
const pad = (n) => String(n).padStart(2, '0');
const localDateTime = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const isoDate = (d) => d.toISOString().slice(0, 10);

test.describe.serial('Recruitment E2E', () => {
  test('HR publishes a new opening with requirements', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/recruitment/jobs');
    await expect(page.getByRole('heading', { level: 1, name: 'Job openings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Backend Engineer' })).toBeVisible();

    await page.getByRole('button', { name: 'New opening' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'New opening' });
    await dlg.locator('#job-title').fill('QA Engineer');
    await dlg.locator('#job-dept').selectOption({ label: 'Engineering' });
    await dlg.locator('#job-des').selectOption({ label: 'Backend Engineer' });
    await dlg.locator('#job-desc').fill('Own test automation for the HR product.');
    await expect(dlg.getByText('Without requirements, applicants to this opening cannot be scored.')).toBeVisible();
    await dlg.locator('#job-reqs').fill('Playwright');
    await dlg.locator('#job-reqs').press('Enter');
    await dlg.locator('#job-reqs').fill('Jest');
    await dlg.locator('#job-reqs').press('Enter');
    await expect(dlg.getByText('Without requirements')).toHaveCount(0);
    await dlg.getByText('Published', { exact: true }).click();
    await dlg.getByRole('button', { name: 'Publish opening' }).click();
    await expect(dlg).toHaveCount(0);
    const card = page.locator('main li').filter({ has: page.getByRole('heading', { name: 'QA Engineer' }) });
    await expect(card).toContainText('Published');
    await expect(card).toContainText('Playwright');
  });

  test('HR takes Zara from applied to hired', async ({ page }) => {
    await login(page, 'hr');
    await page.goto('/recruitment/pipeline');
    await expect(page.getByRole('heading', { level: 1, name: 'Candidate pipeline' })).toBeVisible();
    await expect(page.getByText('AI off: keyword scores only')).toBeVisible();

    await page.getByRole('button', { name: /^Open Zara Coder/ }).click();
    const detail = page.getByRole('dialog', { name: 'Zara Coder' });
    await expect(detail.getByText('Keyword match', { exact: true })).toBeVisible(); // honest label, never "AI"
    await expect(detail.getByText('Requirements met (3)')).toBeVisible();

    // Book and score a round
    await detail.getByRole('tab', { name: /Interviews/ }).click();
    await detail.getByRole('button', { name: 'Book a round' }).click();
    const book = page.getByRole('dialog', { name: 'Book round 1' });
    await book.locator('#iv-when').fill(localDateTime(new Date(Date.now() + 2 * 86400000)));
    await book.getByLabel('Find a colleague').fill('Hira');
    await book.getByRole('button', { name: /Hira HR/ }).click();
    await book.getByRole('button', { name: 'Book interview' }).click();
    await expect(book).toHaveCount(0);
    await expect(detail.getByText('Round 1 · Screening')).toBeVisible();

    await detail.getByRole('button', { name: 'Score', exact: true }).click();
    const score = page.getByRole('dialog', { name: 'Round 1 · Screening' });
    for (const area of ['Skills for the role', 'Communication', 'Team and culture fit']) {
      // Click the fourth star, as a person would; the radio inside it is visually hidden
      const group = score.getByRole('group', { name: area });
      await group.locator('label').nth(3).click();
      await expect(group.getByLabel('4 of 5, Strong')).toBeChecked();
    }
    await score.getByRole('radio', { name: 'Strong hire' }).click();
    await score.getByRole('button', { name: 'Submit scorecard' }).click();
    await expect(score).toHaveCount(0);
    await expect(detail.getByText('4.0 · 1/1')).toBeVisible();

    // Offer, acceptance, hire
    await detail.getByRole('tab', { name: /Test & offer/ }).click();
    await detail.getByRole('button', { name: 'Make an offer' }).click();
    const offer = page.getByRole('dialog', { name: 'Make an offer' });
    await offer.locator('#offer-salary').fill('250000');
    await offer.locator('#offer-join').fill(isoDate(new Date(Date.now() + 14 * 86400000)));
    await expect(offer.getByText('PKR 250,000')).toBeVisible();
    await offer.getByRole('button', { name: 'Issue offer' }).click();
    await expect(offer).toHaveCount(0);
    await expect(detail.getByText('Waiting for an answer')).toBeVisible();

    // e2e runs with no email provider: the history says so instead of pretending the email went
    await detail.getByRole('tab', { name: /History/ }).click();
    const emails = detail.locator('li').filter({ hasText: 'Offer letter' });
    await expect(emails).toContainText('Not sent: no email provider');
    await detail.getByRole('tab', { name: /Test & offer/ }).click();

    await detail.getByRole('button', { name: 'Record answer' }).click();
    const answer = page.getByRole('dialog', { name: "Record the candidate's answer" });
    await answer.getByRole('button', { name: 'Record acceptance' }).click();
    await expect(answer).toHaveCount(0);

    await detail.getByRole('button', { name: 'Hire as employee' }).click();
    const hire = page.getByRole('dialog', { name: 'Hire Zara Coder' });
    await hire.getByRole('button', { name: 'Hire as employee' }).click();
    await page.waitForURL(/\/employees\/[a-f0-9]{24}$/, { timeout: 30_000 });
  });

  test('the department manager sees her department only and cannot move candidates', async ({ page }) => {
    await login(page, 'amgr');
    await page.goto('/recruitment/pipeline');
    await expect(page.getByRole('heading', { level: 1, name: 'Candidate pipeline' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Open Bilal Field/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Open Rafay Referral/ })).toHaveCount(0); // Engineering

    await page.getByRole('button', { name: /^Open Bilal Field/ }).click();
    const detail = page.getByRole('dialog', { name: 'Bilal Field' });
    await expect(detail.getByRole('button', { name: 'Screen again' })).toBeVisible();
    await expect(detail.getByLabel('Move to stage')).toHaveCount(0);
    await expect(detail.getByRole('button', { name: 'Reject' })).toHaveCount(0);
    await detail.getByRole('button', { name: 'Screen again' }).click();
    await expect(page.getByText(/keyword match/i).first()).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/recruitment/jobs');
    await expect(page.getByRole('button', { name: 'New opening' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Request headcount' }).click();
    const req = page.getByRole('dialog', { name: 'Request headcount' });
    await expect(req.locator('#req-dept')).toBeDisabled();
    await expect(req.locator('#req-dept')).toHaveValue(/[a-f0-9]{24}/);
    await expect(req.locator('#req-dept option:checked')).toHaveText('Field Ops');
  });

  test('an employee follows a referral without scores, refers someone and stays out of the pipeline', async ({ page }) => {
    await login(page, 'emp');
    await page.goto('/jobs/internal');
    await expect(page.getByRole('heading', { level: 1, name: 'Internal jobs and referrals' })).toBeVisible();

    await page.getByRole('tab', { name: /My referrals/ }).click();
    const row = page.locator('main li').filter({ hasText: 'Rafay Referral' });
    await expect(row).toContainText('Received');
    await expect(row.getByText(/fit|score|keyword/i)).toHaveCount(0);

    await page.getByRole('tab', { name: /Open roles/ }).click();
    const role = page.locator('main li').filter({ has: page.getByRole('heading', { name: 'Field Supervisor' }) });
    await role.getByRole('button', { name: 'Refer' }).click();
    const ref = page.getByRole('dialog', { name: 'Refer someone' });
    await ref.locator('#ref-name').fill('Usman Crew');
    await ref.locator('#ref-email').fill('usman@applicant.test');
    await ref.locator('#ref-phone').fill('+923001110004');
    await ref.locator('#ref-notes').fill('Ran a delivery crew of twelve for three years');
    await ref.locator('input[type="file"]').setInputFiles({ name: 'usman.txt', mimeType: 'text/plain', buffer: Buffer.from('Usman Crew\nCrew lead\n3 years of experience in logistics and team leadership.') });
    await ref.getByRole('button', { name: 'Send referral' }).click();
    await expect(ref).toHaveCount(0);
    await page.getByRole('tab', { name: /My referrals/ }).click();
    await expect(page.locator('main li').filter({ hasText: 'Usman Crew' })).toContainText('Received');

    await page.goto('/recruitment/pipeline');
    await expect(page.getByRole('heading', { level: 1, name: 'Candidate pipeline' })).toHaveCount(0);
  });
});
