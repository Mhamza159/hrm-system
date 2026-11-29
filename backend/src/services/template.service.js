/**
 * @file template.service.js
 * @description Renders Settings → Template Studio templates ({{tag}} placeholders) for
 * outgoing emails and WhatsApp messages. Falls back to built-in defaults so a missing
 * or broken setting never blocks delivery.
 */

import { SettingService, DEFAULT_SETTINGS } from '../modules/settings/setting.service.js';

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param {string} key - Template id (welcomeEmail, leaveApproval, payslipDispatch, passwordReset, whatsappAlert)
 * @param {Object} vars - Tag values, e.g. { name, date, otp, designation }; {{company}} is auto-filled
 * @returns {Promise<{ subject: string, body: string, rawBody: string, html: string } | null>}
 */
export async function renderTemplate(key, vars = {}) {
  let templates = null;
  let company = null;
  try {
    [templates, company] = await Promise.all([
      SettingService.getSetting('templates'),
      vars.company ? null : SettingService.getSetting('company')
    ]);
  } catch {
    // fall through to defaults
  }

  const tpl = templates?.[key]?.body ? templates[key] : DEFAULT_SETTINGS.templates?.[key];
  if (!tpl?.body) return null;

  const values = { company: company?.legalName || company?.name || 'our company', ...vars };
  // Unknown or empty tags render as blank rather than leaking raw {{braces}} to recipients
  const fill = (text = '') => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, tag) => (values[tag] ?? '').toString());

  const body = fill(tpl.body);
  return {
    subject: fill(tpl.subject || ''),
    body,
    rawBody: tpl.body,
    html: escapeHtml(body).replace(/\r?\n/g, '<br>')
  };
}

/**
 * WhatsApp text from the "whatsappAlert" template. The real event (title/details) is
 * appended when the admin's template doesn't reference it, so no alert loses its content.
 */
export async function composeWhatsAppMessage({ name, title, details }) {
  const tpl = await renderTemplate('whatsappAlert', {
    name,
    title,
    details,
    date: new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })
  }).catch(() => null);
  if (!tpl) return `${title}: ${details}`;
  return /\{\{\s*(title|details)\s*\}\}/.test(tpl.rawBody) ? tpl.body : `${tpl.body}\n${title}: ${details}`;
}

export { escapeHtml };
