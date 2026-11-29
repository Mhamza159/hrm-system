import { describe, it, expect, vi, afterEach } from 'vitest';
import { SettingService } from '../src/modules/settings/setting.service.js';
import { renderTemplate, composeWhatsAppMessage } from '../src/services/template.service.js';
import { emailService } from '../src/services/email.service.js';
import { queueService } from '../src/services/queue.service.js';

// Simulate what an admin saved in Settings → Template Studio
const mockSettings = (templates) =>
  vi.spyOn(SettingService, 'getSetting').mockImplementation(async (key) => {
    if (key === 'templates') return templates;
    if (key === 'company') return { legalName: 'Acme Pvt Ltd' };
    return null;
  });

describe('Template Studio → real outgoing messages', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fills {{tags}}, auto-fills {{company}} and blanks unknown tags', async () => {
    mockSettings({ welcomeEmail: { subject: 'Hi {{name}} @ {{company}}', body: 'Role: {{designation}} {{nope}}' } });
    const t = await renderTemplate('welcomeEmail', { name: 'Ali', designation: 'Engineer' });
    expect(t.subject).toBe('Hi Ali @ Acme Pvt Ltd');
    expect(t.body).toBe('Role: Engineer ');
  });

  it('escapes HTML coming from variables', async () => {
    mockSettings({ welcomeEmail: { body: 'Dear {{name}}' } });
    const t = await renderTemplate('welcomeEmail', { name: '<script>x</script>' });
    expect(t.html).toBe('Dear &lt;script&gt;x&lt;/script&gt;');
  });

  it('OTP email uses the saved subject/body and always shows the code', async () => {
    mockSettings({ passwordReset: { subject: 'Your code — {{company}}', body: 'Hello {{name}}, no code tag here' } });
    const send = vi.spyOn(emailService, 'sendMail').mockResolvedValue({ success: true });
    await emailService.sendOtpEmail('a@x.pk', '123456', 'Password Reset', 'Ali');
    const { subject, html } = send.mock.calls[0][0];
    expect(subject).toBe('Your code — Acme Pvt Ltd');
    expect(html).toContain('Hello Ali, no code tag here');
    expect(html).toContain('123456');
  });

  it('welcome email resend never prints a placeholder password', async () => {
    mockSettings({ welcomeEmail: { subject: 'Welcome {{name}}', body: 'Joined as {{designation}}' } });
    const send = vi.spyOn(emailService, 'sendMail').mockResolvedValue({ success: true });
    await emailService.sendWelcomeOnboardingEmail('a@x.pk', 'Ali', null, 'Engineer');
    const { subject, html } = send.mock.calls[0][0];
    expect(subject).toBe('Welcome Ali');
    expect(html).toContain('Joined as Engineer');
    expect(html).not.toContain('Temporary Password');
    expect(html).toContain('Forgot Password');
  });

  it('notification emails (leave/payslip) use the mapped template', async () => {
    mockSettings({ payslipDispatch: { subject: 'Payslip {{date}}', body: 'Dear {{name}}, slip for {{date}} is ready' } });
    const send = vi.spyOn(emailService, 'sendMail').mockResolvedValue({ success: true });
    await queueService.addNotificationEmailJob({
      to: 'a@x.pk', employeeName: 'Ali', actionTitle: 'Salary Disbursed', details: 'fallback', link: '/x',
      emailTemplate: { key: 'payslipDispatch', vars: { date: 'May 2026' } }
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    const { subject, html } = send.mock.calls[0][0];
    expect(subject).toBe('Payslip May 2026');
    expect(html).toContain('Dear Ali, slip for May 2026 is ready');
  });

  it('a rejection skips an "approved"-only leave template (requireTag) and keeps the real reason', async () => {
    mockSettings({ leaveApproval: { subject: 'Leave', body: 'Your leave was approved!' } });
    const send = vi.spyOn(emailService, 'sendMail').mockResolvedValue({ success: true });
    await queueService.addNotificationEmailJob({
      to: 'a@x.pk', employeeName: 'Ali', actionTitle: 'Leave Request Rejected', details: 'Rejected. Reason: busy', link: '/x',
      emailTemplate: { key: 'leaveApproval', requireTag: 'status', vars: { status: 'rejected' } }
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    const { html } = send.mock.calls[0][0];
    expect(html).toContain('Rejected. Reason: busy');
    expect(html).not.toContain('approved!');
  });

  it('WhatsApp uses the template and appends the event if the template omits it', async () => {
    mockSettings({ whatsappAlert: { body: 'Hi {{name}} from {{company}}' } });
    const msg = await composeWhatsAppMessage({ name: 'Ali', title: 'Leave Approved', details: '3 Dec' });
    expect(msg).toBe('Hi Ali from Acme Pvt Ltd\nLeave Approved: 3 Dec');

    vi.restoreAllMocks();
    mockSettings({ whatsappAlert: { body: '{{name}}: {{title}} ({{details}})' } });
    expect(await composeWhatsAppMessage({ name: 'Ali', title: 'T', details: 'D' })).toBe('Ali: T (D)');
  });
});
