/**
 * @file leave.types.test.js
 * @description Integration Tests for Module M6 Leave Types Definition & Management (BUILD-GUIDE Row 6.1).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import '../src/config/db.js';
import app from '../src/app.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { env } from '../src/config/env.js';
import jwt from 'jsonwebtoken';

describe('Module M6 — Leave Types API Test Suite (Slice 6.1-TEST)', () => {
  let superAdminToken;
  let hrToken;
  let managerToken;
  let employeeToken;

  let createdLeaveTypeId;

  beforeAll(async () => {
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_m6_leaves');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await LeaveType.deleteMany({});

    // 1. Roles Setup
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      isSystem: true,
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }]
    });

    const hrRole = await Role.create({
      name: 'HR Manager',
      isSystem: true,
      permissions: [
        { action: 'leave.settings', subject: 'Leave', scope: 'all' },
        { action: 'leave.view', subject: 'Leave', scope: 'all' },
        { action: 'leave.apply', subject: 'Leave', scope: 'own' }
      ]
    });

    const managerRole = await Role.create({
      name: 'Department Manager',
      isSystem: true,
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'team' },
        { action: 'leave.approve', subject: 'Leave', scope: 'team' },
        { action: 'leave.apply', subject: 'Leave', scope: 'own' }
      ]
    });

    const employeeRole = await Role.create({
      name: 'Employee',
      isSystem: true,
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'own' },
        { action: 'leave.apply', subject: 'Leave', scope: 'own' }
      ]
    });

    // 2. Users Setup
    const createTestUser = async (email, roleId) => {
      const user = await User.create({
        email,
        passwordHash: '$2b$10$abcdefghijklmnopqrstuu',
        roles: [roleId],
        isEmailVerified: true,
        isActive: true
      });
      return jwt.sign(
        { userId: user._id, roles: [roleId] },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '15m' }
      );
    };

    superAdminToken = await createTestUser('superadmin@test.com', superAdminRole._id);
    hrToken = await createTestUser('hr@test.com', hrRole._id);
    managerToken = await createTestUser('manager@test.com', managerRole._id);
    employeeToken = await createTestUser('employee@test.com', employeeRole._id);
  }, 30000);

  afterAll(async () => {
    await User.deleteMany({});
    await Role.deleteMany({});
    await LeaveType.deleteMany({});
    await mongoose.disconnect();
  }, 30000);

  it('1. HR Manager can create a valid leave type with full attributes (HTTP 201)', async () => {
    const res = await request(app)
      .post('/api/v1/leave-types')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        name: 'Annual Leave',
        code: 'ANNUAL',
        description: 'Standard paid yearly statutory leave entitlement',
        daysPerYear: 14,
        isPaid: true,
        carryForwardMax: 5,
        requiresAttachment: false,
        minDaysForAttachment: 3,
        genderConstraint: 'any',
        isActive: true
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Annual Leave');
    expect(res.body.data.code).toBe('ANNUAL');
    expect(res.body.data.daysPerYear).toBe(14);
    expect(res.body.data.carryForwardMax).toBe(5);

    createdLeaveTypeId = res.body.data._id;
  });

  it('2. Rejects duplicate leave type code (HTTP 409 Conflict)', async () => {
    const res = await request(app)
      .post('/api/v1/leave-types')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        name: 'Duplicate Annual',
        code: 'annual', // Should normalize to uppercase and collide
        daysPerYear: 10
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('already exists');
  });

  it('3. Rejects invalid leave type data (negative days, invalid gender) (HTTP 400)', async () => {
    const res = await request(app)
      .post('/api/v1/leave-types')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        name: 'Invalid Leave',
        code: 'INVALID',
        daysPerYear: -5,
        genderConstraint: 'alien'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('4. Department Manager receives 403 Forbidden when creating a leave type', async () => {
    const res = await request(app)
      .post('/api/v1/leave-types')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        name: 'Manager Type',
        code: 'MGR_TYPE',
        daysPerYear: 5
      });

    expect(res.status).toBe(403);
  });

  it('5. Employee receives 403 Forbidden when creating a leave type', async () => {
    const res = await request(app)
      .post('/api/v1/leave-types')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        name: 'Employee Type',
        code: 'EMP_TYPE',
        daysPerYear: 5
      });

    expect(res.status).toBe(403);
  });

  it('6. All authenticated roles (Employee, Manager, HR) can view leave types (HTTP 200)', async () => {
    const res = await request(app)
      .get('/api/v1/leave-types')
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('7. HR Manager can update an existing leave type (HTTP 200)', async () => {
    const res = await request(app)
      .patch(`/api/v1/leave-types/${createdLeaveTypeId}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        daysPerYear: 16,
        description: 'Updated description for annual entitlement'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.daysPerYear).toBe(16);
    expect(res.body.data.description).toBe('Updated description for annual entitlement');
  });

  it('8. Super Admin can soft-deactivate a leave type (HTTP 200)', async () => {
    const res = await request(app)
      .delete(`/api/v1/leave-types/${createdLeaveTypeId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.isActive).toBe(false);

    // Verify it is still in DB but flagged inactive
    const check = await LeaveType.findById(createdLeaveTypeId);
    expect(check.isActive).toBe(false);
  });

  it('9. PBAC: archived types are hidden from employees, managers and leave.approve:all roles (list and by id)', async () => {
    const approverRole = await Role.create({
      name: 'Leave Approver Only',
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'all' },
        { action: 'leave.approve', subject: 'Leave', scope: 'all' }
      ]
    });
    const approver = await User.create({ email: 'approver.lt@test.com', passwordHash: 'x', roles: [approverRole._id], isActive: true });
    const approverToken = jwt.sign({ userId: approver._id }, env.JWT_ACCESS_SECRET, { expiresIn: '15m' });

    for (const token of [employeeToken, managerToken, approverToken]) {
      const list = await request(app).get('/api/v1/leave-types').set('Authorization', `Bearer ${token}`);
      expect(list.status).toBe(200);
      expect(list.body.data.some((t) => t._id === String(createdLeaveTypeId))).toBe(false);
      expect(list.body.data.every((t) => t.usage === undefined)).toBe(true); // usage is manager-only
      expect((await request(app).get(`/api/v1/leave-types/${createdLeaveTypeId}`).set('Authorization', `Bearer ${token}`)).status).toBe(404);
      expect((await request(app).post(`/api/v1/leave-types/${createdLeaveTypeId}/restore`).set('Authorization', `Bearer ${token}`)).status).toBe(403);
    }
    const hr = await request(app).get('/api/v1/leave-types').set('Authorization', `Bearer ${hrToken}`);
    const archived = hr.body.data.find((t) => t._id === String(createdLeaveTypeId));
    expect(archived).toBeDefined();
    expect(archived.usage).toMatchObject({ leaves: 0, pendingLeaves: 0, encashments: 0 });
  });

  it('10. Re-using an archived type’s code points to Restore', async () => {
    const archived = await LeaveType.findById(createdLeaveTypeId).lean();
    const res = await request(app)
      .post('/api/v1/leave-types')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ name: 'Again', code: archived.code, daysPerYear: 5 });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/archived/i);
  });

  it('11. Permanent delete: only archived types, and never when any leave request or encashment uses it', async () => {
    const { Leave } = await import('../src/models/leave.model.js');
    const make = (code) =>
      request(app).post('/api/v1/leave-types').set('Authorization', `Bearer ${hrToken}`).send({ name: `Type ${code}`, code, daysPerYear: 5 });
    const del = (id) => request(app).delete(`/api/v1/leave-types/${id}/permanent`).set('Authorization', `Bearer ${hrToken}`);
    const archive = (id) => request(app).delete(`/api/v1/leave-types/${id}`).set('Authorization', `Bearer ${hrToken}`);

    // Not archived yet -> refused
    const fresh = (await make('FRESH')).body.data;
    expect((await del(fresh._id)).status).toBe(400);

    // Used by a cancelled (historical) leave -> refused even when archived
    const used = (await make('USED')).body.data;
    await Leave.collection.insertOne({
      employeeId: new mongoose.Types.ObjectId(), leaveTypeId: new mongoose.Types.ObjectId(used._id),
      startDate: new Date(), endDate: new Date(), days: 1, status: 'cancelled', reason: 'history', createdAt: new Date()
    });
    await archive(used._id);
    const blocked = await del(used._id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/1 leave request/);
    expect(await LeaveType.findById(used._id)).not.toBeNull();

    // Archived and never used -> deleted
    await archive(fresh._id);
    expect((await del(fresh._id)).status).toBe(200);
    expect(await LeaveType.findById(fresh._id)).toBeNull();
  });
});
