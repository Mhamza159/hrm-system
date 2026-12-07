/**
 * @file DeliveryChannelsForm.jsx
 * @description Settings → Email & WhatsApp API. The owner plugs in their own SMTP / Brevo / Resend
 * and WhatsApp Cloud API credentials; the backend encrypts secrets and never sends them back.
 * Saved credentials override the server .env; "Send test" proves delivery end-to-end.
 */

import React, { useEffect, useState } from 'react';
import { Mail, MessageSquare, Save, Send, ShieldCheck, Loader2, Info } from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetDeliveryChannelsQuery,
  useUpdateDeliveryChannelsMutation,
  useTestEmailDeliveryMutation,
  useTestWhatsAppDeliveryMutation
} from '../settingsApi.js';
import { Select } from '../../../components/common/Select.jsx';

const inputCls =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-60';
const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1';
const cardCls = 'bg-white dark:bg-[#111D17] border border-[#EAECF0] dark:border-[#1A3125] rounded-2xl p-6 shadow-2xs space-y-4';

const SOURCE_BADGE = {
  settings: { text: 'Using these settings', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' },
  environment: { text: 'Using server .env (fallback)', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' },
  none: { text: 'Not configured — messages are not delivered', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60' }
};

const EMPTY = {
  email: { provider: 'env', fromName: '', fromEmail: '', smtp: { host: '', port: 587, secure: false, user: '', pass: '' }, apiKey: '' },
  whatsapp: { enabled: false, phoneNumberId: '', accessToken: '', templateName: '', templateLanguage: 'en' }
};

function SourceBadge({ source }) {
  const b = SOURCE_BADGE[source] || SOURCE_BADGE.none;
  return <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${b.cls}`}>{b.text}</span>;
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="text-[11px] text-slate-400 mt-1 block">{hint}</span>}
    </label>
  );
}

export function DeliveryChannelsForm() {
  const { data, isLoading } = useGetDeliveryChannelsQuery();
  const [save, { isLoading: isSaving }] = useUpdateDeliveryChannelsMutation();
  const [testEmail, { isLoading: isTestingEmail }] = useTestEmailDeliveryMutation();
  const [testWhatsApp, { isLoading: isTestingWa }] = useTestWhatsAppDeliveryMutation();

  const payload = data?.data || data || {};
  const secretsSet = payload.secretsSet || {};
  const activeSource = payload.activeSource || {};

  const [form, setForm] = useState(EMPTY);
  const [emailTo, setEmailTo] = useState('');
  const [waTo, setWaTo] = useState('');

  useEffect(() => {
    if (payload.config) {
      setForm({
        email: { ...EMPTY.email, ...payload.config.email, smtp: { ...EMPTY.email.smtp, ...(payload.config.email?.smtp || {}) } },
        whatsapp: { ...EMPTY.whatsapp, ...payload.config.whatsapp }
      });
    }
  }, [payload.config]);

  const setEmail = (patch) => setForm((f) => ({ ...f, email: { ...f.email, ...patch } }));
  const setSmtp = (patch) => setForm((f) => ({ ...f, email: { ...f.email, smtp: { ...f.email.smtp, ...patch } } }));
  const setWa = (patch) => setForm((f) => ({ ...f, whatsapp: { ...f.whatsapp, ...patch } }));

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await save(form).unwrap();
      // Secrets are never echoed back: clear the typed values once stored
      setForm((f) => ({ email: { ...f.email, apiKey: '', smtp: { ...f.email.smtp, pass: '' } }, whatsapp: { ...f.whatsapp, accessToken: '' } }));
      toast.success('Delivery credentials saved securely');
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to save delivery credentials');
    }
  };

  const runTest = async (fn, body, okFallback) => {
    try {
      const res = await fn(body).unwrap();
      toast.success(res?.message || okFallback);
    } catch (err) {
      toast.error(err?.data?.message || 'Test failed');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading delivery settings...
      </div>
    );
  }

  const provider = form.email.provider;
  const secretHint = (isSet) => (isSet ? 'Saved securely. Leave blank to keep the current value.' : undefined);
  const secretPlaceholder = (isSet) => (isSet ? '•••••••• (saved)' : '');

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex items-start gap-2.5 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-200">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
        <p>
          Credentials are encrypted (AES-256) before they are stored and are never shown again. Values saved here take
          priority over the server's environment configuration. Use <strong>Send test</strong> to confirm delivery.
        </p>
      </div>

      {/* EMAIL */}
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Mail className="w-4 h-4 text-emerald-500" /> Email Delivery
          </h3>
          <SourceBadge source={activeSource.email} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Provider">
            <Select className={inputCls} value={provider} onChange={(e) => setEmail({ provider: e.target.value })}>
              <option value="env">Server default (.env)</option>
              <option value="smtp">SMTP (Gmail, Outlook, cPanel…)</option>
              <option value="brevo">Brevo API</option>
              <option value="resend">Resend API</option>
            </Select>
          </Field>
          <Field label="Sender Name">
            <input className={inputCls} value={form.email.fromName} onChange={(e) => setEmail({ fromName: e.target.value })} placeholder="e.g. Acme HR" disabled={provider === 'env'} />
          </Field>
          <Field label="Sender Email" hint={provider === 'brevo' || provider === 'resend' ? 'Must be a sender verified with the provider.' : undefined}>
            <input type="email" className={inputCls} value={form.email.fromEmail} onChange={(e) => setEmail({ fromEmail: e.target.value })} placeholder="hr@yourcompany.com" disabled={provider === 'env'} />
          </Field>
        </div>

        {provider === 'smtp' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="SMTP Host">
              <input className={inputCls} value={form.email.smtp.host} onChange={(e) => setSmtp({ host: e.target.value })} placeholder="smtp.gmail.com" />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Port">
                <input type="number" className={inputCls} value={form.email.smtp.port} onChange={(e) => setSmtp({ port: Number(e.target.value) })} />
              </Field>
              <label className="flex items-center gap-2 mt-6 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={form.email.smtp.secure} onChange={(e) => setSmtp({ secure: e.target.checked })} className="accent-[#00C471] w-4 h-4" />
                SSL/TLS (port 465)
              </label>
            </div>
            <Field label="Username">
              <input className={inputCls} value={form.email.smtp.user} onChange={(e) => setSmtp({ user: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Password / App Password" hint={secretHint(secretsSet.smtpPass)}>
              <input type="password" className={inputCls} value={form.email.smtp.pass} onChange={(e) => setSmtp({ pass: e.target.value })} placeholder={secretPlaceholder(secretsSet.smtpPass)} autoComplete="new-password" />
            </Field>
          </div>
        )}

        {(provider === 'brevo' || provider === 'resend') && (
          <Field label={`${provider === 'brevo' ? 'Brevo' : 'Resend'} API Key`} hint={secretHint(secretsSet.apiKey)}>
            <input type="password" className={inputCls} value={form.email.apiKey} onChange={(e) => setEmail({ apiKey: e.target.value })} placeholder={secretPlaceholder(secretsSet.apiKey)} autoComplete="new-password" />
          </Field>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <input type="email" className={inputCls} value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="Send a test to (defaults to your login email)" />
          <button
            type="button"
            disabled={isTestingEmail}
            onClick={() => runTest(testEmail, { to: emailTo || undefined }, 'Test email sent')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 shrink-0 bg-white dark:bg-[#13221B] border border-[#EAECF0] dark:border-[#1A3125] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A3125] rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isTestingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send test email
          </button>
        </div>
      </div>

      {/* WHATSAPP */}
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-500" /> WhatsApp Business (Cloud API)
          </h3>
          <SourceBadge source={activeSource.whatsapp} />
        </div>

        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={form.whatsapp.enabled} onChange={(e) => setWa({ enabled: e.target.checked })} className="accent-[#00C471] w-4 h-4" />
          Enable WhatsApp delivery with these credentials
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Phone Number ID" hint="Meta Business → WhatsApp → API Setup (digits only).">
            <input className={inputCls} value={form.whatsapp.phoneNumberId} onChange={(e) => setWa({ phoneNumberId: e.target.value.replace(/\D/g, '') })} placeholder="1234567890" />
          </Field>
          <Field label="Permanent Access Token" hint={secretHint(secretsSet.whatsappToken)}>
            <input type="password" className={inputCls} value={form.whatsapp.accessToken} onChange={(e) => setWa({ accessToken: e.target.value })} placeholder={secretPlaceholder(secretsSet.whatsappToken)} autoComplete="new-password" />
          </Field>
          <Field label="Approved Template Name" hint="Needed for alerts outside the 24-hour chat window. The template must have one body variable {{1}}; the alert text is placed there.">
            <input className={inputCls} value={form.whatsapp.templateName} onChange={(e) => setWa({ templateName: e.target.value.toLowerCase() })} placeholder="hrm_alert" />
          </Field>
          <Field label="Template Language Code">
            <input className={inputCls} value={form.whatsapp.templateLanguage} onChange={(e) => setWa({ templateLanguage: e.target.value })} placeholder="en" />
          </Field>
        </div>

        {!form.whatsapp.templateName && form.whatsapp.enabled && (
          <p className="flex items-start gap-2 text-[11px] text-amber-700 dark:text-amber-300">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Without an approved template, WhatsApp only delivers to people who messaged your business number in the last 24 hours.
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <input className={inputCls} value={waTo} onChange={(e) => setWaTo(e.target.value)} placeholder="Send a test to (e.g. 03001234567)" />
          <button
            type="button"
            disabled={isTestingWa}
            onClick={() => runTest(testWhatsApp, { to: waTo }, 'Test WhatsApp sent')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 shrink-0 bg-white dark:bg-[#13221B] border border-[#EAECF0] dark:border-[#1A3125] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A3125] rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isTestingWa ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send test WhatsApp
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#00C471] hover:bg-[#049856] text-white rounded-xl text-sm font-semibold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {isSaving ? 'Saving...' : 'Save Delivery Settings'}
        </button>
      </div>
    </form>
  );
}
