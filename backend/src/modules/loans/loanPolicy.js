/**
 * @file loanPolicy.js
 * @description Domain Policy Engine for Loan Limits, Borrowing Caps & Schedule Allocation (Module M10 / Slices 10.1 & 10.2).
 * 
 * SPECIFICATION:
 * - Module: M10 Loans & Advances (BUILD-GUIDE Section 15 · Row 10.2)
 * - Financial Invariant: All calculations performed in integer paisa (1 PKR = 100 paisa).
 */

import { ApiError } from '../../utils/ApiError.js';
import { findSalaryInEffect } from '../payroll/payrollCycle.js';
import { Employee } from '../../models/employee.model.js';
import { Loan } from '../../models/loan.model.js';
import { PayrollRun } from '../../models/payrollRun.model.js';
import { currentYearMonth, shiftMonth } from './loanRecovery.js';

/**
 * Calculates borrowing limits and eligibility for an employee
 * @param {string|mongoose.Types.ObjectId} employeeId 
 * @returns {Promise<Object>}
 */
export async function calculateBorrowingLimits(employeeId) {
  const [employee, salaryStructure, activeLoans] = await Promise.all([
    Employee.findById(employeeId).lean(),
    // Salary in effect today, not a future-dated revision that is already "active"
    findSalaryInEffect(employeeId),
    Loan.find({
      employeeId,
      status: {
        $in: [
          'pending_recommendation',
          'pending_hr',
          'pending_admin',
          'approved',
          'active'
        ]
      }
    }).lean()
  ]);

  if (!employee) {
    throw new ApiError(404, 'Employee record not found');
  }

  if (employee.status === 'Terminated' || employee.status === 'Resigned') {
    throw new ApiError(400, 'Inactive or separated employees cannot apply for loans or advances');
  }

  const basicSalary = salaryStructure?.basicSalary || 0;
  const grossSalary = salaryStructure?.grossSalary || 0;
  const firstDeductionMonth = await firstOpenPayrollMonth();

  // Someone leaving or suspended could not repay through future payroll
  const exitBlocked = { Notice: 'You are serving your notice period, so new loans and advances are not available.', Suspended: 'Your employment is suspended, so new loans and advances are not available.' }[employee.status];

  // Policy caps: Advance up to 1x Gross Salary; Loan up to 2x Basic Salary
  const maxAdvancePaisa = grossSalary;
  const maxLoanPaisa = basicSalary * 2;

  // Active debt tracking
  const activeLoanCount = activeLoans.filter((l) => l.type === 'loan').length;
  const activeAdvanceCount = activeLoans.filter((l) => l.type === 'advance').length;
  const totalOutstandingBalance = activeLoans.reduce((sum, l) => sum + (l.remainingBalance || 0), 0);

  const employeeName = employee.name || `${employee.firstName || ''} ${employee.lastName || ''}`.trim() || 'Employee';
  const isProbation = employee.status === 'Probation';

  return {
    employeeId: employee._id,
    employeeName,
    employeeCode: employee.employeeCode,
    employmentStatus: employee.status,
    isProbation,
    probationCompleted: !isProbation,
    basicSalary,
    grossSalary,
    maxAdvancePaisa,
    maxLoanPaisa,
    advanceMaxPaisa: maxAdvancePaisa,
    loanMaxPaisa: maxLoanPaisa,
    activeLoanCount,
    activeAdvanceCount,
    hasActiveAdvance: activeAdvanceCount > 0,
    hasActiveLoan: activeLoanCount > 0,
    totalOutstandingBalance,
    firstDeductionMonth,
    blockedReason: exitBlocked || (isProbation ? 'Employees on probation are not eligible for company loans or salary advances.' : grossSalary <= 0 ? 'No salary structure is in effect for you yet. Ask HR to set it up.' : null),
    canApplyAdvance: activeAdvanceCount === 0 && grossSalary > 0 && !isProbation && !exitBlocked,
    canApplyLoan: activeLoanCount === 0 && basicSalary > 0 && !isProbation && !exitBlocked
  };
}

/**
 * The earliest month whose payroll has not been released yet: deductions cannot start before it,
 * or the installment would fall in a month that is already paid and never be recovered.
 */
export async function firstOpenPayrollMonth() {
  const latest = await PayrollRun.findOne({ status: { $in: ['approved', 'paid'] }, isDeleted: { $ne: true } })
    .sort({ year: -1, month: -1 })
    .select('year month')
    .lean();
  const now = currentYearMonth();
  if (!latest) return now;
  const after = shiftMonth(`${latest.year}-${String(latest.month).padStart(2, '0')}`, 1);
  return after > now ? after : now;
}

/**
 * Validates a new loan request against borrowing policy
 * @param {string|mongoose.Types.ObjectId} employeeId 
 * @param {Object} loanData 
 * @returns {Promise<Object>}
 */
export async function validateLoanPolicy(employeeId, { type, amount, repaymentTenureMonths, effectiveStartMonth }) {
  const limits = await calculateBorrowingLimits(employeeId);

  if (['Notice', 'Suspended'].includes(limits.employmentStatus)) {
    throw new ApiError(422, limits.blockedReason);
  }

  if (effectiveStartMonth) {
    const latest = shiftMonth(limits.firstDeductionMonth, 6);
    if (effectiveStartMonth < limits.firstDeductionMonth) {
      throw new ApiError(422, `Deductions can start from ${limits.firstDeductionMonth} at the earliest; earlier payroll is already released.`);
    }
    if (effectiveStartMonth > latest) {
      throw new ApiError(422, `Deductions must start by ${latest}.`);
    }
  }

  if (limits.isProbation) {
    throw new ApiError(422, 'Employees on probation are not eligible for company loans or salary advances');
  }

  if (type === 'advance') {
    if (amount > limits.maxAdvancePaisa) {
      const maxPKR = (limits.maxAdvancePaisa / 100).toLocaleString('en-PK');
      throw new ApiError(
        422,
        `Requested advance amount exceeds your maximum borrowing policy limit of PKR ${maxPKR} (1x monthly gross salary)`
      );
    }
    if (limits.activeAdvanceCount > 0) {
      throw new ApiError(
        409,
        'You already have an active or pending salary advance. Multiple concurrent advances are not permitted.'
      );
    }
    if (repaymentTenureMonths > 3) {
      throw new ApiError(422, 'Salary advances must be repaid within 1 to 3 months');
    }
  } else {
    // Standard Loan
    if (amount > limits.maxLoanPaisa) {
      const maxPKR = (limits.maxLoanPaisa / 100).toLocaleString('en-PK');
      throw new ApiError(
        422,
        `Requested loan amount exceeds your maximum borrowing policy limit of PKR ${maxPKR} (2x monthly basic salary)`
      );
    }
    if (limits.activeLoanCount > 0) {
      throw new ApiError(
        409,
        'You already have an active or pending loan. Multiple concurrent loans are not permitted.'
      );
    }
    if (repaymentTenureMonths < 1 || repaymentTenureMonths > 24) {
      throw new ApiError(422, 'Loan repayment tenure must be between 1 and 24 months');
    }
  }

  return limits;
}

/**
 * Compiles a zero-discrepancy monthly installment amortization schedule
 * @param {number} totalAmountPaisa 
 * @param {number} tenureMonths 
 * @param {string} effectiveStartMonth Format 'YYYY-MM'
 * @returns {Array<Object>}
 */
export function compileAmortizationSchedule(totalAmountPaisa, tenureMonths, effectiveStartMonth) {
  const schedule = [];
  const baseInstallment = Math.floor(totalAmountPaisa / tenureMonths);
  const remainder = totalAmountPaisa - (baseInstallment * tenureMonths);

  let [year, month] = effectiveStartMonth.split('-').map(Number);

  for (let i = 1; i <= tenureMonths; i++) {
    // First installment absorbs any remainder paisa to ensure exact sum matching
    const installmentAmount = i === 1 ? baseInstallment + remainder : baseInstallment;
    const dueMonthStr = `${year}-${String(month).padStart(2, '0')}`;

    schedule.push({
      installmentNumber: i,
      dueMonth: dueMonthStr,
      amount: installmentAmount,
      status: 'pending',
      payslipId: null,
      paidAt: null,
      notes: ''
    });

    // Increment month
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
  }

  return schedule;
}
