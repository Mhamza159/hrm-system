/**
 * @file payroll.service.js
 * @description Domain Business Logic for Payroll, Salary Structures & Pakistan Statutory Compliance.
 * 
 * SPECIFICATION:
 * - Module: M9 Payroll (BUILD-GUIDE Section 12 · Rows 9.1 - 9.17)
 * - Layer: Service (Business Logic Layer)
 * - Financial Invariant: All values computed and stored in integer paisa (PKR × 100).
 */

import { SalaryStructure } from '../../models/salaryStructure.model.js';
import { Employee } from '../../models/employee.model.js';
import '../../models/department.model.js';
import '../../models/designation.model.js';
import '../../models/leaveType.model.js';
import { PayrollRun } from '../../models/payrollRun.model.js';
import { Payslip } from '../../models/payslip.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { paginate } from '../../utils/paginate.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { decrypt } from '../../utils/crypto.js';
import { resolvePayrollCycle } from './payrollCycle.js';

const safeDecrypt = (val) => {
  if (!val || typeof val !== 'string' || !val.includes(':')) return val;
  try {
    return decrypt(val);
  } catch {
    return val;
  }
};

const isSuperAdminUser = (user) =>
  user?.role === 'Super Admin' || Boolean(user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin'));

/** True when the user holds `action` with company-wide scope (or is Super Admin / manage:all). */
const hasCompanyWide = (user, action) =>
  isSuperAdminUser(user) ||
  Boolean(
    user?.roles?.some((r) =>
      (r?.permissions || []).some(
        (p) => (p.action === 'manage' && (!p.subject || p.subject === 'all')) || (p.action === action && (!p.scope || p.scope === 'all'))
      )
    )
  );

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');


const SLIP_EMPLOYEE_POPULATE = {
  path: 'employeeId',
  select: 'name firstName lastName employeeCode employeeId email joiningDate departmentId designationId bankDetails cnic',
  populate: [
    { path: 'departmentId', select: 'name' },
    { path: 'designationId', select: 'title' }
  ]
};

/** Payroll staff see any slip; everyone else only their own, and only once it is approved or paid. */
const loadReadablePayslip = async (slipId, user) => {
  const payslip = await Payslip.findById(slipId).populate(SLIP_EMPLOYEE_POPULATE);
  if (!payslip || payslip.isDeleted) throw new ApiError(404, 'Payslip not found');
  if (hasCompanyWide(user, 'payroll.view') || hasCompanyWide(user, 'payroll.manage')) return payslip;
  const isOwner = String(payslip.employeeId?._id || '') === String(user.employeeId || '');
  if (!isOwner) throw new ApiError(403, 'You are not authorized to access this payslip');
  if (!['approved', 'paid'].includes(payslip.status)) throw new ApiError(404, 'Payslip not found');
  return payslip;
};

/** Nobody sets or raises their own pay, except Super Admin. */
const assertNotOwnSalary = async (employeeId, actor) => {
  if (!actor || isSuperAdminUser(actor)) return;
  const own = actor.employeeId
    ? String(actor.employeeId._id || actor.employeeId)
    : String((await Employee.findOne({ userId: actor._id }).select('_id').lean())?._id || '');
  if (own && own === String(employeeId)) {
    throw new ApiError(403, 'You cannot set or change your own salary. Ask a Super Admin.');
  }
};

export class PayrollService {
  /**
   * 9.1: Assign initial salary structure to an employee
   */
  static async createSalaryStructure(data, actor, ip = null, userAgent = null) {
    const { employeeId, effectiveFrom, ...allowances } = data;

    // Verify employee exists and is active
    const employee = await Employee.findById(employeeId);
    if (!employee || employee.isDeleted) {
      throw new ApiError(404, 'Employee not found or has been archived');
    }

    await assertNotOwnSalary(employeeId, actor);

    // Check if employee already has an active salary structure
    const existingActive = await SalaryStructure.findOne({
      employeeId,
      status: 'active',
      isDeleted: false
    });

    if (existingActive) {
      throw new ApiError(
        409,
        'Employee already has an active salary structure. Use salary revision endpoint to update.'
      );
    }

    // Calculate gross salary strictly in integer paisa
    const basicSalary = Math.round(Number(allowances.basicSalary || 0));
    const houseRentAllowance = Math.round(Number(allowances.houseRentAllowance || 0));
    const medicalAllowance = Math.round(Number(allowances.medicalAllowance || 0));
    const conveyanceAllowance = Math.round(Number(allowances.conveyanceAllowance || 0));
    const otherAllowances = Math.round(Number(allowances.otherAllowances || 0));
    const grossSalary = basicSalary + houseRentAllowance + medicalAllowance + conveyanceAllowance + otherAllowances;

    const structure = await SalaryStructure.create({
      employeeId,
      effectiveFrom: new Date(effectiveFrom),
      currency: allowances.currency || 'PKR',
      basicSalary,
      houseRentAllowance,
      medicalAllowance,
      conveyanceAllowance,
      otherAllowances,
      grossSalary,
      eobiEnabled: allowances.eobiEnabled !== undefined ? allowances.eobiEnabled : true,
      pessiEnabled: allowances.pessiEnabled !== undefined ? allowances.pessiEnabled : false,
      providentFundEnabled: allowances.providentFundEnabled !== undefined ? allowances.providentFundEnabled : false,
      providentFundRate: allowances.providentFundRate || 0,
      status: 'active',
      revisedBy: actor?._id || null
    });

    // Record audit trail
    await recordAuditLog({
      userId: actor?._id,
      actor,
      action: 'SALARY_STRUCTURE_CREATE',
      entity: 'SalaryStructure',
      entityId: structure._id,
      after: structure.toObject(),
      ip,
      userAgent,
      details: {
        employeeCode: employee.employeeCode,
        grossSalary
      }
    });

    return structure;
  }

  /**
   * 9.1: List paginated salary structures
   */
  static async getSalaryStructures(query = {}) {
    const { page = 1, limit = 20, status = 'active', search, departmentId } = query;
    const filter = { isDeleted: false };

    if (status) {
      filter.status = status;
    }

    // If searching by employee code or name, find employee IDs first
    if (search || departmentId) {
      const empFilter = { isDeleted: false };
      if (departmentId) empFilter.departmentId = departmentId;
      if (search) {
        const rx = new RegExp(escapeRegex(search.trim()), 'i');
        empFilter.$or = [{ employeeCode: rx }, { name: rx }];
      }
      const matchingEmployees = await Employee.find(empFilter).select('_id');
      filter.employeeId = { $in: matchingEmployees.map((e) => e._id) };
    }

    return await paginate(SalaryStructure, filter, {
      page,
      limit,
      sort: { effectiveFrom: -1, createdAt: -1 },
      populate: {
        path: 'employeeId',
        select: 'employeeCode name email avatar departmentId designationId status userId',
        populate: [
          { path: 'departmentId', select: 'name' },
          { path: 'designationId', select: 'title code grade' },
          { path: 'userId', select: 'roles', populate: { path: 'roles', select: 'name' } }
        ]
      }
    });
  }

  /**
   * 9.1: Salary coverage summary: monthly payroll cost of active structures, and active employees
   * who have no salary yet (payroll skips them and they can't encash leave).
   */
  static async getSalarySummary() {
    const { salaryInEffectFilter } = await import('./payrollCycle.js');
    const [totals, assignedIds, activeEmployees] = await Promise.all([
      // Cost = the salary each person is on today (a future-dated raise is not counted yet)
      SalaryStructure.aggregate([
        { $match: await salaryInEffectFilter(new Date()) },
        { $sort: { effectiveFrom: -1, createdAt: -1 } },
        { $group: { _id: '$employeeId', gross: { $first: '$grossSalary' }, basic: { $first: '$basicSalary' } } },
        { $group: { _id: null, count: { $sum: 1 }, gross: { $sum: '$gross' }, basic: { $sum: '$basic' } } }
      ]),
      // "Has a salary" = has an active record (even if it starts later), so Assign never hits a 409
      SalaryStructure.distinct('employeeId', { status: 'active', isDeleted: false }),
      // Same eligibility as payrollProcessor: everyone except Terminated/Resigned
      Employee.find({ isDeleted: { $ne: true }, status: { $nin: ['Terminated', 'Resigned'] } })
        .select('name employeeCode departmentId designationId avatar status')
        .populate([
          { path: 'departmentId', select: 'name' },
          { path: 'designationId', select: 'title' }
        ])
        .sort({ name: 1 })
        .lean()
    ]);
    const assigned = new Set(assignedIds.map(String));
    const unassigned = activeEmployees.filter((e) => !assigned.has(String(e._id)));
    return {
      activeStructures: totals[0]?.count || 0,
      monthlyGrossPaisa: totals[0]?.gross || 0,
      monthlyBasicPaisa: totals[0]?.basic || 0,
      activeEmployees: activeEmployees.length,
      unassignedCount: unassigned.length,
      unassigned
    };
  }

  /**
   * 9.2: Get employee current salary structure and revision history
   */
  static async getEmployeeSalaryStructure(employeeId, user = null) {
    const employee = await Employee.findById(employeeId).populate([
      { path: 'departmentId', select: 'name' },
      { path: 'designationId', select: 'title' }
    ]);
    if (!employee || employee.isDeleted) {
      throw new ApiError(404, 'Employee not found');
    }

    // Anyone with company-wide payroll access may view any structure; everyone else only their own.
    // Decided by permission, not role name, so a custom Payroll role works and a narrowed HR role doesn't leak.
    if (user) {
      const canSeeAll = hasCompanyWide(user, 'payroll.manage') || hasCompanyWide(user, 'payroll.view');
      if (!canSeeAll) {
        const isOwner =
          employee._id.toString() === user.employeeId?.toString() ||
          employee.email === user.email ||
          employee.userId?.toString() === user._id?.toString();
        if (!isOwner) {
          throw new ApiError(403, 'You are not authorized to access this salary structure');
        }
      }
    }

    // current = what they are paid today; upcoming = a revision that is saved but starts later
    const { findSalaryInEffect } = await import('./payrollCycle.js');
    const now = new Date();
    const [current, upcoming] = await Promise.all([
      findSalaryInEffect(employeeId, now),
      SalaryStructure.findOne({ employeeId, status: 'active', isDeleted: false, effectiveFrom: { $gt: now } })
    ]);

    const history = await SalaryStructure.find({
      employeeId,
      isDeleted: false,
      _id: { $nin: [current?._id, upcoming?._id].filter(Boolean) }
    })
      .sort({ effectiveFrom: -1 })
      .populate('revisedBy', 'name email');

    return {
      employee: {
        _id: employee._id,
        name: employee.name,
        employeeCode: employee.employeeCode,
        department: employee.departmentId?.name || '',
        designation: employee.designationId?.title || ''
      },
      current,
      upcoming,
      history
    };
  }

  /**
   * 9.2: Revise / Increment Employee Salary Structure
   */
  static async reviseSalaryStructure(employeeId, data, actor, ip = null, userAgent = null) {
    const { effectiveFrom, revisionReason, ...allowances } = data;

    const employee = await Employee.findById(employeeId);
    if (!employee || employee.isDeleted) {
      throw new ApiError(404, 'Employee not found');
    }

    await assertNotOwnSalary(employeeId, actor);

    // Find current active structure
    const currentActive = await SalaryStructure.findOne({
      employeeId,
      status: 'active',
      isDeleted: false
    });

    if (currentActive && new Date(effectiveFrom) <= new Date(currentActive.effectiveFrom)) {
      throw new ApiError(
        400,
        `The new salary must start after the current one (effective ${new Date(currentActive.effectiveFrom).toISOString().slice(0, 10)}).`
      );
    }

    const basicSalary = Math.round(Number(allowances.basicSalary || 0));
    const houseRentAllowance = Math.round(Number(allowances.houseRentAllowance || 0));
    const medicalAllowance = Math.round(Number(allowances.medicalAllowance || 0));
    const conveyanceAllowance = Math.round(Number(allowances.conveyanceAllowance || 0));
    const otherAllowances = Math.round(Number(allowances.otherAllowances || 0));
    const grossSalary = basicSalary + houseRentAllowance + medicalAllowance + conveyanceAllowance + otherAllowances;

    // Create the new structure first, then supersede the old one: if creation fails the employee
    // still has an active salary (the reverse order could leave them with none).
    const newStructure = await SalaryStructure.create({
      employeeId,
      effectiveFrom: new Date(effectiveFrom),
      currency: allowances.currency || currentActive?.currency || 'PKR',
      basicSalary,
      houseRentAllowance,
      medicalAllowance,
      conveyanceAllowance,
      otherAllowances,
      grossSalary,
      eobiEnabled: allowances.eobiEnabled !== undefined ? allowances.eobiEnabled : currentActive?.eobiEnabled ?? true,
      pessiEnabled: allowances.pessiEnabled !== undefined ? allowances.pessiEnabled : currentActive?.pessiEnabled ?? false,
      providentFundEnabled: allowances.providentFundEnabled !== undefined ? allowances.providentFundEnabled : currentActive?.providentFundEnabled ?? false,
      providentFundRate: allowances.providentFundRate !== undefined ? allowances.providentFundRate : currentActive?.providentFundRate ?? 0,
      status: 'active',
      revisionReason,
      revisedBy: actor?._id || null
    });

    if (currentActive) {
      currentActive.status = 'superseded';
      await currentActive.save();
    }

    await recordAuditLog({
      userId: actor?._id,
      actor,
      action: 'SALARY_STRUCTURE_REVISE',
      entity: 'SalaryStructure',
      entityId: newStructure._id,
      before: currentActive ? currentActive.toObject() : null,
      after: newStructure.toObject(),
      ip,
      userAgent,
      details: {
        employeeCode: employee.employeeCode,
        previousGross: currentActive?.grossSalary || 0,
        newGross: grossSalary,
        reason: revisionReason
      }
    });

    return newStructure;
  }

  /**
   * 9.7: Trigger Batch Payroll Generation
   */
  static async generatePayrollRun(month, year, actor) {
    const { executeBatchPayrollCalculation } = await import('./payrollProcessor.js');
    return await executeBatchPayrollCalculation({ month, year, actor });
  }

  /**
   * 9.7: List Paginated Payroll Runs
   */
  static async getPayrollRuns(query = {}) {
    const { page = 1, limit = 20, status, year, archived } = query;
    const isArchived = archived === 'true' || archived === true;
    const filter = isArchived ? { isDeleted: true } : { isDeleted: { $ne: true } };
    if (status) filter.status = status;
    if (year) filter.year = Number(year);

    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const result = await paginate(PayrollRun, filter, {
      page,
      limit,
      sort: { year: -1, month: -1 },
      populate: [
        { path: 'generatedBy', select: 'name email' },
        { path: 'approvedBy', select: 'name email' },
        { path: 'paidBy', select: 'name email' }
      ]
    });

    // Year summary for the overview cards: computed over all active runs of the year, not just this page
    const summaryMatch = { isDeleted: { $ne: true }, ...(year ? { year: Number(year) } : {}) };
    const [activeCount, archivedCount, byStatus, latest] = await Promise.all([
      PayrollRun.countDocuments({ isDeleted: { $ne: true } }),
      // Same year filter as the archive list, so the tab count matches the rows
      PayrollRun.countDocuments({ isDeleted: true, ...(year ? { year: Number(year) } : {}) }),
      PayrollRun.aggregate([
        { $match: summaryMatch },
        {
          $group: {
            _id: '$status',
            runs: { $sum: 1 },
            gross: { $sum: { $ifNull: ['$totalGrossPay', 0] } },
            net: { $sum: { $ifNull: ['$totalNetPay', 0] } },
            tax: { $sum: { $ifNull: ['$totalTaxWithheld', 0] } }
          }
        }
      ]),
      PayrollRun.findOne(summaryMatch).sort({ year: -1, month: -1 }).select('month year status totalNetPay totalEmployees').lean()
    ]);

    const statusMap = Object.fromEntries(byStatus.map((s) => [s._id, s]));
    const pick = (s, k) => statusMap[s]?.[k] || 0;
    result.activeCount = activeCount;
    result.archivedCount = archivedCount;
    result.summary = {
      year: year ? Number(year) : null,
      runs: { draft: pick('draft', 'runs'), review: pick('review', 'runs'), approved: pick('approved', 'runs'), paid: pick('paid', 'runs') },
      paidNetPaisa: pick('paid', 'net'),
      paidGrossPaisa: pick('paid', 'gross'),
      paidTaxPaisa: pick('paid', 'tax'),
      pendingNetPaisa: pick('draft', 'net') + pick('review', 'net') + pick('approved', 'net'),
      latest
    };
    return result;
  }

  /**
   * 9.8: Get Detailed Payroll Run with Paginated Payslips
   */
  static async getPayrollRunById(runId, query = {}) {
    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const { Payslip } = await import('../../models/payslip.model.js');

    const run = await PayrollRun.findById(runId).populate([
      { path: 'generatedBy', select: 'name email' },
      { path: 'approvedBy', select: 'name email' },
      { path: 'paidBy', select: 'name email' }
    ]);

    if (!run) {
      throw new ApiError(404, 'Payroll run not found');
    }

    const { page = 1, limit = 50, search } = query;
    const slipFilter = { payrollRunId: run._id };

    if (search) {
      const matchingEmployees = await Employee.find({
        $or: [
          { employeeCode: new RegExp(escapeRegex(search.trim()), 'i') },
          { name: new RegExp(escapeRegex(search.trim()), 'i') }
        ]
      }).select('_id');
      slipFilter.employeeId = { $in: matchingEmployees.map((e) => e._id) };
    }

    const paginatedSlips = await paginate(Payslip, slipFilter, {
      page,
      limit,
      sort: { netPay: -1 },
      populate: {
        path: 'employeeId',
        select: 'name firstName lastName employeeCode employeeId email departmentId designationId bankDetails cnic',
        populate: [
          { path: 'departmentId', select: 'name' },
          { path: 'designationId', select: 'title' }
        ]
      }
    });

    const { maskCnic, maskAccount } = await import('./payslipView.js');
    const hasAccount = (b) => Boolean(b?.iban || b?.accountNumber);
    // The list only needs masked identifiers; full ones never leave the server
    const payslips = paginatedSlips.docs.map((doc) => {
      const slip = doc.toObject ? doc.toObject() : { ...doc };
      if (slip.employeeId) {
        const b = slip.employeeId.bankDetails;
        slip.employeeId.cnic = maskCnic(safeDecrypt(slip.employeeId.cnic));
        slip.employeeId.bankDetails = hasAccount(b)
          ? { bankName: b.bankName || '', account: maskAccount(safeDecrypt(b.iban) || safeDecrypt(b.accountNumber)) }
          : null;
      }
      return slip;
    });

    // Review checks across the whole run (not just this page)
    const all = await Payslip.find({ payrollRunId: run._id, isDeleted: { $ne: true } })
      .select('netPay employeeId')
      .populate({ path: 'employeeId', select: 'bankDetails' })
      .lean();
    const prevMonth = run.month === 1 ? 12 : run.month - 1;
    const prevYear = run.month === 1 ? run.year - 1 : run.year;
    const previous = await PayrollRun.findOne({ month: prevMonth, year: prevYear, isDeleted: { $ne: true } })
      .select('month year status totalNetPay totalGrossPay totalEmployees')
      .lean();

    return {
      run,
      payslips,
      meta: paginatedSlips.meta,
      checks: {
        zeroOrNegativeNet: all.filter((s) => (s.netPay || 0) <= 0).length,
        withoutBankAccount: all.filter((s) => !hasAccount(s.employeeId?.bankDetails)).length,
        previous
      }
    };
  }

  /**
   * 9.9: Adjust Draft Payslip Line Item & Atomically Recalculate
   */
  static async adjustPayslipLineItem(runId, slipId, adjustment, actor, ip = null, userAgent = null) {
    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const { Payslip } = await import('../../models/payslip.model.js');
    const { calculateAnnualIncomeTax } = await import('./taxCalculator.js');

    const run = await PayrollRun.findById(runId);
    if (!run) throw new ApiError(404, 'Payroll run not found');

    if (run.status === 'approved' || run.status === 'paid') {
      throw new ApiError(409, `Cannot adjust payslips on an ${run.status} payroll run.`);
    }

    const slip = await Payslip.findOne({ _id: slipId, payrollRunId: runId });
    if (!slip) throw new ApiError(404, 'Payslip not found in this run');

    const { type, name, category, amount, description } = adjustment;
    const itemAmount = Math.max(0, Math.round(Number(amount || 0)));

    if (type === 'earning') {
      slip.earnings.push({
        name,
        category,
        amount: itemAmount,
        description: description || 'Manual HR earning adjustment'
      });
    } else {
      slip.deductions.push({
        name,
        category,
        amount: itemAmount,
        description: description || 'Manual HR deduction adjustment'
      });
    }

    // Recompute gross
    const newGross = slip.earnings.reduce((sum, item) => sum + item.amount, 0);
    slip.grossPay = newGross;

    // Recalculate tax
    const taxResult = await calculateAnnualIncomeTax(newGross);
    const newTax = taxResult.monthlyTaxPaisa;
    slip.taxWithheld = newTax;

    const existingTaxItem = slip.deductions.find((d) => d.category === 'tax');
    if (existingTaxItem) {
      existingTaxItem.amount = newTax;
    } else if (newTax > 0) {
      slip.deductions.push({
        name: 'FBR Income Tax Withholding',
        category: 'tax',
        amount: newTax
      });
    }

    // Recompute deductions & net
    slip.totalDeductions = slip.deductions.reduce((sum, item) => sum + item.amount, 0);
    slip.netPay = Math.max(0, slip.grossPay - slip.totalDeductions);
    await slip.save();

    // Recalculate parent run aggregates
    const aggregates = await Payslip.aggregate([
      { $match: { payrollRunId: run._id } },
      {
        $group: {
          _id: null,
          totalGross: { $sum: '$grossPay' },
          totalDeductions: { $sum: '$totalDeductions' },
          totalNet: { $sum: '$netPay' },
          totalTax: { $sum: '$taxWithheld' },
          totalOvertime: { $sum: '$overtimePay' }
        }
      }
    ]);

    if (aggregates.length > 0) {
      run.totalGrossPay = aggregates[0].totalGross;
      run.totalDeductions = aggregates[0].totalDeductions;
      run.totalNetPay = aggregates[0].totalNet;
      run.totalTaxWithheld = aggregates[0].totalTax;
      run.totalOvertimePay = aggregates[0].totalOvertime;
      await run.save();
    }

    await recordAuditLog({
      userId: actor?._id,
      actor,
      action: 'PAYSLIP_LINE_ITEM_ADJUST',
      entity: 'Payslip',
      entityId: slip._id,
      ip,
      userAgent,
      details: {
        runId,
        adjustmentType: type,
        category,
        amount: itemAmount,
        newNetPay: slip.netPay
      }
    });

    return slip;
  }

  /**
   * 9.8: Approve Payroll Run (Super Admin Only)
   */
  static async approvePayrollRun(runId, actor, ip = null, userAgent = null) {
    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const { Payslip } = await import('../../models/payslip.model.js');

    const run = await PayrollRun.findById(runId);
    if (!run) throw new ApiError(404, 'Payroll run not found');

    if (run.status !== 'review' && run.status !== 'draft') {
      throw new ApiError(409, `Cannot approve payroll run in '${run.status}' status.`);
    }

    run.status = 'approved';
    run.approvedBy = actor._id;
    run.approvedAt = new Date();
    run.isLocked = true;
    await run.save();

    // Mark all slips in run as approved
    await Payslip.updateMany({ payrollRunId: run._id }, { status: 'approved' });

    await recordAuditLog({
      userId: actor._id,
      actor,
      action: 'PAYROLL_RUN_APPROVE',
      entity: 'PayrollRun',
      entityId: run._id,
      ip,
      userAgent,
      details: {
        month: run.month,
        year: run.year,
        totalNetPay: run.totalNetPay,
        totalEmployees: run.totalEmployees
      }
    });

    return run;
  }

  /**
   * 9.8: Mark Payroll Run as Paid
   */
  static async markPayrollPaid(runId, actor, paymentData = {}, ip = null, userAgent = null) {
    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const { Payslip } = await import('../../models/payslip.model.js');

    const run = await PayrollRun.findById(runId);
    if (!run) throw new ApiError(404, 'Payroll run not found');

    if (run.status !== 'approved') {
      throw new ApiError(409, 'Only approved payroll runs can be marked as paid.');
    }

    const paidAt = paymentData.paidAt ? new Date(paymentData.paidAt) : new Date();
    if (paidAt > new Date()) throw new ApiError(400, 'Disbursement date cannot be in the future.');

    run.status = 'paid';
    run.paidBy = actor._id;
    run.paidAt = paidAt;
    if (paymentData.paymentMethod) run.paymentMethod = paymentData.paymentMethod;
    if (paymentData.disbursementReference) run.disbursementReference = paymentData.disbursementReference.trim();
    if (paymentData.notes) run.notes = paymentData.notes.trim();
    await run.save();

    // Every slip carries the method so it states how it was paid
    await Payslip.updateMany(
      { payrollRunId: run._id },
      { status: 'paid', ...(paymentData.paymentMethod ? { paymentMethod: paymentData.paymentMethod } : {}) }
    );

    // Slice 10.5: Settle active loan & advance installments deducted in this payroll run
    try {
      const { Loan } = await import('../../models/loan.model.js');
      const padMonth = String(run.month).padStart(2, '0');
      const yearMonth = `${run.year}-${padMonth}`;

      const { applyRecovery, loanIdFromLine } = await import('../loans/loanRecovery.js');
      const paidOn = run.paidAt || new Date();

      const payslips = await Payslip.find({ payrollRunId: run._id }).lean();
      for (const slip of payslips) {
        const reference = `PAYROLL-${yearMonth}-${slip._id.toString().slice(-6)}`;

        // Loans credited through this slip have now reached the employee
        for (const item of (slip.earnings || []).filter((e) => e.category === 'loan_disbursement')) {
          await Loan.updateOne(
            { employeeId: slip.employeeId, loanId: loanIdFromLine(item), 'disbursement.status': 'pending' },
            { $set: { 'disbursement.status': 'disbursed', 'disbursement.disbursedAt': paidOn, 'disbursement.payslipId': slip._id, 'disbursement.reference': reference } }
          );
        }

        for (const item of (slip.deductions || []).filter((d) => d.category === 'loan_installment' || d.category === 'advance')) {
          const loanId = loanIdFromLine(item);
          const loan = loanId ? await Loan.findOne({ employeeId: slip.employeeId, loanId, status: 'active' }) : null;
          // Skip if this slip was already applied (a retried payment must not recover twice)
          if (!loan || loan.repayments.some((r) => r.reference === reference)) continue;

          const amount = Math.min(item.amount, loan.remainingBalance);
          applyRecovery(loan, amount, { ym: yearMonth, payslipId: slip._id, paidAt: paidOn, note: `Deducted via Payroll ${yearMonth}` });
          loan.repayments.push({ amount, paymentMethod: 'payroll', reference, paidAt: paidOn, recordedBy: actor._id });
          await loan.save();
        }
      }
    } catch (loanErr) {
      console.warn(`[payroll.service] Non-fatal loan deduction update failure: ${loanErr.message}`);
    }

    // Slice 11.4: Settle approved expense claims paid via payroll
    try {
      const { Expense } = await import('../../models/expense.model.js');
      const padMonth = String(run.month).padStart(2, '0');
      const yearMonth = `${run.year}-${padMonth}`;
      const payslips = await Payslip.find({ payrollRunId: run._id }).lean();
      for (const slip of payslips) {
        const expenseEarnings = (slip.earnings || []).filter((e) =>
          e.name?.startsWith('Expense Reimbursement')
        );
        for (const item of expenseEarnings) {
          const match = item.name?.match(/\(([^)]+)\)/);
          if (match && match[1]) {
            const exp = await Expense.findOne({
              claimNumber: match[1],
              employeeId: slip.employeeId,
              status: 'approved'
            });
            if (exp) {
              exp.status = 'reimbursed';
              exp.reimbursement = {
                method: 'payroll',
                paymentReference: `PAYROLL-${yearMonth}-${slip._id.toString().slice(-6)}`,
                disbursedAt: run.paidAt || new Date(),
                disbursedBy: actor._id,
                remarks: `Disbursed via Payroll ${yearMonth}`
              };
              exp.approvalHistory.push({
                stage: 'payroll_disbursement',
                actorId: actor._id,
                decision: 'reimbursed',
                comments: `Disbursed in Payroll ${yearMonth} (Payslip Ref: #${slip._id.toString().slice(-6)})`,
                timestamp: new Date()
              });
              await exp.save();

              // Record audit log for expense settlement
              await recordAuditLog({
                userId: actor._id,
                actor,
                action: 'EXPENSE_REIMBURSE',
                entity: 'Expense',
                entityId: exp._id,
                meta: {
                  method: 'payroll',
                  payrollRunId: run._id,
                  payslipId: slip._id,
                  paymentReference: `PAYROLL-${yearMonth}-${slip._id.toString().slice(-6)}`
                }
              }).catch(() => {});

              // Notify applicant of expense settlement in salary
              const { Employee } = await import('../../models/employee.model.js');
              const { notify } = await import('../../services/notify.service.js');
              const applicantEmployee = await Employee.findById(exp.employeeId);
              if (applicantEmployee?.userId) {
                await notify(applicantEmployee.userId, {
                  type: 'expense',
                  title: 'Expense Disbursed via Payroll',
                  body: `Your claim ${exp.claimNumber} of PKR ${((exp.approvedAmount || exp.amount) / 100).toLocaleString('en-PK')} has been disbursed in your ${yearMonth} salary payslip.`,
                  link: '/payroll/my-payslips'
                }).catch(() => {});
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('[PayrollService] Expense reimbursement settlement warning:', err?.message);
    }

    // Leave Encashment: Settle processed encashments to paid
    try {
      const { LeaveEncashment } = await import('../../models/leaveEncashment.model.js');
      await LeaveEncashment.updateMany(
        { payrollRunId: run._id },
        { paymentStatus: 'paid' }
      );
    } catch (encErr) {
      console.warn(`[payroll.service] Non-fatal encashment paymentStatus update failure: ${encErr?.message}`);
    }

    // Multi-Channel Notification: Alert employees of disbursed payslips (BUILD-GUIDE Row 9.11)
    try {
      const { notify } = await import('../../services/notify.service.js');
      const paidSlips = await Payslip.find({ payrollRunId: run._id }).populate({
        path: 'employeeId',
        select: 'userId email name'
      });

      const recipientUserIds = paidSlips
        .map((s) => s.employeeId?.userId)
        .filter(Boolean);

      if (recipientUserIds.length > 0) {
        const monthNames = [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December'
        ];
        const monthName = monthNames[(run.month || 1) - 1];

        await notify(recipientUserIds, {
          type: 'payroll',
          title: `Salary Disbursed for ${monthName} ${run.year}`,
          body: `Your salary slip for ${monthName} ${run.year} is now available in your portal.`,
          link: '/payroll/my-payslips',
          metadata: { runId: run._id, month: run.month, year: run.year },
          channels: ['inApp', 'email'],
          emailTemplate: { key: 'payslipDispatch', vars: { date: `${monthName} ${run.year}` } }
        });
      }
    } catch (notifErr) {
      console.warn(`[payroll.service] Non-fatal notification failure on markPayrollPaid: ${notifErr.message}`);
    }

    await recordAuditLog({
      userId: actor._id,
      actor,
      action: 'PAYROLL_RUN_MARK_PAID',
      entity: 'PayrollRun',
      entityId: run._id,
      ip,
      userAgent,
      details: {
        month: run.month,
        year: run.year,
        totalNetPay: run.totalNetPay,
        paidAt: run.paidAt
      }
    });

    return run;
  }

  /**
   * 9.11: Self-Service Get My Payslips
   */
  static async getMyPayslips(user, query = {}) {
    const { Payslip } = await import('../../models/payslip.model.js');
    const emp = await Employee.findOne({
      $or: [{ _id: user.employeeId }, { email: user.email }]
    });

    if (!emp) {
      throw new ApiError(404, 'Employee record not associated with this account');
    }

    const { page = 1, limit = 12 } = query;
    const paginated = await paginate(
      Payslip,
      { employeeId: emp._id, status: { $in: ['approved', 'paid'] }, isDeleted: { $ne: true } },
      {
        page,
        limit,
        sort: { year: -1, month: -1 },
        populate: [
          { path: 'payrollRunId', select: 'status payDate paymentMethod' },
          {
            path: 'employeeId',
            select: 'name firstName lastName employeeCode employeeId email departmentId designationId bankDetails cnic',
            populate: [
              { path: 'departmentId', select: 'name' },
              { path: 'designationId', select: 'title' }
            ]
          }
        ]
      }
    );

    paginated.docs = paginated.docs.map((doc) => {
      const slip = doc.toObject ? doc.toObject() : { ...doc };
      if (slip.employeeId?.cnic) {
        slip.employeeId.cnic = safeDecrypt(slip.employeeId.cnic);
      }
      return slip;
    });

    return paginated;
  }

  /**
   * 9.10: Generate Payslip PDF Buffer with Authorization Check
   */
  static async getPayslipPdf(slipId, user) {
    const { generatePayslipPdf } = await import('./payslipPdf.service.js');
    const { buildPayslipView } = await import('./payslipView.js');
    const view = await buildPayslipView(await loadReadablePayslip(slipId, user));
    const buffer = await generatePayslipPdf(view);
    return { buffer, filename: `Salary_Slip_${view.reference}.pdf` };
  }

  /**
   * 9.12: Corporate Bank Advice Export
   */
  static async exportBankAdvice(runId, bankFormat) {
    const { generateBankAdviceSheet } = await import('./bankSheet.service.js');
    return await generateBankAdviceSheet(runId, bankFormat);
  }

  /**
   * 9.14: Form IT-3 Annual Tax Withholding Certificate
   */
  static async getAnnualTaxCertificatePdf(employeeId, taxYear, user) {
    const employee = await Employee.findById(employeeId).populate([
      { path: 'departmentId', select: 'name' },
      { path: 'designationId', select: 'title' }
    ]);

    if (!employee) {
      throw new ApiError(404, 'Employee not found');
    }

    // Authorization
    const userRoleNames = (user.roles || []).map((r) => (typeof r === 'object' ? r.name : r));
    const isHrOrAdmin = userRoleNames.some((r) => ['Super Admin', 'HR Manager'].includes(r));
    if (!isHrOrAdmin) {
      const isOwner = employee._id.toString() === user.employeeId?.toString() || employee.email === user.email;
      if (!isOwner) {
        throw new ApiError(403, 'You are not authorized to access this tax certificate');
      }
    }

    const { Payslip } = await import('../../models/payslip.model.js');
    const { generateAnnualTaxCertificate } = await import('./payslipPdf.service.js');

    const year = Number(taxYear) || new Date().getFullYear();
    // 1. Fiscal Tax Year: July 1 (year - 1) to June 30 (year)
    let paidSlips = await Payslip.find({
      employeeId: employee._id,
      status: { $in: ['approved', 'paid'] },
      isDeleted: { $ne: true },
      $or: [
        { year: year - 1, month: { $gte: 7 } },
        { year: year, month: { $lte: 6 } }
      ]
    }).sort({ year: 1, month: 1 });

    // 2. If no slips found in fiscal tax year, fallback to matching calendar year
    if (paidSlips.length === 0) {
      paidSlips = await Payslip.find({
        employeeId: employee._id,
        status: { $in: ['approved', 'paid'] },
        isDeleted: { $ne: true },
        year
      }).sort({ year: 1, month: 1 });
    }

    if (employee.cnic) {
      employee.cnic = safeDecrypt(employee.cnic);
    }

    const pdfBuffer = await generateAnnualTaxCertificate(employee, year, paidSlips);
    const empCode = employee.employeeCode || employee.employeeId || 'EMP';
    const filename = `Form_IT3_${empCode}_TY${year}.pdf`;

    return { buffer: pdfBuffer, filename };
  }

  /**
   * 9.15: Statutory Tax Compliance Report
   */
  static async getTaxComplianceReport(query = {}) {
    const { Payslip } = await import('../../models/payslip.model.js');
    const taxYear = Number(query.taxYear || query.year) || new Date().getFullYear();

    const slips = await Payslip.find({
      status: { $in: ['approved', 'paid'] },
      isDeleted: { $ne: true },
      $or: [
        { year: taxYear - 1, month: { $gte: 7 } },
        { year: taxYear, month: { $lte: 6 } }
      ]
    });

    let totalTaxWithheld = 0;
    let totalGross = 0;
    const monthlyMap = {};

    slips.forEach((s) => {
      const tax = s.taxWithheld || s.incomeTax || 0;
      totalTaxWithheld += tax;
      totalGross += s.grossPay || 0;

      const key = `${s.year}-${String(s.month).padStart(2, '0')}`;
      if (!monthlyMap[key]) {
        monthlyMap[key] = { month: s.month, year: s.year, grossPaisa: 0, taxPaisa: 0, slipCount: 0 };
      }
      monthlyMap[key].grossPaisa += s.grossPay || 0;
      monthlyMap[key].taxPaisa += tax;
      monthlyMap[key].slipCount += 1;
    });

    return {
      taxYear,
      totalTaxWithheldPaisa: totalTaxWithheld,
      totalGrossPaisa: totalGross,
      totalSlips: slips.length,
      monthlyBreakdown: Object.values(monthlyMap).sort((a, b) => a.year - b.year || a.month - b.month)
    };
  }

  /**
   * 9.15: EOBI Compliance Report
   */
  static async getEobiComplianceReport(query = {}) {
    const { Payslip } = await import('../../models/payslip.model.js');
    const year = Number(query.year || query.taxYear) || new Date().getFullYear();

    const slips = await Payslip.find({
      year,
      status: { $in: ['approved', 'paid'] },
      isDeleted: { $ne: true }
    });

    let totalEmployeeEobi = 0;
    let totalEmployerEobi = 0;
    const monthlyMap = {};

    slips.forEach((s) => {
      const eeEobi = s.eobiEmployee || 0;
      const erEobi = s.eobiEmployer || 0;

      totalEmployeeEobi += eeEobi;
      totalEmployerEobi += erEobi;

      const mKey = s.month;
      if (!monthlyMap[mKey]) {
        monthlyMap[mKey] = { month: s.month, year, employeeEobiPaisa: 0, employerEobiPaisa: 0, count: 0 };
      }
      monthlyMap[mKey].employeeEobiPaisa += eeEobi;
      monthlyMap[mKey].employerEobiPaisa += erEobi;
      monthlyMap[mKey].count += 1;
    });

    return {
      year,
      totalEmployeeEobiPaisa: totalEmployeeEobi,
      totalEmployerEobiPaisa: totalEmployerEobi,
      totalCombinedPaisa: totalEmployeeEobi + totalEmployerEobi,
      monthlyBreakdown: Object.values(monthlyMap).sort((a, b) => a.month - b.month)
    };
  }

  /**
   * 9.16: Department Manager Team Overtime Guard
   * Strictly returns overtime hours & attendance metrics. Basic/Gross/Net pay are intentionally omitted to prevent leakage.
   */
  static async getTeamOvertimeHours(managerUser, query = {}) {
    const month = Number(query.month) || new Date().getMonth() + 1;
    const year = Number(query.year) || new Date().getFullYear();

    const managerEmployee = await Employee.findOne({
      $or: [{ _id: managerUser.employeeId }, { email: managerUser.email }]
    });

    let teamEmployees = [];
    if (managerEmployee) {
      teamEmployees = await Employee.find({
        $or: [
          { managerId: managerEmployee._id },
          { departmentId: managerEmployee.departmentId }
        ],
        status: { $in: ['Active', 'Probation'] }
      }).select('_id employeeCode name designationId departmentId');
    }

    const { Payslip } = await import('../../models/payslip.model.js');
    const empIds = teamEmployees.map((e) => e._id);

    const slips = await Payslip.find({
      month,
      year,
      employeeId: { $in: empIds }
    }).select('employeeId overtimeHours attendanceSummary status');

    const result = teamEmployees.map((emp) => {
      const slip = slips.find((s) => s.employeeId.toString() === emp._id.toString());
      return {
        employeeId: emp._id,
        name: emp.name,
        employeeCode: emp.employeeCode,
        overtimeHours: slip?.overtimeHours || slip?.attendanceSummary?.overtimeHours || 0,
        workingDays: slip?.attendanceSummary?.workingDays || 30,
        presentDays: slip?.attendanceSummary?.presentDays || 0,
        unpaidLeaves: slip?.attendanceSummary?.unpaidLeaves || 0,
        slipStatus: slip?.status || 'unprocessed'
      };
    });

    return { month, year, count: result.length, team: result };
  }

  /**
   * 9.17: Departmental Payroll Cost Analytics
   */
  static async getDepartmentPayrollCostAnalytics(query = {}) {
    const { Payslip } = await import('../../models/payslip.model.js');
    const year = Number(query.year) || new Date().getFullYear();

    const matchFilter = {
      year,
      status: { $in: ['approved', 'paid'] },
      isDeleted: { $ne: true }
    };
    if (query.month) {
      matchFilter.month = Number(query.month);
    }

    const analytics = await Payslip.aggregate([
      {
        $match: matchFilter
      },
      {
        $lookup: {
          from: 'employees',
          localField: 'employeeId',
          foreignField: '_id',
          as: 'employee'
        }
      },
      { $unwind: '$employee' },
      {
        $lookup: {
          from: 'departments',
          localField: 'employee.departmentId',
          foreignField: '_id',
          as: 'department'
        }
      },
      {
        $unwind: {
          path: '$department',
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $group: {
          _id: '$department._id',
          departmentName: { $first: { $ifNull: ['$department.name', 'General'] } },
          totalGrossPay: { $sum: '$grossPay' },
          totalNetPay: { $sum: '$netPay' },
          totalIncomeTax: { $sum: '$taxWithheld' },
          totalEobi: { $sum: '$eobiEmployee' },
          totalOvertimePay: { $sum: '$overtimePay' },
          headcount: { $addToSet: '$employeeId' }
        }
      },
      {
        $project: {
          _id: 1,
          departmentName: 1,
          totalGross: '$totalGrossPay',
          totalNet: '$totalNetPay',
          totalTax: '$totalIncomeTax',
          totalEobi: '$totalEobi',
          totalGrossPaisa: '$totalGrossPay',
          totalNetPaisa: '$totalNetPay',
          totalIncomeTaxPaisa: '$totalIncomeTax',
          totalEobiPaisa: '$totalEobi',
          totalOvertimePayPaisa: '$totalOvertimePay',
          employeeCount: { $size: '$headcount' }
        }
      },
      { $sort: { totalGrossPaisa: -1 } }
    ]);

    return analytics;
  }

  /**
   * X1.2: Immutability lock - Delete or soft delete payroll run
   */
  static async deletePayrollRun(runId, actor) {
    const run = await PayrollRun.findById(runId);
    if (!run || run.isDeleted) {
      throw new ApiError(404, 'Payroll run not found');
    }

    let isSuperAdmin = false;
    if (actor?.role === 'Super Admin') {
      isSuperAdmin = true;
    } else if (Array.isArray(actor?.roles)) {
      isSuperAdmin = actor.roles.some((r) => (typeof r === 'object' && r?.name ? r.name : r) === 'Super Admin');
      if (!isSuperAdmin) {
        const { Role } = await import('../../models/role.model.js');
        const saRole = await Role.findOne({ name: 'Super Admin' });
        if (saRole) {
          isSuperAdmin = actor.roles.some((r) => (r?._id || r)?.toString() === saRole._id.toString());
        }
      }
    }
    const isEmptyRun = (run.totalEmployees === 0 || !run.totalEmployees);

    // PAID runs are immutable for everyone: salaries are disbursed and bank/tax records exist
    if (run.status === 'paid') {
      throw new ApiError(400, 'Cannot delete a paid payroll run. Disbursed payroll is immutable for audit and tax compliance.');
    }

    // Approved (not yet paid) or locked: only Super Admin, or an empty shell run
    if (run.status === 'approved' || run.isLocked) {
      if (!isSuperAdmin && !isEmptyRun) {
        throw new ApiError(400, 'Cannot delete an approved, paid, or locked payroll run. Only Super Admin can authorize removal.');
      }
    }

    run.isDeleted = true;
    run.deletedAt = new Date();
    run.deletedBy = actor?._id;
    await run.save();

    const { Payslip } = await import('../../models/payslip.model.js');
    await Payslip.updateMany(
      { payrollRunId: run._id },
      { $set: { isDeleted: true, deletedAt: new Date() } }
    );

    await recordAuditLog({
      userId: actor?._id,
      actor,
      action: 'PAYROLL_RUN_ARCHIVE',
      entity: 'PayrollRun',
      entityId: run._id,
      before: { isDeleted: false, status: run.status, month: run.month, year: run.year },
      after: { isDeleted: true, deletedAt: run.deletedAt }
    });

    return { message: 'Payroll run moved to Archive successfully' };
  }

  /**
   * Pre-Payroll Audit & Readiness Preview (Read-Only)
   * Computes monthly employee attendance, leaves, late penalties, and overtime factors
   * with itemized date-by-date evidence without creating database records.
   */
  static async computePrePayrollAudit({ month, year }) {
    const padMonth = String(month).padStart(2, '0');
    const yearMonth = `${year}-${padMonth}`;

    const { MonthLock } = await import('../../models/monthLock.model.js');
    const { Attendance } = await import('../../models/attendance.model.js');
    const { Leave } = await import('../../models/leave.model.js');
    const { LeaveEncashment } = await import('../../models/leaveEncashment.model.js');
    const { calculateAnnualIncomeTax } = await import('./taxCalculator.js');
    const { calculateStatutoryContributions } = await import('./contributionsCalculator.js');

    // 1. Verify MonthLock status
    const lock = await MonthLock.findOne({ yearMonth, isLocked: true });
    const isMonthLocked = Boolean(lock);

    // 2. Define date boundaries
    const { cycleStartDate, cycleEndDate } = await resolvePayrollCycle({ month, year });

    // 3. Salary in effect for this cycle, same rule as the payroll run itself
    const { salaryInEffectFilter, latestPerEmployee } = await import('./payrollCycle.js');
    const activeStructures = latestPerEmployee(await SalaryStructure.find(await salaryInEffectFilter(cycleEndDate)).populate({
      path: 'employeeId',
      select: 'name employeeCode email status isDeleted avatar departmentId designationId',
      populate: [
        { path: 'departmentId', select: 'name' },
        { path: 'designationId', select: 'title' }
      ]
    }));

    const eligibleStructures = activeStructures.filter(
      (s) => s.employeeId && !s.employeeId.isDeleted && s.employeeId.status !== 'Terminated' && s.employeeId.status !== 'Resigned'
    );

    let totalGrossPaisa = 0;
    let totalOvertimePaisa = 0;
    let totalExpensesPaisa = 0;
    let totalDeductionsPaisa = 0;
    let totalNetPaisa = 0;

    const employeesAudit = [];

    for (const structure of eligibleStructures) {
      const emp = structure.employeeId;
      const basicSalary = structure.basicSalary;
      const baseGross = structure.grossSalary;

      // A. Query monthly attendance records
      const attendances = await Attendance.find({
        employeeId: emp._id,
        date: { $gte: cycleStartDate, $lte: cycleEndDate }
      }).sort({ date: 1 });

      let presentDays = 0;
      let absentDays = 0;
      let totalApprovedOtMinutes = 0;
      const latesTimeline = [];
      const overtimeTimeline = [];
      const absencesTimeline = [];

      for (const att of attendances) {
        const dateStr = att.date ? new Date(att.date).toISOString().split('T')[0] : '';

        if (att.status === 'present') {
          presentDays += 1;
        } else if (att.status === 'absent') {
          absentDays += 1;
          absencesTimeline.push({ date: dateStr });
        } else if (att.status === 'late') {
          presentDays += 1;
          const checkInStr = att.checkIn ? new Date(att.checkIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '09:35 AM';
          let minutesLate = 35;
          if (att.checkIn) {
            const checkInDate = new Date(att.checkIn);
            const scheduledStart = new Date(att.checkIn);
            scheduledStart.setHours(9, 0, 0, 0);
            const diffMs = checkInDate.getTime() - scheduledStart.getTime();
            if (diffMs > 0) {
              minutesLate = Math.round(diffMs / (1000 * 60));
            }
          }
          latesTimeline.push({
            date: dateStr,
            checkIn: checkInStr,
            scheduledStart: '09:00 AM',
            minutesLate
          });
        }

        if (att.overtimeApproved && att.overtimeMinutes > 0) {
          totalApprovedOtMinutes += att.overtimeMinutes;
          const hrs = Number((att.overtimeMinutes / 60).toFixed(1));
          const payPaisa = Math.round(((basicSalary / 30) / 8) * 1.5 * hrs);
          overtimeTimeline.push({
            date: dateStr,
            hours: hrs,
            payPaisa
          });
        }
      }

      const lateCount = latesTimeline.length;
      const latePenaltyDays = Math.floor(lateCount / 3);
      const latePenaltyPaisa = latePenaltyDays > 0 ? Math.round((baseGross / 30) * latePenaltyDays) : 0;

      const overtimeHours = Number((totalApprovedOtMinutes / 60).toFixed(2));
      const overtimePayPaisa = overtimeHours > 0 ? Math.round(((basicSalary / 30) / 8) * 1.5 * overtimeHours) : 0;

      // B. Query approved leaves
      const leaves = await Leave.find({
        employeeId: emp._id,
        status: 'approved',
        startDate: { $lte: cycleEndDate },
        endDate: { $gte: cycleStartDate }
      }).populate('leaveTypeId');

      let paidLeaveDays = 0;
      let unpaidLeaveDays = 0;
      const paidLeavesTimeline = [];
      const unpaidLeavesTimeline = [];

      for (const lv of leaves) {
        const startStr = lv.startDate ? new Date(lv.startDate).toISOString().split('T')[0] : '';
        const endStr = lv.endDate ? new Date(lv.endDate).toISOString().split('T')[0] : '';
        const days = lv.days || 1;

        if (lv.leaveTypeId && !lv.leaveTypeId.isPaid) {
          unpaidLeaveDays += days;
          unpaidLeavesTimeline.push({
            startDate: startStr,
            endDate: endStr,
            days,
            reason: lv.reason || 'Unpaid Leave (LWP)'
          });
        } else {
          paidLeaveDays += days;
          paidLeavesTimeline.push({
            type: lv.leaveTypeId?.name || 'Leave',
            startDate: startStr,
            endDate: endStr,
            days
          });
        }
      }

      const unpaidLeavePaisa = unpaidLeaveDays > 0 ? Math.round((baseGross / 30) * unpaidLeaveDays) : 0;

      // C. Query approved leave encashments pending processing
      const encashments = await LeaveEncashment.find({
        employeeId: emp._id,
        status: 'approved',
        payrollRunId: null
      });

      let encashmentPayPaisa = 0;
      const encashmentsTimeline = [];
      for (const enc of encashments) {
        const amt = enc.totalAmountPaisa || 0;
        encashmentPayPaisa += amt;
        encashmentsTimeline.push({
          days: enc.days || 1,
          amountPaisa: amt
        });
      }

      // C2. Query active loan & salary advance installments due this month
      const { Loan } = await import('../../models/loan.model.js');
      const { recoveryFor } = await import('../loans/loanRecovery.js');
      const activeLoans = await Loan.find({ employeeId: emp._id, status: 'active' }).lean();

      // Same rule as the processor: this month's installment plus any missed ones
      let loanDeductionPaisa = 0;
      const loanRecoveries = [];
      for (const loan of activeLoans) {
        const r = recoveryFor(loan, yearMonth);
        if (r.amount > 0) {
          loanDeductionPaisa += r.amount;
          loanRecoveries.push({
            loanId: loan.loanId,
            type: loan.type,
            amountPaisa: r.amount,
            installmentNumber: r.installments[r.installments.length - 1],
            totalTenure: loan.repaymentTenureMonths
          });
        }
      }

      // C3. Query approved expense claims queued for payroll
      const { Expense } = await import('../../models/expense.model.js');
      const approvedExpenses = await Expense.find({
        employeeId: emp._id,
        status: 'approved',
        'reimbursement.method': 'payroll'
      }).populate('categoryId');

      let expenseReimbursementPaisa = 0;
      const expensesTimeline = [];
      for (const exp of approvedExpenses) {
        const payable = exp.approvedAmount || exp.amount;
        if (payable > 0) {
          expenseReimbursementPaisa += payable;
          expensesTimeline.push({
            claimNumber: exp.claimNumber,
            category: exp.categoryId?.name || 'General Expense',
            amountPaisa: payable
          });
        }
      }

      // D. Projected Gross & Tax/Statutory Calculations
      // Note: non-taxable expense reimbursements are excluded from taxable base
      const taxableMonthlyGross = Math.max(0, (baseGross + overtimePayPaisa + encashmentPayPaisa) - unpaidLeavePaisa);

      let taxWithheldPaisa = 0;
      try {
        const taxResult = await calculateAnnualIncomeTax(taxableMonthlyGross);
        taxWithheldPaisa = taxResult.monthlyTaxPaisa || 0;
      } catch {
        taxWithheldPaisa = 0;
      }

      let eobiEmployeePaisa = 0;
      let pfEmployeePaisa = 0;

      try {
        const statutory = await calculateStatutoryContributions({
          basicSalaryPaisa: basicSalary,
          grossSalaryPaisa: baseGross + overtimePayPaisa + encashmentPayPaisa,
          eobiEnabled: structure.eobiEnabled,
          pessiEnabled: structure.pessiEnabled,
          pfEnabled: structure.providentFundEnabled,
          pfRate: structure.providentFundRate
        });
        eobiEmployeePaisa = statutory.eobi?.employee || 0;
        pfEmployeePaisa = statutory.providentFund?.employee || 0;
      } catch {
        // default statutory safe fallback
      }

      const projectedGrossPaisa = baseGross + overtimePayPaisa + encashmentPayPaisa + expenseReimbursementPaisa;
      const projectedDeductionsPaisa = unpaidLeavePaisa + latePenaltyPaisa + taxWithheldPaisa + eobiEmployeePaisa + pfEmployeePaisa + loanDeductionPaisa;
      const projectedNetPaisa = Math.max(0, projectedGrossPaisa - projectedDeductionsPaisa);

      totalGrossPaisa += projectedGrossPaisa;
      totalOvertimePaisa += overtimePayPaisa;
      totalExpensesPaisa += expenseReimbursementPaisa;
      totalDeductionsPaisa += projectedDeductionsPaisa;
      totalNetPaisa += projectedNetPaisa;

      employeesAudit.push({
        employeeId: emp._id,
        name: emp.name,
        employeeCode: emp.employeeCode,
        avatar: emp.avatar || '',
        department: emp.departmentId?.name || 'Unassigned',
        designation: emp.designationId?.title || 'Staff',
        baseGrossPaisa: baseGross,
        presentDays,
        absentDays,
        paidLeaveDays,
        lateCount,
        latePenaltyDays,
        latePenaltyPaisa,
        unpaidLeaveDays,
        unpaidLeavePaisa,
        overtimeHours,
        overtimePayPaisa,
        encashmentPayPaisa,
        loanDeductionPaisa,
        loanRecoveries,
        expenseReimbursementPaisa,
        expensesBreakdown: expensesTimeline,
        taxWithheldPaisa,
        eobiPaisa: eobiEmployeePaisa,
        providentFundPaisa: pfEmployeePaisa,
        projectedGrossPaisa,
        projectedDeductionsPaisa,
        projectedNetPaisa,
        auditBreakdown: {
          lates: latesTimeline,
          unpaidLeaves: unpaidLeavesTimeline,
          paidLeaves: paidLeavesTimeline,
          approvedOvertime: overtimeTimeline,
          absences: absencesTimeline,
          encashments: encashmentsTimeline,
          loans: loanRecoveries,
          expenses: expensesTimeline
        }
      });
    }

    return {
      month: Number(month),
      year: Number(year),
      yearMonth,
      isMonthLocked,
      totalEligibleEmployees: employeesAudit.length,
      projectedTotals: {
        totalGrossPaisa,
        totalOvertimePaisa,
        totalExpensesPaisa,
        totalDeductionsPaisa,
        totalNetPaisa
      },
      employees: employeesAudit
    };
  }

  /**
   * Revert an archived payroll run back to active status
   */
  static async restorePayrollRun(runId, actor) {
    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const { Payslip } = await import('../../models/payslip.model.js');

    const run = await PayrollRun.findById(runId);
    if (!run) {
      throw new ApiError(404, 'Payroll run not found');
    }
    if (!run.isDeleted) {
      throw new ApiError(400, 'Payroll run is already active and cannot be restored');
    }

    const activeConflict = await PayrollRun.findOne({
      _id: { $ne: run._id },
      month: run.month,
      year: run.year,
      isDeleted: { $ne: true }
    });

    if (activeConflict) {
      throw new ApiError(409, `Cannot restore: An active payroll run for month ${run.month}/${run.year} already exists.`);
    }

    // A newer run for this month (even archived) took over this run's encashments when it was
    // generated; restoring the old one would pay them twice.
    const newerRun = await PayrollRun.exists({
      _id: { $ne: run._id },
      month: run.month,
      year: run.year,
      createdAt: { $gt: run.createdAt }
    });
    if (newerRun) {
      throw new ApiError(409, `Cannot restore: a newer payroll run for ${run.month}/${run.year} replaced this one. Restore the newer run instead.`);
    }

    run.isDeleted = false;
    run.deletedAt = null;
    run.deletedBy = null;
    await run.save();

    await Payslip.updateMany(
      { payrollRunId: run._id },
      { $set: { isDeleted: false, deletedAt: null } }
    );

    await recordAuditLog({
      userId: actor?._id,
      actor,
      action: 'PAYROLL_RUN_RESTORE',
      entity: 'PayrollRun',
      entityId: run._id,
      before: { isDeleted: true },
      after: { isDeleted: false }
    });

    return run;
  }

  /**
   * Permanently purge an archived payroll run and child payslips
   */
  static async permanentDeletePayrollRun(runId, actor) {
    const { PayrollRun } = await import('../../models/payrollRun.model.js');
    const { Payslip } = await import('../../models/payslip.model.js');

    const run = await PayrollRun.findById(runId);
    if (!run) {
      throw new ApiError(404, 'Payroll run not found');
    }
    if (!run.isDeleted) {
      throw new ApiError(400, 'Only archived payroll runs can be permanently deleted. Move to archive first.');
    }

    let isSuperAdmin = false;
    if (actor?.role === 'Super Admin') {
      isSuperAdmin = true;
    } else if (Array.isArray(actor?.roles)) {
      isSuperAdmin = actor.roles.some((r) => (typeof r === 'object' && r?.name ? r.name : r) === 'Super Admin');
      if (!isSuperAdmin) {
        const { Role } = await import('../../models/role.model.js');
        const saRole = await Role.findOne({ name: 'Super Admin' });
        if (saRole) {
          isSuperAdmin = actor.roles.some((r) => (r?._id || r)?.toString() === saRole._id.toString());
        }
      }
    }

    if (!isSuperAdmin) {
      throw new ApiError(403, 'Permanent deletion of financial payroll records is restricted to Super Admin only.');
    }

    // Revert associated leave encashments
    const { LeaveEncashment } = await import('../../models/leaveEncashment.model.js');
    await LeaveEncashment.updateMany(
      { payrollRunId: run._id },
      { $set: { status: 'approved', paymentStatus: 'unpaid', payrollRunId: null } }
    );

    // Revert any loan installments
    const { Loan } = await import('../../models/loan.model.js');
    const { revertRecovery, loanIdFromLine } = await import('../loans/loanRecovery.js');
    const payslips = await Payslip.find({ payrollRunId: run._id });
    for (const slip of payslips) {
      // A payroll-credited loan goes back to waiting for the next payroll
      await Loan.updateMany(
        { 'disbursement.payslipId': slip._id },
        { $set: { 'disbursement.status': 'pending', 'disbursement.disbursedAt': null, 'disbursement.payslipId': null, 'disbursement.reference': '' } }
      );

      for (const item of (slip.deductions || []).filter((d) => d.category === 'loan_installment' || d.category === 'advance')) {
        const loanId = loanIdFromLine(item);
        const loan = loanId ? await Loan.findOne({ loanId }) : null;
        const tag = slip._id.toString().slice(-6);
        const applied = loan?.repayments?.find((r) => r.paymentMethod === 'payroll' && r.reference?.endsWith(tag));
        // Only undo what this slip actually recovered (draft runs never touched the loan)
        if (!applied) continue;
        revertRecovery(loan, slip._id, applied.amount);
        loan.repayments = loan.repayments.filter((r) => r !== applied);
        await loan.save();
      }

      // Revert any expense claims
      const { Expense } = await import('../../models/expense.model.js');
      const expenseEarnings = (slip.earnings || []).filter((e) =>
        e.name?.startsWith('Expense Reimbursement')
      );
      for (const item of expenseEarnings) {
        const match = item.name?.match(/\(([^)]+)\)/);
        if (match && match[1]) {
          const exp = await Expense.findOne({ claimNumber: match[1] });
          if (exp && exp.status === 'reimbursed') {
            exp.status = 'approved';
            exp.reimbursement = {
              method: 'payroll',
              paymentReference: '',
              disbursedAt: null,
              disbursedBy: exp.reimbursement?.disbursedBy,
              remarks: 'Reverted to payroll queue after payroll run was removed'
            };
            exp.approvalHistory.push({
              stage: 'payroll_rollback',
              actorId: actor?._id,
              decision: 'payroll_reverted',
              comments: `Payroll run for ${run.year}-${String(run.month).padStart(2, '0')} was permanently deleted. Claim reverted to approved status.`,
              timestamp: new Date()
            });
            await exp.save();
          }
        }
      }
    }

    await Payslip.deleteMany({ payrollRunId: run._id });
    await run.deleteOne();

    await recordAuditLog({
      userId: actor?._id,
      actor,
      action: 'PAYROLL_RUN_PERMANENT_DELETE',
      entity: 'PayrollRun',
      entityId: run._id,
      before: { status: run.status, month: run.month, year: run.year, isDeleted: true },
      after: null
    });

    return { message: 'Payroll run permanently deleted' };
  }

  /**
   * Get single payslip by ID with deep employee population
   */
  static async getPayslipById(slipId, user) {
    const { buildPayslipView } = await import('./payslipView.js');
    return buildPayslipView(await loadReadablePayslip(slipId, user));
  }

  /** A sample salary slip with the real company profile, to preview the template. */
  static async getPayslipTemplate() {
    const { buildSamplePayslipView } = await import('./payslipView.js');
    return buildSamplePayslipView();
  }

}



