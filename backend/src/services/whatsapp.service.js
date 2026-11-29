/**
 * @file whatsapp.service.js
 * @description WhatsApp Cloud API Gateway & Sandbox Adapter (Module M8 / Slice 8.4).
 * 
 * SPECIFICATION & REGIONAL INTEGRITY:
 * - Module: M8 Notifications & Announcements (BUILD-GUIDE Section 9 · Row 8.4)
 * - Regional Dialing: Formats Pakistani mobile numbers (03XXXXXXXXX, 923XXXXXXXXX)
 *   into standard international E.164 format (+923XXXXXXXXX).
 * - Multi-Channel Fallback: In development, test, or when API credentials are absent,
 *   logs structured payload to sandbox logger without interrupting runtime pipeline.
 */

import { env } from '../config/env.js';
import { getDeliveryConfig } from '../modules/settings/deliveryChannels.service.js';

// WhatsApp template parameters reject newlines/tabs and >4 consecutive spaces; cap at 1024 chars
export const toTemplateParam = (text = '') =>
  String(text).replace(/\s*[\r\n\t]+\s*/g, ' · ').replace(/ {4,}/g, '   ').trim().slice(0, 1024);

class WhatsAppService {
  constructor() {
    this.apiUrl = 'https://graph.facebook.com/v21.0';
    this.token = process.env.WHATSAPP_TOKEN || null;
    this.phoneId = process.env.WHATSAPP_PHONE_ID || null;
  }

  /**
   * Format Pakistani and international phone numbers into clean E.164 format
   * 
   * @param {string} phone
   * @returns {string} E.164 formatted number (e.g. +923001234567)
   */
  formatPhoneNumber(phone) {
    if (!phone || typeof phone !== 'string') return '';

    // Strip whitespace, hyphens, and parentheses
    let cleaned = phone.replace(/[\s\-\(\)]/g, '');

    // Convert local Pakistani format 03XXXXXXXXX to +923XXXXXXXXX
    if (/^03\d{9}$/.test(cleaned)) {
      return `+92${cleaned.substring(1)}`;
    }

    // Convert 923XXXXXXXXX to +923XXXXXXXXX
    if (/^923\d{9}$/.test(cleaned)) {
      return `+${cleaned}`;
    }

    // Add + prefix if missing for international numbers
    if (!cleaned.startsWith('+') && cleaned.length >= 10) {
      return `+${cleaned}`;
    }

    return cleaned;
  }

  /**
   * Send WhatsApp text or template message
   * 
   * @param {Object} options
   * @param {string} options.to - Recipient phone number
   * @param {string} options.message - Text body
   * @param {string} [options.templateName] - Meta approved template identifier
   * @param {Array} [options.templateData] - Template parameter components
   * @returns {Promise<{ success: boolean, messageId?: string, formattedPhone: string, error?: string }>}
   */
  /**
   * Credentials: Settings → Email & WhatsApp API first, then server .env, else null (mock mode).
   */
  async resolveCredentials() {
    const w = (await getDeliveryConfig().catch(() => ({})))?.whatsapp || {};
    if (w.enabled && w.phoneNumberId && w.accessToken) {
      return { token: w.accessToken, phoneId: w.phoneNumberId, templateName: w.templateName || '', templateLanguage: w.templateLanguage || 'en', source: 'settings' };
    }
    if (this.token && this.phoneId) {
      return {
        token: this.token,
        phoneId: this.phoneId,
        templateName: process.env.WHATSAPP_TEMPLATE_NAME || '',
        templateLanguage: process.env.WHATSAPP_TEMPLATE_LANG || 'en',
        source: 'environment'
      };
    }
    return null;
  }

  async sendWhatsAppMessage({ to, message, templateName, templateData = [] }) {
    const formattedPhone = this.formatPhoneNumber(to);

    if (!formattedPhone) {
      return {
        success: false,
        error: 'Invalid or missing phone number',
        formattedPhone: ''
      };
    }

    const creds = await this.resolveCredentials();

    // If Cloud API credentials are configured, execute external HTTPS dispatch
    if (creds) {
      // Business-initiated messages outside the 24h service window must use an approved template;
      // the alert text goes into the template's single body variable {{1}}.
      const effectiveTemplate = templateName || creds.templateName;
      const effectiveData = templateName
        ? templateData
        : [{ type: 'body', parameters: [{ type: 'text', text: toTemplateParam(message) }] }];
      try {
        const payload = effectiveTemplate
          ? {
              messaging_product: 'whatsapp',
              to: formattedPhone.replace('+', ''),
              type: 'template',
              template: {
                name: effectiveTemplate,
                language: { code: creds.templateLanguage || 'en' },
                components: effectiveData
              }
            }
          : {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: formattedPhone.replace('+', ''),
              type: 'text',
              text: { preview_url: false, body: message }
            };

        const res = await fetch(`${this.apiUrl}/${creds.phoneId}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${creds.token}`
          },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || `WhatsApp Cloud API error (${res.status})`);
        }

        return {
          success: true,
          messageId: data.messages?.[0]?.id || `wa-${Date.now()}`,
          formattedPhone,
          source: creds.source,
          mode: effectiveTemplate ? 'template' : 'text'
        };
      } catch (err) {
        console.error('[WhatsAppService] API dispatch error:', err.message);
        return {
          success: false,
          error: err.message,
          formattedPhone
        };
      }
    }

    // Development & Test Sandbox Logger Fallback (Zero network failure risk)
    console.log(`📱 [MOCK WHATSAPP SANDBOX] To: ${formattedPhone} | Message: ${message}`);
    return {
      success: true,
      mock: true, // nothing configured: logged only, not delivered
      messageId: `wa-mock-${Date.now()}`,
      formattedPhone
    };
  }
}

export const whatsappService = new WhatsAppService();
