import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Setting } from '../src/models/setting.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const decode = (token) => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());

describe('Kiosk Terminals audit', () => {
  let admin, employee;

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_kiosk_audit'));
    await seedRolesAndAdmin();
    admin = sign(await User.findOne({ roles: (await Role.findOne({ name: 'Super Admin' }))._id }));
    const empRole = await Role.findOne({ name: 'Employee' });
    employee = sign(await User.create({ email: 'staff@kiosk.test', passwordHash: 'x', roles: [empRole._id] }));
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const createKiosk = (code) =>
    request(app).post('/api/v1/attendance/kiosks').set('Authorization', `Bearer ${admin}`).send({ name: `Lobby ${code}`, code, type: 'both' });

  it('only kiosk managers can fetch the live QR (employees cannot pull it from home)', async () => {
    const { body } = await createKiosk('LOBBY-1');
    const id = body.data._id;
    const asEmployee = await request(app).get(`/api/v1/attendance/qr/current?kioskId=${id}`).set('Authorization', `Bearer ${employee}`);
    expect(asEmployee.status).toBe(403);
    const asAdmin = await request(app).get(`/api/v1/attendance/qr/current?kioskId=${id}`).set('Authorization', `Bearer ${admin}`);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.data.token).toBeTruthy();
  });

  it('the QR rotation interval follows Settings', async () => {
    await Setting.findOneAndUpdate({ key: 'qrAttendance' }, { value: { isEnabled: true, rotationSeconds: 45 } }, { upsert: true });
    const { body } = await createKiosk('LOBBY-2');
    const res = await request(app).get(`/api/v1/attendance/qr/current?kioskId=${body.data._id}`).set('Authorization', `Bearer ${admin}`);
    expect(decode(res.body.data.token).ttl).toBe(45);
  });

  it('a deleted kiosk’s code can be reused for a new kiosk', async () => {
    const first = await createKiosk('GATE-A');
    const del = await request(app).delete(`/api/v1/attendance/kiosks/${first.body.data._id}`).set('Authorization', `Bearer ${admin}`);
    expect(del.status).toBe(200);
    const again = await createKiosk('GATE-A');
    expect(again.status).toBe(201);
    expect(again.body.data.code).toBe('GATE-A');
    const dup = await createKiosk('GATE-A');
    expect(dup.status).toBe(400);
  });
});
