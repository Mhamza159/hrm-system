/**
 * Super Admin has nobody above them, so any request they raise can be decided by themselves.
 * Every other role keeps separation of duties (cannot decide their own request).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Expense } from '../src/models/expense.model.js';
import { ExpenseCategory } from '../src/models/expenseCategory.model.js';
import { WfhLocation } from '../src/models/wfhLocation.model.js';
import { Timesheet } from '../src/models/timesheet.model.js';
import { Attendance } from '../src/models/attendance.model.js';
import { Loan } from '../src/models/loan.model.js';
import { decideExpense } from '../src/modules/expenses/expense.service.js';
import {
  updateWfhLocationStatus,
  reviewFlaggedPunch,
  applyWFH,
  applyCorrection,
  createWfhLocation
} from '../src/modules/attendance/attendance.service.js';
import { decideTimesheet } from '../src/modules/projects/project.service.js';
import { decideLoan } from '../src/modules/loans/loan.service.js';

describe('Super Admin can decide their own requests; others still cannot', () => {
  const p = {};
  let category;

  const makePerson = async (name, roleName, code) => {
    const user = await User.create({ email: `${code.toLowerCase()}@selfapproval.test`, passwordHash: 'x' });
    const emp = await Employee.create({
      employeeCode: code, name, email: `${code.toLowerCase()}@selfapproval.test`, phone: '03001234567',
      joiningDate: new Date('2024-01-01'), status: 'Active', userId: user._id
    });
    user.employeeId = emp._id;
    await user.save();
    // Actor shape after authenticate(): roles populated with { name }
    return { emp, actor: { _id: user._id, email: user.email, roles: [{ name: roleName }], employeeId: emp._id } };
  };

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_sa_self_approval'));
    p.sa = await makePerson('Owner', 'Super Admin', 'SA-SELF');
    p.hr = await makePerson('People Lead', 'HR Manager', 'HR-SELF');
    category = await ExpenseCategory.create({ name: 'Travel', code: 'TRV', maxLimitPaisa: 100000000 });
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const expenseFor = (emp, n) =>
    Expense.create({
      claimNumber: `EXP-SELF-${n}`, employeeId: emp._id, categoryId: category._id, amount: 500000,
      expenseDate: new Date(), description: 'Client visit', receiptUrl: 'https://example.test/r.pdf', status: 'pending_manager'
    });

  it('expense claim', async () => {
    const own = await expenseFor(p.sa.emp, 1);
    const res = await decideExpense(own._id, { decision: 'approve', comments: 'ok' }, p.sa.actor);
    expect(res.status).toBe('approved');

    const hrOwn = await expenseFor(p.hr.emp, 2);
    await expect(decideExpense(hrOwn._id, { decision: 'approve', comments: 'ok' }, p.hr.actor)).rejects.toThrow(/own expense claim/);
  });

  it('WFH location', async () => {
    const loc = (emp) => WfhLocation.create({ employeeId: emp._id, name: 'Home', address: 'Street 1', latitude: 31.5, longitude: 74.3 });
    const own = await loc(p.sa.emp);
    const res = await updateWfhLocationStatus(own._id, { status: 'approved' }, p.sa.actor);
    expect(res.status).toBe('approved');

    const hrOwn = await loc(p.hr.emp);
    await expect(updateWfhLocationStatus(hrOwn._id, { status: 'approved' }, p.hr.actor)).rejects.toThrow(/own WFH location/);
  });

  it('flagged punch', async () => {
    const flagged = async (emp) => {
      const { insertedId } = await Attendance.collection.insertOne({
        employeeId: emp._id, date: new Date(), isFlagged: true, flagResolved: false, status: 'present', isDeleted: false
      });
      return insertedId;
    };
    await expect(reviewFlaggedPunch(await flagged(p.sa.emp), { decision: 'approved', comments: 'verified' }, p.sa.actor)).resolves.toBeTruthy();
    await expect(reviewFlaggedPunch(await flagged(p.hr.emp), { decision: 'approved', comments: 'verified' }, p.hr.actor)).rejects.toThrow(/own flagged attendance/);
  });

  it('timesheet', async () => {
    const sheet = async (emp) => {
      const { insertedId } = await Timesheet.collection.insertOne({
        employeeId: emp._id, projectId: new mongoose.Types.ObjectId(), date: new Date(), weekNumber: '2026-W48',
        weekStartDate: new Date(), hours: 4, taskDescription: 'Build', status: 'submitted', isDeleted: false
      });
      return insertedId;
    };
    const res = await decideTimesheet({ id: await sheet(p.sa.emp), decision: 'approved', user: p.sa.actor, scope: 'all' });
    expect(res.status).toBe('approved');
    await expect(decideTimesheet({ id: await sheet(p.hr.emp), decision: 'approved', user: p.hr.actor, scope: 'all' })).rejects.toThrow(/own timesheet/);
  });

  it('loan: Super Admin approves their own application from the first stage', async () => {
    const loanFor = (emp, id) =>
      Loan.create({
        loanId: id, employeeId: emp._id, type: 'loan', amount: 1000000, repaymentTenureMonths: 10,
        monthlyInstallment: 100000, remainingBalance: 1000000, totalRepaid: 0, reason: 'Personal',
        status: 'pending_recommendation', effectiveStartMonth: '2026-12', schedule: []
      });
    const own = await loanFor(p.sa.emp, 'LN-SELF-SA');
    const res = await decideLoan(own._id, { decision: 'approve', comments: 'ok', disbursementMethod: 'bank_transfer' }, p.sa.actor);
    expect(res.status).toBe('active');

    const hrOwn = await loanFor(p.hr.emp, 'LN-SELF-HR');
    await expect(decideLoan(hrOwn._id, { decision: 'approve', comments: 'ok' }, p.hr.actor)).rejects.toThrow(/own loan application/);
  });

  it("Super Admin's own WFH, punch correction and WFH location are approved on submit; others stay pending", async () => {
    const inThreeDays = new Date(Date.now() + 3 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    expect((await applyWFH({ user: p.sa.actor, date: inThreeDays, reason: 'Owner WFH' })).status).toBe('approved');
    expect((await applyWFH({ user: p.hr.actor, date: inThreeDays, reason: 'HR WFH' })).status).toBe('pending');

    const today = new Date().toISOString().slice(0, 10);
    const punch = { date: today, requestedCheckIn: `${today}T04:00:00.000Z`, requestedCheckOut: `${today}T13:00:00.000Z`, reason: 'Missed punch' };
    expect((await applyCorrection({ user: p.sa.actor, ...punch })).status).toBe('approved');
    expect((await applyCorrection({ user: p.hr.actor, ...punch })).status).toBe('pending');

    const place = { name: 'Home', address: 'Street 2', latitude: 31.5, longitude: 74.3 };
    expect((await createWfhLocation(p.sa.actor, place)).status).toBe('approved');
    expect((await createWfhLocation(p.hr.actor, place)).status).toBe('pending');
  });
});
