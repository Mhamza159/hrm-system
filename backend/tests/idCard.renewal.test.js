/**
 * @file idCard.renewal.test.js
 * @description Stored ID card expiry, HR renewal, employee renewal requests, renewals list,
 * public QR verification and daily expiry reminders.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Designation } from '../src/models/designation.model.js';
import { Setting } from '../src/models/setting.model.js';
import { IdCard } from '../src/models/idCard.model.js';
import { Notification } from '../src/models/notification.model.js';
import { AuditLog } from '../src/models/auditLog.model.js';
import { SettingService } from '../src/modules/settings/setting.service.js';
import { ensureActiveCard, cardState, runExpiryReminders } from '../src/modules/employees/idCard.service.js';
import { env } from '../src/config/env.js';

const DAY = 24 * 60 * 60 * 1000;
const token = (u) => `Bearer ${jwt.sign({ userId: u._id }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' })}`;

describe('ID card: stored expiry, renewal and verification', () => {
  let dept, desig;
  let hr, manager, staff, admin;
  let empHr, empManager, empStaff, empOld, empGone;

  const setValidity = async (years) => {
    await Setting.findOneAndUpdate(
      { key: 'company' },
      { $set: { key: 'company', value: { name: 'Starlight', idCardConfig: { cardValidityYears: years } } } },
      { upsert: true }
    );
    SettingService.clearCache();
  };

  const mkEmployee = (code, name, joiningDate, extra = {}) =>
    Employee.create({
      employeeCode: code,
      name,
      officialEmail: `${code.toLowerCase()}@example.com`,
      personalEmail: `${code.toLowerCase()}.p@example.com`,
      phone: '+923001234567',
      departmentId: dept._id,
      designationId: desig._id,
      joiningDate,
      status: 'Active',
      ...extra
    });

  const mkUser = async (email, roleId, emp) => {
    const u = await User.create({ email, passwordHash: 'x', roles: [roleId], employeeId: emp._id, isActive: true, status: 'active' });
    emp.userId = u._id;
    await emp.save();
    return u;
  };

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_idcard_renewal'));
    await mongoose.connection.dropDatabase();
    await IdCard.init();
    SettingService.clearCache();
    await setValidity(2);

    const [superRole, hrRole, mgrRole, empRole] = await Role.create([
      { name: 'Super Admin', isSystem: true, permissions: [{ action: 'manage', subject: 'all', scope: 'all' }] },
      {
        name: 'HR Officer',
        permissions: [
          { action: 'employee.view', subject: 'Employee', scope: 'all' },
          { action: 'employee.edit', subject: 'Employee', scope: 'all' }
        ]
      },
      {
        name: 'Team Lead',
        permissions: [
          { action: 'employee.view', subject: 'Employee', scope: 'team' },
          { action: 'employee.edit', subject: 'Employee', scope: 'team' }
        ]
      },
      { name: 'Employee', permissions: [{ action: 'employee.view', subject: 'Employee', scope: 'own' }] }
    ]);

    dept = await Department.create({ name: 'Engineering', code: 'ENG', isActive: true });
    desig = await Designation.create({ title: 'Engineer', code: 'ENGR', grade: 'Mid', departmentId: dept._id, isActive: true });

    empHr = await mkEmployee('HR-1', 'Hina HR', new Date());
    empManager = await mkEmployee('MG-1', 'Mansoor Lead', new Date());
    empStaff = await mkEmployee('ST-1', 'Sana Staff', new Date('2020-03-01'));
    empOld = await mkEmployee('OL-1', 'Omar Old', new Date('2019-01-01'));
    empGone = await mkEmployee('GN-1', 'Ghani Gone', new Date('2019-01-01'), { status: 'Terminated' });
    const empAdmin = await mkEmployee('AD-1', 'Asad Admin', new Date());

    admin = await mkUser('admin@example.com', superRole._id, empAdmin);
    hr = await mkUser('hr@example.com', hrRole._id, empHr);
    manager = await mkUser('lead@example.com', mgrRole._id, empManager);
    staff = await mkUser('staff@example.com', empRole._id, empStaff);
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  });

  describe('stored card and state', () => {
    it('creates v1 lazily from joining date + validity, once', async () => {
      const a = await ensureActiveCard(empOld);
      const b = await ensureActiveCard(empOld);
      expect(String(a._id)).toBe(String(b._id));
      expect(a.version).toBe(1);
      expect(a.issuedAt.toISOString().slice(0, 10)).toBe('2019-01-01');
      expect(a.expiresAt.toISOString().slice(0, 10)).toBe('2021-01-01');
      expect(a.verifyToken).toMatch(/^[0-9a-f]{48}$/);
    });

    it('concurrent first views still create one live card', async () => {
      const e = await mkEmployee('RC-1', 'Race Case', new Date());
      const cards = await Promise.all([ensureActiveCard(e), ensureActiveCard(e), ensureActiveCard(e)]);
      expect(new Set(cards.map((c) => String(c._id))).size).toBe(1);
      expect(await IdCard.countDocuments({ employeeId: e._id, status: 'active' })).toBe(1);
    });

    it('cardState: valid / expiring / expired / revoked', () => {
      const now = new Date('2026-06-01');
      const card = (days) => ({ status: 'active', expiresAt: new Date(now.getTime() + days * DAY) });
      expect(cardState(card(200), { status: 'Active' }, now)).toBe('valid');
      expect(cardState(card(10), { status: 'Active' }, now)).toBe('expiring');
      expect(cardState(card(-1), { status: 'Active' }, now)).toBe('expired');
      expect(cardState(card(200), { status: 'Terminated' }, now)).toBe('revoked');
      expect(cardState({ ...card(200), status: 'superseded' }, { status: 'Active' }, now)).toBe('revoked');
    });

    it('my card shows Expired with stored dates and a token verify URL', async () => {
      const res = await request(app).get('/api/v1/employees/me/id-card').set('Authorization', token(staff));
      expect(res.status).toBe(200);
      const { meta } = res.body.data;
      expect(meta.state).toBe('expired');
      expect(meta.version).toBe(1);
      expect(meta.cardNumber).toBe('ST-1-v1');
      expect(meta.qrVerificationPayload.verifyUrl).toMatch(/^\/verify\/id-card\/[0-9a-f]{48}$/);
    });

    it('changing the validity setting does not move existing cards', async () => {
      const before = await IdCard.findOne({ employeeId: empOld._id, status: 'active' }).lean();
      await setValidity(5);
      await request(app).get(`/api/v1/employees/${empOld._id}/id-card`).set('Authorization', token(hr));
      const after = await IdCard.findOne({ employeeId: empOld._id, status: 'active' }).lean();
      expect(after.expiresAt.toISOString()).toBe(before.expiresAt.toISOString());
      await setValidity(2);
    });
  });

  describe('renewal access', () => {
    it('employee cannot renew (403)', async () => {
      const res = await request(app).post(`/api/v1/employees/${empStaff._id}/id-card/renew`).set('Authorization', token(staff));
      expect(res.status).toBe(403);
    });

    it('team-scope manager with employee.edit cannot renew (403)', async () => {
      const res = await request(app).post(`/api/v1/employees/${empStaff._id}/id-card/renew`).set('Authorization', token(manager));
      expect(res.status).toBe(403);
    });

    it('team-scope manager cannot list renewals (403)', async () => {
      const res = await request(app).get('/api/v1/employees/id-cards/renewals').set('Authorization', token(manager));
      expect(res.status).toBe(403);
    });
  });

  describe('employee renewal request', () => {
    it('employee requests renewal for own card; repeat is idempotent; HR is notified once', async () => {
      const first = await request(app).post('/api/v1/employees/me/id-card/renewal-request').set('Authorization', token(staff));
      expect(first.status).toBe(200);
      expect(first.body.data.alreadyRequested).toBe(false);
      const again = await request(app).post('/api/v1/employees/me/id-card/renewal-request').set('Authorization', token(staff));
      expect(again.body.data.alreadyRequested).toBe(true);
      const hrNotes = await Notification.countDocuments({ userId: hr._id, title: 'ID card renewal requested' });
      expect(hrNotes).toBe(1);
    });

    it('renewals list: tabs, counts, only live employees', async () => {
      await ensureActiveCard(empGone);
      const res = await request(app)
        .get('/api/v1/employees/id-cards/renewals?tab=expired')
        .set('Authorization', token(hr));
      expect(res.status).toBe(200);
      const codes = res.body.data.map((r) => r.employee.employeeCode).sort();
      expect(codes).toEqual(['OL-1', 'ST-1']);
      expect(res.body.meta.counts.expired).toBe(2);
      expect(res.body.meta.counts.requested).toBe(1);

      const req = await request(app).get('/api/v1/employees/id-cards/renewals?tab=requested').set('Authorization', token(hr));
      expect(req.body.data.map((r) => r.employee.employeeCode)).toEqual(['ST-1']);

      const bad = await request(app).get('/api/v1/employees/id-cards/renewals?tab=nope').set('Authorization', token(hr));
      expect(bad.status).toBe(400);
    });
  });

  describe('HR renewal', () => {
    let oldToken;

    it('renews: old card superseded, v2 from today with current validity, audit + employee notified', async () => {
      oldToken = (await IdCard.findOne({ employeeId: empStaff._id, status: 'active' })).verifyToken;
      const res = await request(app).post(`/api/v1/employees/${empStaff._id}/id-card/renew`).set('Authorization', token(hr));
      expect(res.status).toBe(200);
      expect(res.body.data.version).toBe(2);
      expect(res.body.data.cardNumber).toBe('ST-1-v2');
      const years = (new Date(res.body.data.expiresAt) - new Date(res.body.data.issuedAt)) / (365.25 * DAY);
      expect(Math.round(years)).toBe(2);

      const cards = await IdCard.find({ employeeId: empStaff._id }).sort({ version: 1 }).lean();
      expect(cards.map((c) => c.status)).toEqual(['superseded', 'active']);
      expect(cards[1].renewalRequestedAt).toBeNull();
      expect(cards[1].verifyToken).not.toBe(oldToken);

      expect(await AuditLog.countDocuments({ action: 'EMPLOYEE_ID_CARD_RENEWED' })).toBe(1);
      expect(await Notification.countDocuments({ userId: staff._id, title: 'Your ID card was renewed' })).toBe(1);

      const mine = await request(app).get('/api/v1/employees/me/id-card').set('Authorization', token(staff));
      expect(mine.body.data.meta.state).toBe('valid');
      expect(mine.body.data.meta.version).toBe(2);
    });

    it('history lists both versions for the owner, newest first, without tokens', async () => {
      const res = await request(app).get(`/api/v1/employees/${empStaff._id}/id-card/history`).set('Authorization', token(staff));
      expect(res.status).toBe(200);
      expect(res.body.data.map((c) => c.version)).toEqual([2, 1]);
      expect(res.body.data[0].verifyToken).toBeUndefined();
    });

    it('employee cannot read another employee card history (403)', async () => {
      const res = await request(app).get(`/api/v1/employees/${empOld._id}/id-card/history`).set('Authorization', token(staff));
      expect(res.status).toBe(403);
    });

    it('old token verifies as not valid; new token as valid with only printed fields', async () => {
      const old = await request(app).get(`/api/v1/employees/id-cards/verify/${oldToken}`);
      expect(old.status).toBe(200);
      expect(old.body.data.state).toBe('revoked');
      expect(old.body.data.superseded).toBe(true);

      const live = await IdCard.findOne({ employeeId: empStaff._id, status: 'active' });
      const ok = await request(app).get(`/api/v1/employees/id-cards/verify/${live.verifyToken}`);
      expect(ok.body.data.state).toBe('valid');
      expect(Object.keys(ok.body.data).sort()).toEqual(
        ['cardNumber', 'companyName', 'department', 'designation', 'expiresAt', 'name', 'state', 'superseded'].sort()
      );
    });

    it('verify: unknown token → unknown, malformed → 400', async () => {
      const unknown = await request(app).get(`/api/v1/employees/id-cards/verify/${'a'.repeat(48)}`);
      expect(unknown.body.data).toEqual({ state: 'unknown' });
      const bad = await request(app).get('/api/v1/employees/id-cards/verify/EMP-001');
      expect(bad.status).toBe(400);
    });

    it('bulk renew renews live employees and skips terminated ones', async () => {
      const res = await request(app)
        .post('/api/v1/employees/id-cards/renew')
        .set('Authorization', token(admin))
        .send({ employeeIds: [String(empOld._id), String(empGone._id)] });
      expect(res.status).toBe(200);
      expect(res.body.data.renewed.map((r) => r.employeeId)).toEqual([String(empOld._id)]);
      expect(res.body.data.skipped).toHaveLength(1);
      expect(await IdCard.countDocuments({ employeeId: empGone._id, status: 'active' })).toBe(1);
    });

    it('bulk renew rejects empty and malformed bodies (400)', async () => {
      const empty = await request(app).post('/api/v1/employees/id-cards/renew').set('Authorization', token(hr)).send({ employeeIds: [] });
      expect(empty.status).toBe(400);
      const bad = await request(app).post('/api/v1/employees/id-cards/renew').set('Authorization', token(hr)).send({ employeeIds: ['x'] });
      expect(bad.status).toBe(400);
    });
  });

  describe('expiry reminders', () => {
    let e;
    beforeEach(async () => {
      await Notification.deleteMany({});
    });

    it('sends each stage once and restarts after renewal', async () => {
      e = await mkEmployee('RM-1', 'Rida Reminder', new Date());
      const u = await mkUser('rida@example.com', (await Role.findOne({ name: 'Employee' }))._id, e);
      const card = await ensureActiveCard(e);
      const now = new Date();

      // 20 days left → 30-day stage, employee only
      await IdCard.updateOne({ _id: card._id }, { $set: { expiresAt: new Date(now.getTime() + 20 * DAY) } });
      expect((await runExpiryReminders(now)).sent).toBeGreaterThanOrEqual(1);
      expect(await Notification.countDocuments({ userId: u._id })).toBe(1);
      expect(await Notification.countDocuments({ userId: hr._id })).toBe(0);
      await runExpiryReminders(now);
      expect(await Notification.countDocuments({ userId: u._id })).toBe(1);

      // 5 days left → 7-day stage, employee + HR
      await IdCard.updateOne({ _id: card._id }, { $set: { expiresAt: new Date(now.getTime() + 5 * DAY) } });
      await runExpiryReminders(now);
      expect(await Notification.countDocuments({ userId: u._id })).toBe(2);
      expect(await Notification.countDocuments({ userId: hr._id, title: 'ID card expiring' })).toBe(1);

      // expired yesterday → expiry stage; then nothing more
      await IdCard.updateOne({ _id: card._id }, { $set: { expiresAt: new Date(now.getTime() - DAY) } });
      await runExpiryReminders(now);
      await runExpiryReminders(now);
      expect(await Notification.countDocuments({ userId: u._id, title: 'Your ID card has expired' })).toBe(1);

      // renewed card starts fresh
      const res = await request(app).post(`/api/v1/employees/${e._id}/id-card/renew`).set('Authorization', token(hr));
      expect(res.status).toBe(200);
      expect((await IdCard.findOne({ employeeId: e._id, status: 'active' })).reminderStage).toBeNull();
    });

    it('long-expired cards do not trigger reminders', async () => {
      // OL-1 was renewed above; GN-1 is terminated; make a fresh long-expired one
      const old = await mkEmployee('LX-1', 'Long Expired', new Date('2015-01-01'));
      await ensureActiveCard(old);
      const before = await IdCard.findOne({ employeeId: old._id, status: 'active' }).lean();
      await runExpiryReminders(new Date());
      const after = await IdCard.findOne({ employeeId: old._id, status: 'active' }).lean();
      expect(before.reminderStage).toBeNull();
      expect(after.reminderStage).toBeNull();
    });
  });
});
