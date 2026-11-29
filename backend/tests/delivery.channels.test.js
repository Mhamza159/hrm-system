import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Setting } from '../src/models/setting.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { emailService } from '../src/services/email.service.js';
import { whatsappService, toTemplateParam } from '../src/services/whatsapp.service.js';

const URL = '/api/v1/settings/integrations/delivery';
const sign = (user, roles) =>
  jwt.sign({ userId: user._id.toString(), email: user.email, roles }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

// Capture outbound provider calls instead of hitting Brevo / Meta
const mockFetch = (json) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => json });

describe('Settings → Email & WhatsApp API (owner credentials)', () => {
  let saToken, hrToken;

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_delivery'));
    await seedRolesAndAdmin();
    const saRole = await Role.findOne({ name: 'Super Admin' });
    const hrRole = await Role.findOne({ name: 'HR Manager' });
    const sa = await User.findOne({ roles: saRole._id });
    const hr = await User.create({ email: 'hr.delivery@test.hrm', passwordHash: await User.hashPassword('Secret123!'), roles: [hrRole._id] });
    saToken = sign(sa, ['Super Admin']);
    hrToken = sign(hr, ['HR Manager']);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  afterEach(() => vi.restoreAllMocks());

  it('saves credentials encrypted, never returns secrets, and keeps a secret when left blank', async () => {
    const res = await request(app).put(URL).set('Authorization', `Bearer ${saToken}`).send({
      email: { provider: 'brevo', fromName: 'Acme HR', fromEmail: 'hr@acme.pk', apiKey: 'xkeysib-OWNER-KEY' },
      whatsapp: { enabled: true, phoneNumberId: '1098765', accessToken: 'EAAG-OWNER-TOKEN', templateName: 'hrm_alert', templateLanguage: 'en' }
    });
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('OWNER-KEY');
    expect(body).not.toContain('OWNER-TOKEN');
    expect(res.body.data.secretsSet).toEqual({ smtpPass: false, apiKey: true, whatsappToken: true });
    expect(res.body.data.activeSource).toEqual({ email: 'settings', whatsapp: 'settings' });

    const stored = (await Setting.findOne({ key: 'deliveryChannels' }).lean()).value;
    expect(stored.email.apiKey).not.toContain('OWNER-KEY'); // AES-GCM ciphertext at rest
    expect(stored.whatsapp.accessToken).not.toContain('OWNER-TOKEN');

    // Re-save without secrets (as the UI does): stored secrets survive
    await request(app).put(URL).set('Authorization', `Bearer ${saToken}`).send({
      email: { provider: 'brevo', fromName: 'Acme People', fromEmail: 'hr@acme.pk', apiKey: '' },
      whatsapp: { enabled: true, phoneNumberId: '1098765', accessToken: '', templateName: 'hrm_alert' }
    });
    const after = (await Setting.findOne({ key: 'deliveryChannels' }).lean()).value;
    expect(after.email.apiKey).toBe(stored.email.apiKey);
    expect(after.email.fromName).toBe('Acme People');
  });

  it('is Super Admin only and hidden from the generic settings endpoints', async () => {
    expect((await request(app).get(URL).set('Authorization', `Bearer ${hrToken}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/settings/deliveryChannels').set('Authorization', `Bearer ${saToken}`)).status).toBe(404);
    expect((await request(app).patch('/api/v1/settings/deliveryChannels').set('Authorization', `Bearer ${saToken}`).send({ value: {} })).status).toBe(404);
    const all = await request(app).get('/api/v1/settings').set('Authorization', `Bearer ${saToken}`);
    expect(all.body.data.deliveryChannels).toBeUndefined();
  });

  it('rejects half-configured providers', async () => {
    const res = await request(app).put(URL).set('Authorization', `Bearer ${saToken}`).send({
      email: { provider: 'smtp', smtp: { host: 'smtp.acme.pk' } },
      whatsapp: { enabled: false }
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/SMTP needs/);
  });

  it('emails are sent with the owner Brevo key and sender from Settings', async () => {
    const fetchSpy = mockFetch({ messageId: 'brevo-1' });
    const result = await emailService.sendMail({ to: 'staff@acme.pk', subject: 'Hi', html: '<p>Hi</p>' });
    expect(result).toMatchObject({ success: true, provider: 'brevo' });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toContain('api.brevo.com');
    expect(init.headers['api-key']).toBe('xkeysib-OWNER-KEY');
    expect(JSON.parse(init.body).sender).toEqual({ name: 'Acme People', email: 'hr@acme.pk' });
  });

  it('WhatsApp alerts use the owner Phone Number ID, token and approved template', async () => {
    const fetchSpy = mockFetch({ messages: [{ id: 'wamid.1' }] });
    const result = await whatsappService.sendWhatsAppMessage({ to: '03001234567', message: 'Leave Approved:\n3 Dec' });
    expect(result).toMatchObject({ success: true, source: 'settings', mode: 'template' });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toContain('/1098765/messages');
    expect(init.headers.Authorization).toBe('Bearer EAAG-OWNER-TOKEN');
    const payload = JSON.parse(init.body);
    expect(payload.to).toBe('923001234567');
    expect(payload.template.name).toBe('hrm_alert');
    expect(payload.template.components[0].parameters[0].text).toBe('Leave Approved: · 3 Dec');
    expect(toTemplateParam('a\n\n  b\tc')).toBe('a · b · c');
  });

  it('test endpoints report real delivery results', async () => {
    mockFetch({ messageId: 'brevo-2' });
    const ok = await request(app).post(`${URL}/test-email`).set('Authorization', `Bearer ${saToken}`).send({ to: 'owner@acme.pk' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.provider).toBe('brevo');

    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: { message: 'Invalid OAuth access token' } }) });
    const bad = await request(app).post(`${URL}/test-whatsapp`).set('Authorization', `Bearer ${saToken}`).send({ to: '03001234567' });
    expect(bad.status).toBe(502);
    expect(bad.body.message).toMatch(/Invalid OAuth access token/);
  });

  it('falls back to "not configured" when the owner disables WhatsApp and nothing is in .env', async () => {
    await request(app).put(URL).set('Authorization', `Bearer ${saToken}`).send({
      email: { provider: 'env' },
      whatsapp: { enabled: false }
    });
    const res = await request(app).post(`${URL}/test-whatsapp`).set('Authorization', `Bearer ${saToken}`).send({ to: '03001234567' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not configured/);
  });
});
