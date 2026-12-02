/**
 * @file loan.service.js
 * @description Domain Business Logic for Loans & Salary Advances (Module M10 / Slices 10.1 to 10.6).
 *
 * SPECIFICATION:
 * - Module: M10 Loans & Advances (BUILD-GUIDE Section 15 · Rows 10.1 to 10.6)
 * - Financial Invariant: Stored and computed in integer paisa (1 PKR = 100 paisa).
 * - Multi-tier State Machine: pending_recommendation -> pending_hr -> pending_admin -> active -> closed.
 *   The applicant can withdraw (cancelled) while it is still pending.
 * - Requests from HR or Department Managers, and a Super Admin's own request, are decided by a Super Admin directly.
 */

import { Loan } from '../../models/loan.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import {
  isApplicantManagerOrHR,
  isUserSuperAdmin,
  isUserHR,
  isUserDeptManager,
  notifySuperAdmins,
  notifyHRManagers
} from '../../utils/hrApprovalGuard.js';
import { buildAbilityForUser, getEffectiveScopeForAction } from '../../middlewares/checkPermission.js';
import { notify } from '../../services/notify.service.js';
import { validateLoanPolicy, compileAmortizationSchedule, firstOpenPayrollMonth } from './loanPolicy.js';
import { currentYearMonth, shiftMonth, awaitingPayrollDisbursement } from './loanRecovery.js';

export const PENDING_STATUSES = ['pending_recommendation', 'pending_hr', 'pending_admin'];
const STATUS_LABEL = {
  pending_recommendation: 'awaiting manager recommendation',
  pending_hr: 'awaiting HR review',
  pending_admin: 'awaiting final approval',
  active: 'approved',
  rejected: 'declined',
  closed: 'fully repaid',
  cancelled: 'withdrawn'
};

const clean = (s) => (s || '').replace(/<[^>]*>?/gm, '').trim();
const idOf = (ref) => (ref?._id ?? ref)?.toString() || '';
const pkr = (paisa) => `PKR ${((paisa || 0) / 100).toLocaleString('en-PK')}`;
const typeLabel = (type) => (type === 'advance' ? 'salary advance' : 'loan');

/* --------------------------------------------------------------- loan ids */

/** Next "LN-2026-0007" style id: one past the highest issued this year, so it survives gaps. */
async function generateLoanId(type) {
  const prefix = `${type === 'advance' ? 'ADV' : 'LN'}-${new Date().getFullYear()}-`;
  const last = await Loan.findOne({ loanId: { $regex: `^${prefix}\\d{4,}$` } })
    .sort({ loanId: -1 })
    .select('loanId')
    .lean();
  const next = (last ? parseInt(last.loanId.slice(prefix.length), 10) : 0) + 1;
  return `${prefix}${String(next).padStart(4, '0')}`;
}

/* ------------------------------------------------------------------ names */

const PEOPLE_PATHS = [(l) => l.recommendation?.recommendedBy, (l) => l.hrReview?.reviewedBy, (l) => l.adminApproval?.approvedBy];

/** Users carry no name; show the reviewer's employee name, else their email. Works on plain objects. */
async function attachPeopleNames(loans) {
  const refs = [];
  for (const l of loans) {
    PEOPLE_PATHS.forEach((get) => {
      const r = get(l);
      if (r && typeof r === 'object') refs.push(r);
    });
    (l.repayments || []).forEach((r) => r.recordedBy && typeof r.recordedBy === 'object' && refs.push(r.recordedBy));
  }
  if (!refs.length) return loans;
  const emps = await Employee.find({ userId: { $in: [...new Set(refs.map(idOf))] } }).select('name userId').lean();
  const byUser = new Map(emps.map((e) => [idOf(e.userId), e.name]));
  refs.forEach((r) => {
    r.name = byUser.get(idOf(r)) || r.name || r.email || 'Unknown';
  });
  return loans;
}

/* -------------------------------------------------------- decision rights */

const actorEmpId = (actor) => idOf(actor?.employeeId);

/** Facts about the reviewer that do not change per loan. */
async function reviewerContext(actor) {
  const ability = buildAbilityForUser(actor);
  const empId = actorEmpId(actor);
  let deptId = idOf(actor?.employeeId?.departmentId);
  if (!deptId && empId) deptId = idOf((await Employee.findById(empId).select('departmentId').lean())?.departmentId);
  return {
    isSA: isUserSuperAdmin(actor),
    // HR stage: the HR role, or anyone granted final-review rights
    isHR: isUserHR(actor) || ability.can('loan.approve', 'all'),
    canRecommend: ability.can('loan.recommend', 'all'),
    recommendScope: getEffectiveScopeForAction(actor, 'loan.recommend'),
    empId,
    deptId
  };
}

const deny = (status, message) => ({ decisions: [], error: { status, message } });

/**
 * Which decisions this reviewer may take on this loan right now, or why not.
 * `isMgmtApplicant`: the applicant is HR or a Department Manager (Super Admin decides those).
 */
function decisionRights(loan, ctx, isMgmtApplicant) {
  if (!PENDING_STATUSES.includes(loan.status)) return deny(400, `Loan cannot be decided in current status '${loan.status}'`);

  const ownerId = idOf(loan.employeeId);
  const isOwn = Boolean(ctx.empId) && ctx.empId === ownerId;

  if (ctx.isSA && (isOwn || isMgmtApplicant)) return { decisions: ['approve', 'reject'], direct: true };
  if (isOwn) return deny(403, 'Separation of duties: You cannot approve or recommend your own loan application');
  if (isMgmtApplicant) {
    return deny(403, 'Forbidden: Any loan application applied by Department Managers or HR personnel can only be approved or decided by the Super Admin.');
  }

  if (loan.status === 'pending_recommendation') {
    if (!ctx.isSA && !ctx.isHR) {
      const isDirect = Boolean(ctx.empId) && idOf(loan.employeeId?.managerId) === ctx.empId;
      // Same department only counts for reviewers granted department-wide (or wider) rights
      const deptWide = ['department', 'all'].includes(ctx.recommendScope);
      const isDept = deptWide && Boolean(ctx.deptId) && idOf(loan.employeeId?.departmentId) === ctx.deptId;
      if (!ctx.canRecommend || (!isDirect && !isDept)) {
        return deny(403, 'You can only recommend loans for employees within your department or team');
      }
    }
    return { decisions: ['recommend', 'decline'] };
  }
  if (loan.status === 'pending_hr') {
    if (!ctx.isHR && !ctx.isSA) return deny(403, 'Only HR Manager or Super Admin can review loans at this stage');
    return { decisions: ['forward', 'reject'] };
  }
  if (!ctx.isSA) return deny(403, 'Only Super Admin holds final disbursement authorization');
  return { decisions: ['approve', 'reject'] };
}

/** Management applicant check from an already-populated employee (list views). */
const populatedIsMgmt = (emp) => {
  const u = emp?.userId;
  return Boolean(u && typeof u === 'object' && Array.isArray(u.roles) && (isUserHR(u) || isUserDeptManager(u)));
};

/* ----------------------------------------------------------------- create */

/**
 * Create a new loan or salary advance request (Slice 10.1 & 10.2)
 */
export async function createLoan(employeeId, loanData, actor, { ip, userAgent } = {}) {
  const { type, amount, repaymentTenureMonths, reason, effectiveStartMonth } = loanData;

  // 1. Borrowing caps, eligibility and a start month payroll can still recover from
  await validateLoanPolicy(employeeId, { type, amount, repaymentTenureMonths, effectiveStartMonth });

  const monthlyInstallment = Math.round(amount / repaymentTenureMonths);
  const schedule = compileAmortizationSchedule(amount, repaymentTenureMonths, effectiveStartMonth);
  const sanitizedReason = clean(reason);

  // HR / Department Managers go straight to the Super Admin; others to their manager, else HR
  const applicant = await Employee.findById(employeeId).populate('managerId');
  const applicantName = applicant?.name || 'Employee';
  const isMgmtApplicant = await isApplicantManagerOrHR(employeeId, actor?._id);
  const initialStatus = isMgmtApplicant ? 'pending_admin' : applicant?.managerId ? 'pending_recommendation' : 'pending_hr';

  let loan;
  for (let attempt = 0; !loan; attempt++) {
    try {
      loan = await Loan.create({
        loanId: await generateLoanId(type),
        employeeId,
        type,
        amount,
        repaymentTenureMonths,
        monthlyInstallment,
        remainingBalance: amount,
        totalRepaid: 0,
        reason: sanitizedReason,
        status: initialStatus,
        effectiveStartMonth,
        schedule,
        repayments: []
      });
    } catch (err) {
      // Two requests took the same id at once: take the next one
      if (err.code === 11000 && err.keyPattern?.loanId && attempt < 4) continue;
      if (err.code === 11000) {
        throw new ApiError(409, `You already have an active or pending ${type}. Multiple concurrent requests are not permitted.`);
      }
      throw err;
    }
  }

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'LOAN_APPLY',
    entity: 'Loan',
    entityId: loan._id,
    ip,
    userAgent,
    details: { loanId: loan.loanId, type, amount, repaymentTenureMonths, effectiveStartMonth }
  });

  const summary = `${applicantName} asked for a ${typeLabel(type)} of ${pkr(amount)} over ${repaymentTenureMonths} month${repaymentTenureMonths === 1 ? '' : 's'} (${loan.loanId}).`;
  if (isMgmtApplicant) {
    await notifySuperAdmins({ type: 'loan', title: `${applicantName} requested a ${typeLabel(type)}`, body: `${summary} It needs your decision.`, link: '/loans/approvals' });
  } else if (applicant?.managerId?.userId) {
    await notify(applicant.managerId.userId, { type: 'loan', title: `${applicantName} requested a ${typeLabel(type)}`, body: `${summary} It needs your recommendation.`, link: '/loans/approvals' }).catch(() => {});
  } else {
    await notifyHRManagers({ type: 'loan', title: `${applicantName} requested a ${typeLabel(type)}`, body: `${summary} It needs HR review.`, link: '/loans/approvals' });
  }

  return loan;
}

/* ------------------------------------------------------------------- read */

const EMPLOYEE_LIST_POPULATE = {
  path: 'employeeId',
  select: 'name employeeCode email departmentId designationId managerId userId avatar status',
  populate: [
    { path: 'userId', select: 'email roles', populate: { path: 'roles', select: 'name' } },
    { path: 'departmentId', select: 'name code' },
    { path: 'designationId', select: 'title code' }
  ]
};

/**
 * Query paginated loans with multi-tier CASL scope filters.
 * Staff lists also say, per loan, whether it is waiting on the caller and what they may decide.
 */
export async function getLoans(
  { page = 1, limit = 20, status, type, employeeId, search, departmentId },
  userScope = 'all',
  actor = null
) {
  const filter = {};

  // CASL Scope Enforcement
  if (userScope === 'own') {
    if (!actor?.employeeId) {
      throw new ApiError(403, 'Your account is not linked to an employee profile');
    }
    filter.employeeId = actorEmpId(actor);
  } else if (userScope === 'team') {
    if (!actor?.employeeId) {
      filter.employeeId = { $in: [] };
    } else {
      const subordinates = await Employee.find({ managerId: actorEmpId(actor) }).select('_id');
      filter.employeeId = { $in: subordinates.map((s) => s._id) };
    }
  } else if (userScope === 'department') {
    let deptId = idOf(actor?.employeeId?.departmentId) || null;
    if (!deptId && actor?.employeeId) {
      const emp = await Employee.findById(actorEmpId(actor)).select('departmentId');
      deptId = emp?.departmentId;
    }
    if (!deptId) {
      filter.employeeId = { $in: [] };
    } else {
      const deptEmployees = await Employee.find({ departmentId: deptId }).select('_id');
      filter.employeeId = { $in: deptEmployees.map((e) => e._id) };
    }
  }

  // Explicit filters (company-wide viewers only)
  if (userScope === 'all') {
    if (employeeId) filter.employeeId = employeeId;
    if (departmentId) {
      const inDept = await Employee.find({ departmentId }).select('_id');
      filter.employeeId = { $in: inDept.map((e) => e._id) };
    }
  }
  if (status) filter.status = status;
  if (type) filter.type = type;

  if (search && typeof search === 'string' && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');
    const matchingEmployees = await Employee.find({ $or: [{ name: searchRegex }, { employeeCode: searchRegex }] }).select('_id');
    filter.$or = [{ loanId: searchRegex }, { reason: searchRegex }, { employeeId: { $in: matchingEmployees.map((e) => e._id) } }];
  }

  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (parsedPage - 1) * parsedLimit;

  const [items, total] = await Promise.all([
    Loan.find(filter)
      .populate(EMPLOYEE_LIST_POPULATE)
      .populate('recommendation.recommendedBy', 'email')
      .populate('hrReview.reviewedBy', 'email')
      .populate('adminApproval.approvedBy', 'email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean(),
    Loan.countDocuments(filter)
  ]);

  await attachPeopleNames(items);

  if (userScope !== 'own' && actor) {
    const ctx = await reviewerContext(actor);
    for (const l of items) {
      l.requiresSuperAdmin = populatedIsMgmt(l.employeeId);
      const rights = PENDING_STATUSES.includes(l.status) ? decisionRights(l, ctx, l.requiresSuperAdmin) : { decisions: [] };
      l.allowedDecisions = rights.decisions;
      l.awaitingYou = rights.decisions.length > 0;
    }
  }

  return { items, total, page: parsedPage, limit: parsedLimit, totalPages: Math.ceil(total / parsedLimit) || 1 };
}

async function assertCanView(loanEmployee, userScope, actor, what) {
  if (userScope === 'own') {
    if (idOf(loanEmployee) !== actorEmpId(actor)) {
      throw new ApiError(403, `You do not have permission to view this ${what}`);
    }
  } else if (userScope === 'team' || userScope === 'department') {
    const me = actorEmpId(actor);
    if (!me) throw new ApiError(403, 'Your account is not linked to an employee profile');
    const [actorEmp, applicant] = await Promise.all([
      Employee.findById(me).select('departmentId').lean(),
      Employee.findById(idOf(loanEmployee)).select('departmentId managerId').lean()
    ]);
    const isSelf = idOf(loanEmployee) === me;
    const isDirect = idOf(applicant?.managerId) === me;
    const isDept = Boolean(idOf(applicant?.departmentId)) && idOf(applicant?.departmentId) === idOf(actorEmp?.departmentId);
    if (!isSelf && !isDirect && !isDept) {
      throw new ApiError(403, `You do not have permission to view ${what}s outside your team or department`);
    }
  }
}

/**
 * Get single loan details with populated approval trail, plus what the caller may do with it.
 */
export async function getLoanById(id, userScope = 'all', actor = null) {
  const loan = await Loan.findById(id)
    .populate({
      path: 'employeeId',
      // Borrower profile for the detail view; CNIC, account number and IBAN are deliberately excluded.
      select: 'name employeeCode email phone departmentId designationId managerId userId avatar employmentType status joiningDate bankDetails.bankName',
      populate: [
        { path: 'userId', select: 'email roles', populate: { path: 'roles', select: 'name' } },
        { path: 'managerId', select: 'name employeeCode' },
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code' }
      ]
    })
    .populate('recommendation.recommendedBy', 'email')
    .populate('hrReview.reviewedBy', 'email')
    .populate('adminApproval.approvedBy', 'email')
    .populate('repayments.recordedBy', 'email')
    .lean();

  if (!loan) {
    throw new ApiError(404, 'Loan record not found');
  }

  await assertCanView(loan.employeeId, userScope, actor, 'loan record');
  await attachPeopleNames([loan]);

  // What the caller can do here, so the UI never offers an action the server would refuse
  const ctx = actor ? await reviewerContext(actor) : null;
  const isOwn = actorEmpId(actor) === idOf(loan.employeeId);
  const rights = ctx && PENDING_STATUSES.includes(loan.status) ? decisionRights(loan, ctx, populatedIsMgmt(loan.employeeId)) : { decisions: [] };
  const ability = actor ? buildAbilityForUser(actor) : null;
  loan.requiresSuperAdmin = populatedIsMgmt(loan.employeeId);
  loan.permissions = {
    decisions: rights.decisions,
    canCancel: isOwn && PENDING_STATUSES.includes(loan.status),
    canPrepay: Boolean(ability?.can('loan.prepay', 'all')) && loan.status === 'active' && loan.remainingBalance > 0 && !awaitingPayrollDisbursement(loan)
  };
  return loan;
}

/**
 * Get amortization schedule for a loan (Slice 10.4)
 */
export async function getLoanSchedule(id, userScope = 'all', actor = null) {
  const loan = await Loan.findById(id).select('employeeId loanId amount remainingBalance schedule status effectiveStartMonth');
  if (!loan) {
    throw new ApiError(404, 'Loan record not found');
  }
  await assertCanView(loan.employeeId, userScope, actor, 'loan schedule');
  return loan.schedule;
}

/* ---------------------------------------------------------------- decide */

/**
 * Final approval: start deductions no earlier than the first unreleased payroll, and record how
 * the money goes out. Returns the month the schedule was moved from, if it was.
 */
async function finalizeApproval(loan, actor, { comments, disbursementMethod, disbursementReference }) {
  const method = disbursementMethod || 'bank_transfer';
  const viaPayroll = method === 'payroll_addition';
  const floor = await firstOpenPayrollMonth();
  // Credited through payroll in `floor`, so recovery starts the month after
  const earliest = viaPayroll ? shiftMonth(floor, 1) : floor;
  let movedFrom = null;
  if (loan.effectiveStartMonth < earliest) {
    movedFrom = loan.effectiveStartMonth;
    loan.effectiveStartMonth = earliest;
    loan.schedule = compileAmortizationSchedule(loan.amount, loan.repaymentTenureMonths, earliest);
  }
  loan.status = 'active';
  loan.adminApproval = { approvedBy: actor._id, approvedAt: new Date(), decision: 'approved', disbursementMethod: method, comments };
  loan.disbursement = viaPayroll
    ? { status: 'pending', disbursedAt: null, reference: '', payslipId: null }
    : { status: 'disbursed', disbursedAt: new Date(), reference: clean(disbursementReference), payslipId: null };
  return movedFrom;
}

/**
 * Sequential Multi-Tier Approval Decision Engine (Slice 10.3)
 */
export async function decideLoan(id, decisionData, actor, { ip, userAgent } = {}) {
  const { decision } = decisionData;
  const loan = await Loan.findById(id).populate('employeeId');

  if (!loan) {
    throw new ApiError(404, 'Loan record not found');
  }

  const ctx = await reviewerContext(actor);
  const isMgmtApplicant = PENDING_STATUSES.includes(loan.status) ? await isApplicantManagerOrHR(loan.employeeId) : false;
  const rights = decisionRights(loan, ctx, isMgmtApplicant);
  if (rights.error) throw new ApiError(rights.error.status, rights.error.message);

  // Accepted aliases from older clients
  const normalized = { pending_recommendation: { reject: 'decline' }, pending_hr: { recommend: 'forward' } }[loan.status]?.[decision] || decision;
  if (!rights.decisions.includes(normalized)) {
    const stage = rights.direct ? 'final stage' : { pending_recommendation: 'recommendation stage', pending_hr: 'HR stage', pending_admin: 'final stage' }[loan.status];
    throw new ApiError(400, `Invalid decision for ${stage}. Allowed: ${rights.decisions.map((d) => `'${d}'`).join(' or ')}`);
  }

  const comments = clean(decisionData.comments);
  const previousStatus = loan.status;
  const now = new Date();
  let movedFrom = null;

  if (normalized === 'approve') {
    movedFrom = await finalizeApproval(loan, actor, { ...decisionData, comments });
  } else if (normalized === 'recommend') {
    loan.status = 'pending_hr';
    loan.recommendation = { recommendedBy: actor._id, recommendedAt: now, decision: 'recommended', comments };
  } else if (normalized === 'forward') {
    loan.status = 'pending_admin';
    loan.hrReview = { reviewedBy: actor._id, reviewedAt: now, decision: 'forwarded', comments };
  } else if (previousStatus === 'pending_recommendation' && !rights.direct) {
    loan.status = 'rejected';
    loan.recommendation = { recommendedBy: actor._id, recommendedAt: now, decision: 'declined', comments };
  } else if (previousStatus === 'pending_hr' && !rights.direct) {
    loan.status = 'rejected';
    loan.hrReview = { reviewedBy: actor._id, reviewedAt: now, decision: 'rejected', comments };
  } else {
    loan.status = 'rejected';
    loan.adminApproval = { approvedBy: actor._id, approvedAt: now, decision: 'rejected', disbursementMethod: null, comments };
  }

  await loan.save();

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'LOAN_DECISION',
    entity: 'Loan',
    entityId: loan._id,
    ip,
    userAgent,
    details: { loanId: loan.loanId, previousStatus, newStatus: loan.status, decision: normalized, comments, ...(movedFrom ? { scheduleMovedFrom: movedFrom, scheduleStarts: loan.effectiveStartMonth } : {}) }
  });

  // Next reviewer
  const who = loan.employeeId?.name || 'An employee';
  if (loan.status === 'pending_hr') {
    await notifyHRManagers({ type: 'loan', title: `${loan.loanId} recommended`, body: `${who}'s ${typeLabel(loan.type)} of ${pkr(loan.amount)} was recommended by their manager and needs HR review.`, link: '/loans/approvals' });
  } else if (loan.status === 'pending_admin') {
    await notifySuperAdmins({ type: 'loan', title: `${loan.loanId} needs final approval`, body: `HR reviewed ${who}'s ${typeLabel(loan.type)} of ${pkr(loan.amount)} and forwarded it for your decision.`, link: '/loans/approvals' });
  }

  // Applicant
  const applicantUser = await User.findOne({ employeeId: loan.employeeId._id }).select('_id');
  if (applicantUser) {
    const approved = loan.status === 'active';
    const body = approved
      ? `Your ${typeLabel(loan.type)} ${loan.loanId} of ${pkr(loan.amount)} was approved. ${
          awaitingPayrollDisbursement(loan) ? 'It will be credited with your next salary.' : 'The amount is being paid out.'
        } Deductions of ${pkr(loan.monthlyInstallment)} start ${loan.effectiveStartMonth}.`
      : `Your ${typeLabel(loan.type)} ${loan.loanId} is now ${STATUS_LABEL[loan.status]}.${comments ? ` Note: ${comments}` : ''}`;
    await notify(applicantUser._id, { type: 'loan', title: `${loan.loanId} ${STATUS_LABEL[loan.status]}`, body, link: '/loans' }).catch(() => {});
  }

  return loan;
}

/* ---------------------------------------------------------------- cancel */

/** The applicant withdraws a request that has not been decided yet. */
export async function cancelLoan(id, { reason } = {}, actor, { ip, userAgent } = {}) {
  const loan = await Loan.findById(id);
  if (!loan) throw new ApiError(404, 'Loan record not found');
  if (idOf(loan.employeeId) !== actorEmpId(actor)) throw new ApiError(403, 'Only the applicant can withdraw this request');

  // Atomic: a reviewer deciding at the same moment wins, and the withdrawal is refused
  const updated = await Loan.findOneAndUpdate(
    { _id: loan._id, status: { $in: PENDING_STATUSES } },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: clean(reason) } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, `This request can no longer be withdrawn; it is ${STATUS_LABEL[loan.status] || loan.status}.`);

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'LOAN_CANCEL',
    entity: 'Loan',
    entityId: loan._id,
    ip,
    userAgent,
    details: { loanId: loan.loanId, previousStatus: loan.status, reason: clean(reason) }
  });
  return updated;
}

/* ---------------------------------------------------------------- prepay */

/**
 * Early Lump-Sum Prepayment & Settlement (Slice 10.6)
 */
export async function prepayLoan(id, prepaymentData, actor, { ip, userAgent } = {}) {
  const { amount, paymentMethod, reference } = prepaymentData;
  const loan = await Loan.findById(id);

  if (!loan) {
    throw new ApiError(404, 'Loan record not found');
  }

  if (loan.status !== 'active') {
    throw new ApiError(400, `Cannot record prepayment on a loan with status '${loan.status}'`);
  }
  if (awaitingPayrollDisbursement(loan)) {
    throw new ApiError(409, 'This loan has not been paid out yet; it is credited with the next payroll.');
  }

  const sanitizedReference = clean(reference);

  if (amount > loan.remainingBalance) {
    throw new ApiError(422, `Prepayment amount exceeds total outstanding balance of ${pkr(loan.remainingBalance)}`);
  }

  // An approved payroll that is not paid yet will still recover its installment
  const { inFlightPayroll } = await import('../payroll/finalSettlement.service.js');
  const inFlight = (await inFlightPayroll(loan.employeeId)).loanDeducted.get(loan.loanId) || 0;
  if (inFlight && amount > loan.remainingBalance - inFlight) {
    throw new ApiError(
      422,
      `${pkr(inFlight)} of this balance is already in an approved payroll that has not been paid. Record at most ${pkr(loan.remainingBalance - inFlight)} now.`
    );
  }

  loan.remainingBalance -= amount;
  loan.totalRepaid += amount;
  loan.repayments.push({ amount, paymentMethod, reference: sanitizedReference, paidAt: new Date(), recordedBy: actor._id });

  if (loan.remainingBalance === 0) {
    loan.status = 'closed';
    for (const inst of loan.schedule) {
      if (inst.status === 'pending') {
        inst.status = 'prepaid';
        inst.paidAt = new Date();
        inst.notes = `Prepaid early via ${paymentMethod} (Ref: ${sanitizedReference})`;
      }
    }
  } else {
    // Partial payment: retire installments from the end, so the next deductions stay as planned
    let amountToOffset = amount;
    for (let i = loan.schedule.length - 1; i >= 0 && amountToOffset > 0; i--) {
      const inst = loan.schedule[i];
      if (inst.status !== 'pending') continue;
      if (amountToOffset >= inst.amount) {
        amountToOffset -= inst.amount;
        inst.status = 'prepaid';
        inst.paidAt = new Date();
        inst.notes = `Prepaid early (Ref: ${sanitizedReference})`;
      } else {
        inst.amount -= amountToOffset;
        inst.notes = `Reduced by ${pkr(amountToOffset)} via prepayment`;
        amountToOffset = 0;
      }
    }
  }

  await loan.save();

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'LOAN_PREPAYMENT',
    entity: 'Loan',
    entityId: loan._id,
    ip,
    userAgent,
    details: { loanId: loan.loanId, amount, paymentMethod, reference: sanitizedReference, newRemainingBalance: loan.remainingBalance, isClosed: loan.status === 'closed' }
  });

  const applicantUser = await User.findOne({ employeeId: loan.employeeId }).select('_id');
  if (applicantUser) {
    await notify(applicantUser._id, {
      type: 'loan',
      title: loan.status === 'closed' ? `${loan.loanId} fully repaid` : `Repayment recorded on ${loan.loanId}`,
      body: `${pkr(amount)} received by ${paymentMethod === 'cash' ? 'cash' : 'bank transfer'}. ${loan.status === 'closed' ? 'Nothing more is owed.' : `${pkr(loan.remainingBalance)} remains.`}`,
      link: '/loans'
    }).catch(() => {});
  }

  return loan;
}

/* ---------------------------------------------------------------- ledger */

/**
 * Organization-wide Ledger Summary & KPI Analytics (Slice 10.6)
 */
export async function getLedgerSummary() {
  const [aggregates] = await Loan.aggregate([
    {
      $group: {
        _id: null,
        totalDisbursed: { $sum: { $cond: [{ $in: ['$status', ['active', 'closed']] }, '$amount', 0] } },
        totalOutstanding: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, '$remainingBalance', 0] } },
        totalRecovered: { $sum: '$totalRepaid' },
        activeCount: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        pendingCount: { $sum: { $cond: [{ $in: ['$status', PENDING_STATUSES] }, 1, 0] } },
        closedCount: { $sum: { $cond: [{ $eq: ['$status', 'closed'] }, 1, 0] } }
      }
    }
  ]);

  const data = aggregates || { totalDisbursed: 0, totalOutstanding: 0, totalRecovered: 0, activeCount: 0, pendingCount: 0, closedCount: 0 };

  return {
    ...data,
    totalDisbursedPaisa: data.totalDisbursed,
    totalOutstandingPaisa: data.totalOutstanding,
    totalRepaidPaisa: data.totalRecovered,
    activeAccountsCount: data.activeCount,
    totalLoansCount: (data.activeCount || 0) + (data.closedCount || 0) + (data.pendingCount || 0)
  };
}

/**
 * Ledger analytics: lending and recovery by month, exposure by department and type,
 * what payroll will recover next, and what is overdue.
 */
export async function getLedgerAnalytics({ months = 12 } = {}) {
  const span = Math.min(24, Math.max(3, parseInt(months, 10) || 12));
  const nowYm = currentYearMonth();
  const firstYm = shiftMonth(nowYm, -(span - 1));
  const openMonth = await firstOpenPayrollMonth();

  const loans = await Loan.find({ status: { $in: ['active', 'closed', 'rejected', 'cancelled', ...PENDING_STATUSES] } })
    .select('loanId type status amount remainingBalance totalRepaid monthlyInstallment repaymentTenureMonths employeeId adminApproval.approvedAt adminApproval.disbursementMethod disbursement schedule repayments createdAt')
    .populate({ path: 'employeeId', select: 'name employeeCode departmentId avatar', populate: { path: 'departmentId', select: 'name' } })
    .lean();

  const ymOf = (d) => (d ? `${new Date(d).getFullYear()}-${String(new Date(d).getMonth() + 1).padStart(2, '0')}` : null);
  const trend = new Map(Array.from({ length: span }, (_, i) => [shiftMonth(firstYm, i), { month: shiftMonth(firstYm, i), disbursed: 0, payroll: 0, direct: 0 }]));
  const byDept = new Map();
  const byType = { loan: { count: 0, outstanding: 0, disbursed: 0 }, advance: { count: 0, outstanding: 0, disbursed: 0 } };
  const upcoming = new Map(Array.from({ length: 6 }, (_, i) => [shiftMonth(openMonth, i), { month: shiftMonth(openMonth, i), amount: 0, accounts: 0 }]));
  const statusCounts = {};
  const overdue = [];
  let awaitingPayout = { count: 0, amount: 0 };
  let tenureSum = 0;
  let lentCount = 0;

  for (const l of loans) {
    statusCounts[l.status] = (statusCounts[l.status] || 0) + 1;
    const lent = ['active', 'closed'].includes(l.status);
    if (lent) {
      lentCount += 1;
      tenureSum += l.repaymentTenureMonths || 0;
      byType[l.type].disbursed += l.amount;
      byType[l.type].count += 1;
      const paidOutYm = ymOf(l.disbursement?.disbursedAt || (l.disbursement?.status === 'pending' ? null : l.adminApproval?.approvedAt));
      if (trend.has(paidOutYm)) trend.get(paidOutYm).disbursed += l.amount;
    }
    for (const r of l.repayments || []) {
      const t = trend.get(ymOf(r.paidAt));
      if (t) t[r.paymentMethod === 'payroll' ? 'payroll' : 'direct'] += r.amount;
    }
    if (l.status !== 'active') continue;

    if (awaitingPayrollDisbursement(l)) {
      awaitingPayout = { count: awaitingPayout.count + 1, amount: awaitingPayout.amount + l.amount };
      continue;
    }
    byType[l.type].outstanding += l.remainingBalance;
    const dept = l.employeeId?.departmentId?.name || 'No department';
    const d = byDept.get(dept) || { department: dept, outstanding: 0, accounts: 0 };
    d.outstanding += l.remainingBalance;
    d.accounts += 1;
    byDept.set(dept, d);

    const pending = (l.schedule || []).filter((s) => s.status === 'pending');
    const late = pending.filter((s) => s.dueMonth < openMonth);
    if (late.length) {
      overdue.push({
        _id: l._id,
        loanId: l.loanId,
        type: l.type,
        employee: { name: l.employeeId?.name, employeeCode: l.employeeId?.employeeCode, avatar: l.employeeId?.avatar },
        amount: late.reduce((s, i) => s + i.amount, 0),
        installments: late.length,
        since: late[0].dueMonth
      });
    }
    const seen = new Set();
    for (const s of pending) {
      // Overdue installments are recovered with the next open payroll
      const m = upcoming.get(s.dueMonth < openMonth ? openMonth : s.dueMonth);
      if (!m) continue;
      m.amount += s.amount;
      if (!seen.has(m.month)) {
        m.accounts += 1;
        seen.add(m.month);
      }
    }
  }

  const active = loans.filter((l) => l.status === 'active' && !awaitingPayrollDisbursement(l));
  const topExposures = active
    .sort((a, b) => b.remainingBalance - a.remainingBalance)
    .slice(0, 5)
    .map((l) => ({
      _id: l._id,
      loanId: l.loanId,
      type: l.type,
      employee: { name: l.employeeId?.name, employeeCode: l.employeeId?.employeeCode, avatar: l.employeeId?.avatar, department: l.employeeId?.departmentId?.name },
      amount: l.amount,
      remainingBalance: l.remainingBalance,
      repaidPct: l.amount ? Math.round((l.totalRepaid / l.amount) * 100) : 0
    }));

  const decided = (statusCounts.active || 0) + (statusCounts.closed || 0) + (statusCounts.rejected || 0);
  return {
    period: { from: firstYm, to: nowYm, months: span },
    openPayrollMonth: openMonth,
    trend: [...trend.values()],
    byDepartment: [...byDept.values()].sort((a, b) => b.outstanding - a.outstanding),
    byType,
    upcoming: [...upcoming.values()],
    overdue: overdue.sort((a, b) => b.amount - a.amount),
    topExposures,
    statusCounts,
    awaitingPayout,
    averageTenureMonths: lentCount ? Math.round((tenureSum / lentCount) * 10) / 10 : 0,
    averageLoanPaisa: lentCount ? Math.round((byType.loan.disbursed + byType.advance.disbursed) / lentCount) : 0,
    approvalRatePct: decided ? Math.round((((statusCounts.active || 0) + (statusCounts.closed || 0)) / decided) * 100) : null
  };
}
