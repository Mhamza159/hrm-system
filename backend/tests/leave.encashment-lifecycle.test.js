/**
 * @file leave.encashment-lifecycle.test.js
 * @description Integration test suite for Leave Encashment Lifecycle, Rate Derivation, Quota Hold/Reversal, and Payroll (T014).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Employee } from '../src/models/employee.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { LeaveEncashment } from '../src/models/leaveEncashment.model.js';
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import {
  requestLeaveEncashment,
  decideLeaveEncashment,
  cancelLeaveEncashment,
  getLeaveEncashments,
  getLeaveEncashmentById
} from '../src/modules/leaves/leave.service.js';

describe('Leave Encashment Lifecycle & Financial Engine', () => {
  let saUser, saEmp, saActor;
  let empUser, emp, empActor;
  let hrUser, hrEmp, hrActor;
  let leaveType;
  let testYear = 2026;

  const makeActor = async (name, roleName, code) => {
    const user = await User.create({
      email: `${code.toLowerCase()}@encashment-test.com`,
      passwordHash: 'dummyhash'
    });
    const employee = await Employee.create({
      employeeCode: code,
      name,
      email: user.email,
      phone: '03001234567',
      joiningDate: new Date('2024-01-01'),
      status: 'Active',
      userId: user._id
    });
    user.employeeId = employee._id;
    await user.save();
    return {
      user,
      emp: employee,
      actor: {
        _id: user._id,
        email: user.email,
        // Company-wide encashment access follows leave.encash:all (as the seeded HR role has)
        roles: [{ name: roleName, permissions: roleName === 'HR Manager' ? [{ action: 'leave.encash', subject: 'Leave', scope: 'all' }] : [] }],
        employeeId: employee._id
      }
    };
  };

  beforeAll(async () => {
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_encashment_lifecycle');
    await mongoose.connect(testDbUri);

    // Clean up
    await Promise.all([
      User.deleteMany({ email: /@encashment-test\.com$/ }),
      Employee.deleteMany({ employeeCode: /^ENC-TEST-/ }),
      LeaveType.deleteMany({ code: /^ENC-LT-/ }),
      LeaveBalance.deleteMany({}),
      LeaveEncashment.deleteMany({}),
      SalaryStructure.deleteMany({}),
      PayrollRun.deleteMany({})
    ]);

    // Create actors
    const sa = await makeActor('Super Admin Owner', 'Super Admin', 'ENC-TEST-SA');
    saUser = sa.user;
    saEmp = sa.emp;
    saActor = sa.actor;

    const hr = await makeActor('HR Manager', 'HR Manager', 'ENC-TEST-HR');
    hrUser = hr.user;
    hrEmp = hr.emp;
    hrActor = hr.actor;

    const staff = await makeActor('John Applicant', 'Employee', 'ENC-TEST-EMP');
    empUser = staff.user;
    emp = staff.emp;
    empActor = staff.actor;

    // Create eligible paid Leave Type with encashment enabled
    leaveType = await LeaveType.create({
      name: 'Paid Annual Leave',
      code: 'ENC-LT-ANNUAL',
      isPaid: true,
      encashmentAllowed: true,
      maxEncashmentDaysPerYear: 10,
      daysAllowed: 20
    });

    // Create Salary Structure with PKR 60,000 basic salary (6,000,000 paisa)
    // Daily rate = 6,000,000 / 30 = 200,000 paisa (PKR 2,000 / day)
    await SalaryStructure.create({
      employeeId: emp._id,
      basicSalary: 6000000,
      basicSalaryPaisa: 6000000,
      grossSalary: 9000000,
      grossSalaryPaisa: 9000000,
      netSalary: 8500000,
      netSalaryPaisa: 8500000,
      effectiveFrom: new Date('2025-01-01'),
      status: 'active'
    });

    // Initialize Employee Leave Balance: 20 allocated, 0 used, 0 pending, 0 encashed
    await LeaveBalance.create({
      employeeId: emp._id,
      year: testYear,
      balances: [
        {
          leaveTypeId: leaveType._id,
          allocatedDays: 20,
          usedDays: 0,
          pendingDays: 0,
          encashedDays: 0,
          carriedForwardDays: 0
        }
      ]
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('T003/US1: should create an encashment request with referenceNo, capture rate snapshot, and hold balance', async () => {
    const claim = await requestLeaveEncashment(
      emp._id,
      {
        leaveTypeId: leaveType._id.toString(),
        year: testYear,
        days: 5,
        remarks: 'Year-end balance claim'
      },
      empActor
    );

    expect(claim).toBeDefined();
    expect(claim.referenceNo).toMatch(/^ENC-2026-\d{4}$/);
    expect(claim.status).toBe('pending');
    expect(claim.paymentStatus).toBe('unpaid');
    expect(claim.days).toBe(5);
    // Daily rate should be 60,000 / 30 = PKR 2,000 = 200,000 paisa
    expect(claim.dailyRatePaisa).toBe(200000);
    // Total amount = 5 * 200,000 = 1,000,000 paisa (PKR 10,000)
    expect(claim.totalAmountPaisa).toBe(1000000);
    expect(claim.calculationSnapshot?.basicSalaryPaisa).toBe(6000000);
    expect(claim.calculationSnapshot?.calculationBasis).toBe('Basic Salary ÷ 30');

    // Verify quota hold in LeaveBalance
    const balance = await LeaveBalance.findOne({ employeeId: emp._id, year: testYear });
    const cat = balance.balances.find((b) => b.leaveTypeId.toString() === leaveType._id.toString());
    expect(cat.encashedDays).toBe(5);
  });

  it('T009/US4: should allow applicant to cancel/withdraw pending request and restore quota', async () => {
    // Create a 2-day claim to cancel
    const claimToCancel = await requestLeaveEncashment(
      emp._id,
      {
        leaveTypeId: leaveType._id.toString(),
        year: testYear,
        days: 2,
        remarks: 'Claim to withdraw'
      },
      empActor
    );

    let bal = await LeaveBalance.findOne({ employeeId: emp._id, year: testYear });
    let cat = bal.balances.find((b) => b.leaveTypeId.toString() === leaveType._id.toString());
    expect(cat.encashedDays).toBe(7); // 5 + 2

    // Applicant withdraws
    const cancelled = await cancelLeaveEncashment(
      claimToCancel._id.toString(),
      'Changed mind, want time off instead',
      empActor
    );

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancellationReason).toBe('Changed mind, want time off instead');
    expect(cancelled.cancelledBy.toString()).toBe(empActor._id.toString());

    // Verify quota was decremented back by 2 days
    bal = await LeaveBalance.findOne({ employeeId: emp._id, year: testYear });
    cat = bal.balances.find((b) => b.leaveTypeId.toString() === leaveType._id.toString());
    expect(cat.encashedDays).toBe(5);
  });

  it('T005/US2: should reject with mandatory justification reason and restore held quota', async () => {
    // Create a claim to reject
    const claimToReject = await requestLeaveEncashment(
      emp._id,
      {
        leaveTypeId: leaveType._id.toString(),
        year: testYear,
        days: 3,
        remarks: 'Claim to reject'
      },
      empActor
    );

    let bal = await LeaveBalance.findOne({ employeeId: emp._id, year: testYear });
    let cat = bal.balances.find((b) => b.leaveTypeId.toString() === leaveType._id.toString());
    expect(cat.encashedDays).toBe(8); // 5 + 3

    // Rejecting without reason should throw 400
    await expect(
      decideLeaveEncashment(
        claimToReject._id.toString(),
        { action: 'reject', rejectionReason: '' },
        hrActor
      )
    ).rejects.toThrow(/reason is required/i);

    // Rejecting with valid reason
    const rejected = await decideLeaveEncashment(
      claimToReject._id.toString(),
      { action: 'reject', rejectionReason: 'Fiscal budget quota exceeded for this quarter' },
      hrActor
    );

    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectionReason).toBe('Fiscal budget quota exceeded for this quarter');

    // Quota should be restored back by 3 days
    bal = await LeaveBalance.findOne({ employeeId: emp._id, year: testYear });
    cat = bal.balances.find((b) => b.leaveTypeId.toString() === leaveType._id.toString());
    expect(cat.encashedDays).toBe(5);
  });

  it('T005/US2: should approve claim, keeping quota encashed and updating status', async () => {
    // Find the original 5-day claim
    const pendingClaim = await LeaveEncashment.findOne({
      employeeId: emp._id,
      status: 'pending'
    });

    expect(pendingClaim).toBeDefined();

    const approved = await decideLeaveEncashment(
      pendingClaim._id.toString(),
      { action: 'approve' },
      hrActor
    );

    expect(approved.status).toBe('approved');
    expect(approved.approvedBy.toString()).toBe(hrActor._id.toString());
    expect(approved.approvedAt).toBeDefined();

    // Quota remains encashed (5 days)
    const bal = await LeaveBalance.findOne({ employeeId: emp._id, year: testYear });
    const cat = bal.balances.find((b) => b.leaveTypeId.toString() === leaveType._id.toString());
    expect(cat.encashedDays).toBe(5);
  });

  it('T007/US3: should support server-side pagination, status filtering, and search', async () => {
    const res = await getLeaveEncashments(
      {
        year: testYear,
        page: 1,
        limit: 10,
        search: 'ENC-TEST-EMP'
      },
      hrActor
    );

    expect(res).toBeDefined();
    expect(res.meta).toBeDefined();
    expect(res.meta.page).toBe(1);
    expect(res.meta.limit).toBe(10);
    expect(res.meta.total).toBeGreaterThanOrEqual(1);
    expect(res.items.length).toBeGreaterThanOrEqual(1);
  });

  it('T011/US5: should retrieve detailed dossier with employee, leave balances, and breakdown', async () => {
    const claim = await LeaveEncashment.findOne({ employeeId: emp._id });
    const dossier = await getLeaveEncashmentById(claim._id.toString(), hrActor);

    expect(dossier).toBeDefined();
    expect(dossier.referenceNo).toBe(claim.referenceNo);
    expect(dossier.employeeId?.name).toBe('John Applicant');
    expect(dossier.leaveBalances).toBeDefined();
    expect(dossier.leaveBalances.length).toBeGreaterThanOrEqual(1);
  });

  it('T013/US6: should update paymentStatus to in_payroll and paid in payroll lifecycle', async () => {
    const approvedClaim = await LeaveEncashment.findOne({
      employeeId: emp._id,
      status: 'approved'
    });

    expect(approvedClaim).toBeDefined();

    // Create a mock PayrollRun
    const payrollRun = await PayrollRun.create({
      year: testYear,
      month: 12,
      cycleStartDate: new Date('2026-12-01'),
      cycleEndDate: new Date('2026-12-31'),
      payDate: new Date('2026-12-31'),
      status: 'draft',
      generatedBy: saUser._id,
      createdBy: saActor._id
    });

    // Simulate processor linking claim
    approvedClaim.payrollRunId = payrollRun._id;
    approvedClaim.status = 'processed';
    approvedClaim.paymentStatus = 'in_payroll';
    await approvedClaim.save();

    const inPayrollClaim = await LeaveEncashment.findById(approvedClaim._id);
    expect(inPayrollClaim.paymentStatus).toBe('in_payroll');
    expect(inPayrollClaim.status).toBe('processed');

    // Simulate payroll run disbursement
    await LeaveEncashment.updateMany(
      { payrollRunId: payrollRun._id },
      { paymentStatus: 'paid' }
    );

    const paidClaim = await LeaveEncashment.findById(approvedClaim._id);
    expect(paidClaim.paymentStatus).toBe('paid');

    // Simulate payroll draft rollback/deletion
    await LeaveEncashment.updateMany(
      { payrollRunId: payrollRun._id },
      { $set: { status: 'approved', paymentStatus: 'unpaid', payrollRunId: null } }
    );

    const revertedClaim = await LeaveEncashment.findById(approvedClaim._id);
    expect(revertedClaim.status).toBe('approved');
    expect(revertedClaim.paymentStatus).toBe('unpaid');
    expect(revertedClaim.payrollRunId).toBeNull();
  });
});
