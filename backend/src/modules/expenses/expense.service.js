/**
 * @file expense.service.js
 * @description Core Domain Service for Expense Categories, Claims, Multi-Tier Approvals & Reimbursements.
 * 
 * SPECIFICATION:
 * - Module: M11 Expense Claims (BUILD-GUIDE Section 16 · Rows 11.1 to 11.5)
 * - Financial Invariant: All calculations performed in integer paisa (1 PKR = 100 paisa).
 * - Receipt Invariant: Claims without valid receipt proof are rejected.
 */

import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { ExpenseCategory } from '../../models/expenseCategory.model.js';
import { Expense } from '../../models/expense.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { Department } from '../../models/department.model.js';
import { Designation } from '../../models/designation.model.js';
import { SalaryStructure } from '../../models/salaryStructure.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { isCloudinaryConfigured, uploadBufferToCloudinary } from '../../config/cloudinary.js';
import { assertSuperAdminIfApplicantIsHR, isApplicantManagerOrHR, notifySuperAdmins, notifyHRManagers } from '../../utils/hrApprovalGuard.js';
import { populatePerson, toPerson, getPeopleByUserIds } from '../dashboard/dashboard.people.js';
import { buildAbilityForUser } from '../../middlewares/checkPermission.js';

// Default managerial approval threshold: PKR 15,000 (1,500,000 paisa)
export const DEFAULT_MANAGER_APPROVAL_LIMIT_PAISA = 1500000;

// ============================================================================
// 1. Expense Categories Management (BUILD-GUIDE Row 11.1)
// ============================================================================

export async function createCategory(data, actor) {
  // code is unique across the whole collection, archived categories included
  const existing = await ExpenseCategory.findOne({ code: data.code.toUpperCase() });

  if (existing) {
    throw new ApiError(
      409,
      existing.isDeleted
        ? `Code '${existing.code}' belongs to the archived category '${existing.name}'. Restore it from the Archive tab, or permanently delete it first.`
        : `An expense category with code '${data.code.toUpperCase()}' already exists.`
    );
  }

  const category = await ExpenseCategory.create({
    name: data.name,
    code: data.code.toUpperCase(),
    description: data.description || '',
    maxLimitPaisa: data.maxLimitPaisa || 0,
    monthlyLimitPaisa: data.monthlyLimitPaisa || 0,
    requiresReceipt: data.requiresReceipt !== undefined ? data.requiresReceipt : true,
    isActive: data.isActive !== undefined ? data.isActive : true
  });

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'EXPENSE_CATEGORY_CREATE',
    entity: 'ExpenseCategory',
    entityId: category._id,
    meta: { code: category.code, maxLimitPaisa: category.maxLimitPaisa }
  }).catch(() => {});

  return category;
}

export async function getAllCategories(filter = {}) {
  const query = { isDeleted: false };
  if (filter.activeOnly) {
    query.isActive = true;
  }
  return ExpenseCategory.find(query).sort({ name: 1 }).lean();
}

export async function getCategoryById(id) {
  const category = await ExpenseCategory.findOne({ _id: id, isDeleted: false }).lean();
  if (!category) {
    throw new ApiError(404, 'Expense category not found');
  }
  return category;
}

export async function updateCategory(id, data, actor) {
  const category = await ExpenseCategory.findOne({ _id: id, isDeleted: false });
  if (!category) {
    throw new ApiError(404, 'Expense category not found');
  }

  if (data.code && data.code.toUpperCase() !== category.code) {
    const existing = await ExpenseCategory.findOne({
      code: data.code.toUpperCase(),
      _id: { $ne: id }
    });
    if (existing) {
      throw new ApiError(409, `Another category with code '${data.code.toUpperCase()}' already exists.`);
    }
    category.code = data.code.toUpperCase();
  }

  if (data.name !== undefined) category.name = data.name;
  if (data.description !== undefined) category.description = data.description;
  if (data.maxLimitPaisa !== undefined) category.maxLimitPaisa = data.maxLimitPaisa;
  if (data.monthlyLimitPaisa !== undefined) category.monthlyLimitPaisa = data.monthlyLimitPaisa;
  if (category.monthlyLimitPaisa > 0 && category.maxLimitPaisa > category.monthlyLimitPaisa) {
    throw new ApiError(422, 'The per-claim limit cannot be higher than the monthly limit.');
  }
  if (data.requiresReceipt !== undefined) category.requiresReceipt = data.requiresReceipt;
  if (data.isActive !== undefined) category.isActive = data.isActive;

  await category.save();

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'EXPENSE_CATEGORY_UPDATE',
    entity: 'ExpenseCategory',
    entityId: category._id,
    meta: { code: category.code }
  }).catch(() => {});

  return category;
}

/** Archived categories with how many claims still reference each (shown in the Archive tab). */
export async function getArchivedCategories() {
  const categories = await ExpenseCategory.find({ isDeleted: true })
    .sort({ archivedAt: -1, updatedAt: -1 })
    .lean();
  const counts = await Expense.aggregate([
    { $match: { categoryId: { $in: categories.map((c) => c._id) } } },
    { $group: { _id: '$categoryId', count: { $sum: 1 } } }
  ]);
  const claimCount = new Map(counts.map((c) => [String(c._id), c.count]));
  const people = await getPeopleByUserIds(categories.map((c) => c.archivedBy));

  return categories.map((c) => ({
    ...c,
    claimCount: claimCount.get(String(c._id)) || 0,
    archivedByName: c.archivedBy ? people.get(String(c.archivedBy))?.employeeName || null : null
  }));
}

/** "Delete" archives the category: it is disabled and leaves every claim form until restored. */
export async function deleteCategory(id, actor) {
  const category = await ExpenseCategory.findOne({ _id: id, isDeleted: false });
  if (!category) {
    throw new ApiError(404, 'Expense category not found');
  }

  category.isDeleted = true;
  category.isActive = false;
  category.archivedAt = new Date();
  category.archivedBy = actor?._id || null;
  await category.save();

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'EXPENSE_CATEGORY_ARCHIVE',
    entity: 'ExpenseCategory',
    entityId: category._id,
    meta: { code: category.code, name: category.name }
  }).catch(() => {});

  return { message: `'${category.name}' moved to the archive` };
}

export async function restoreCategory(id, actor) {
  const category = await ExpenseCategory.findOne({ _id: id, isDeleted: true });
  if (!category) {
    throw new ApiError(404, 'Archived expense category not found');
  }

  category.isDeleted = false;
  category.isActive = true;
  category.archivedAt = null;
  category.archivedBy = null;
  await category.save();

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'EXPENSE_CATEGORY_RESTORE',
    entity: 'ExpenseCategory',
    entityId: category._id,
    meta: { code: category.code, name: category.name }
  }).catch(() => {});

  return category;
}

/**
 * Permanently removes an archived category. Refused while any claim references it, because claim
 * history, payouts and expense reports would lose their category.
 */
export async function permanentDeleteCategory(id, actor) {
  const category = await ExpenseCategory.findOne({ _id: id, isDeleted: true });
  if (!category) {
    throw new ApiError(404, 'Archived expense category not found. Only archived categories can be permanently deleted.');
  }

  const linkedClaims = await Expense.countDocuments({ categoryId: category._id });
  if (linkedClaims > 0) {
    throw new ApiError(
      409,
      `Cannot permanently delete '${category.name}': ${linkedClaims} expense claim${linkedClaims === 1 ? '' : 's'} reference it. Keep it archived so their history stays intact.`
    );
  }

  await ExpenseCategory.deleteOne({ _id: category._id });

  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'EXPENSE_CATEGORY_PERMANENT_DELETE',
    entity: 'ExpenseCategory',
    entityId: category._id,
    meta: { code: category.code, name: category.name }
  }).catch(() => {});

  return { message: `'${category.name}' permanently deleted` };
}

// ============================================================================
// 2. Receipt Storage Handler (Dual-tier Cloudinary + Local Disk Fallback)
// ============================================================================

export async function uploadReceipt(file) {
  if (!file || !file.buffer || file.size === 0) {
    throw new ApiError(400, 'Receipt file is mandatory and cannot be empty.');
  }

  // Allowed mime types: image/* and application/pdf
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (!allowedMimeTypes.includes(file.mimetype)) {
    throw new ApiError(400, 'Invalid receipt format. Only JPEG, PNG, WEBP, or PDF files are supported.');
  }

  // Max 5MB size limit
  const maxBytes = 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new ApiError(400, 'Receipt file size exceeds maximum allowed limit of 5MB.');
  }

  // 1. Try Cloudinary
  if (isCloudinaryConfigured()) {
    try {
      const uploadRes = await uploadBufferToCloudinary(file.buffer, {
        folder: 'hrm_expenses',
        resource_type: file.mimetype === 'application/pdf' ? 'raw' : 'image'
      });
      return {
        receiptUrl: uploadRes.secure_url || uploadRes.url,
        receiptPublicId: uploadRes.public_id,
        receiptMimeType: file.mimetype
      };
    } catch (err) {
      console.warn('[ExpenseService] Cloudinary upload failed, falling back to disk:', err?.message);
    }
  }

  // 2. Local Disk Fallback
  const uploadsDir = path.resolve(process.cwd(), 'uploads', 'expenses');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const ext = path.extname(file.originalname) || (file.mimetype === 'application/pdf' ? '.pdf' : '.jpg');
  const filename = `receipt-${Date.now()}-${Math.random().toString(36).substring(2, 8)}${ext}`;
  const diskPath = path.join(uploadsDir, filename);

  fs.writeFileSync(diskPath, file.buffer);

  return {
    receiptUrl: `/uploads/expenses/${filename}`,
    receiptPublicId: filename,
    receiptMimeType: file.mimetype
  };
}

// ============================================================================
// 3. Expense Claims Submission & Queries (BUILD-GUIDE Row 11.2)
// ============================================================================

/** Next "EXP-202612-0007": one past the highest number issued this month, so gaps never cause a clash. */
export async function generateClaimNumber() {
  const prefix = `EXP-${new Date().toISOString().slice(0, 7).replace('-', '')}-`;
  const last = await Expense.findOne({ claimNumber: { $regex: `^${prefix}\\d{4,}$` } })
    .sort({ claimNumber: -1 })
    .select('claimNumber')
    .lean();
  const next = (last ? parseInt(last.claimNumber.slice(prefix.length), 10) : 0) + 1;
  return `${prefix}${String(next).padStart(4, '0')}`;
}

const pkrText = (paisa) => `PKR ${((paisa || 0) / 100).toLocaleString('en-PK')}`;
// Claims older than this still go through, but reviewers see a flag
export const LATE_SUBMISSION_DAYS = 90;
const OPEN_OR_PAID = ['pending_manager', 'pending_admin', 'approved', 'reimbursed'];

export async function createExpense(employeeId, data, file, actor) {
  // 1. Validate Employee Existence
  const employee = await Employee.findById(employeeId).populate('managerId');
  if (!employee) {
    throw new ApiError(404, 'Employee record not found.');
  }

  // 2. Validate Category & Policy Limit Caps
  const category = await ExpenseCategory.findOne({
    _id: data.categoryId,
    isDeleted: false,
    isActive: true
  });
  if (!category) {
    throw new ApiError(404, 'Active expense category not found.');
  }

  const amountPaisa = Number(data.amount);
  if (!Number.isInteger(amountPaisa) || amountPaisa <= 0) {
    throw new ApiError(400, 'Expense amount must be a positive integer in paisa.');
  }

  if (category.maxLimitPaisa > 0 && amountPaisa > category.maxLimitPaisa) {
    throw new ApiError(
      422,
      `Requested amount (PKR ${(amountPaisa / 100).toLocaleString('en-PK')}) exceeds category '${category.name}' maximum limit of PKR ${(category.maxLimitPaisa / 100).toLocaleString('en-PK')}.`
    );
  }

  // 3. Receipt Mandatory Check
  if (category.requiresReceipt && !file) {
    throw new ApiError(400, `Category '${category.name}' strictly mandates a verifiable receipt.`);
  }

  // 3b. When it was spent: not in the future; very old claims are flagged for the reviewer
  const expenseDate = new Date(`${data.expenseDate}T00:00:00.000Z`);
  const todayUtc = new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));
  if (expenseDate > todayUtc) {
    throw new ApiError(422, 'The expense date cannot be in the future.');
  }
  const policyFlags = [];
  if ((todayUtc - expenseDate) / 86400000 > LATE_SUBMISSION_DAYS) policyFlags.push('late_submission');

  // 3c. Monthly cap per employee in this category (rejected and withdrawn claims do not count)
  if (category.monthlyLimitPaisa > 0) {
    const monthStart = new Date(Date.UTC(expenseDate.getUTCFullYear(), expenseDate.getUTCMonth(), 1));
    const monthEnd = new Date(Date.UTC(expenseDate.getUTCFullYear(), expenseDate.getUTCMonth() + 1, 1));
    const [used] = await Expense.aggregate([
      { $match: { employeeId: employee._id, categoryId: category._id, status: { $in: OPEN_OR_PAID }, expenseDate: { $gte: monthStart, $lt: monthEnd } } },
      { $group: { _id: null, total: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
    ]);
    const left = category.monthlyLimitPaisa - (used?.total || 0);
    if (amountPaisa > left) {
      throw new ApiError(
        422,
        `This would exceed your monthly ${category.name} limit of ${pkrText(category.monthlyLimitPaisa)}; ${pkrText(Math.max(0, left))} is left for that month.`
      );
    }
  }

  // 3d. Same amount, category and day as another live claim: let it through but flag it
  const twin = await Expense.findOne({ employeeId: employee._id, categoryId: category._id, amount: amountPaisa, expenseDate, status: { $in: OPEN_OR_PAID } })
    .select('_id')
    .lean();
  if (twin) policyFlags.push('possible_duplicate');

  const receiptInfo = file ? await uploadReceipt(file) : { receiptUrl: '', receiptPublicId: '', receiptMimeType: '' };

  // 4. Claims from HR or Department Managers go straight to the Super Admin
  const isMgmtApplicant = await isApplicantManagerOrHR(employee._id, actor?._id);
  let expense;
  for (let attempt = 0; !expense; attempt++) {
    try {
      expense = await Expense.create({
        claimNumber: await generateClaimNumber(),
        employeeId: employee._id,
        categoryId: category._id,
        amount: amountPaisa,
        approvedAmount: amountPaisa,
        expenseDate,
        description: data.description.trim(),
        receiptUrl: receiptInfo.receiptUrl,
        receiptPublicId: receiptInfo.receiptPublicId,
        receiptMimeType: receiptInfo.receiptMimeType,
        status: isMgmtApplicant ? 'pending_admin' : 'pending_manager',
        policyFlags,
        duplicateOf: twin?._id || null,
        approvalHistory: [
          {
            stage: 'submission',
            actorId: actor?._id,
            decision: 'submitted',
            comments: file ? 'Expense claim submitted with receipt.' : 'Expense claim submitted without a receipt (not required for this category).',
            timestamp: new Date()
          }
        ]
      });
    } catch (err) {
      // Two claims took the same number at once: take the next one
      if (err.code === 11000 && attempt < 4) continue;
      throw err;
    }
  }
  const claimNumber = expense.claimNumber;

  // 5. Audit Log
  await recordAuditLog({
    userId: actor?._id,
    actor,
    action: 'EXPENSE_APPLY',
    entity: 'Expense',
    entityId: expense._id,
    meta: { claimNumber, amount: amountPaisa, category: category.name }
  }).catch(() => {});

  // 6. Notify relevant approvers based on PBAC rules
  const applicantName = employee.name || 'Employee';
  const summary = `${applicantName} claimed ${pkrText(amountPaisa)} for ${category.name} (${claimNumber})${policyFlags.includes('possible_duplicate') ? '. It looks like a duplicate of an earlier claim' : ''}.`;

  if (isMgmtApplicant) {
    await notifySuperAdmins({ type: 'expense', title: `${applicantName} submitted an expense claim`, body: `${summary} It needs your decision.`, link: '/expenses/approvals' }).catch(() => {});
  } else if (employee.managerId?.userId) {
    await notify(employee.managerId.userId, { type: 'expense', title: `${applicantName} submitted an expense claim`, body: `${summary} It needs your review.`, link: '/expenses/approvals' }).catch(() => {});
  } else {
    await notifyHRManagers({ type: 'expense', title: `${applicantName} submitted an expense claim`, body: `${summary} It needs HR review.`, link: '/expenses/approvals' }).catch(() => {});
  }

  return expense;
}

export async function getMyExpenses(employeeId, query = {}) {
  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 20;
  const skip = (page - 1) * limit;

  const filter = { employeeId };
  if (query.status) {
    filter.status = query.status;
  }
  if (query.categoryId) {
    filter.categoryId = query.categoryId;
  }

  const empObjId = new mongoose.Types.ObjectId(String(employeeId));
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [expenses, total, byStatus, thisMonth] = await Promise.all([
    Expense.find(filter)
      .populate('categoryId', 'name code maxLimitPaisa monthlyLimitPaisa requiresReceipt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter),
    // Totals over every claim, not just this page
    Expense.aggregate([
      { $match: { employeeId: empObjId } },
      { $group: { _id: '$status', count: { $sum: 1 }, claimed: { $sum: '$amount' }, approved: { $sum: { $ifNull: ['$approvedAmount', '$amount'] } } } }
    ]),
    Expense.aggregate([
      { $match: { employeeId: empObjId, expenseDate: { $gte: monthStart }, status: { $in: OPEN_OR_PAID } } },
      { $group: { _id: '$categoryId', claimed: { $sum: '$amount' } } }
    ])
  ]);

  const summary = Object.fromEntries(byStatus.map((s) => [s._id, { count: s.count, claimed: s.claimed, approved: s.approved }]));
  return {
    expenses,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      summary,
      // What has been claimed this month per category, for the monthly limits
      thisMonthByCategory: Object.fromEntries(thisMonth.map((t) => [String(t._id), t.claimed]))
    }
  };
}

const hasRole = (user, name) =>
  user?.role === name || Boolean(user?.roles?.some((r) => (r?.name || r) === name));

/**
 * Employees whose claims the user may see and decide (besides their own):
 * - Super Admin / HR → null (company-wide)
 * - Department Manager → everyone in the department they belong to or head, excluding themselves
 * - anyone else → [] (own claims only)
 * Claims from any other department are never reachable by a Department Manager.
 */
export async function getReviewableEmployeeIds(user) {
  if (hasRole(user, 'Super Admin') || hasRole(user, 'HR Manager')) return null;
  // Only Department Managers review others' claims; everyone else sees their own claims only
  if (!hasRole(user, 'Department Manager')) return [];

  const managerEmpId = user?.employeeId?._id || user?.employeeId;
  if (!managerEmpId) return [];

  const [managerEmp, headedDepts] = await Promise.all([
    Employee.findById(managerEmpId).select('departmentId').lean(),
    Department.find({ headId: managerEmpId, isDeleted: { $ne: true } }).select('_id').lean()
  ]);
  const deptIds = [managerEmp?.departmentId, ...headedDepts.map((d) => d._id)].filter(Boolean);
  if (deptIds.length === 0) return [];

  const members = await Employee.find({ departmentId: { $in: deptIds }, _id: { $ne: managerEmpId } })
    .select('_id')
    .lean();
  return members.map((m) => m._id);
}

const inScope = (scopeIds, employeeId) =>
  scopeIds === null || scopeIds.some((id) => id.toString() === String(employeeId?._id ?? employeeId));

export async function getExpenseById(id, user) {
  const expense = await Expense.findById(id)
    .populate(populatePerson())
    .populate('categoryId', 'name code maxLimitPaisa requiresReceipt description')
    .lean();

  if (!expense) {
    throw new ApiError(404, 'Expense claim not found');
  }

  // IDOR & Authorization Boundary Check
  const userEmployeeId = user?.employeeId?._id?.toString() || user?.employeeId?.toString();
  const expenseEmployeeId = expense.employeeId?._id?.toString() || expense.employeeId?.toString();

  // Applicant always sees their own claim; Super Admin / HR see everything; a Department
  // Manager sees claims from their own department only.
  const isOwn = Boolean(userEmployeeId) && userEmployeeId === expenseEmployeeId;
  const scopeIds = await getReviewableEmployeeIds(user);
  if (!isOwn && !inScope(scopeIds, expenseEmployeeId)) {
    throw new ApiError(403, 'Access denied: You do not have authorization to view this expense claim.');
  }

  // What the viewer can do here, so the UI only offers actions the server accepts
  const rights = reviewRights({ ...expense, applicant: toPerson(expense.employeeId) }, user, scopeIds);
  const canPay = Boolean(user) && buildAbilityForUser(user).can('expense.reimburse', 'Expense');
  const duplicate = expense.duplicateOf
    ? await Expense.findById(expense.duplicateOf).select('claimNumber status amount expenseDate').lean()
    : null;

  // Resolve who acted at each approval stage and who disbursed (User has no name field of its own).
  const actorIds = [
    ...(expense.approvalHistory || []).map((h) => h.actorId),
    expense.reimbursement?.disbursedBy
  ].filter(Boolean);
  const people = await getPeopleByUserIds(actorIds);
  const describe = (userId) => {
    const p = userId ? people.get(String(userId)) : null;
    return p ? { name: p.employeeName, role: p.role, designation: p.designation } : null;
  };

  return {
    ...expense,
    duplicate,
    permissions: {
      decisions: rights.decisions,
      escalates: rights.escalates,
      canCancel: isOwn && PENDING_EXPENSE.includes(expense.status),
      canReimburse: canPay && expense.status === 'approved'
    },
    applicant: toPerson(expense.employeeId),
    approvalHistory: (expense.approvalHistory || []).map((h) => ({ ...h, actor: describe(h.actorId) })),
    reimbursement: expense.reimbursement
      ? { ...expense.reimbursement, disbursedByPerson: describe(expense.reimbursement.disbursedBy) }
      : expense.reimbursement
  };
}

// ============================================================================
// 4. Approval Hierarchy Engine (BUILD-GUIDE Row 11.3)
// ============================================================================

/** The approval ceiling granted with expense.approve on any of the user's roles (else the default). */
export function managerApprovalLimit(user) {
  const grants = [...(user?.permissions || []), ...(user?.roles || []).flatMap((r) => (typeof r === 'object' ? r.permissions || [] : []))];
  const limits = grants.filter((p) => p?.action === 'expense.approve' && Number(p.limit) > 0).map((p) => Number(p.limit));
  return limits.length ? Math.max(...limits) : DEFAULT_MANAGER_APPROVAL_LIMIT_PAISA;
}

const PENDING_EXPENSE = ['pending_manager', 'pending_admin'];

/**
 * What this reviewer may decide on this claim right now (same rules decideExpense enforces).
 * `escalates`: a manager's approval only forwards it, because it is above their limit.
 */
function reviewRights(claim, user, scopeIds) {
  const none = { decisions: [], escalates: false };
  if (!PENDING_EXPENSE.includes(claim.status)) return none;
  const isSA = hasRole(user, 'Super Admin');
  const isHR = hasRole(user, 'HR Manager');
  const own = String(user?.employeeId?._id || user?.employeeId || '') === String(claim.employeeId?._id || claim.employeeId);
  if (own && !isSA) return none;
  if (['HR Manager', 'Department Manager'].includes(claim.applicant?.role) && !isSA) return none;
  if (claim.status === 'pending_admin') return isSA || isHR ? { decisions: ['approve', 'reject'], escalates: false } : none;
  if (isSA || isHR) return { decisions: ['approve', 'reject'], escalates: false };
  if (!inScope(scopeIds, claim.employeeId)) return none;
  return { decisions: ['approve', 'reject'], escalates: claim.amount > managerApprovalLimit(user) };
}

export async function getPendingApprovals(user, query = {}) {
  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 20;
  const skip = (page - 1) * limit;

  const scopeIds = await getReviewableEmployeeIds(user);
  const filter = {};

  if (scopeIds === null) {
    // Super Admin / HR: any queue, defaulting to everything still awaiting a decision
    filter.status = query.status || { $in: ['pending_manager', 'pending_admin'] };
    if (query.search) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const emps = await Employee.find({ $or: [{ name: rx }, { employeeCode: rx }] }).select('_id').lean();
      filter.$or = [{ claimNumber: rx }, { employeeId: { $in: emps.map((e) => e._id) } }];
    }
  } else {
    // Department Manager: only claims from their own department that await their decision.
    // The requested status is ignored so no other queue (escalations, approved, other depts) is reachable.
    filter.employeeId = { $in: scopeIds };
    filter.status = 'pending_manager';
  }

  const [expenses, total] = await Promise.all([
    Expense.find(filter)
      .populate(populatePerson())
      .populate('categoryId', 'name code maxLimitPaisa requiresReceipt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter)
  ]);

  return {
    expenses: expenses.map((e) => {
      const claim = { ...e, applicant: toPerson(e.employeeId) };
      const rights = reviewRights(claim, user, scopeIds);
      return { ...claim, allowedDecisions: rights.decisions, escalates: rights.escalates, awaitingYou: rights.decisions.length > 0 };
    }),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
}

export async function decideExpense(id, decisionData, actor) {
  const expense = await Expense.findById(id).populate('categoryId');
  if (!expense) {
    throw new ApiError(404, 'Expense claim not found');
  }

  // 1. Terminal State Check: Cannot mutate settled claims
  if (['approved', 'rejected', 'reimbursed', 'cancelled'].includes(expense.status)) {
    throw new ApiError(400, `Cannot decide expense claim with status '${expense.status}'. Claim is already settled.`);
  }

  const isSuperAdmin = actor.role === 'Super Admin' || actor.roles?.some((r) => r.name === 'Super Admin');
  const isHR = actor.role === 'HR Manager' || actor.roles?.some((r) => r.name === 'HR Manager');

  // 2. Separation of duties: Applicant cannot approve their own claim
  //    (except the Super Admin — there is no one above them to approve)
  const actorEmployeeId = actor.employeeId?._id?.toString() || actor.employeeId?.toString();
  if (!isSuperAdmin && actorEmployeeId && actorEmployeeId === expense.employeeId.toString()) {
    throw new ApiError(403, 'Separation of duties violation: You cannot decide or approve your own expense claim.');
  }

  // 2b. Executive Policy: HR applicant expenses can ONLY be decided by Super Admin
  await assertSuperAdminIfApplicantIsHR(expense.employeeId, actor, 'expense claim');

  // 3. Executive Escalation Protection: Only Super Admin (or HR) can decide on claims in 'pending_admin'
  if (expense.status === 'pending_admin' && !isSuperAdmin && !isHR) {
    throw new ApiError(403, 'This claim has escalated to executive approval. Only Super Admin can approve or reject it.');
  }

  // 3b. Department boundary: a Department Manager may only decide claims from their own department
  if (!isSuperAdmin && !isHR && !inScope(await getReviewableEmployeeIds(actor), expense.employeeId)) {
    throw new ApiError(403, 'You can only review expense claims from your own department.');
  }

  const { decision, comments, approvedAmount } = decisionData;
  const finalApprovedAmount = approvedAmount ? Number(approvedAmount) : expense.approvedAmount || expense.amount;

  if (approvedAmount && (!Number.isInteger(finalApprovedAmount) || finalApprovedAmount <= 0)) {
    throw new ApiError(400, 'Approved amount must be a positive integer in paisa.');
  }
  // A reviewer can reduce a claim, never pay more than was spent
  if (finalApprovedAmount > expense.amount) {
    throw new ApiError(422, `The approved amount cannot be more than the ${pkrText(expense.amount)} claimed.`);
  }
  if (decision === 'recommend' && expense.status === 'pending_admin') {
    throw new ApiError(400, 'This claim is already with the final approver; approve or reject it.');
  }

  // The ceiling granted with expense.approve on the reviewer's roles (else the default)
  const approvalLimitPaisa = managerApprovalLimit(actor);
  const reduced = finalApprovedAmount < expense.amount ? ` Approved ${pkrText(finalApprovedAmount)} of ${pkrText(expense.amount)} claimed.` : '';

  if (decision === 'reject') {
    const stage = expense.status === 'pending_admin' ? 'admin_rejection' : 'manager_rejection'; // read before status changes
    expense.status = 'rejected';
    expense.approvalHistory.push({
      stage,
      actorId: actor._id,
      decision: 'rejected',
      comments: comments.trim(),
      timestamp: new Date()
    });
  } else if (decision === 'recommend') {
    // Recommend escalates to pending_admin
    expense.status = 'pending_admin';
    expense.approvedAmount = finalApprovedAmount;
    expense.approvalHistory.push({
      stage: 'manager_recommendation',
      actorId: actor._id,
      decision: 'recommended',
      comments: comments.trim(),
      timestamp: new Date()
    });
  } else if (decision === 'approve') {
    // If claim amount exceeds manager limit and actor is not Super Admin, must escalate to pending_admin
    if (!isSuperAdmin && !isHR && expense.amount > approvalLimitPaisa) {
      expense.status = 'pending_admin';
      expense.approvedAmount = finalApprovedAmount;
      expense.approvalHistory.push({
        stage: 'manager_escalation',
        actorId: actor._id,
        decision: 'escalated',
        comments: `Claim amount (PKR ${(expense.amount / 100).toLocaleString('en-PK')}) exceeds manager threshold (PKR ${(approvalLimitPaisa / 100).toLocaleString('en-PK')}). Escalated to Super Admin. Remarks: ${comments.trim()}`,
        timestamp: new Date()
      });

      await notifySuperAdmins({
        type: 'expense',
        title: 'Expense Claim Escalated to Super Admin',
        body: `Claim ${expense.claimNumber} (PKR ${(expense.amount / 100).toLocaleString('en-PK')}) exceeded manager threshold and has been escalated for Super Admin approval.`,
        link: '/expenses/approvals'
      }).catch(() => {});
    } else {
      // Direct approval
      expense.status = 'approved';
      expense.approvedAmount = finalApprovedAmount;
      expense.approvalHistory.push({
        stage: isSuperAdmin || expense.status === 'pending_admin' ? 'admin_approval' : 'manager_approval',
        actorId: actor._id,
        decision: 'approved',
        comments: `${comments.trim()}${reduced}`,
        timestamp: new Date()
      });
    }
  }

  await expense.save();

  // Audit Log
  await recordAuditLog({
    userId: actor._id,
    actor,
    action: 'EXPENSE_DECIDE',
    entity: 'Expense',
    entityId: expense._id,
    meta: { decision, status: expense.status, approvedAmount: expense.approvedAmount }
  }).catch(() => {});

  // Notify applicant
  const applicantEmployee = await Employee.findById(expense.employeeId);
  if (applicantEmployee?.userId) {
    const says = {
      approved: `was approved for ${pkrText(expense.approvedAmount)}. It will be paid out by finance.`,
      rejected: 'was rejected.',
      pending_admin: 'was forwarded for final approval.'
    }[expense.status];
    await notify(applicantEmployee.userId, {
      type: 'expense',
      title: `${expense.claimNumber} ${{ approved: 'approved', rejected: 'rejected', pending_admin: 'forwarded' }[expense.status] || 'updated'}`,
      body: `Your ${expense.categoryId?.name || 'expense'} claim ${says || `is now ${expense.status}.`}${comments.trim() ? ` Note: ${comments.trim()}` : ''}`,
      link: '/expenses'
    }).catch(() => {});
  }

  return expense;
}

/** The applicant withdraws a claim nobody has decided yet. */
export async function cancelExpense(id, { reason } = {}, actor) {
  const expense = await Expense.findById(id).select('employeeId status claimNumber');
  if (!expense) throw new ApiError(404, 'Expense claim not found');
  if (String(expense.employeeId) !== String(actor?.employeeId?._id || actor?.employeeId)) {
    throw new ApiError(403, 'Only the person who submitted this claim can withdraw it.');
  }
  const note = (reason || '').replace(/<[^>]*>?/gm, '').trim();
  // Atomic: if a reviewer decides at the same moment, their decision wins
  const updated = await Expense.findOneAndUpdate(
    { _id: id, status: { $in: PENDING_EXPENSE } },
    {
      $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: note },
      $push: { approvalHistory: { stage: 'withdrawal', actorId: actor._id, decision: 'withdrawn', comments: note || 'Withdrawn by the applicant', timestamp: new Date() } }
    },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'This claim has already been decided and can no longer be withdrawn.');

  await recordAuditLog({ userId: actor._id, actor, action: 'EXPENSE_CANCEL', entity: 'Expense', entityId: updated._id, meta: { claimNumber: updated.claimNumber } }).catch(() => {});
  return updated;
}

/**
 * Streams a claim's receipt to someone allowed to see the claim. Receipts are no longer reachable
 * through the public /uploads path.
 */
const isPdfMime = (m) => m === 'application/pdf';

export async function getReceipt(id, user) {
  const expense = await getExpenseById(id, user); // enforces who may see it
  if (!expense.receiptUrl) throw new ApiError(404, 'This claim has no receipt.');
  // Cloudinary receipts are fetched by the server and passed on: a redirect would make the browser
  // fetch cross-origin with credentials, which Cloudinary's wildcard CORS header does not allow
  if (/^https?:\/\//i.test(expense.receiptUrl)) {
    let res;
    try {
      res = await fetch(expense.receiptUrl);
    } catch {
      throw new ApiError(502, 'The receipt could not be fetched from storage. Try again.');
    }
    if (!res.ok) throw new ApiError(502, 'The receipt could not be fetched from storage.');
    const ext = path.extname(new URL(expense.receiptUrl).pathname) || (isPdfMime(expense.receiptMimeType) ? '.pdf' : '');
    return {
      buffer: Buffer.from(await res.arrayBuffer()),
      mimeType: expense.receiptMimeType || res.headers.get('content-type') || 'application/octet-stream',
      fileName: `${expense.claimNumber}${ext}`
    };
  }
  const uploadsDir = path.resolve(process.cwd(), 'uploads', 'expenses');
  const filePath = path.resolve(uploadsDir, path.basename(expense.receiptUrl));
  if (!filePath.startsWith(uploadsDir) || !fs.existsSync(filePath)) throw new ApiError(404, 'The receipt file is missing.');
  return { filePath, mimeType: expense.receiptMimeType || 'application/octet-stream', fileName: `${expense.claimNumber}${path.extname(filePath)}` };
}

// ============================================================================
// 5. Reimbursement Execution (BUILD-GUIDE Row 11.4)
// ============================================================================

export async function reimburseExpense(id, data, actor) {
  const isPayroll = data.method === 'payroll';

  const existing = await Expense.findById(id);
  if (!existing) {
    throw new ApiError(404, 'Expense claim not found');
  }

  // Terminal State Guard: Only approved claims can be reimbursed
  if (existing.status !== 'approved') {
    throw new ApiError(
      400,
      `Cannot reimburse expense claim with status '${existing.status}'. Only 'approved' claims can be reimbursed.`
    );
  }

  if (isPayroll && existing.reimbursement?.method === 'payroll') {
    throw new ApiError(409, 'This claim is already queued for the next payroll.');
  }

  // A payroll that is generated but not yet paid already carries this claim: paying it directly
  // as well would pay it twice
  const { PayrollRun } = await import('../../models/payrollRun.model.js');
  const { Payslip } = await import('../../models/payslip.model.js');
  const openRuns = await PayrollRun.find({ status: { $ne: 'paid' }, isDeleted: { $ne: true } }).select('_id month year status').lean();
  const inRun = openRuns.length
    ? await Payslip.findOne({
        payrollRunId: { $in: openRuns.map((r) => r._id) },
        employeeId: existing.employeeId,
        isDeleted: { $ne: true },
        'earnings.name': `Expense Reimbursement (${existing.claimNumber})`
      })
        .select('payrollRunId')
        .lean()
    : null;
  if (inRun && !isPayroll) {
    const run = openRuns.find((r) => String(r._id) === String(inRun.payrollRunId));
    const when = new Date(run.year, run.month - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    throw new ApiError(409, `This claim is already in the ${when} payroll (${run.status}), which will pay it. Regenerate that payroll first if it must be paid directly.`);
  }

  // Payroll Guard: If queueing for payroll, ensure employee has an active Salary Structure & is active
  if (isPayroll) {
    const salaryStructure = await SalaryStructure.findOne({
      employeeId: existing.employeeId,
      status: 'active',
      isDeleted: false
    });
    if (!salaryStructure) {
      throw new ApiError(
        400,
        'Cannot queue claim for payroll: Applicant does not have an active Salary Structure. Please disburse via direct payout or configure their salary structure first.'
      );
    }
    const applicantEmp = await Employee.findById(existing.employeeId);
    if (applicantEmp && ['Terminated', 'Resigned'].includes(applicantEmp.status)) {
      throw new ApiError(
        400,
        `Cannot queue claim for payroll: Applicant is marked as '${applicantEmp.status}'. Please disburse via direct payout.`
      );
    }
  }

  const isSwitchingFromPayroll = existing.reimbursement?.method === 'payroll' && !isPayroll;

  const updateDoc = isPayroll
    ? {
        $set: {
          'reimbursement.method': 'payroll',
          'reimbursement.remarks': data.remarks || 'Queued for inclusion in next payroll run',
          'reimbursement.disbursedBy': actor._id
        },
        $push: {
          approvalHistory: {
            stage: 'payroll_queued',
            actorId: actor._id,
            decision: 'payroll_attached',
            comments: `Attached to upcoming payroll cycle. Remarks: ${data.remarks || 'N/A'}`,
            timestamp: new Date()
          }
        }
      }
    : {
        $set: {
          status: 'reimbursed',
          reimbursement: {
            method: 'direct',
            paymentReference: data.paymentReference || '',
            disbursedAt: new Date(),
            disbursedBy: actor._id,
            remarks: data.remarks || ''
          }
        },
        $push: {
          approvalHistory: {
            stage: 'reimbursement',
            actorId: actor._id,
            decision: 'reimbursed',
            comments: `Reimbursed via DIRECT transfer.${isSwitchingFromPayroll ? ' (Switched from payroll queue)' : ''} Ref: ${data.paymentReference || 'N/A'}`,
            timestamp: new Date()
          }
        }
      };

  const updatedExpense = await Expense.findByIdAndUpdate(id, updateDoc, { new: true });

  // Audit Log
  await recordAuditLog({
    userId: actor._id,
    actor,
    action: 'EXPENSE_REIMBURSE',
    entity: 'Expense',
    entityId: updatedExpense._id,
    meta: { method: data.method, paymentReference: data.paymentReference }
  }).catch(() => {});

  // Notify applicant
  const applicantEmployee = await Employee.findById(updatedExpense.employeeId);
  if (applicantEmployee?.userId) {
    const notifBody = isPayroll
      ? `Your claim ${updatedExpense.claimNumber} of PKR ${(updatedExpense.approvedAmount / 100).toLocaleString('en-PK')} has been attached to the upcoming payroll cycle.`
      : `Your claim ${updatedExpense.claimNumber} of PKR ${(updatedExpense.approvedAmount / 100).toLocaleString('en-PK')} has been reimbursed via direct payout.`;

    await notify(applicantEmployee.userId, {
      type: 'expense',
      title: isPayroll ? 'Expense Attached to Payroll' : 'Expense Claim Reimbursed',
      body: notifBody,
      link: '/expenses'
    }).catch(() => {});
  }

  return updatedExpense;
}

// ============================================================================
// 6. Monthly Expense Report & Aggregation (BUILD-GUIDE Row 11.5)
// ============================================================================

export async function getExpenseMonthlyReport(filters = {}, user = null) {
  const match = {};

  if (filters.month) {
    // month format: YYYY-MM
    const [year, m] = filters.month.split('-').map(Number);
    const start = new Date(Date.UTC(year, m - 1, 1));
    const end = new Date(Date.UTC(year, m, 1));
    match.expenseDate = { $gte: start, $lt: end };
  }

  // report.view is granted with scope all (Super Admin/HR), team (Department Manager) and own
  // (Employee): limit the report to the claims the caller may see, plus their own.
  const scopeIds = await getReviewableEmployeeIds(user);
  if (scopeIds !== null) {
    const ownId = user?.employeeId?._id || user?.employeeId;
    match.employeeId = { $in: ownId ? [...scopeIds, new mongoose.Types.ObjectId(String(ownId))] : scopeIds };
  }

  const pipeline = [
    { $match: match },
    {
      $lookup: {
        from: 'expensecategories',
        localField: 'categoryId',
        foreignField: '_id',
        as: 'category'
      }
    },
    { $unwind: '$category' },
    {
      $group: {
        _id: '$category.name',
        categoryCode: { $first: '$category.code' },
        totalClaims: { $sum: 1 },
        totalAmountPaisa: { $sum: '$amount' },
        approvedAmountPaisa: {
          $sum: {
            $cond: [{ $in: ['$status', ['approved', 'reimbursed']] }, '$approvedAmount', 0]
          }
        },
        reimbursedAmountPaisa: {
          $sum: {
            $cond: [{ $eq: ['$status', 'reimbursed'] }, '$approvedAmount', 0]
          }
        },
        pendingAmountPaisa: {
          $sum: {
            $cond: [{ $in: ['$status', ['pending_manager', 'pending_admin']] }, '$amount', 0]
          }
        }
      }
    },
    { $sort: { totalAmountPaisa: -1 } }
  ];

  const breakdown = await Expense.aggregate(pipeline);

  const grandTotals = breakdown.reduce(
    (acc, curr) => {
      acc.totalClaims += curr.totalClaims;
      acc.totalAmountPaisa += curr.totalAmountPaisa;
      acc.approvedAmountPaisa += curr.approvedAmountPaisa;
      acc.reimbursedAmountPaisa += curr.reimbursedAmountPaisa;
      acc.pendingAmountPaisa += curr.pendingAmountPaisa;
      return acc;
    },
    {
      totalClaims: 0,
      totalAmountPaisa: 0,
      approvedAmountPaisa: 0,
      reimbursedAmountPaisa: 0,
      pendingAmountPaisa: 0
    }
  );

  const [departments, claims] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'emp' } },
      { $unwind: '$emp' },
      { $lookup: { from: 'departments', localField: 'emp.departmentId', foreignField: '_id', as: 'dept' } },
      { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ['$dept.name', 'Unassigned'] },
          totalClaims: { $sum: 1 },
          claimants: { $addToSet: '$employeeId' },
          totalAmountPaisa: { $sum: '$amount' },
          reimbursedAmountPaisa: { $sum: { $cond: [{ $eq: ['$status', 'reimbursed'] }, '$approvedAmount', 0] } }
        }
      },
      { $project: { totalClaims: 1, totalAmountPaisa: 1, reimbursedAmountPaisa: 1, claimantCount: { $size: '$claimants' } } },
      { $sort: { totalAmountPaisa: -1 } }
    ]),
    // shortcut: the claim list is capped at 500 rows per month; paginate if a month ever exceeds that
    Expense.find(match)
      .populate(populatePerson())
      .populate('categoryId', 'name code')
      .sort({ expenseDate: -1, createdAt: -1 })
      .limit(500)
      .lean()
  ]);

  return {
    month: filters.month || 'ALL',
    grandTotals,
    breakdown,
    departments,
    claims: claims.map((c) => ({
      _id: c._id,
      claimNumber: c.claimNumber,
      status: c.status,
      amount: c.amount,
      approvedAmount: c.approvedAmount,
      expenseDate: c.expenseDate,
      createdAt: c.createdAt,
      description: c.description,
      reimbursement: c.reimbursement ? { method: c.reimbursement.method } : undefined,
      categoryId: c.categoryId,
      applicant: toPerson(c.employeeId)
    }))
  };
}


// ============================================================================
// 7. Expense Analytics (reports page) & Category Usage (limits page)
// ============================================================================

const ymKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const monthsBetween = (from, to) => {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};
const monthRange = (from, to) => ({
  start: new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5)) - 1, 1)),
  end: new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5)), 1))
});

/** Totals for one set of claims (plain objects). */
function totalsOf(claims) {
  const t = { claims: claims.length, claimed: 0, approved: 0, reimbursed: 0, pending: 0, awaitingPayment: 0, rejected: 0, cancelled: 0, reduced: 0, claimants: new Set() };
  for (const c of claims) {
    const paidAmt = c.approvedAmount ?? c.amount;
    t.claimed += c.amount;
    t.claimants.add(String(c.employeeId?._id || c.employeeId));
    if (['approved', 'reimbursed'].includes(c.status)) {
      t.approved += paidAmt;
      t.reduced += c.amount - paidAmt;
    }
    if (c.status === 'reimbursed') t.reimbursed += paidAmt;
    if (c.status === 'approved') t.awaitingPayment += paidAmt;
    if (PENDING_EXPENSE.includes(c.status)) t.pending += c.amount;
    if (c.status === 'rejected') t.rejected += c.amount;
    if (c.status === 'cancelled') t.cancelled += 1;
  }
  const decided = claims.filter((c) => ['approved', 'reimbursed', 'rejected'].includes(c.status)).length;
  const approvedCount = claims.filter((c) => ['approved', 'reimbursed'].includes(c.status)).length;
  return { ...t, claimants: t.claimants.size, averageClaim: t.claims ? Math.round(t.claimed / t.claims) : 0, approvalRatePct: decided ? Math.round((approvedCount / decided) * 100) : null };
}

const firstDecision = (c) => (c.approvalHistory || []).find((h) => ['approved', 'rejected', 'escalated', 'recommended'].includes(h.decision));
const finalDecision = (c) => [...(c.approvalHistory || [])].reverse().find((h) => ['approved', 'rejected'].includes(h.decision));
const days = (a, b) => (new Date(b) - new Date(a)) / 86400000;
const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

/**
 * Expense analytics for a range of months, limited to the claims the caller may see.
 * Compares with the same number of months just before.
 */
export async function getExpenseAnalytics(filters = {}, user = null) {
  const now = new Date();
  const to = filters.to || ymKey(now);
  const from = filters.from || ymKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)));
  if (from > to) throw new ApiError(400, 'The start month must be before the end month.');
  const months = monthsBetween(from, to);
  if (months.length > 24) throw new ApiError(400, 'Choose at most 24 months.');

  const { start, end } = monthRange(from, to);
  const prevFrom = months.length ? ymKey(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - months.length, 1))) : from;
  const prevStart = monthRange(prevFrom, from).start;

  const base = {};
  const scopeIds = await getReviewableEmployeeIds(user);
  if (scopeIds !== null) {
    const ownId = user?.employeeId?._id || user?.employeeId;
    base.employeeId = { $in: ownId ? [...scopeIds, new mongoose.Types.ObjectId(String(ownId))] : scopeIds };
  }
  if (filters.departmentId) {
    const inDept = await Employee.find({ departmentId: filters.departmentId }).select('_id').lean();
    const ids = inDept.map((e) => String(e._id));
    base.employeeId = base.employeeId
      ? { $in: base.employeeId.$in.filter((id) => ids.includes(String(id))) }
      : { $in: inDept.map((e) => e._id) };
  }
  if (filters.categoryId) base.categoryId = new mongoose.Types.ObjectId(String(filters.categoryId));

  const [claims, previous] = await Promise.all([
    Expense.find({ ...base, expenseDate: { $gte: start, $lt: end } })
      .populate(populatePerson())
      .populate('categoryId', 'name code maxLimitPaisa monthlyLimitPaisa')
      .sort({ expenseDate: -1, createdAt: -1 })
      .lean(),
    Expense.find({ ...base, expenseDate: { $gte: prevStart, $lt: start } }).select('amount approvedAmount status employeeId').lean()
  ]);

  // Month by month
  const trend = months.map((m) => ({ month: m, claimed: 0, approved: 0, reimbursed: 0, claims: 0 }));
  const byMonth = new Map(trend.map((t) => [t.month, t]));
  const byCategory = new Map();
  const byDepartment = new Map();
  const byPerson = new Map();
  const statusCounts = {};
  const method = { payroll: { count: 0, amount: 0 }, direct: { count: 0, amount: 0 } };
  const aging = [
    { key: '0-7', label: 'Up to a week', count: 0, amount: 0 },
    { key: '8-30', label: '8 to 30 days', count: 0, amount: 0 },
    { key: '30+', label: 'Over 30 days', count: 0, amount: 0 }
  ];
  const flags = { possible_duplicate: 0, late_submission: 0 };
  const toDecision = [];
  const toPayment = [];

  for (const c of claims) {
    const paidAmt = c.approvedAmount ?? c.amount;
    const live = c.status !== 'cancelled';
    statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    (c.policyFlags || []).forEach((f) => { if (f in flags) flags[f] += 1; });

    const t = byMonth.get(ymKey(new Date(c.expenseDate)));
    if (t && live) {
      t.claims += 1;
      t.claimed += c.amount;
      if (['approved', 'reimbursed'].includes(c.status)) t.approved += paidAmt;
      if (c.status === 'reimbursed') t.reimbursed += paidAmt;
    }

    const cat = c.categoryId || {};
    const ck = String(cat._id || 'none');
    const cg = byCategory.get(ck) || { categoryId: cat._id, name: cat.name || 'Uncategorised', code: cat.code || '', maxLimitPaisa: cat.maxLimitPaisa || 0, claims: 0, claimed: 0, approved: 0, rejected: 0 };
    if (live) {
      cg.claims += 1;
      cg.claimed += c.amount;
      if (['approved', 'reimbursed'].includes(c.status)) cg.approved += paidAmt;
      if (c.status === 'rejected') cg.rejected += 1;
    }
    byCategory.set(ck, cg);

    const person = toPerson(c.employeeId);
    const dk = person.department || 'No department';
    const dg = byDepartment.get(dk) || { department: dk, claims: 0, claimed: 0, approved: 0, claimants: new Set() };
    if (live) {
      dg.claims += 1;
      dg.claimed += c.amount;
      if (['approved', 'reimbursed'].includes(c.status)) dg.approved += paidAmt;
      dg.claimants.add(String(person.employeeId));
    }
    byDepartment.set(dk, dg);

    const pk = String(person.employeeId);
    const pg = byPerson.get(pk) || { ...person, claims: 0, claimed: 0, approved: 0 };
    if (live) {
      pg.claims += 1;
      pg.claimed += c.amount;
      if (['approved', 'reimbursed'].includes(c.status)) pg.approved += paidAmt;
    }
    byPerson.set(pk, pg);

    if (c.status === 'reimbursed' && c.reimbursement?.method) {
      method[c.reimbursement.method].count += 1;
      method[c.reimbursement.method].amount += paidAmt;
    }
    // Approved but not paid yet: how long since it was approved
    if (c.status === 'approved') {
      const approvedAt = finalDecision(c)?.timestamp || c.updatedAt;
      const age = days(approvedAt, now);
      const bucket = age <= 7 ? aging[0] : age <= 30 ? aging[1] : aging[2];
      bucket.count += 1;
      bucket.amount += paidAmt;
    }
    const first = firstDecision(c);
    if (first) toDecision.push(days(c.createdAt, first.timestamp));
    if (c.status === 'reimbursed' && c.reimbursement?.disbursedAt) toPayment.push(days(c.createdAt, c.reimbursement.disbursedAt));
  }

  const totals = totalsOf(claims.filter((c) => c.status !== 'cancelled'));
  totals.cancelled = statusCounts.cancelled || 0;
  return {
    period: { from, to, months: months.length },
    previousPeriod: { from: prevFrom, to: ymKey(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1))) },
    totals,
    previous: totalsOf(previous.filter((c) => c.status !== 'cancelled')),
    trend,
    byCategory: [...byCategory.values()].filter((c) => c.claims).sort((a, b) => b.claimed - a.claimed),
    byDepartment: [...byDepartment.values()].filter((d) => d.claims).map((d) => ({ ...d, claimants: d.claimants.size })).sort((a, b) => b.claimed - a.claimed),
    topClaimants: [...byPerson.values()].filter((p) => p.claims).sort((a, b) => b.claimed - a.claimed).slice(0, 8),
    statusCounts,
    reimbursementMethod: method,
    awaitingPayment: aging,
    flags,
    processing: { averageDaysToDecision: avg(toDecision), averageDaysToPayment: avg(toPayment) },
    // shortcut: the claim list is capped at 1000 rows; narrow the range or filters beyond that
    claims: claims.slice(0, 1000).map((c) => ({
      _id: c._id,
      claimNumber: c.claimNumber,
      status: c.status,
      amount: c.amount,
      approvedAmount: c.approvedAmount,
      expenseDate: c.expenseDate,
      createdAt: c.createdAt,
      description: c.description,
      policyFlags: c.policyFlags || [],
      reimbursement: c.reimbursement ? { method: c.reimbursement.method, disbursedAt: c.reimbursement.disbursedAt } : undefined,
      categoryId: c.categoryId ? { _id: c.categoryId._id, name: c.categoryId.name, code: c.categoryId.code } : null,
      applicant: toPerson(c.employeeId)
    })),
    truncated: claims.length > 1000
  };
}

/** Per active category: claims and money this month and this year, for the limits page. */
export async function getCategoryUsage() {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const rows = await Expense.aggregate([
    { $match: { expenseDate: { $gte: yearStart }, status: { $ne: 'cancelled' } } },
    {
      $group: {
        _id: '$categoryId',
        claimsYear: { $sum: 1 },
        claimedYear: { $sum: '$amount' },
        approvedYear: { $sum: { $cond: [{ $in: ['$status', ['approved', 'reimbursed']] }, { $ifNull: ['$approvedAmount', '$amount'] }, 0] } },
        rejectedYear: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
        claimsMonth: { $sum: { $cond: [{ $gte: ['$expenseDate', monthStart] }, 1, 0] } },
        claimedMonth: { $sum: { $cond: [{ $gte: ['$expenseDate', monthStart] }, '$amount', 0] } },
        largest: { $max: '$amount' },
        claimants: { $addToSet: '$employeeId' }
      }
    },
    { $project: { claimsYear: 1, claimedYear: 1, approvedYear: 1, rejectedYear: 1, claimsMonth: 1, claimedMonth: 1, largest: 1, claimants: { $size: '$claimants' } } }
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r]));
}
