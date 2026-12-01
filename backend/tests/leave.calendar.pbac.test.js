/**
 * Leaves → Leave Calendar: who sees whose leaves (leave.view scope) and what each row exposes.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Leave } from '../src/models/leave.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

describe('Leave Calendar PBAC', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_leave_calendar'));
    await seedRolesAndAdmin();
    const roleId = async (name) => (await Role.findOne({ name }))._id;
    const noLeaveRole = await Role.create({ name: 'No Leave Access', description: 'leave.view switched off', permissions: [] });
    const eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    const ops = await Department.create({ name: 'Operations', code: 'OPS' });
    t.opsId = ops._id.toString();

    let n = 0;
    const person = async (name, roles, extra = {}) => {
      n += 1;
      const user = await User.create({ email: `lc${n}@calendar.test`, passwordHash: 'x', roles });
      const emp = await Employee.create({
        employeeCode: `LC-${n}`, name, email: `lc${n}@calendar.test`, phone: '03001234567',
        joiningDate: new Date('2025-01-01'), status: 'Active', userId: user._id, departmentId: eng._id, ...extra
      });
      user.employeeId = emp._id;
      await user.save();
      return { emp, token: sign(user) };
    };

    t.manager = await person('Eng Manager', [await roleId('Department Manager')]);
    t.dev = await person('Developer', [await roleId('Employee')], { managerId: t.manager.emp._id });
    t.peer = await person('Peer Same Dept', [await roleId('Employee')]); // same department, not a report
    t.ops = await person('Ops Person', [await roleId('Employee')], { departmentId: ops._id });
    t.hr = await person('HR Person', [await roleId('HR Manager')]);
    t.noAccess = await person('No Access', [noLeaveRole._id]);

    const leave = (emp, day) => ({
      employeeId: emp._id, leaveTypeId: new mongoose.Types.ObjectId(), startDate: new Date(Date.UTC(2026, 11, day)),
      endDate: new Date(Date.UTC(2026, 11, day)), days: 1, halfDay: 'none', status: 'approved', reason: 'Medical checkup',
      attachmentUrl: 'https://files.test/medical-certificate.pdf', approvalChain: [{ step: 1, status: 'approved' }]
    });
    await Leave.collection.insertMany([leave(t.dev.emp, 3), leave(t.peer.emp, 3), leave(t.ops.emp, 4), leave(t.manager.emp, 5)]);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const calendar = (token, q = '') => request(app).get(`/api/v1/leaves/calendar?month=2026-12${q}`).set('Authorization', `Bearer ${token}`);
  const names = (res) => res.body.data.leaves.map((l) => l.employeeId.name).sort();

  it('own scope (Employee): only their own leaves — not the whole department', async () => {
    expect(names(await calendar(t.dev.token))).toEqual(['Developer']);
  });

  it('team scope (Department Manager): self + direct reports only', async () => {
    expect(names(await calendar(t.manager.token))).toEqual(['Developer', 'Eng Manager']);
  });

  it('HR / all scope: everyone, with a working department filter', async () => {
    expect(names(await calendar(t.hr.token))).toEqual(['Developer', 'Eng Manager', 'Ops Person', 'Peer Same Dept']);
    expect(names(await calendar(t.hr.token, `&departmentId=${t.opsId}`))).toEqual(['Ops Person']);
  });

  it('permission switched off → 403; unauthenticated → 401', async () => {
    expect((await calendar(t.noAccess.token)).status).toBe(403);
    expect((await request(app).get('/api/v1/leaves/calendar')).status).toBe(401);
  });

  it('rows never carry attachments, approval chain or account roles', async () => {
    const res = await calendar(t.hr.token);
    const row = res.body.data.leaves[0];
    expect(row.attachmentUrl).toBeUndefined();
    expect(row.approvalChain).toBeUndefined();
    expect(row.employeeId.userId).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('medical-certificate');
  });
});
