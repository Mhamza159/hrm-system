/**
 * @file leave.encashment.test.js
 * @description Integration Tests for Year-End Leave Encashment & M9 Payroll Engine (BUILD-GUIDE Row 6.13).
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
import { LeaveType } from '../src/models/leaveType.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { LeaveEncashment } from '../src/models/leaveEncashment.model.js';
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import { initializeEmployeeLeaveBalances } from '../src/modules/leaves/leave.service.js';

describe('Module M6 — Year-End Leave Encashment Engine (Slice 6.13-TEST)', () => {
  let hrToken, employeeToken, unpaidTypeId, annualTypeId;
  let hrUser, employeeUser, employeeEmp;
  const currentYear = new Date().getUTCFullYear();

  beforeAll(async () => {
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_m6_encashment');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await LeaveType.deleteMany({});
    await LeaveBalance.deleteMany({});
    await LeaveEncashment.deleteMany({});
    await SalaryStructure.deleteMany({});

    // Roles
    const hrRole = await Role.create({
      name: 'HR Manager',
      isSystem: true,
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'all' },
        { action: 'leave.encash', subject: 'Leave', scope: 'all' }
      ]
    });

    const employeeRole = await Role.create({
      name: 'Employee',
      isSystem: false,
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'own' },
        { action: 'leave.encash', subject: 'Leave', scope: 'own' }
      ]
    });

    employeeEmp = await Employee.create({
      name: 'Encashment Applicant',
      employeeCode: 'EMP-ENC-01',
      workEmail: 'encash.applicant@example.com',
      joiningDate: new Date('2024-01-01'),
      status: 'Active'
    });
    // Real salary lives in the active salary structure: 90,000 PKR basic (= 9,000,000 paisa)
    await SalaryStructure.create({
      employeeId: employeeEmp._id,
      effectiveFrom: new Date('2024-01-01'),
      basicSalary: 9000000,
      grossSalary: 12000000,
      status: 'active'
    });

    // Users
    hrUser = await User.create({
      email: 'hr.encash@example.com',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890',
      roles: [hrRole._id]
    });

    employeeUser = await User.create({
      email: 'encash.applicant@example.com',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890',
      employeeId: employeeEmp._id,
      roles: [employeeRole._id]
    });

    employeeEmp.userId = employeeUser._id;
    await employeeEmp.save();

    const signToken = (u, empId) =>
      jwt.sign({ userId: u._id, employeeId: empId, email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

    hrToken = signToken(hrUser, null);
    employeeToken = signToken(employeeUser, employeeEmp._id);

    // Leave Types: Annual (Paid) & Unpaid
    const annualType = await LeaveType.create({
      name: 'Annual Paid Quota',
      code: 'ANNUAL',
      daysPerYear: 14,
      isPaid: true,
      isActive: true
    });
    annualTypeId = annualType._id;

    const unpaidType = await LeaveType.create({
      name: 'Leave Without Pay',
      code: 'LWP',
      daysPerYear: 30,
      isPaid: false,
      isActive: true
    });
    unpaidTypeId = unpaidType._id;

    // Initialize 14 annual days
    await initializeEmployeeLeaveBalances(employeeEmp._id, currentYear);
  }, 30000);

  afterAll(async () => {
    await mongoose.connection.close();
  }, 30000);

  it('1. should reject encashment request for unpaid leave types', async () => {
    const res = await request(app)
      .post('/api/v1/leaves/encash')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        leaveTypeId: unpaidTypeId,
        days: 5,
        year: currentYear
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Only paid leave categories are eligible/i);
  });

  it('2. should reject encashment request when requested days exceed available unutilized quota', async () => {
    const res = await request(app)
      .post('/api/v1/leaves/encash')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        leaveTypeId: annualTypeId,
        days: 20, // Only 14 allocated
        year: currentYear
      });

    expect(res.status).toBe(400);
  });

  it('3. should successfully submit encashment request, compute daily rate & payout in integer paisa, and atomically reserve encashedDays', async () => {
    // Basic 9,000,000 paisa / 30 = 300,000 paisa (3,000 PKR) per day; 5 days = 1,500,000 paisa
    const res = await request(app)
      .post('/api/v1/leaves/encash')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        leaveTypeId: annualTypeId,
        days: 5,
        year: currentYear,
        remarks: 'Year-end financial encashment'
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.days).toBe(5);
    expect(res.body.data.dailyRatePaisa).toBe(300000);
    expect(res.body.data.totalAmountPaisa).toBe(1500000);
    expect(res.body.data.status).toBe('pending');

    // Verify atomic update in LeaveBalance
    const balDoc = await LeaveBalance.findOne({ employeeId: employeeEmp._id, year: currentYear });
    const cat = balDoc.balances.find((b) => b.leaveTypeId.toString() === annualTypeId.toString());
    expect(cat.encashedDays).toBe(5);
  });

  it('4. should allow HR Manager to approve encashment request', async () => {
    const pending = await LeaveEncashment.findOne({ employeeId: employeeEmp._id, status: 'pending' });
    expect(pending).toBeDefined();

    const res = await request(app)
      .patch(`/api/v1/leaves/encash/${pending._id}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ action: 'approve' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('approved');
  });

  it('5. should restore encashedDays in LeaveBalance when HR Manager rejects encashment', async () => {
    // Create another pending request for 2 days
    const reqRes = await request(app)
      .post('/api/v1/leaves/encash')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        leaveTypeId: annualTypeId,
        days: 2,
        year: currentYear,
        remarks: 'Second request'
      });

    expect(reqRes.status).toBe(201);
    const encashmentId = reqRes.body.data._id;

    // Balance should have encashedDays = 5 + 2 = 7
    let balDoc = await LeaveBalance.findOne({ employeeId: employeeEmp._id, year: currentYear });
    let cat = balDoc.balances.find((b) => b.leaveTypeId.toString() === annualTypeId.toString());
    expect(cat.encashedDays).toBe(7);

    // HR Rejection
    const rejectRes = await request(app)
      .patch(`/api/v1/leaves/encash/${encashmentId}`)
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ action: 'reject', rejectionReason: 'Corporate budget freeze' });

    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('rejected');

    // Balance should revert: encashedDays = 7 - 2 = 5
    balDoc = await LeaveBalance.findOne({ employeeId: employeeEmp._id, year: currentYear });
    cat = balDoc.balances.find((b) => b.leaveTypeId.toString() === annualTypeId.toString());
    expect(cat.encashedDays).toBe(5);
  });

  it('6. preview gives the real daily rate and how much of the yearly cap is left', async () => {
    const res = await request(app)
      .get(`/api/v1/leaves/encash/preview?year=${currentYear}`)
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(res.status).toBe(200);
    // 5 approved + 2 rejected (rejected does not count)
    expect(res.body.data).toMatchObject({ dailyRatePaisa: 300000, maxDays: 15, requestedThisYear: 5, remainingCap: 10 });
  });

  it('7. the 15-day yearly cap counts all requests together, not one at a time', async () => {
    await LeaveBalance.updateOne(
      { employeeId: employeeEmp._id, year: currentYear, 'balances.leaveTypeId': annualTypeId },
      { $set: { 'balances.$.allocatedDays': 40 } }
    );
    const ask = (days) =>
      request(app).post('/api/v1/leaves/encash').set('Authorization', `Bearer ${employeeToken}`).send({ leaveTypeId: annualTypeId, days, year: currentYear });
    expect((await ask(11)).status).toBe(400); // 5 + 11 > 15
    expect((await ask(10)).status).toBe(201); // exactly 15
    const over = await ask(1);
    expect(over.status).toBe(400);
    expect(over.body.message).toMatch(/at most 0 more/);
  });

  it('8. no active salary on file means no request (no made-up rate)', async () => {
    await SalaryStructure.updateMany({ employeeId: employeeEmp._id }, { $set: { status: 'historical' } });
    const res = await request(app)
      .post('/api/v1/leaves/encash')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ leaveTypeId: annualTypeId, days: 1, year: currentYear - 1 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/No active salary/);
    await SalaryStructure.updateMany({ employeeId: employeeEmp._id }, { $set: { status: 'active' } });
  });

  it('9. a decider with leave.encash:all cannot approve their own request; employees cannot decide at all', async () => {
    const payrollRole = await Role.create({
      name: 'Payroll Officer',
      permissions: [{ action: 'leave.encash', subject: 'Leave', scope: 'all' }]
    });
    const officerEmp = await Employee.create({ name: 'Payroll Officer', employeeCode: 'EMP-ENC-02', joiningDate: new Date('2024-01-01'), status: 'Active' });
    const officer = await User.create({ email: 'payroll.encash@example.com', passwordHash: 'x', employeeId: officerEmp._id, roles: [payrollRole._id] });
    officerEmp.userId = officer._id;
    await officerEmp.save();
    const own = await LeaveEncashment.create({
      employeeId: officerEmp._id, year: currentYear, leaveTypeId: annualTypeId, days: 1, dailyRatePaisa: 1, totalAmountPaisa: 1
    });
    const officerToken = jwt.sign({ userId: officer._id, email: officer.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

    const self = await request(app).patch(`/api/v1/leaves/encash/${own._id}`).set('Authorization', `Bearer ${officerToken}`).send({ action: 'approve' });
    expect(self.status).toBe(403);

    const byEmployee = await request(app).patch(`/api/v1/leaves/encash/${own._id}`).set('Authorization', `Bearer ${employeeToken}`).send({ action: 'approve' });
    expect(byEmployee.status).toBe(403);
  });

  it('10. employees only see their own encashments; HR sees everyone', async () => {
    const mine = await request(app).get(`/api/v1/leaves/encash?year=${currentYear}`).set('Authorization', `Bearer ${employeeToken}`);
    expect(mine.body.data.every((e) => String(e.employeeId._id) === String(employeeEmp._id))).toBe(true);
    const all = await request(app).get(`/api/v1/leaves/encash?year=${currentYear}`).set('Authorization', `Bearer ${hrToken}`);
    expect(all.body.data.some((e) => String(e.employeeId._id) !== String(employeeEmp._id))).toBe(true);
  });

  it('11. PBAC: a role with leave.approve:all but encashment narrowed to own sees only its own claims and cannot decide', async () => {
    const narrowedRole = await Role.create({
      name: 'Leave Approver Narrowed',
      permissions: [
        { action: 'leave.approve', subject: 'Leave', scope: 'all' },
        { action: 'leave.encash', subject: 'Leave', scope: 'own' }
      ]
    });
    const u = await User.create({ email: 'narrowed.encash@example.com', passwordHash: 'x', roles: [narrowedRole._id] });
    const tok = jwt.sign({ userId: u._id, email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const someone = await LeaveEncashment.findOne({ employeeId: employeeEmp._id }).lean();

    const list = await request(app).get(`/api/v1/leaves/encash?year=${currentYear}`).set('Authorization', `Bearer ${tok}`);
    // No employee profile linked -> cannot list anyone else's (salary-revealing) claims
    expect(list.status === 404 || (list.body.data || []).length === 0).toBe(true);
    expect((await request(app).get(`/api/v1/leaves/encash/${someone._id}`).set('Authorization', `Bearer ${tok}`)).status).toBe(403);
    expect((await request(app).patch(`/api/v1/leaves/encash/${someone._id}`).set('Authorization', `Bearer ${tok}`).send({ action: 'approve' })).status).toBe(403);
  });

  it('12. permission off: a role without leave.encash gets 403 on every encashment endpoint', async () => {
    const offRole = await Role.create({ name: 'No Encash', permissions: [{ action: 'leave.view', subject: 'Leave', scope: 'own' }] });
    const u = await User.create({ email: 'off.encash@example.com', passwordHash: 'x', employeeId: employeeEmp._id, roles: [offRole._id] });
    const tok = jwt.sign({ userId: u._id, email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const auth = (r) => r.set('Authorization', `Bearer ${tok}`);
    expect((await auth(request(app).get('/api/v1/leaves/encash'))).status).toBe(403);
    expect((await auth(request(app).get('/api/v1/leaves/encash/preview'))).status).toBe(403);
    expect((await auth(request(app).post('/api/v1/leaves/encash')).send({ leaveTypeId: annualTypeId, days: 1 })).status).toBe(403);
  });
});
