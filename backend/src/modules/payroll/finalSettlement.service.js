/**
 * @file finalSettlement.service.js
 * @description Full & final settlement for leaving employees, built on the records other modules
 * already keep: resignation (notice), offboarding checklist and assets (clearance), salary in
 * effect, released payslips, leave balances and encashments, loans and expense claims.
 *
 * Rules
 * - Every amount is computed here; the client only chooses the exit details and adds manual
 *   lines with a reason. Manual lines and recalculations are kept in the history.
 * - Only employees with an exit event (notice, resigned, terminated, or an accepted resignation)
 *   can be settled, and only one open settlement per employee.
 * - Draft → pending approval → approved → paid. Lines change only in draft. Approvers cannot
 *   approve a settlement they prepared (Super Admin excepted). Approval needs completed clearance
 *   and returned assets, or an override with a reason.
 * - Paying is one atomic step that closes the recovered loans, reimburses the claims, marks the
 *   encashments paid and books encashed leave days, so nothing is settled twice.
 * - Income tax on the settlement is not calculated automatically (no configured rule); add it as
 *   a deduction line when it applies.
 */

import mongoose from 'mongoose';
import { FinalSettlement } from '../../models/finalSettlement.model.js';
import { Employee } from '../../models/employee.model.js';
import { Payslip } from '../../models/payslip.model.js';
import { PayrollRun } from '../../models/payrollRun.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';

const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EXIT_STATUSES = ['Notice', 'Resigned', 'Terminated'];
const OPEN = ['draft', 'pending_approval', 'approved', 'paid', 'on_hold'];
const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const pkr = (p) => `PKR ${Math.round(p / 100).toLocaleString('en-PK')}`;
const utcDay = (d) => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

const isSuperAdmin = (user) =>
  user?.role === 'Super Admin' || Boolean(user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin'));
const hasAll = (user, action) =>
  isSuperAdmin(user) ||
  Boolean(
    user?.roles?.some((r) =>
      (r?.permissions || []).some((p) => (p.action === 'manage' && (!p.subject || p.subject === 'all')) || (p.action === action && (!p.scope || p.scope === 'all')))
    )
  );
const canManage = (user) => hasAll(user, 'payroll.manage');
const canApprove = (user) => hasAll(user, 'payroll.approve');

const EMPLOYEE_SELECT = 'name employeeCode avatar email joiningDate status statusReason employmentType departmentId designationId managerId userId bankDetails';
const EMPLOYEE_POPULATE = {
  path: 'employeeId',
  select: EMPLOYEE_SELECT,
  populate: [
    { path: 'departmentId', select: 'name' },
    { path: 'designationId', select: 'title' },
    { path: 'managerId', select: 'name' }
  ]
};

/* ---------------------------------------------------------------- context */

async function latestResignation(employeeId) {
  const Resignation = (await import('../../models/resignation.model.js')).default;
  return Resignation.findOne({ employeeId, isDeleted: false, status: 'accepted' }).sort({ decidedAt: -1 }).lean();
}

/** Clearance as the offboarding checklist and the asset register see it right now. */
async function readClearance(employeeId) {
  const Checklist = (await import('../../models/checklist.model.js')).default;
  const { getEmployeeActiveAssets } = await import('../assets/asset.service.js');
  const [checklist, assets] = await Promise.all([
    Checklist.findOne({ employeeId, type: 'offboarding', isDeleted: false }).sort({ createdAt: -1 }).lean(),
    getEmployeeActiveAssets(employeeId)
  ]);
  const pending = checklist ? [...new Set(checklist.tasks.filter((t) => !t.completed).map((t) => t.category))] : [];
  return {
    checklistId: checklist?._id || null,
    status: checklist ? checklist.status : 'not_started',
    progressPercent: checklist?.progressPercent || 0,
    pendingCategories: pending,
    activeAssets: assets.map((a) => `${a.assetTag} ${a.name || ''}`.trim())
  };
}
const clearanceComplete = (c) => c.status === 'completed' && c.activeAssets.length === 0;

/** Slips released but not yet paid already carry some recoveries and reimbursements. */
export async function inFlightPayroll(employeeId) {
  const runs = await PayrollRun.find({ status: 'approved', isDeleted: { $ne: true } }).select('_id').lean();
  const slips = runs.length
    ? await Payslip.find({ employeeId, payrollRunId: { $in: runs.map((r) => r._id) }, isDeleted: { $ne: true } }).select('earnings deductions').lean()
    : [];
  const loanDeducted = new Map();
  const claims = new Set();
  slips.forEach((s) => {
    (s.deductions || [])
      .filter((d) => ['loan_installment', 'advance'].includes(d.category))
      .forEach((d) => {
        const id = d.name?.match(/\(([^)]+)\)/)?.[1] || '';
        loanDeducted.set(id, (loanDeducted.get(id) || 0) + d.amount);
      });
    (s.earnings || []).forEach((e) => {
      const m = `${e.name} ${e.description || ''}`.match(/\(([A-Z]+-[^)]+)\)|claim ([A-Z0-9-]+)/);
      if (e.category === 'reimbursement' && m) claims.add(m[1] || m[2]);
    });
  });
  return { loanDeducted, claims };
}

/* ------------------------------------------------------------ calculation */

/**
 * Builds the system lines from live records.
 * @returns {{ lines, calculation, notice }}
 */
export async function computeSettlement(employee, { lastWorkingDate, exitType, resignation, waiveNotice = false, waiverReason = '' }) {
  const { findSalaryInEffect } = await import('./payrollCycle.js');
  const lwd = utcDay(lastWorkingDate);
  const salary = await findSalaryInEffect(employee._id, lwd);
  if (!salary) throw new ApiError(400, `${employee.name} has no salary in effect on ${fmtDate(lwd)}, so the settlement cannot be calculated.`);
  if (!employee.joiningDate) throw new ApiError(400, `${employee.name} has no joining date on file. Add it to the profile first.`);

  const basic = salary.basicSalary || 0;
  const gross = salary.grossSalary || basic + (salary.houseRentAllowance || 0) + (salary.medicalAllowance || 0) + (salary.conveyanceAllowance || 0) + (salary.otherAllowances || 0);
  // Same basis as monthly payroll: a month is 30 days
  const dailyGross = Math.round(gross / 30);
  const dailyBasic = Math.round(basic / 30);
  const joining = utcDay(employee.joiningDate);
  const serviceDays = Math.max(0, Math.round((lwd - joining) / DAY) + 1);
  const serviceYears = Math.floor(serviceDays / 365.25);
  const lines = [];
  const add = (kind, code, label, amount, basis, extra = {}) => {
    if (amount > 0) lines.push({ kind, code, label, amount: Math.round(amount), basis, source: 'system', ...extra });
  };

  // 1. Salary not yet paid: the final month up to the last working day, and the month before
  //    if payroll has not paid it. shortcut: looks back one month only; older gaps are added manually.
  const year = lwd.getUTCFullYear();
  const month = lwd.getUTCMonth() + 1;
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const released = await Payslip.find({
    employeeId: employee._id,
    status: { $in: ['approved', 'paid'] },
    isDeleted: { $ne: true },
    $or: [{ year, month }, prev]
  })
    .select('year month')
    .lean();
  const paidMonth = (y, m) => released.some((s) => s.year === y && s.month === m);
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const finalDays = lwd.getUTCDate() === lastDayOfMonth ? 30 : Math.min(30, lwd.getUTCDate());
  const startedThisMonth = joining.getUTCFullYear() === year && joining.getUTCMonth() + 1 === month;
  const payableDays = startedThisMonth ? Math.max(0, finalDays - joining.getUTCDate() + 1) : finalDays;

  const prevStart = new Date(Date.UTC(prev.year, prev.month - 1, 1));
  if (!paidMonth(prev.year, prev.month) && joining <= new Date(Date.UTC(prev.year, prev.month, 0))) {
    const prevDays = joining > prevStart ? 30 - joining.getUTCDate() + 1 : 30;
    add('earning', 'unpaid_salary', `Salary for ${MONTHS[prev.month - 1]} ${prev.year}`, dailyGross * prevDays, `${prevDays} days × ${pkr(dailyGross)} a day (gross ÷ 30); no payroll has paid this month`);
  }
  if (paidMonth(year, month)) {
    // Already in a released payslip: nothing more to pay for the final month
  } else {
    add('earning', 'final_salary', `Salary for ${MONTHS[month - 1]} ${year}`, dailyGross * payableDays, `${payableDays} days worked up to ${fmtDate(lwd)} × ${pkr(dailyGross)} a day (gross ÷ 30)`);
  }

  // 2. Unpaid leave in the final month (approved leave of an unpaid type)
  const { Leave } = await import('../../models/leave.model.js');
  const { LeaveType } = await import('../../models/leaveType.model.js');
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  if (!paidMonth(year, month)) {
    const unpaidTypes = await LeaveType.find({ isPaid: false }).distinct('_id');
    const leaves = await Leave.find({ employeeId: employee._id, status: 'approved', leaveTypeId: { $in: unpaidTypes }, startDate: { $lte: lwd }, endDate: { $gte: monthStart } })
      .select('startDate endDate days halfDay')
      .lean();
    const unpaidDays = leaves.reduce((a, l) => {
      if (l.halfDay) return a + 0.5;
      const from = Math.max(utcDay(l.startDate), monthStart);
      const to = Math.min(utcDay(l.endDate), lwd);
      return a + Math.max(0, Math.round((to - from) / DAY) + 1);
    }, 0);
    add('deduction', 'unpaid_leave', 'Unpaid leave in the final month', dailyGross * unpaidDays, `${unpaidDays} days of approved unpaid leave × ${pkr(dailyGross)}`);
  }

  // 3. Unused paid leave, within the yearly encashment limit (leave policy), at basic ÷ 30
  const { getEncashmentContext } = await import('../leaves/leave.service.js');
  const { LeaveBalance } = await import('../../models/leaveBalance.model.js');
  const ctx = await getEncashmentContext(employee._id, year);
  if (ctx.encashmentAllowed && ctx.remainingCap > 0) {
    const paidTypes = await LeaveType.find({ isPaid: true, isActive: true }).select('_id name').lean();
    const bal = await LeaveBalance.findOne({ employeeId: employee._id, year }).lean();
    let left = ctx.remainingCap;
    const perType = [];
    for (const t of paidTypes) {
      const b = bal?.balances?.find((x) => String(x.leaveTypeId) === String(t._id));
      if (!b || left <= 0) continue;
      const avail = Math.max(0, (b.allocatedDays || 0) + (b.carriedForwardDays || 0) - (b.usedDays || 0) - (b.pendingDays || 0) - (b.encashedDays || 0));
      const take = Math.min(avail, left);
      if (take > 0) {
        perType.push({ leaveTypeId: String(t._id), name: t.name, days: take });
        left -= take;
      }
    }
    const days = perType.reduce((a, p) => a + p.days, 0);
    add('earning', 'leave_encashment', 'Leave encashment', dailyBasic * days, `${days} unused paid leave days (${perType.map((p) => `${p.name} ${p.days}`).join(', ')}) × ${pkr(dailyBasic)} (basic ÷ 30); yearly limit ${ctx.maxDays} days`, { meta: { year, perType } });
  }

  // 4. Encashments already approved but never paid
  const { LeaveEncashment } = await import('../../models/leaveEncashment.model.js');
  const approvedEnc = await LeaveEncashment.find({ employeeId: employee._id, status: 'approved', paymentStatus: 'unpaid', payrollRunId: null }).lean();
  approvedEnc.forEach((e) =>
    add('earning', 'approved_encashment', `Approved leave encashment (${e.days} days, ${e.year})`, e.totalAmountPaisa, 'Approved earlier, not yet paid in payroll', { ref: String(e._id) })
  );

  // 5. Approved expense claims waiting for payroll, unless a released slip already carries them
  const { Expense } = await import('../../models/expense.model.js');
  const inFlight = await inFlightPayroll(employee._id);
  const claims = await Expense.find({ employeeId: employee._id, status: 'approved' }).select('claimNumber approvedAmount amount reimbursement').lean();
  claims
    .filter((c) => !inFlight.claims.has(c.claimNumber))
    .forEach((c) => add('earning', 'expense_claim', `Expense claim ${c.claimNumber}`, c.approvedAmount ?? c.amount, 'Approved, not yet reimbursed', { ref: c.claimNumber }));

  // 6. Gratuity under the payroll engine's rule (30 days' basic per completed year, from one year)
  const { calculateGratuityPaisa } = await import('./contributionsCalculator.js');
  add('earning', 'gratuity', 'Gratuity', calculateGratuityPaisa(basic, serviceYears), `${serviceYears} completed years × last basic salary ${pkr(basic)}`);

  // 7. Notice not served (resignations only), unless waived
  const notice = { requiredDays: 0, servedDays: 0, shortfallDays: 0, waived: Boolean(waiveNotice), waiverReason: waiveNotice ? waiverReason : '' };
  if (exitType === 'resignation' && resignation) {
    notice.requiredDays = resignation.noticePeriodDays || 0;
    notice.servedDays = Math.max(0, Math.round((lwd - utcDay(resignation.submissionDate)) / DAY));
    notice.shortfallDays = Math.max(0, notice.requiredDays - notice.servedDays);
    if (!notice.waived) {
      add('deduction', 'notice_recovery', 'Notice period not served', dailyGross * notice.shortfallDays, `${notice.shortfallDays} of ${notice.requiredDays} notice days not served × ${pkr(dailyGross)}`);
    }
  }

  // 8. Outstanding loans and advances: what is still owed, less installments already in a released slip
  const { Loan } = await import('../../models/loan.model.js');
  // A loan still waiting to be credited through payroll never reached the employee, so nothing is owed on it
  const loans = await Loan.find({ employeeId: employee._id, status: { $in: ['approved', 'active'] }, remainingBalance: { $gt: 0 }, 'disbursement.status': { $ne: 'pending' } }).select('loanId type remainingBalance amount totalRepaid').lean();
  loans.forEach((l) => {
    const already = inFlight.loanDeducted.get(l.loanId) || 0;
    add('deduction', 'loan', `${l.type === 'advance' ? 'Salary advance' : 'Loan'} ${l.loanId}`, l.remainingBalance - already, `${pkr(l.remainingBalance)} outstanding of ${pkr(l.amount)}${already ? `, less ${pkr(already)} already deducted in payroll` : ''}`, { ref: l.loanId });
  });

  return {
    lines,
    notice,
    calculation: { basicSalary: basic, grossSalary: gross, dailyGross, dailyBasic, joiningDate: joining, serviceYears, serviceDays, calculatedAt: new Date() }
  };
}

const totalsOf = (lines) => {
  const totalEarnings = lines.filter((l) => l.kind === 'earning').reduce((a, l) => a + l.amount, 0);
  const totalDeductions = lines.filter((l) => l.kind === 'deduction').reduce((a, l) => a + l.amount, 0);
  return { totalEarnings, totalDeductions, netSettlement: totalEarnings - totalDeductions };
};

const audit = (actor, s, action, extra = {}) =>
  recordAuditLog({ actorId: actor._id, action: `settlement.${action}`, module: 'payroll', resource: 'FinalSettlement', resourceId: s._id, after: { status: s.status, net: s.netSettlement, ...extra } }).catch(() => {});

const tellEmployee = async (s, title, body) => {
  try {
    const emp = await Employee.findById(s.employeeId).select('userId');
    if (!emp?.userId) return;
    const { notify } = await import('../../services/notify.service.js');
    await notify([emp.userId], { title, body, type: 'payroll', link: '/payroll/my-payslips' });
  } catch {
    // a failed notification must not undo the settlement step
  }
};

/* ---------------------------------------------------------------- queries */

/** People with an exit event and no open settlement, with notice and clearance at a glance. */
export async function listEligible() {
  const Resignation = (await import('../../models/resignation.model.js')).default;
  const accepted = await Resignation.find({ status: 'accepted', isDeleted: false }).select('employeeId').lean();
  const settled = await FinalSettlement.find({ status: { $in: OPEN } }).distinct('employeeId');
  const employees = await Employee.find({
    isDeleted: { $ne: true },
    _id: { $nin: settled },
    $or: [{ status: { $in: EXIT_STATUSES } }, { _id: { $in: accepted.map((r) => r.employeeId) } }]
  })
    .select(EMPLOYEE_SELECT)
    .populate([{ path: 'departmentId', select: 'name' }, { path: 'designationId', select: 'title' }])
    .lean();

  return Promise.all(
    employees.map(async (e) => {
      const [resignation, clearance] = await Promise.all([latestResignation(e._id), readClearance(e._id)]);
      return {
        _id: e._id,
        name: e.name,
        code: e.employeeCode,
        avatar: e.avatar || '',
        status: e.status,
        department: e.departmentId?.name || '',
        designation: e.designationId?.title || '',
        joiningDate: e.joiningDate,
        suggestedExitType: resignation ? 'resignation' : e.status === 'Terminated' ? 'termination' : 'other',
        lastWorkingDate: resignation?.officialLastWorkingDay || resignation?.intendedLastWorkingDay || null,
        noticePeriodDays: resignation?.noticePeriodDays ?? null,
        resignationId: resignation?._id || null,
        clearance
      };
    })
  );
}

export async function listSettlements(query = {}) {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.exitType) filter.exitType = query.exitType;
  if (query.from || query.to) {
    filter.lastWorkingDate = {};
    if (query.from) filter.lastWorkingDate.$gte = new Date(query.from);
    if (query.to) filter.lastWorkingDate.$lte = new Date(`${query.to}T23:59:59Z`);
  }
  const empFilter = {};
  if (query.departmentId && mongoose.isValidObjectId(query.departmentId)) empFilter.departmentId = query.departmentId;
  const term = String(query.search || '').trim();
  if (term) {
    const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const ids = await Employee.find({ ...empFilter, $or: [{ name: rx }, { employeeCode: rx }] }).distinct('_id');
    filter.$or = [{ employeeId: { $in: ids } }, { reference: rx }];
  } else if (empFilter.departmentId) {
    filter.employeeId = { $in: await Employee.find(empFilter).distinct('_id') };
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 15));
  const sort = { lastWorkingDate: -1, createdAt: -1 };
  const [docs, total, counts, paidAgg] = await Promise.all([
    FinalSettlement.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).select('-history -lines.meta').populate(EMPLOYEE_POPULATE).lean(),
    FinalSettlement.countDocuments(filter),
    FinalSettlement.aggregate([{ $group: { _id: '$status', n: { $sum: 1 }, net: { $sum: '$netSettlement' } } }]),
    FinalSettlement.aggregate([
      { $match: { status: 'paid', 'payment.paidAt': { $gte: new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1)) } } },
      { $group: { _id: null, net: { $sum: '$netSettlement' }, n: { $sum: 1 } } }
    ])
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c._id, { count: c.n, net: c.net }]));
  return {
    docs,
    meta: { totalDocs: total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    summary: { byStatus, paidThisYear: { count: paidAgg[0]?.n || 0, net: paidAgg[0]?.net || 0 } }
  };
}

async function load(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Settlement not found');
  const s = await FinalSettlement.findById(id);
  if (!s) throw new ApiError(404, 'Settlement not found');
  return s;
}

/** Users carry no name; show each actor by their employee name (or email). */
async function attachActorNames(s) {
  const refs = [s.createdBy, s.approvedBy, s.payment?.paidBy, s.clearance?.overriddenBy, ...(s.history || []).map((h) => h.by), ...(s.lines || []).map((l) => l.addedBy)].filter(Boolean).map(String);
  if (!refs.length) return;
  const { User } = await import('../../models/user.model.js');
  const ids = [...new Set(refs)];
  const [users, emps] = await Promise.all([User.find({ _id: { $in: ids } }).select('email').lean(), Employee.find({ userId: { $in: ids } }).select('name userId').lean()]);
  const names = new Map(users.map((u) => [String(u._id), u.email]));
  emps.forEach((e) => names.set(String(e.userId), e.name));
  const who = (ref) => (ref ? { _id: ref, name: names.get(String(ref)) || '' } : null);
  s.createdBy = who(s.createdBy);
  s.approvedBy = who(s.approvedBy);
  if (s.payment) s.payment.paidBy = who(s.payment.paidBy);
  if (s.clearance) s.clearance.overriddenBy = who(s.clearance.overriddenBy);
  (s.history || []).forEach((h) => (h.by = who(h.by)));
  (s.lines || []).forEach((l) => (l.addedBy = who(l.addedBy)));
}

export async function getSettlement(id, user) {
  const s = await FinalSettlement.findById(mongoose.isValidObjectId(id) ? id : null)
    .populate(EMPLOYEE_POPULATE)
    .lean();
  if (!s) throw new ApiError(404, 'Settlement not found');
  await attachActorNames(s);
  const staff = canManage(user) || canApprove(user);
  if (!staff) {
    const own = String(s.employeeId?._id) === String(user.employeeId || '');
    if (!own || !['approved', 'paid'].includes(s.status)) throw new ApiError(404, 'Settlement not found');
    delete s.history;
    delete s.remarks;
  }
  if (staff && ['draft', 'pending_approval', 'on_hold'].includes(s.status)) {
    s.liveClearance = await readClearance(s.employeeId._id); // what approval will check, not the saved snapshot
  }
  s.permissions = { canManage: canManage(user), canApprove: canApprove(user), preparedByYou: String(s.createdBy?._id || s.createdBy) === String(user._id) };
  return s;
}

export async function getMySettlements(user) {
  if (!user.employeeId) return [];
  return FinalSettlement.find({ employeeId: user.employeeId, status: { $in: ['approved', 'paid'] } })
    .select('reference status lastWorkingDate netSettlement payment.paidAt payment.method')
    .sort({ createdAt: -1 })
    .lean();
}

/* ---------------------------------------------------------------- actions */

const validExit = (lwd, joiningDate) => {
  const d = new Date(lwd);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'Choose the last working date.');
  if (joiningDate && d < utcDay(joiningDate)) throw new ApiError(400, 'The last working date cannot be before the joining date.');
  if (d > new Date(Date.now() + 90 * DAY)) throw new ApiError(400, 'The last working date can be at most 90 days ahead.');
  return d;
};

export async function createSettlement(body, actor) {
  const employee = await Employee.findById(body.employeeId).select(EMPLOYEE_SELECT);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (String(employee._id) === String(actor.employeeId || '') && !isSuperAdmin(actor)) {
    throw new ApiError(403, 'You cannot prepare your own final settlement.');
  }
  const resignation = await latestResignation(employee._id);
  if (!EXIT_STATUSES.includes(employee.status) && !resignation) {
    throw new ApiError(400, `${employee.name} has no exit on record. Accept a resignation or set the employee to Notice, Resigned or Terminated first.`);
  }
  if (await FinalSettlement.exists({ employeeId: employee._id, status: { $in: OPEN } })) {
    throw new ApiError(409, `${employee.name} already has an open settlement.`);
  }
  const lastWorkingDate = validExit(body.lastWorkingDate || resignation?.officialLastWorkingDay || resignation?.intendedLastWorkingDay, employee.joiningDate);
  const exitType = body.exitType || (resignation ? 'resignation' : employee.status === 'Terminated' ? 'termination' : 'other');
  if (body.waiveNotice && !String(body.waiverReason || '').trim()) throw new ApiError(400, 'Give a reason for waiving the notice period.');

  const calc = await computeSettlement(employee, { lastWorkingDate, exitType, resignation, waiveNotice: body.waiveNotice, waiverReason: String(body.waiverReason || '').trim() });
  const year = new Date().getUTCFullYear();
  const seq = (await FinalSettlement.countDocuments({ reference: new RegExp(`^FS-${year}-`) })) + 1;
  const totals = totalsOf(calc.lines);

  try {
    const s = await FinalSettlement.create({
      reference: `FS-${year}-${String(seq).padStart(4, '0')}`,
      employeeId: employee._id,
      resignationId: resignation?._id || null,
      exitType,
      lastWorkingDate,
      notice: calc.notice,
      clearance: await readClearance(employee._id),
      calculation: calc.calculation,
      lines: calc.lines,
      ...totals,
      remarks: String(body.remarks || '').trim(),
      createdBy: actor._id,
      history: [{ action: 'created', to: 'draft', by: actor._id, net: totals.netSettlement, comment: body.remarks || '' }]
    });
    await audit(actor, s, 'create');
    return s;
  } catch (err) {
    if (err?.code === 11000) throw new ApiError(409, `${employee.name} already has an open settlement.`);
    throw err;
  }
}

const assertDraft = (s) => {
  if (s.status !== 'draft') throw new ApiError(409, 'Only a draft settlement can be changed. Return it to draft first.');
};

/** Re-reads every source record; manual lines are kept. */
export async function recalculateSettlement(id, body, actor) {
  const s = await load(id);
  assertDraft(s);
  const employee = await Employee.findById(s.employeeId).select(EMPLOYEE_SELECT);
  const lastWorkingDate = body.lastWorkingDate ? validExit(body.lastWorkingDate, employee.joiningDate) : s.lastWorkingDate;
  const exitType = body.exitType || s.exitType;
  const waiveNotice = body.waiveNotice ?? s.notice.waived;
  const waiverReason = String(body.waiverReason ?? s.notice.waiverReason ?? '').trim();
  if (waiveNotice && !waiverReason) throw new ApiError(400, 'Give a reason for waiving the notice period.');
  const resignation = s.resignationId ? await latestResignation(s.employeeId) : null;
  const calc = await computeSettlement(employee, { lastWorkingDate, exitType, resignation, waiveNotice, waiverReason });

  const before = s.netSettlement;
  s.lastWorkingDate = lastWorkingDate;
  s.exitType = exitType;
  s.notice = calc.notice;
  s.calculation = calc.calculation;
  s.clearance = { ...(await readClearance(s.employeeId)), overriddenBy: null, overrideReason: '' };
  s.lines = [...calc.lines, ...s.lines.filter((l) => l.source === 'manual')];
  Object.assign(s, totalsOf(s.lines));
  s.history.push({ action: 'recalculated', by: actor._id, net: s.netSettlement, comment: before !== s.netSettlement ? `Net changed from ${pkr(before)} to ${pkr(s.netSettlement)}` : 'No change in net amount' });
  await s.save();
  await audit(actor, s, 'recalculate', { before });
  return s;
}

export async function addAdjustment(id, body, actor) {
  const s = await load(id);
  assertDraft(s);
  const amount = Math.round(Number(body.amount));
  const label = String(body.label || '').trim();
  const reason = String(body.reason || '').trim();
  if (!['earning', 'deduction'].includes(body.kind)) throw new ApiError(400, 'Choose whether this is an earning or a deduction.');
  if (!label || label.length > 80) throw new ApiError(400, 'Name the adjustment (up to 80 characters).');
  if (!(amount > 0) || amount > 10_000_000_000) throw new ApiError(400, 'Enter an amount greater than zero.');
  if (reason.length < 5) throw new ApiError(400, 'Explain why this adjustment is needed.');
  s.lines.push({ kind: body.kind, code: 'manual', label, amount, basis: reason, source: 'manual', reason, addedBy: actor._id });
  Object.assign(s, totalsOf(s.lines));
  s.history.push({ action: 'adjustment_added', by: actor._id, net: s.netSettlement, comment: `${body.kind === 'earning' ? '+' : '−'} ${pkr(amount)} ${label}: ${reason}` });
  await s.save();
  await audit(actor, s, 'adjust', { label, amount, kind: body.kind });
  return s;
}

export async function removeAdjustment(id, lineId, actor) {
  const s = await load(id);
  assertDraft(s);
  const line = s.lines.id(lineId);
  if (!line || line.source !== 'manual') throw new ApiError(404, 'Only manual adjustments can be removed.');
  line.deleteOne();
  Object.assign(s, totalsOf(s.lines));
  s.history.push({ action: 'adjustment_removed', by: actor._id, net: s.netSettlement, comment: `${line.label} (${pkr(line.amount)})` });
  await s.save();
  await audit(actor, s, 'adjust_remove', { label: line.label });
  return s;
}

const TRANSITIONS = {
  submit: { from: ['draft'], to: 'pending_approval', who: 'manage' },
  approve: { from: ['pending_approval'], to: 'approved', who: 'approve' },
  return: { from: ['pending_approval'], to: 'draft', who: 'approve', needsComment: true },
  reject: { from: ['pending_approval'], to: 'rejected', who: 'approve', needsComment: true },
  hold: { from: ['pending_approval', 'approved'], to: 'on_hold', who: 'approve', needsComment: true },
  resume: { from: ['on_hold'], to: 'draft', who: 'manage' },
  cancel: { from: ['draft', 'on_hold'], to: 'cancelled', who: 'manage', needsComment: true }
};

export async function transitionSettlement(id, action, body, actor) {
  const t = TRANSITIONS[action];
  if (!t) throw new ApiError(400, 'Unknown action');
  if (t.who === 'approve' ? !canApprove(actor) : !canManage(actor)) throw new ApiError(403, 'You do not have permission for this step.');
  const s = await load(id);
  if (!t.from.includes(s.status)) throw new ApiError(409, `A ${s.status.replace('_', ' ')} settlement cannot be moved this way.`);
  const comment = String(body.comment || '').trim();
  if (t.needsComment && comment.length < 3) throw new ApiError(400, 'Add a comment explaining this decision.');

  if (action === 'submit') {
    if (!s.lines.length) throw new ApiError(400, 'There is nothing to settle yet.');
    s.submittedBy = actor._id;
  }
  if (action === 'approve') {
    if (String(s.createdBy) === String(actor._id) && !isSuperAdmin(actor)) {
      throw new ApiError(403, 'Someone other than the person who prepared this settlement must approve it.');
    }
    const clearance = await readClearance(s.employeeId);
    const override = String(body.overrideReason || '').trim();
    if (!clearanceComplete(clearance) && override.length < 5) {
      const what = [clearance.status !== 'completed' ? 'exit clearance is not complete' : '', clearance.activeAssets.length ? `${clearance.activeAssets.length} asset(s) not returned` : ''].filter(Boolean).join(' and ');
      throw new ApiError(422, `Cannot approve: ${what}. Give an override reason to approve anyway.`);
    }
    s.clearance = { ...clearance, overriddenBy: clearanceComplete(clearance) ? null : actor._id, overrideReason: clearanceComplete(clearance) ? '' : override };
    s.approvedBy = actor._id;
    s.approvedAt = new Date();
  }

  const from = s.status;
  s.status = t.to;
  s.history.push({ action, from, to: t.to, by: actor._id, net: s.netSettlement, comment: action === 'approve' && s.clearance.overrideReason ? `Clearance override: ${s.clearance.overrideReason}${comment ? `. ${comment}` : ''}` : comment });
  await s.save();
  await audit(actor, s, action, { from });
  if (action === 'approve') await tellEmployee(s, 'Final settlement approved', `Your final settlement ${s.reference} of ${pkr(Math.max(0, s.netSettlement))} has been approved and will be paid soon.`);
  return s;
}

/** Atomic approved → paid, then the source records are settled so nothing is paid twice. */
export async function paySettlement(id, body, actor) {
  if (!canApprove(actor)) throw new ApiError(403, 'You do not have permission to record payment.');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Settlement not found');
  const method = body.method;
  if (!['bank_transfer', 'cash', 'cheque'].includes(method)) throw new ApiError(400, 'Choose how the settlement was paid.');
  const paidAt = body.paidAt ? new Date(body.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime()) || paidAt > new Date()) throw new ApiError(400, 'The payment date cannot be in the future.');
  const reference = String(body.reference || '').trim();
  if (method !== 'cash' && !reference) throw new ApiError(400, 'Enter the transaction or cheque reference.');

  const s = await FinalSettlement.findOneAndUpdate(
    { _id: id, status: 'approved' },
    {
      $set: { status: 'paid', payment: { method, paidAt, reference, remarks: String(body.remarks || '').trim(), paidBy: actor._id } }
    },
    { new: true }
  );
  if (!s) {
    const exists = await FinalSettlement.exists({ _id: id });
    throw new ApiError(exists ? 409 : 404, exists ? 'Only an approved settlement can be paid, and only once.' : 'Settlement not found');
  }

  const { Loan } = await import('../../models/loan.model.js');
  const { Expense } = await import('../../models/expense.model.js');
  const { LeaveEncashment } = await import('../../models/leaveEncashment.model.js');
  const { LeaveBalance } = await import('../../models/leaveBalance.model.js');
  const note = `Final settlement ${s.reference}`;

  // Each source update is guarded so a retry after a failure never applies it twice
  // (no transactions in this codebase): loans by the repayment reference, claims and
  // encashments by their status, leave days by a marker on this settlement.
  try {
    for (const line of s.lines.filter((l) => l.source === 'system')) {
      if (line.code === 'loan' && line.ref) {
        const loan = await Loan.findOne({ employeeId: s.employeeId, loanId: line.ref, 'repayments.reference': { $ne: s.reference } }).select('remainingBalance').lean();
        if (loan && loan.remainingBalance > 0) {
          const amount = Math.min(line.amount, loan.remainingBalance);
          await Loan.updateOne(
            { _id: loan._id, 'repayments.reference': { $ne: s.reference } },
            {
              $inc: { remainingBalance: -amount, totalRepaid: amount },
              $push: { repayments: { amount, paymentMethod: 'payroll', reference: s.reference, paidAt, recordedBy: actor._id } },
              $set: { 'schedule.$[p].status': 'prepaid', 'schedule.$[p].notes': note, ...(amount === loan.remainingBalance ? { status: 'closed' } : {}) }
            },
            { arrayFilters: [{ 'p.status': 'pending' }] }
          );
        }
      }
      if (line.code === 'expense_claim' && line.ref) {
        await Expense.updateOne(
          { employeeId: s.employeeId, claimNumber: line.ref, status: 'approved' },
          {
            $set: { status: 'reimbursed', reimbursement: { method: 'direct', paymentReference: s.reference, disbursedAt: paidAt, disbursedBy: actor._id, remarks: note } },
            $push: { approvalHistory: { stage: 'final_settlement', actorId: actor._id, decision: 'reimbursed', comments: note, timestamp: new Date() } }
          }
        );
      }
      if (line.code === 'approved_encashment' && line.ref) {
        await LeaveEncashment.updateOne({ _id: line.ref, paymentStatus: 'unpaid' }, { $set: { status: 'processed', paymentStatus: 'paid' } });
      }
      if (line.code === 'leave_encashment' && line.meta?.perType?.length) {
        const claimed = await FinalSettlement.updateOne({ _id: s._id, 'lines._id': line._id, 'lines.meta.booked': { $ne: true } }, { $set: { 'lines.$.meta.booked': true } });
        if (claimed.modifiedCount) {
          for (const p of line.meta.perType) {
            await LeaveBalance.updateOne(
              { employeeId: s.employeeId, year: line.meta.year, 'balances.leaveTypeId': p.leaveTypeId },
              { $inc: { 'balances.$.encashedDays': p.days }, $set: { adjustmentReason: note } }
            );
          }
        }
      }
    }
  } catch (err) {
    // Put it back so payment can be retried; the guards above stop double application
    await FinalSettlement.updateOne(
      { _id: s._id, status: 'paid' },
      { $set: { status: 'approved' }, $push: { history: { action: 'payment_failed', from: 'paid', to: 'approved', by: actor._id, net: s.netSettlement, comment: err.message.slice(0, 300) } } }
    );
    throw err;
  }

  const fresh = await FinalSettlement.findById(s._id);
  fresh.history.push({ action: 'paid', from: 'approved', to: 'paid', by: actor._id, net: s.netSettlement, comment: `${method.replace('_', ' ')}${reference ? `, ref ${reference}` : ''}` });
  await fresh.save();
  await audit(actor, fresh, 'pay', { method, reference });
  await tellEmployee(fresh, 'Final settlement paid', `Your final settlement ${fresh.reference} has been paid${reference ? ` (ref ${reference})` : ''}.`);
  return fresh;
}

/* -------------------------------------------------------------- statement */

export async function settlementStatementPdf(id, user) {
  const s = await getSettlement(id, user);
  const { SettingService } = await import('../settings/setting.service.js');
  const { companyBlock } = await import('./payslipView.js');
  const { numberToWords } = await import('./payslipPdf.service.js');
  const company = companyBlock((await SettingService.getSetting('company').catch(() => null)) || {});
  const { default: PDFDocument } = await import('pdfkit');
  const e = s.employeeId || {};

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Final settlement ${s.reference}`, Author: company.name } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const L = 40;
    const W = 515;
    const INK = '#0F172A';
    const MUTED = '#64748B';
    const LINE = '#E2E8F0';
    const BRAND = '#00A862';
    const money = (p) => (Math.abs(p) / 100).toLocaleString('en-PK', { maximumFractionDigits: 2 });

    if (s.status !== 'paid' && s.status !== 'approved') {
      doc.save().rotate(-30, { origin: [300, 420] }).fontSize(80).fillColor('#E2E8F0').font('Helvetica-Bold').text('NOT FINAL', 40, 380, { width: 520, align: 'center' }).restore();
    }
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(16).text(company.name, L, 40, { width: 330 });
    doc.font('Helvetica').fontSize(8).fillColor(MUTED);
    [company.address, [company.phone, company.email].filter(Boolean).join('  ·  '), company.ntn ? `NTN ${company.ntn}` : ''].filter(Boolean).forEach((t) => doc.text(t, L, doc.y + 1, { width: 330 }));
    doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(12).text('FULL & FINAL SETTLEMENT', L + 260, 40, { width: 255, align: 'right' });
    doc.fillColor(INK).fontSize(10).text(s.reference, L + 260, 58, { width: 255, align: 'right' });
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(`Status: ${s.status.replace('_', ' ')}`, L + 260, 72, { width: 255, align: 'right' });
    let y = Math.max(doc.y, 92) + 8;
    doc.moveTo(L, y).lineTo(L + W, y).lineWidth(1.5).strokeColor(BRAND).stroke();
    y += 12;

    const kv = (x, top, title, pairs) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text(title, x, top);
      let ry = top + 14;
      pairs.forEach(([k, v]) => {
        doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(k, x, ry, { width: 95 });
        doc.font('Helvetica-Bold').fillColor(INK).text(v || '—', x + 97, ry, { width: 150 });
        ry += 13;
      });
      return ry;
    };
    const exitLabel = { resignation: 'Resignation', termination: 'Termination', retirement: 'Retirement', contract_end: 'End of contract', other: 'Other' }[s.exitType];
    const a = kv(L, y, 'EMPLOYEE', [
      ['Name', e.name],
      ['Employee code', e.employeeCode],
      ['Designation', e.designationId?.title],
      ['Department', e.departmentId?.name],
      ['Employment type', e.employmentType],
      ['Date of joining', e.joiningDate ? fmtDate(e.joiningDate) : '']
    ]);
    const b = kv(L + 270, y, 'EXIT', [
      ['Exit type', exitLabel],
      ['Last working date', fmtDate(s.lastWorkingDate)],
      ['Length of service', `${s.calculation.serviceYears} years (${s.calculation.serviceDays} days)`],
      ['Notice', s.notice.requiredDays ? `${s.notice.servedDays} of ${s.notice.requiredDays} days served${s.notice.waived ? ', waived' : ''}` : 'Not applicable'],
      ['Monthly gross / basic', `${money(s.calculation.grossSalary)} / ${money(s.calculation.basicSalary)}`],
      ['Calculated on', fmtDate(s.calculation.calculatedAt)]
    ]);
    y = Math.max(a, b) + 10;

    const table = (title, items, total) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(title, L, y);
      doc.text('PKR', L, y, { width: W, align: 'right' });
      y += 13;
      doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
      y += 5;
      if (!items.length) {
        doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('None', L, y);
        y += 14;
      }
      items.forEach((l) => {
        doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(l.label + (l.source === 'manual' ? ' (adjustment)' : ''), L, y, { width: 330 });
        doc.text(money(l.amount), L + 330, y, { width: W - 330, align: 'right' });
        const h = doc.heightOfString(l.basis || '', { width: 330, fontSize: 7 });
        if (l.basis) doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(l.basis, L, y + 11, { width: 330 });
        y += 14 + (l.basis ? h + 2 : 0);
      });
      doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(`Total ${title.toLowerCase()}`, L, y + 5);
      doc.text(money(total), L + 330, y + 5, { width: W - 330, align: 'right' });
      y += 26;
    };
    table('Earnings', s.lines.filter((l) => l.kind === 'earning'), s.totalEarnings);
    table('Deductions', s.lines.filter((l) => l.kind === 'deduction'), s.totalDeductions);

    doc.rect(L, y, W, 46).fillColor(s.netSettlement >= 0 ? '#ECFDF5' : '#FFF1F2').fill();
    doc.rect(L, y, 4, 46).fillColor(s.netSettlement >= 0 ? BRAND : '#E11D48').fill();
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(s.netSettlement >= 0 ? 'NET PAYABLE TO EMPLOYEE' : 'NET RECOVERABLE FROM EMPLOYEE', L + 14, y + 8);
    doc.font('Helvetica-Bold').fontSize(16).fillColor(INK).text(`${company.currency} ${money(s.netSettlement)}`, L + 14, y + 20);
    doc.font('Helvetica-Oblique').fontSize(8).fillColor(MUTED).text(numberToWords(Math.floor(Math.abs(s.netSettlement) / 100)), L + 250, y + 22, { width: W - 264, align: 'right' });
    y += 60;

    if (s.payment?.paidAt) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('PAYMENT', L, y);
      doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(
        `Paid on ${fmtDate(s.payment.paidAt)} by ${(s.payment.method || '').replace('_', ' ')}${s.payment.reference ? `, reference ${s.payment.reference}` : ''}.`,
        L,
        y + 12
      );
      y += 32;
    }
    doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(
      'This statement settles all dues between the company and the employee as listed above. Income tax on terminal benefits is shown only where it has been deducted. Computer-generated; no signature required.',
      L,
      Math.min(y + 6, 740),
      { width: W }
    );
    doc.fontSize(7.5).fillColor(INK);
    const signY = 770;
    ['Prepared by', 'Approved by', 'Employee acknowledgement'].forEach((t, i) => {
      const x = L + i * 180;
      doc.moveTo(x, signY).lineTo(x + 150, signY).lineWidth(0.5).strokeColor('#94A3B8').stroke();
      doc.fillColor(MUTED).text(t, x, signY + 4, { width: 150 });
    });
    doc.end();
  });
  return { buffer, filename: `Final_Settlement_${s.reference}.pdf` };
}
