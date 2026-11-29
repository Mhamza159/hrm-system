import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Notification } from '../src/models/notification.model.js';
import { Setting } from '../src/models/setting.model.js';
import { notify } from '../src/services/notify.service.js';
import { queueService } from '../src/services/queue.service.js';
import { SETTING_SCHEMAS } from '../src/modules/settings/setting.validation.js';
import { updatePreferences, getPreferences } from '../src/modules/notifications/notification.service.js';
import { NOTIFICATION_CATEGORIES, resolveNotificationCategory } from '../src/utils/notificationCategories.js';

const on = { inApp: true, email: true, whatsapp: false };

describe('Settings → Notifications & Alerts: coverage and integration', () => {
  let user;

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_notif_prefs'));
    await User.init();
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Notification.deleteMany({}), Setting.deleteMany({})]);
    user = await User.create({ email: 'prefs.user@test.hrm', passwordHash: await User.hashPassword('Secret123!') });
    vi.restoreAllMocks();
  });

  it('every module that sends notifications maps to a settings category', () => {
    const senders = {
      leave: 'leave', holiday: 'leave', attendance: 'attendance', payroll: 'payroll', loan: 'loan',
      expense: 'expense', asset: 'asset', onboarding: 'onboarding', offboarding: 'onboarding',
      performance: 'performance', attrition: 'performance', project: 'project', recruitment: 'recruitment',
      birthday: 'rewards', anniversary: 'rewards', rewards: 'rewards', feedback: 'feedback', chat: 'chat',
      chatbot: 'chat', security: 'security', profile: 'profile', announcement: 'announcement', policies: 'announcement'
    };
    for (const [module, category] of Object.entries(senders)) {
      expect(resolveNotificationCategory(module), module).toBe(category);
    }
  });

  it('the admin matrix keeps every category on save (no keys silently stripped)', () => {
    const categories = Object.fromEntries(NOTIFICATION_CATEGORIES.map((k) => [k, on]));
    const parsed = SETTING_SCHEMAS.notifications.parse({ channels: on, announcements: on, categories });
    expect(Object.keys(parsed.categories).sort()).toEqual([...NOTIFICATION_CATEGORIES].sort());
  });

  it("a user's preferences persist for every category", async () => {
    await updatePreferences(user._id, { loan: { email: false }, recruitment: { inApp: false } });
    const prefs = await getPreferences(user._id);
    expect(Object.keys(prefs).sort()).toEqual([...NOTIFICATION_CATEGORIES].sort());
    expect(prefs.loan.email).toBe(false);
    expect(prefs.recruitment.inApp).toBe(false);
    expect(prefs.leave.email).toBe(true);
  });

  it('admin category switch (e.g. Loans email OFF) is honoured by notify()', async () => {
    await Setting.create({
      key: 'notifications',
      value: { channels: on, categories: { loan: { inApp: true, email: false, whatsapp: false } } }
    });
    const queue = vi.spyOn(queueService, 'addNotificationEmailJob').mockResolvedValue({});
    await notify(user._id, { type: 'loan', title: 'Loan update', body: 'Your loan was approved.' });
    expect(queue).not.toHaveBeenCalled();
    expect(await Notification.countDocuments({ userId: user._id })).toBe(1);
  });

  it("a user's own In-App OFF for a category skips the in-app notification", async () => {
    await updatePreferences(user._id, { leave: { inApp: false } });
    const res = await notify(user._id, { type: 'leave', title: 'Leave approved', body: 'Enjoy your time off.' });
    expect(res.count).toBe(0);
    expect(await Notification.countDocuments({ userId: user._id })).toBe(0);

    const other = await notify(user._id, { type: 'payroll', title: 'Payslip', body: 'Your payslip is ready.' });
    expect(other.count).toBe(1);
  });
});

describe('WhatsApp preference semantics', () => {
  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_notif_prefs_wa'));
    }
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('is opt-in: sent only when the user switched WhatsApp ON for that category', async () => {
    const { whatsappService } = await import('../src/services/whatsapp.service.js');
    await Setting.deleteMany({});
    await Setting.create({
      key: 'notifications',
      value: { channels: { inApp: true, email: false, whatsapp: true }, categories: { loan: { inApp: true, email: false, whatsapp: true } } }
    });
    const { Employee } = await import('../src/models/employee.model.js');
    const u = await User.create({ email: 'wa.optin@test.hrm', passwordHash: await User.hashPassword('Secret123!') });
    // WhatsApp numbers come from the linked Employee record (User has no phone field)
    const emp = await Employee.create({ employeeCode: 'EMP-WA-01', name: 'Wa Optin', email: 'wa.optin@test.hrm', phone: '03001234567', joiningDate: new Date('2025-01-01'), status: 'Active', userId: u._id });
    u.employeeId = emp._id;
    await u.save();
    const wa = vi.spyOn(whatsappService, 'sendWhatsAppMessage').mockResolvedValue({ success: true });

    await notify(u._id, { type: 'loan', title: 'Loan', body: 'Approved' });
    await new Promise((r) => setTimeout(r, 50));
    expect(wa).not.toHaveBeenCalled(); // never opted in

    await updatePreferences(u._id, { loan: { whatsapp: true } });
    await notify(u._id, { type: 'loan', title: 'Loan', body: 'Approved' });
    await vi.waitFor(() => expect(wa).toHaveBeenCalledTimes(1));
  });
});
