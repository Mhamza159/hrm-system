/**
 * @file deliveryChannels.service.js
 * @description Owner-configurable Email (SMTP / Brevo / Resend) and WhatsApp Cloud API credentials
 * (Settings → Email & WhatsApp API). Secrets are AES-256-GCM encrypted at rest and never returned
 * to the browser; the UI only learns whether a secret is set. When nothing is configured here the
 * system falls back to the server's environment variables (.env), so existing setups keep working.
 */

import { z } from 'zod';
import { SettingService } from './setting.service.js';
import { encrypt, decrypt } from '../../utils/crypto.js';
import { ApiError } from '../../utils/ApiError.js';
import { env } from '../../config/env.js';

export const DELIVERY_KEY = 'deliveryChannels';

const optionalText = (max) => z.string().trim().max(max).optional().or(z.literal(''));

export const deliveryChannelsSchema = z.object({
  email: z
    .object({
      provider: z.enum(['env', 'smtp', 'brevo', 'resend']).default('env'),
      fromName: optionalText(100),
      fromEmail: z.string().trim().email('Sender email must be a valid address').optional().or(z.literal('')),
      smtp: z
        .object({
          host: optionalText(255),
          port: z.coerce.number().int().min(1).max(65535).default(587),
          secure: z.boolean().default(false),
          user: optionalText(255),
          pass: optionalText(500)
        })
        .default({}),
      apiKey: optionalText(500)
    })
    .default({}),
  whatsapp: z
    .object({
      enabled: z.boolean().default(false),
      phoneNumberId: z.string().trim().regex(/^\d*$/, 'Phone Number ID contains digits only').max(40).optional().or(z.literal('')),
      accessToken: optionalText(2000),
      // Meta-approved template with one body variable ({{1}}) that receives the alert text
      templateName: z.string().trim().regex(/^[a-z0-9_]*$/, 'Template names use lowercase letters, digits and _').max(512).optional().or(z.literal('')),
      templateLanguage: z.string().trim().max(10).default('en')
    })
    .default({})
});

const SECRETS = [
  ['email', 'smtp', 'pass'],
  ['email', 'apiKey'],
  ['whatsapp', 'accessToken']
];
const getAt = (obj, path) => path.reduce((o, k) => o?.[k], obj);
const setAt = (obj, path, value) => {
  const last = path[path.length - 1];
  const parent = path.slice(0, -1).reduce((o, k) => (o[k] ??= {}), obj);
  parent[last] = value;
};

const readStored = async () => {
  const raw = await SettingService.getSetting(DELIVERY_KEY).catch(() => null);
  return raw && typeof raw === 'object' ? raw : {};
};

const safeDecrypt = (v) => {
  try {
    return decrypt(v);
  } catch {
    return ''; // key rotated / corrupted: treat as unset rather than crash delivery
  }
};

/** Decrypted config for the email/WhatsApp services (server-side only). */
export async function getDeliveryConfig() {
  const cfg = structuredClone(await readStored());
  for (const p of SECRETS) {
    const v = getAt(cfg, p);
    if (v) setAt(cfg, p, safeDecrypt(v));
  }
  return cfg;
}

/** Which source each channel currently uses, for the Settings UI. */
const activeSources = (cfg) => {
  const e = cfg.email || {};
  const emailFromSettings =
    (e.provider === 'smtp' && e.smtp?.host && e.smtp?.user) || (['brevo', 'resend'].includes(e.provider) && e.apiKey);
  const emailFromEnv = env.BREVO_API_KEY || env.RESEND_API_KEY || (env.SMTP_HOST && env.SMTP_USER);
  const w = cfg.whatsapp || {};
  const waFromSettings = w.enabled && w.phoneNumberId && w.accessToken;
  const waFromEnv = process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID;
  return {
    email: emailFromSettings ? 'settings' : emailFromEnv ? 'environment' : 'none',
    whatsapp: waFromSettings ? 'settings' : waFromEnv ? 'environment' : 'none'
  };
};

/** Masked view for the browser: secrets blanked, only "is set" flags exposed. */
export async function getMaskedDeliveryConfig() {
  const stored = await readStored();
  const masked = structuredClone(stored);
  for (const p of SECRETS) setAt(masked, p, '');
  return {
    config: deliveryChannelsSchema.parse(masked),
    secretsSet: {
      smtpPass: Boolean(getAt(stored, SECRETS[0])),
      apiKey: Boolean(getAt(stored, SECRETS[1])),
      whatsappToken: Boolean(getAt(stored, SECRETS[2]))
    },
    activeSource: activeSources(await getDeliveryConfig())
  };
}

/**
 * Save owner credentials. A blank secret keeps the stored one (the UI never receives it back);
 * `clearSecrets: ['smtpPass' | 'apiKey' | 'whatsappToken']` removes one explicitly.
 */
export async function updateDeliveryConfig(payload, actor, ip) {
  const parsed = deliveryChannelsSchema.safeParse(payload || {});
  if (!parsed.success) {
    const msg = parsed.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
    throw new ApiError(400, `Validation failed: ${msg}`);
  }
  const next = parsed.data;
  const stored = await readStored();
  const clear = new Set(payload?.clearSecrets || []);
  const clearKeys = ['smtpPass', 'apiKey', 'whatsappToken'];

  SECRETS.forEach((p, i) => {
    const incoming = getAt(next, p);
    if (clear.has(clearKeys[i])) setAt(next, p, '');
    else if (incoming) setAt(next, p, encrypt(incoming));
    else setAt(next, p, getAt(stored, p) || '');
  });

  // Reject half-configured providers up front instead of letting every email fail silently later
  const e = next.email;
  if (['brevo', 'resend'].includes(e.provider) && (!e.apiKey || !e.fromEmail)) {
    throw new ApiError(400, `${e.provider === 'brevo' ? 'Brevo' : 'Resend'} needs an API key and a verified sender email.`);
  }
  if (e.provider === 'smtp' && (!e.smtp.host || !e.smtp.user || !e.smtp.pass)) {
    throw new ApiError(400, 'SMTP needs a host, username and password.');
  }
  if (next.whatsapp.enabled && (!next.whatsapp.phoneNumberId || !next.whatsapp.accessToken)) {
    throw new ApiError(400, 'WhatsApp needs both a Phone Number ID and an Access Token before it can be enabled.');
  }

  await SettingService.updateSetting(DELIVERY_KEY, next, actor, ip, 'Updated email & WhatsApp delivery credentials');
  return getMaskedDeliveryConfig();
}
