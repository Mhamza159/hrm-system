/**
 * @file email.service.js
 * @description Enterprise Email Service powered by Nodemailer.
 * 
 * SPECIFICATION & USE CASES:
 * - Module: M0 Foundation (BUILD-GUIDE Section 3 · Row 0.9)
 * - Use cases:
 *   1. M1 Authentication: 6-digit OTP delivery for password reset (Slice 1.7) & 2FA (Slice 1.10).
 *   2. M1 Administration: Temporary password delivery upon HR account reset (Slice 1.14).
 *   3. M3 Employee Onboarding: Welcome emails with credentials (Slice 3.2).
 *   4. M9 Payroll: Monthly branded PDF payslip delivery (Slice 9.11).
 * - Fallback: In development or test without an active SMTP server, logs message to console rather than throwing.
 */

import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { renderTemplate, escapeHtml } from './template.service.js';
import { getDeliveryConfig } from '../modules/settings/deliveryChannels.service.js';

class EmailService {
  constructor() {
    this.transporter = null;
    this.initTransporter();
  }

  /**
   * Initialize SMTP connection pool or mock logger
   */
  initTransporter() {
    if (env.SMTP_HOST && env.SMTP_USER) {
      const isGmail = env.SMTP_HOST?.includes('gmail') || env.SMTP_USER?.includes('@gmail');
      const transportConfig = isGmail
        ? {
            service: 'gmail',
            auth: {
              user: env.SMTP_USER,
              pass: env.SMTP_PASS
            },
            connectionTimeout: 8000,
            greetingTimeout: 8000,
            socketTimeout: 10000
          }
        : {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_PORT === 465,
            auth: {
              user: env.SMTP_USER,
              pass: env.SMTP_PASS
            },
            connectionTimeout: 8000,
            greetingTimeout: 8000,
            socketTimeout: 10000
          };

      this.transporter = nodemailer.createTransport(transportConfig);
    } else {
      // Development & test mock logger
      this.transporter = {
        sendMail: async (options) => {
          console.log(`📧 [MOCK EMAIL] To: ${options.to} | Subject: ${options.subject}`);
          return { messageId: `mock-${Date.now()}`, simulated: true };
        }
      };
    }
  }

  /**
   * SMTP transporter built from Settings → Email & WhatsApp API, reused until those settings change.
   */
  getSettingsTransporter(smtp) {
    const key = JSON.stringify([smtp.host, smtp.port, smtp.secure, smtp.user, smtp.pass]);
    if (this.settingsTransport?.key !== key) {
      this.settingsTransport = {
        key,
        transporter: nodemailer.createTransport({
          host: smtp.host,
          port: smtp.port || 587,
          secure: smtp.secure || smtp.port === 465,
          auth: { user: smtp.user, pass: smtp.pass },
          connectionTimeout: 8000,
          greetingTimeout: 8000,
          socketTimeout: 10000
        })
      };
    }
    return this.settingsTransport.transporter;
  }

  async sendViaBrevo({ apiKey, sender, to, subject, html, text, attachments }) {
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { accept: 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          sender,
          to: Array.isArray(to) ? to.map((e) => ({ email: e })) : [{ email: to }],
          subject,
          htmlContent: html,
          textContent: text,
          ...(attachments?.length ? { attachment: attachments.map((a) => ({ name: a.filename, content: Buffer.from(a.content).toString('base64') })) } : {})
        })
      });
      const data = await response.json();
      if (response.ok && data.messageId) {
        console.log(`📧 [BREVO] Dispatched email to ${to} (ID: ${data.messageId})`);
        return { success: true, messageId: data.messageId, provider: 'brevo' };
      }
      return { success: false, error: data.message || 'Brevo API error', provider: 'brevo' };
    } catch (err) {
      return { success: false, error: err.message, provider: 'brevo' };
    }
  }

  async sendViaResend({ apiKey, from, to, subject, html, text, attachments }) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from, to: Array.isArray(to) ? to : [to], subject, html, text,
          ...(attachments?.length ? { attachments: attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64') })) } : {})
        })
      });
      const data = await response.json();
      if (response.ok && data.id) {
        console.log(`📧 [RESEND] Dispatched email to ${to} (ID: ${data.id})`);
        return { success: true, messageId: data.id, provider: 'resend' };
      }
      return { success: false, error: data.message || 'Resend API error', provider: 'resend' };
    } catch (err) {
      return { success: false, error: err.message, provider: 'resend' };
    }
  }

  async sendViaSmtp({ transporter, from, to, subject, html, text, attachments }) {
    try {
      const info = await transporter.sendMail({ from, to, subject, html, text, ...(attachments?.length ? { attachments } : {}) });
      // The development logger only prints the message: flagged so callers can tell it was not delivered
      return info.simulated
        ? { success: true, simulated: true, messageId: info.messageId, provider: 'none' }
        : { success: true, messageId: info.messageId, provider: 'smtp' };
    } catch (error) {
      console.error('Email sending failed:', error.message);
      return { success: false, error: error.message, provider: 'smtp' };
    }
  }

  /**
   * Universal email dispatcher.
   * Order: owner credentials from Settings → Email & WhatsApp API, else the server .env chain
   * (Brevo → Resend → SMTP), else the development mock logger.
   * @param {Object} options
   * @param {string} options.to - Recipient email address
   * @param {string} options.subject - Email subject line
   * @param {string} options.html - HTML body
   * @param {string} [options.text] - Plaintext fallback
   * @returns {Promise<{ success: boolean, messageId?: string, error?: string, provider?: string }>}
   */
  async sendMail({ to, subject, html, text, attachments }) {
    const msg = { to, subject, html, text: text || String(html || '').replace(/<[^>]+>/g, ''), attachments };

    // 1. Owner-configured provider (Settings)
    const cfg = (await getDeliveryConfig().catch(() => ({})))?.email || {};
    const fromName = cfg.fromName || 'HRM Enterprise';
    if (cfg.provider === 'brevo' && cfg.apiKey) {
      return this.sendViaBrevo({ apiKey: cfg.apiKey, sender: { name: fromName, email: cfg.fromEmail }, ...msg });
    }
    if (cfg.provider === 'resend' && cfg.apiKey) {
      return this.sendViaResend({ apiKey: cfg.apiKey, from: `${fromName} <${cfg.fromEmail}>`, ...msg });
    }
    if (cfg.provider === 'smtp' && cfg.smtp?.host && cfg.smtp?.user) {
      return this.sendViaSmtp({
        transporter: this.getSettingsTransporter(cfg.smtp),
        from: `${fromName} <${cfg.fromEmail || cfg.smtp.user}>`,
        ...msg
      });
    }

    // 2. Server environment (.env) chain
    if (env.BREVO_API_KEY) {
      const res = await this.sendViaBrevo({
        apiKey: env.BREVO_API_KEY,
        sender: { name: 'HRM Enterprise', email: env.SMTP_FROM || env.SMTP_USER },
        ...msg
      });
      if (res.success) return res;
      console.error('Brevo API error (falling back to Resend/SMTP):', res.error);
    }
    if (env.RESEND_API_KEY) {
      return this.sendViaResend({
        apiKey: env.RESEND_API_KEY,
        from: env.RESEND_FROM || 'HRM Enterprise <onboarding@resend.dev>',
        ...msg
      });
    }

    // 3. Env SMTP transporter (or the mock logger when no SMTP is configured)
    return this.sendViaSmtp({ transporter: this.transporter, from: env.SMTP_FROM, ...msg });
  }

  /**
   * Dispatch 6-digit verification OTP (M1 Slices 1.7 & 1.10)
   * @param {string} to - Recipient email
   * @param {string} otp - 6-digit numeric OTP code
   * @param {string} [purpose='Password Reset'] - Context of OTP request
   * @returns {Promise<Object>}
   */
  async sendOtpEmail(to, otp, purpose = 'Password Reset', name = '') {
    // Wording comes from Settings → Template Studio ("passwordReset"); the OTP box below is always shown
    const tpl = await renderTemplate('passwordReset', {
      name: name || 'User',
      otp,
      date: new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })
    });
    const subject = tpl?.subject || `HRM System — ${purpose} Code: ${otp}`;
    const intro = tpl?.html || `You have requested a <strong>${escapeHtml(purpose)}</strong> verification code.`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0f172a; margin-top: 0;">HRM Enterprise Security</h2>
        <p style="color: #475569; font-size: 14px;">${intro}</p>
        <div style="background-color: #f1f5f9; padding: 18px; border-radius: 6px; text-align: center; margin: 24px 0;">
          <span style="font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #4f46e5; font-family: monospace;">${otp}</span>
        </div>
      </div>
    `;
    return this.sendMail({ to, subject, html });
  }

  /**
   * Dispatch administrative temporary password (M1 Slice 1.14)
   * @param {string} to - Recipient email
   * @param {string} tempPassword - Generated temporary password
   * @returns {Promise<Object>}
   */
  async sendTemporaryPasswordEmail(to, tempPassword) {
    const subject = 'HRM System — Your Temporary Login Password';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0f172a; margin-top: 0;">HRM Enterprise Account</h2>
        <p style="color: #475569; font-size: 14px;">An administrator has reset your account password. Use the following temporary password to sign in:</p>
        <div style="background-color: #f1f5f9; padding: 16px; border-radius: 6px; text-align: center; margin: 20px 0;">
          <code style="font-size: 18px; font-weight: 600; color: #0f172a;">${tempPassword}</code>
        </div>
        <p style="color: #b45309; font-size: 13px; font-weight: 500;">You will be required to choose a new password upon your initial sign-in.</p>
      </div>
    `;
    return this.sendMail({ to, subject, html });
  }

  /**
   * Dispatch employee welcome onboarding email with login credentials (M3 Slice 3.2)
   * @param {string} to - Employee email
   * @param {string} name - Employee full name
   * @param {string} tempPassword - Generated initial temporary password
   * @returns {Promise<Object>}
   */
  async sendWelcomeOnboardingEmail(to, name, tempPassword = null, designation = '') {
    // Wording from Settings → Template Studio ("welcomeEmail"); the login block below is always appended
    const tpl = await renderTemplate('welcomeEmail', { name, designation });
    const subject = tpl?.subject || 'Welcome to the Team — Your HRM Portal Login Credentials';
    const intro = tpl?.html || `Welcome, ${escapeHtml(name)}! Your HRM self-service account has been set up successfully.`;
    // Without a freshly issued password (e.g. a resend) never print a placeholder one
    const credentialLine = tempPassword
      ? `<p style="margin: 0; font-size: 13px; color: #64748b;"><strong>Temporary Password:</strong> <code style="font-weight: 600; color: #0f172a;">${escapeHtml(tempPassword)}</code></p>`
      : `<p style="margin: 0; font-size: 13px; color: #64748b;">Use the password shared at account creation, or choose <strong>Forgot Password</strong> on the sign-in page.</p>`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <p style="color: #334155; font-size: 14px;">${intro}</p>
        <div style="background-color: #f8fafc; border: 1px solid #eaecf0; padding: 16px; border-radius: 6px; margin: 20px 0;">
          <p style="margin: 0 0 8px 0; font-size: 13px; color: #64748b;"><strong>Portal URL:</strong> <a href="${env.CLIENT_URL}" style="color: #00C471;">${env.CLIENT_URL}</a></p>
          <p style="margin: 0 0 8px 0; font-size: 13px; color: #64748b;"><strong>Username:</strong> ${escapeHtml(to)}</p>
          ${credentialLine}
        </div>
        ${tempPassword ? '<p style="color: #b45309; font-size: 13px;">For security, you will be prompted to change your password immediately upon your first sign in.</p>' : ''}
      </div>
    `;
    return this.sendMail({ to, subject, html });
  }

  /**
   * Dispatch interview schedule confirmation email to candidate (M15 Recruitment)
   * @param {Object} params
   * @returns {Promise<Object>}
   */
  async sendInterviewScheduledEmail({ to, candidateName, jobTitle, roundNumber, roundType, scheduledDate, durationMinutes, meetingLink }) {
    const formattedDate = new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      dateStyle: 'full',
      timeStyle: 'short'
    }).format(new Date(scheduledDate));

    const subject = `Interview Invitation: ${jobTitle} — Round ${roundNumber} (${roundType})`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 28px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
        <div style="margin-bottom: 20px; border-bottom: 2px solid #00C471; padding-bottom: 12px;">
          <h2 style="color: #0f172a; margin: 0; font-size: 20px;">Interview Invitation</h2>
          <p style="color: #00C471; font-weight: 600; font-size: 13px; margin: 4px 0 0 0;">ELVARA HRM · Talent Acquisition</p>
        </div>
        
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">Dear <strong>${candidateName}</strong>,</p>
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">
          Thank you for your application for the <strong>${jobTitle}</strong> position. We are pleased to invite you to the upcoming interview stage.
        </p>

        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #00C471; border-radius: 8px; padding: 18px; margin: 24px 0;">
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;"><strong>Stage / Round:</strong> Round ${roundNumber} — ${roundType}</p>
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;"><strong>Date & Time:</strong> ${formattedDate} (PKT)</p>
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;"><strong>Duration:</strong> ${durationMinutes || 45} minutes</p>
          ${meetingLink ? `<p style="margin: 0; font-size: 13px; color: #475569;"><strong>Meeting Link / Details:</strong> <a href="${meetingLink}" target="_blank" style="color: #00C471; font-weight: 600; text-decoration: underline;">${meetingLink}</a></p>` : ''}
        </div>

        <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
          Please ensure you have a quiet environment and stable internet connection. If you have any scheduling conflicts, reply directly to this notification.
        </p>
      </div>
    `;

    return this.sendMail({ to, subject, html });
  }

  /**
   * Dispatch candidate job offer letter notification
   * @param {Object} params
   * @returns {Promise<Object>}
   */
  async sendOfferLetterEmail({ to, candidateName, jobTitle, baseSalaryFormatted, joiningDateFormatted }) {
    const subject = `Job Offer: ${jobTitle} — ELVARA HRM Enterprise`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 28px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
        <div style="margin-bottom: 20px; border-bottom: 2px solid #00C471; padding-bottom: 12px;">
          <h2 style="color: #0f172a; margin: 0; font-size: 20px;">Formal Employment Offer</h2>
          <p style="color: #00C471; font-weight: 600; font-size: 13px; margin: 4px 0 0 0;">ELVARA HRM · Talent Acquisition</p>
        </div>
        
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">Dear <strong>${candidateName}</strong>,</p>
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">
          Congratulations! Following your successful evaluation through our recruitment process, we are pleased to offer you the position of <strong>${jobTitle}</strong> at ELVARA HRM Enterprise.
        </p>

        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #00C471; border-radius: 8px; padding: 18px; margin: 24px 0;">
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;"><strong>Position:</strong> ${jobTitle}</p>
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;"><strong>Base Compensation:</strong> PKR ${baseSalaryFormatted} / month</p>
          <p style="margin: 0; font-size: 13px; color: #475569;"><strong>Expected Joining Date:</strong> ${joiningDateFormatted}</p>
        </div>

        <p style="color: #334155; font-size: 13px; line-height: 1.6;">
          Your formal offer letter has been generated. Please coordinate with our Human Resources department to complete your onboarding formalities.
        </p>

        <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0;">
          <p style="color: #64748b; font-size: 12px; margin: 0;">
            Welcome to the team! If you have any questions, please feel free to reach out to our Talent Acquisition team.
          </p>
        </div>
      </div>
    `;

    return this.sendMail({ to, subject, html });
  }
}

export const emailService = new EmailService();

