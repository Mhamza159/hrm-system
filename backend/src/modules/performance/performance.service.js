/**
 * @file performance.service.js
 * @description Core Domain Service for Module M19 Performance & Appraisal.
 *
 * - KPI templates (per designation), review cycles (Draft -> Active -> Closed),
 *   self / manager / peer reviews, finalization and analytics.
 * - PBAC: routes set req.permissionScope (own | team | department | all); this
 *   service narrows every read and write by it.
 * - Finalize records the approved increment % only. Salary changes are applied
 *   by HR in the payroll module (no SalaryStructure writes here).
 */

import KpiTemplate from '../../models/kpiTemplate.model.js';
import ReviewCycle from '../../models/reviewCycle.model.js';
import Review from '../../models/review.model.js';
import { Employee } from '../../models/employee.model.js';
import { Department } from '../../models/department.model.js';
import { Designation } from '../../models/designation.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const EMP_FIELDS = 'name employeeCode avatar email departmentId designationId managerId';
const USER_FIELDS = 'name email';
const ELIGIBLE_STATUSES = ['Active', 'Probation', 'Notice'];
const MAX_PEERS = 5;

const sameId = (a, b) => !!a && !!b && String(a._id || a) === String(b._id || b);
const avg = (arr) => (arr.length ? Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2)) : null);

const getActorEmp = (user) => Employee.findOne({ userId: user._id, isDeleted: false });

const audit = (action, entity, entityId, user, extra, ipAddress, userAgent) =>
  recordAuditLog({ action, module: 'performance', entity, entityId, user, ipAddress, userAgent, ...extra });

const weightedScore = (kpis, field) => {
  let total = 0;
  let weight = 0;
  for (const k of kpis) {
    if (k[field]) {
      total += k[field] * k.weightage;
      weight += k.weightage;
    }
  }
  return weight > 0 ? Number((total / weight).toFixed(2)) : 0;
};

const loadCycleForWrite = async (cycleId) => {
  const cycle = await ReviewCycle.findOne({ _id: cycleId, isDeleted: false });
  if (!cycle) throw new ApiError(404, 'Linked review cycle not found');
  if (cycle.status !== 'Active') {
    throw new ApiError(400, `This review cycle is ${cycle.status.toLowerCase()}; changes are not allowed`);
  }
  return cycle;
};

/**
 * Can the actor act as this review's manager?
 * all scope: yes. department/team scope: direct manager or head of the review's
 * department. Never on your own review, never with own scope.
 */
const canActAsManager = async (review, actorEmp, user, scope) => {
  if (actorEmp && sameId(review.employeeId, actorEmp._id)) return false;
  if (scope === 'all') return true;
  if (!actorEmp || scope === 'own' || !scope) return false;
  if (sameId(review.managerId, actorEmp._id)) return true;
  if (review.departmentId) {
    const isHead = await Department.exists({ _id: review.departmentId._id || review.departmentId, headId: user._id });
    if (isHead) return true;
  }
  return false;
};

/** Mongo filter for the reviews an actor may see under a scope. */
const reviewScopeFilter = async (user, scope, actorEmp) => {
  if (scope === 'all') return {};
  if (!actorEmp) return { _id: null };
  if (scope === 'department' || scope === 'team') {
    const headed = await Department.find({ headId: user._id, isDeleted: { $ne: true } }).select('_id').lean();
    const deptIds = [actorEmp.departmentId, ...headed.map((d) => d._id)].filter(Boolean);
    return { $or: [{ departmentId: { $in: deptIds } }, { managerId: actorEmp._id }, { employeeId: actorEmp._id }] };
  }
  return { employeeId: actorEmp._id };
};

const populateReview = (q) =>
  q
    .populate('employeeId', EMP_FIELDS)
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .populate('cycleId', 'title periodType periodQuarter periodYear startDate endDate selfReviewDeadline managerReviewDeadline status')
    .populate('managerId', 'name employeeCode avatar email')
    .populate('templateId', 'name')
    .populate('finalAppraisal.finalizedBy', USER_FIELDS);

/** Hide peer identities from the review subject. */
const anonymizeForSubject = (review, actorEmp) => {
  const obj = typeof review.toObject === 'function' ? review.toObject() : review;
  if (actorEmp && sameId(obj.employeeId, actorEmp._id)) {
    obj.peerFeedbacks = (obj.peerFeedbacks || []).map((p) => ({
      _id: p._id,
      rating: p.rating,
      comments: p.comments,
      submitted: p.submitted,
      submittedAt: p.submittedAt
    }));
  }
  return obj;
};

// =========================================================================
// KPI TEMPLATES (19.1)
// =========================================================================

export const createKpiTemplate = async ({ templateData, user, ipAddress, userAgent }) => {
  const existing = await KpiTemplate.findOne({
    name: { $regex: new RegExp(`^${escapeRegex(templateData.name.trim())}$`, 'i') },
    designationId: templateData.designationId,
    isDeleted: false
  });
  if (existing) {
    throw new ApiError(409, `KPI Template "${templateData.name}" already exists for this designation`);
  }

  const template = await KpiTemplate.create({ ...templateData, createdBy: user._id });

  await audit('CREATE', 'KpiTemplate', template._id, user, {
    details: { name: template.name, designationId: template.designationId, kpiCount: template.kpis.length }
  }, ipAddress, userAgent);

  return template;
};

export const getKpiTemplates = async ({ query = {} }) => {
  const filter = { isDeleted: false };
  if (query.designationId) filter.designationId = query.designationId;
  if (query.isActive !== undefined) filter.isActive = query.isActive === 'true' || query.isActive === true;
  if (query.search) filter.name = { $regex: escapeRegex(query.search.trim()), $options: 'i' };

  const templates = await KpiTemplate.find(filter)
    .populate({ path: 'designationId', select: 'title departmentId', populate: { path: 'departmentId', select: 'name' } })
    .populate('createdBy', USER_FIELDS)
    .sort({ createdAt: -1 })
    .lean();

  const usage = await Review.aggregate([
    { $match: { isDeleted: false, templateId: { $in: templates.map((t) => t._id) } } },
    { $group: { _id: '$templateId', count: { $sum: 1 } } }
  ]);
  const usageMap = new Map(usage.map((u) => [String(u._id), u.count]));
  return templates.map((t) => ({ ...t, usageCount: usageMap.get(String(t._id)) || 0 }));
};

export const getKpiTemplateById = async (id) => {
  const template = await KpiTemplate.findOne({ _id: id, isDeleted: false })
    .populate({ path: 'designationId', select: 'title departmentId', populate: { path: 'departmentId', select: 'name' } })
    .populate('createdBy', USER_FIELDS)
    .lean();
  if (!template) throw new ApiError(404, 'KPI Template not found');
  template.usageCount = await Review.countDocuments({ templateId: id, isDeleted: false });
  return template;
};

export const updateKpiTemplate = async ({ id, templateData, user, ipAddress, userAgent }) => {
  const template = await KpiTemplate.findOne({ _id: id, isDeleted: false });
  if (!template) throw new ApiError(404, 'KPI Template not found');

  const beforeState = template.toObject();

  if ((templateData.name && templateData.name !== template.name) || templateData.designationId) {
    const duplicate = await KpiTemplate.findOne({
      _id: { $ne: id },
      name: { $regex: new RegExp(`^${escapeRegex((templateData.name || template.name).trim())}$`, 'i') },
      designationId: templateData.designationId || template.designationId,
      isDeleted: false
    });
    if (duplicate) {
      throw new ApiError(409, `KPI Template "${templateData.name || template.name}" already exists for this designation`);
    }
  }

  Object.assign(template, templateData);
  await template.save();

  await audit('UPDATE', 'KpiTemplate', template._id, user, { before: beforeState, after: template.toObject() }, ipAddress, userAgent);
  return template;
};

export const duplicateKpiTemplate = async ({ id, user, ipAddress, userAgent }) => {
  const source = await KpiTemplate.findOne({ _id: id, isDeleted: false }).lean();
  if (!source) throw new ApiError(404, 'KPI Template not found');

  let name = `${source.name} (copy)`.slice(0, 120);
  for (let i = 2; await KpiTemplate.exists({ name, designationId: source.designationId, isDeleted: false }); i++) {
    name = `${source.name} (copy ${i})`.slice(0, 120);
  }

  const copy = await KpiTemplate.create({
    name,
    designationId: source.designationId,
    description: source.description,
    kpis: source.kpis.map(({ title, description, weightage, targetCriteria }) => ({ title, description, weightage, targetCriteria })),
    // Copies start inactive so they never compete with the original at launch
    isActive: false,
    createdBy: user._id
  });

  await audit('CREATE', 'KpiTemplate', copy._id, user, { details: { duplicatedFrom: source._id, name } }, ipAddress, userAgent);
  return copy;
};

export const deleteKpiTemplate = async ({ id, user, ipAddress, userAgent }) => {
  const template = await KpiTemplate.findOne({ _id: id, isDeleted: false });
  if (!template) throw new ApiError(404, 'KPI Template not found');

  template.isDeleted = true;
  await template.save();

  await audit('DELETE', 'KpiTemplate', template._id, user, { details: { name: template.name } }, ipAddress, userAgent);
  return { message: 'KPI Template deleted successfully' };
};

/** Every active designation with its active template (if any) and headcount. */
export const getTemplateCoverage = async () => {
  const [designations, templates, headcount] = await Promise.all([
    Designation.find({ isDeleted: { $ne: true }, isActive: { $ne: false } })
      .select('title departmentId').populate('departmentId', 'name').sort({ title: 1 }).lean(),
    KpiTemplate.find({ isDeleted: false, isActive: true }).select('name designationId kpis updatedAt').sort({ updatedAt: -1 }).lean(),
    Employee.aggregate([
      { $match: { isDeleted: false, status: { $in: ELIGIBLE_STATUSES }, designationId: { $ne: null } } },
      { $group: { _id: '$designationId', count: { $sum: 1 } } }
    ])
  ]);

  const templateByDesig = new Map();
  for (const t of templates) {
    const key = String(t.designationId);
    if (!templateByDesig.has(key)) templateByDesig.set(key, t);
  }
  const countMap = new Map(headcount.map((h) => [String(h._id), h.count]));

  const rows = designations.map((d) => {
    const t = templateByDesig.get(String(d._id));
    return {
      designationId: d._id,
      title: d.title,
      department: d.departmentId?.name || null,
      employeeCount: countMap.get(String(d._id)) || 0,
      template: t ? { _id: t._id, name: t.name, kpiCount: t.kpis.length } : null
    };
  });

  const covered = rows.filter((r) => r.template).length;
  const employeesCovered = rows.filter((r) => r.template).reduce((s, r) => s + r.employeeCount, 0);
  const employeesTotal = rows.reduce((s, r) => s + r.employeeCount, 0);

  return {
    totalDesignations: rows.length,
    coveredDesignations: covered,
    employeesCovered,
    employeesTotal,
    rows
  };
};

// =========================================================================
// REVIEW CYCLES (19.2)
// =========================================================================

export const createReviewCycle = async ({ cycleData, user, ipAddress, userAgent }) => {
  const { launchNow, ...data } = cycleData;
  const existing = await ReviewCycle.findOne({
    title: { $regex: new RegExp(`^${escapeRegex(data.title.trim())}$`, 'i') },
    periodYear: data.periodYear,
    isDeleted: false
  });
  if (existing) {
    throw new ApiError(409, `Review Cycle "${data.title}" already exists for year ${data.periodYear}`);
  }

  const cycle = await ReviewCycle.create({ ...data, status: 'Draft', createdBy: user._id });

  await audit('CREATE', 'ReviewCycle', cycle._id, user, {
    details: { title: cycle.title, periodYear: cycle.periodYear, status: 'Draft' }
  }, ipAddress, userAgent);

  if (launchNow) return launchReviewCycle({ id: cycle._id, user, ipAddress, userAgent });
  return cycle;
};

export const updateReviewCycle = async ({ id, cycleData, user, ipAddress, userAgent }) => {
  const cycle = await ReviewCycle.findOne({ _id: id, isDeleted: false });
  if (!cycle) throw new ApiError(404, 'Review Cycle not found');

  // Once launched only the deadlines (and description) may move
  const editable = cycle.status === 'Draft'
    ? Object.keys(cycleData)
    : ['selfReviewDeadline', 'managerReviewDeadline', 'endDate', 'description'];
  if (cycle.status === 'Closed') throw new ApiError(400, 'A closed cycle cannot be edited; reopen it first');

  const before = cycle.toObject();
  for (const key of editable) {
    if (cycleData[key] !== undefined) cycle[key] = cycleData[key];
  }

  if (new Date(cycle.endDate) <= new Date(cycle.startDate)) throw new ApiError(400, 'End date must be after start date');
  if (new Date(cycle.selfReviewDeadline) >= new Date(cycle.managerReviewDeadline)) {
    throw new ApiError(400, 'Self-review deadline must be before the manager review deadline');
  }

  if (cycleData.title && cycleData.title !== before.title) {
    const dup = await ReviewCycle.exists({
      _id: { $ne: id },
      title: { $regex: new RegExp(`^${escapeRegex(cycleData.title.trim())}$`, 'i') },
      periodYear: cycle.periodYear,
      isDeleted: false
    });
    if (dup) throw new ApiError(409, `Review Cycle "${cycleData.title}" already exists for year ${cycle.periodYear}`);
  }

  await cycle.save();
  await audit('UPDATE', 'ReviewCycle', cycle._id, user, { before, after: cycle.toObject() }, ipAddress, userAgent);
  return cycle;
};

export const deleteReviewCycle = async ({ id, user, ipAddress, userAgent }) => {
  const cycle = await ReviewCycle.findOne({ _id: id, isDeleted: false });
  if (!cycle) throw new ApiError(404, 'Review Cycle not found');
  if (cycle.status !== 'Draft') throw new ApiError(400, 'Only draft cycles can be deleted; close a launched cycle instead');

  cycle.isDeleted = true;
  await cycle.save();
  await audit('DELETE', 'ReviewCycle', cycle._id, user, { details: { title: cycle.title } }, ipAddress, userAgent);
  return { message: 'Review cycle deleted' };
};

/** Draft -> Active: create one review per eligible employee with their designation's KPIs. */
export const launchReviewCycle = async ({ id, user, ipAddress, userAgent }) => {
  const cycle = await ReviewCycle.findOne({ _id: id, isDeleted: false });
  if (!cycle) throw new ApiError(404, 'Review Cycle not found');
  if (cycle.status !== 'Draft') throw new ApiError(400, 'Only a draft cycle can be launched');

  const empFilter = { status: { $in: ELIGIBLE_STATUSES }, isDeleted: false };
  if (cycle.departmentIds?.length) empFilter.departmentId = { $in: cycle.departmentIds };
  const employees = await Employee.find(empFilter).select('userId departmentId designationId managerId').lean();
  if (!employees.length) throw new ApiError(400, 'No eligible employees found for this cycle');

  const designationIds = [...new Set(employees.map((e) => e.designationId).filter(Boolean).map(String))];
  const templates = await KpiTemplate.find({ designationId: { $in: designationIds }, isActive: true, isDeleted: false })
    .sort({ updatedAt: -1 }).lean();
  const templateByDesig = new Map();
  for (const t of templates) {
    if (!templateByDesig.has(String(t.designationId))) templateByDesig.set(String(t.designationId), t);
  }

  const docs = employees.map((emp) => {
    const template = emp.designationId ? templateByDesig.get(String(emp.designationId)) : null;
    return {
      cycleId: cycle._id,
      employeeId: emp._id,
      departmentId: emp.departmentId || null,
      designationId: emp.designationId || null,
      managerId: emp.managerId || null,
      templateId: template?._id || null,
      status: 'Active',
      kpis: (template?.kpis || []).map(({ title, description, weightage, targetCriteria }) => ({ title, description, weightage, targetCriteria })),
      goals: []
    };
  });

  let created = 0;
  try {
    const res = await Review.insertMany(docs, { ordered: false });
    created = res.length;
  } catch (err) {
    // Duplicate (cycle, employee) pairs are skipped; anything else is a real failure
    if (err.code !== 11000 && !err.writeErrors) throw err;
    created = err.insertedDocs?.length ?? err.result?.insertedCount ?? 0;
  }

  cycle.status = 'Active';
  cycle.launchedAt = new Date();
  cycle.totalReviewsCount = await Review.countDocuments({ cycleId: cycle._id, isDeleted: false });
  await cycle.save();

  const userIds = employees.map((e) => e.userId).filter(Boolean);
  if (userIds.length) {
    await notify(userIds, {
      title: 'Performance review opened',
      body: `"${cycle.title}" is open. Submit your self-review by ${new Date(cycle.selfReviewDeadline).toDateString()}.`,
      type: 'performance',
      link: '/performance/my-review'
    });
  }

  await audit('LAUNCH', 'ReviewCycle', cycle._id, user, {
    details: { title: cycle.title, reviewsCreated: created, withoutTemplate: docs.filter((d) => !d.templateId).length }
  }, ipAddress, userAgent);

  return cycle;
};

const CYCLE_TRANSITIONS = { Active: ['Closed'], Closed: ['Active'], Draft: [] };

export const updateCycleStatus = async ({ id, status, user, ipAddress, userAgent }) => {
  const cycle = await ReviewCycle.findOne({ _id: id, isDeleted: false });
  if (!cycle) throw new ApiError(404, 'Review Cycle not found');

  if (cycle.status === 'Draft' && status === 'Active') {
    throw new ApiError(400, 'Use launch to start a draft cycle');
  }
  if (!CYCLE_TRANSITIONS[cycle.status]?.includes(status)) {
    throw new ApiError(400, `Cannot move a ${cycle.status} cycle to ${status}`);
  }

  const beforeStatus = cycle.status;
  cycle.status = status;
  cycle.closedAt = status === 'Closed' ? new Date() : null;
  await cycle.save();

  await audit('STATUS_CHANGE', 'ReviewCycle', cycle._id, user, { details: { before: beforeStatus, after: status } }, ipAddress, userAgent);
  return cycle;
};

const stageCounts = async (cycleIds) => {
  const rows = await Review.aggregate([
    { $match: { cycleId: { $in: cycleIds }, isDeleted: false } },
    {
      $group: {
        _id: '$cycleId',
        total: { $sum: 1 },
        selfPending: { $sum: { $cond: [{ $ne: ['$selfReview.submitted', true] }, 1, 0] } },
        managerPending: { $sum: { $cond: [{ $eq: ['$status', 'Manager_Review'] }, 1, 0] } },
        ready: { $sum: { $cond: [{ $eq: ['$status', 'Ready_For_Finalization'] }, 1, 0] } },
        finalized: { $sum: { $cond: [{ $eq: ['$status', 'Finalized'] }, 1, 0] } },
        avgFinalRating: { $avg: '$finalAppraisal.finalRating' }
      }
    }
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
};

export const getReviewCycles = async ({ query = {} }) => {
  const filter = { isDeleted: false };
  if (query.status) filter.status = query.status;
  if (query.periodYear) filter.periodYear = Number(query.periodYear);

  const cycles = await ReviewCycle.find(filter)
    .populate('createdBy', USER_FIELDS)
    .populate('departmentIds', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const stats = await stageCounts(cycles.map((c) => c._id));
  return cycles.map((c) => {
    const s = stats.get(String(c._id));
    return {
      ...c,
      stats: {
        total: s?.total || 0,
        selfPending: s?.selfPending || 0,
        managerPending: s?.managerPending || 0,
        ready: s?.ready || 0,
        finalized: s?.finalized || 0,
        avgFinalRating: s?.avgFinalRating ? Number(s.avgFinalRating.toFixed(2)) : null
      }
    };
  });
};

export const getReviewCycleById = async (id) => {
  const cycle = await ReviewCycle.findOne({ _id: id, isDeleted: false })
    .populate('createdBy', USER_FIELDS)
    .populate('departmentIds', 'name')
    .lean();
  if (!cycle) throw new ApiError(404, 'Review Cycle not found');
  return cycle;
};

// =========================================================================
// GOALS (19.3)
// =========================================================================

export const updateReviewGoals = async ({ reviewId, goals, user, dataScope, ipAddress, userAgent }) => {
  const review = await Review.findOne({ _id: reviewId, isDeleted: false });
  if (!review) throw new ApiError(404, 'Performance Review not found');
  await loadCycleForWrite(review.cycleId);

  if (review.status === 'Finalized') throw new ApiError(400, 'Cannot modify goals on an already finalized appraisal');
  if (review.selfReview?.submitted) throw new ApiError(400, 'Goals cannot be modified after self-review submission');

  const actorEmp = await getActorEmp(user);
  const isOwner = actorEmp && sameId(review.employeeId, actorEmp._id);
  if (!isOwner && !(await canActAsManager(review, actorEmp, user, dataScope))) {
    throw new ApiError(403, 'You do not have permission to edit goals for this review');
  }

  const totalWeight = goals.reduce((s, g) => s + (g.weightage || 0), 0);
  if (totalWeight > 100) throw new ApiError(400, `Goal weightage cannot exceed 100% (currently ${totalWeight}%)`);

  // Keep existing goal ids (and their ratings) when the client sends them back
  review.goals = goals.map((g) => {
    const prev = g._id ? review.goals.id(g._id) : null;
    return prev ? Object.assign(prev, g) : g;
  });
  await review.save();

  await audit('UPDATE', 'Review', review._id, user, { details: { updatedField: 'goals', count: goals.length } }, ipAddress, userAgent);
  return review;
};

// =========================================================================
// SELF REVIEW (19.4)
// =========================================================================

export const submitSelfReview = async ({ reviewId, kpiRatings, goalRatings = [], overallSummary = '', user, ipAddress, userAgent }) => {
  const review = await Review.findOne({ _id: reviewId, isDeleted: false });
  if (!review) throw new ApiError(404, 'Performance Review not found');
  if (review.status === 'Finalized') throw new ApiError(400, 'Cannot submit self-review on an already finalized appraisal');

  const actorEmp = await getActorEmp(user);
  if (!actorEmp || !sameId(review.employeeId, actorEmp._id)) {
    throw new ApiError(403, 'You can only submit self-review for your own appraisal');
  }
  if (review.selfReview?.submitted) throw new ApiError(400, 'Self-review has already been submitted for this appraisal');

  const cycle = await loadCycleForWrite(review.cycleId);
  if (cycle.selfReviewDeadline && new Date() > new Date(cycle.selfReviewDeadline)) {
    throw new ApiError(400, 'Self-review deadline has passed for this appraisal cycle');
  }

  const rated = new Map(kpiRatings.map((r) => [String(r.kpiId), r]));
  const missing = review.kpis.filter((k) => !rated.has(String(k._id)));
  if (missing.length) {
    throw new ApiError(400, `Rate every KPI before submitting (${missing.length} not rated)`);
  }

  for (const kpi of review.kpis) {
    const item = rated.get(String(kpi._id));
    kpi.selfRating = item.rating;
    kpi.selfComments = item.comments || '';
  }
  for (const item of goalRatings) {
    const goal = review.goals.id(item.goalId);
    if (goal) {
      goal.selfRating = item.rating;
      goal.selfComments = item.comments || '';
    }
  }

  const calculatedSelfScore = weightedScore(review.kpis, 'selfRating');
  review.selfReview = { submitted: true, submittedAt: new Date(), overallSummary, calculatedScore: calculatedSelfScore };
  review.status = 'Manager_Review';
  await review.save();

  if (review.managerId) {
    const managerEmp = await Employee.findById(review.managerId).select('userId').lean();
    if (managerEmp?.userId) {
      await notify(managerEmp.userId, {
        title: 'Self-review submitted',
        body: `${actorEmp.name} has submitted their self-review. Your review is next.`,
        type: 'performance',
        link: '/performance/team-reviews'
      });
    }
  }

  await audit('SUBMIT_SELF_REVIEW', 'Review', review._id, user, { details: { selfScore: calculatedSelfScore } }, ipAddress, userAgent);
  return review;
};

// =========================================================================
// MANAGER REVIEW (19.5)
// =========================================================================

export const submitManagerReview = async ({
  reviewId,
  managerKpiRatings,
  managerGoalRatings = [],
  strengths = '',
  improvements = '',
  recommendedIncrementPercent = 0,
  recommendationNotes = '',
  user,
  dataScope,
  ipAddress,
  userAgent
}) => {
  const review = await Review.findOne({ _id: reviewId, isDeleted: false });
  if (!review) throw new ApiError(404, 'Performance Review not found');

  const actorEmp = await getActorEmp(user);
  if (!(await canActAsManager(review, actorEmp, user, dataScope))) {
    throw new ApiError(403, 'You are not authorized to conduct the manager review for this employee');
  }
  if (review.status === 'Finalized') throw new ApiError(400, 'This appraisal is already finalized');
  if (!review.selfReview?.submitted) throw new ApiError(400, 'The employee has not submitted their self-review yet');

  const cycle = await loadCycleForWrite(review.cycleId);
  if (dataScope !== 'all' && cycle.managerReviewDeadline && new Date() > new Date(cycle.managerReviewDeadline)) {
    throw new ApiError(400, 'The manager review deadline has passed; ask HR to complete this review');
  }

  const rated = new Map(managerKpiRatings.map((r) => [String(r.kpiId), r]));
  const missing = review.kpis.filter((k) => !rated.has(String(k._id)));
  if (missing.length) throw new ApiError(400, `Rate every KPI before submitting (${missing.length} not rated)`);

  for (const kpi of review.kpis) {
    const item = rated.get(String(kpi._id));
    kpi.managerRating = item.rating;
    kpi.managerComments = item.comments || '';
  }
  for (const item of managerGoalRatings) {
    const goal = review.goals.id(item.goalId);
    if (goal) {
      goal.managerRating = item.rating;
      goal.managerComments = item.comments || '';
    }
  }

  const calculatedManagerScore = weightedScore(review.kpis, 'managerRating');
  review.managerReview = {
    submitted: true,
    submittedAt: new Date(),
    strengths,
    improvements,
    recommendedIncrementPercent,
    recommendationNotes,
    calculatedScore: calculatedManagerScore
  };
  review.status = 'Ready_For_Finalization';
  await review.save();

  await audit('SUBMIT_MANAGER_REVIEW', 'Review', review._id, user, {
    details: { managerScore: calculatedManagerScore, recommendedIncrementPercent }
  }, ipAddress, userAgent);

  return review;
};

// =========================================================================
// FINALIZE (19.7) — records the decision; payroll applies any raise
// =========================================================================

export const finalizeReview = async ({
  reviewId,
  finalRating,
  finalScore,
  finalComments = '',
  approvedIncrementPercent = 0,
  user,
  ipAddress,
  userAgent
}) => {
  const review = await Review.findOne({ _id: reviewId, isDeleted: false });
  if (!review) throw new ApiError(404, 'Performance Review not found');
  if (review.status === 'Finalized') throw new ApiError(400, 'This performance appraisal has already been finalized');
  if (review.status !== 'Ready_For_Finalization') {
    throw new ApiError(400, 'Only reviews with a completed manager review can be finalized');
  }

  const actorEmp = await getActorEmp(user);
  if (actorEmp && sameId(review.employeeId, actorEmp._id)) {
    throw new ApiError(403, 'You cannot finalize your own appraisal');
  }
  await loadCycleForWrite(review.cycleId);

  const score = finalScore ?? (review.managerReview?.calculatedScore || finalRating);

  review.finalAppraisal = {
    finalRating,
    finalScore: score,
    finalComments,
    approvedIncrementPercent,
    finalizedBy: user._id,
    finalizedAt: new Date(),
    salaryRevisionId: null
  };
  review.status = 'Finalized';
  await review.save();

  await ReviewCycle.findByIdAndUpdate(review.cycleId, { $inc: { completedReviewsCount: 1 } });

  const employee = await Employee.findById(review.employeeId).select('userId').lean();
  if (employee?.userId) {
    await notify(employee.userId, {
      title: 'Performance appraisal finalized',
      body: approvedIncrementPercent > 0
        ? `Final rating ${finalRating}/5 with an approved ${approvedIncrementPercent}% increment. HR will apply it in payroll.`
        : `Your appraisal has been finalized with a rating of ${finalRating}/5.`,
      type: 'performance',
      link: '/performance/my-review'
    });
  }

  await audit('FINALIZE_REVIEW', 'Review', review._id, user, {
    details: { finalRating, finalScore: score, approvedIncrementPercent }
  }, ipAddress, userAgent);

  return review;
};

// =========================================================================
// PROGRESS (19.9), ANALYTICS, REMINDERS
// =========================================================================

const loadCycleReviews = async (cycleId) => {
  const cycle = await ReviewCycle.findOne({ _id: cycleId, isDeleted: false }).lean();
  if (!cycle) throw new ApiError(404, 'Review Cycle not found');
  const reviews = await Review.find({ cycleId, isDeleted: false })
    .populate('employeeId', 'name employeeCode avatar userId')
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .populate('managerId', 'name employeeCode avatar userId')
    .lean();
  return { cycle, reviews };
};

export const getReviewCycleProgress = async (cycleId) => {
  const { cycle, reviews } = await loadCycleReviews(cycleId);

  const now = new Date();
  const isPastSelfDeadline = cycle.selfReviewDeadline && now > new Date(cycle.selfReviewDeadline);
  const isPastMgrDeadline = cycle.managerReviewDeadline && now > new Date(cycle.managerReviewDeadline);

  let selfSubmitted = 0;
  let managerSubmitted = 0;
  let finalized = 0;
  let noTemplate = 0;
  const overdueSelfReviewers = [];
  const overdueManagerReviewers = [];
  const deptStats = {};
  const statusCounts = { Active: 0, Manager_Review: 0, Ready_For_Finalization: 0, Finalized: 0, Other: 0 };

  for (const rev of reviews) {
    const deptName = rev.departmentId?.name || 'Unassigned';
    deptStats[deptName] ||= { total: 0, selfDone: 0, managerDone: 0, completed: 0 };
    deptStats[deptName].total++;

    // Legacy reviews may still carry 'Self_Review'; both mean waiting for the self-review
    const statusKey = rev.status === 'Self_Review' ? 'Active' : rev.status;
    if (statusCounts[statusKey] !== undefined) statusCounts[statusKey]++;
    else statusCounts.Other++;
    if (!rev.kpis?.length) noTemplate++;

    const row = {
      reviewId: rev._id,
      employee: rev.employeeId,
      manager: rev.managerId,
      department: rev.departmentId?.name || null,
      designation: rev.designationId?.title || null
    };

    if (rev.selfReview?.submitted) {
      selfSubmitted++;
      deptStats[deptName].selfDone++;
    } else if (isPastSelfDeadline) overdueSelfReviewers.push(row);

    if (rev.managerReview?.submitted) {
      managerSubmitted++;
      deptStats[deptName].managerDone++;
    } else if (rev.selfReview?.submitted && isPastMgrDeadline) overdueManagerReviewers.push(row);

    if (rev.status === 'Finalized') {
      finalized++;
      deptStats[deptName].completed++;
    }
  }

  const total = reviews.length;
  return {
    cycleId: cycle._id,
    title: cycle.title,
    status: cycle.status,
    periodType: cycle.periodType,
    periodQuarter: cycle.periodQuarter,
    periodYear: cycle.periodYear,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    selfReviewDeadline: cycle.selfReviewDeadline,
    managerReviewDeadline: cycle.managerReviewDeadline,
    totalReviews: total,
    selfSubmittedCount: selfSubmitted,
    managerSubmittedCount: managerSubmitted,
    finalizedCount: finalized,
    noTemplateCount: noTemplate,
    statusCounts,
    completionRatePercent: total > 0 ? Math.round((finalized / total) * 100) : 0,
    departmentBreakdown: Object.entries(deptStats).map(([name, d]) => ({
      department: name,
      ...d,
      percent: d.total > 0 ? Math.round((d.completed / d.total) * 100) : 0
    })),
    overdueSelfReviewers,
    overdueManagerReviewers
  };
};

export const getCycleAnalytics = async (cycleId) => {
  const { cycle, reviews } = await loadCycleReviews(cycleId);

  const ratingDistribution = [1, 2, 3, 4, 5].map((r) => ({ rating: r, count: 0 }));
  const dept = {};
  const gaps = [];
  const performers = [];
  const recommended = [];
  const approved = [];

  for (const rev of reviews) {
    const deptName = rev.departmentId?.name || 'Unassigned';
    dept[deptName] ||= { self: [], manager: [], final: [] };
    const selfScore = rev.selfReview?.submitted ? rev.selfReview.calculatedScore : null;
    const mgrScore = rev.managerReview?.submitted ? rev.managerReview.calculatedScore : null;
    const finalRating = rev.status === 'Finalized' ? rev.finalAppraisal?.finalRating : null;

    if (selfScore) dept[deptName].self.push(selfScore);
    if (mgrScore) dept[deptName].manager.push(mgrScore);
    if (finalRating) {
      dept[deptName].final.push(finalRating);
      ratingDistribution[finalRating - 1].count++;
      approved.push(rev.finalAppraisal.approvedIncrementPercent || 0);
    }
    if (rev.managerReview?.submitted) recommended.push(rev.managerReview.recommendedIncrementPercent || 0);

    const person = {
      reviewId: rev._id,
      employeeId: rev.employeeId?._id,
      name: rev.employeeId?.name || 'Unknown',
      employeeCode: rev.employeeId?.employeeCode,
      avatar: rev.employeeId?.avatar,
      department: rev.departmentId?.name || null
    };
    if (selfScore && mgrScore) {
      gaps.push({ ...person, selfScore, managerScore: mgrScore, gap: Number((selfScore - mgrScore).toFixed(2)) });
    }
    const best = finalRating ?? rev.finalAppraisal?.finalScore ?? mgrScore;
    if (best) performers.push({ ...person, score: best, finalized: !!finalRating });
  }

  performers.sort((a, b) => b.score - a.score);
  gaps.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));

  return {
    cycleId: cycle._id,
    title: cycle.title,
    totalReviews: reviews.length,
    finalizedCount: approved.length,
    averageFinalRating: avg(ratingDistribution.flatMap((d) => Array(d.count).fill(d.rating))),
    ratingDistribution,
    departmentAverages: Object.entries(dept).map(([department, d]) => ({
      department,
      selfAvg: avg(d.self),
      managerAvg: avg(d.manager),
      finalAvg: avg(d.final),
      finalizedCount: d.final.length
    })),
    selfVsManager: {
      averageGap: avg(gaps.map((g) => g.gap)),
      overRaters: gaps.filter((g) => g.gap >= 1).length,
      underRaters: gaps.filter((g) => g.gap <= -1).length,
      rows: gaps
    },
    topPerformers: performers.slice(0, 5),
    bottomPerformers: performers.length > 5 ? performers.slice(-5).reverse() : [],
    increments: {
      recommendedAvg: avg(recommended),
      approvedAvg: avg(approved),
      recommendedCount: recommended.length,
      approvedCount: approved.filter((v) => v > 0).length
    }
  };
};

export const remindCycle = async ({ id, user, ipAddress, userAgent }) => {
  const { cycle, reviews } = await loadCycleReviews(id);
  if (cycle.status !== 'Active') throw new ApiError(400, 'Reminders can only be sent for an active cycle');

  const selfUserIds = reviews
    .filter((r) => !r.selfReview?.submitted && r.employeeId?.userId)
    .map((r) => String(r.employeeId.userId));
  const managerMap = new Map();
  let unassigned = 0;
  for (const r of reviews.filter((x) => x.status === 'Manager_Review')) {
    if (r.managerId?.userId) {
      const key = String(r.managerId.userId);
      managerMap.set(key, (managerMap.get(key) || 0) + 1);
    } else unassigned++;
  }

  const selfIds = [...new Set(selfUserIds)];
  if (selfIds.length) {
    await notify(selfIds, {
      title: 'Self-review reminder',
      body: `Please submit your self-review for "${cycle.title}" by ${new Date(cycle.selfReviewDeadline).toDateString()}.`,
      type: 'performance',
      link: '/performance/my-review'
    });
  }
  for (const [managerUserId, count] of managerMap) {
    await notify(managerUserId, {
      title: 'Manager reviews waiting',
      body: `${count} review${count === 1 ? '' : 's'} in "${cycle.title}" ${count === 1 ? 'is' : 'are'} waiting for you.`,
      type: 'performance',
      link: '/performance/team-reviews'
    });
  }

  const result = { selfReminded: selfIds.length, managersReminded: managerMap.size, withoutManager: unassigned };
  await audit('REMIND', 'ReviewCycle', cycle._id, user, { details: result }, ipAddress, userAgent);
  return result;
};

// =========================================================================
// PEER FEEDBACK (19.6)
// =========================================================================

export const requestPeerFeedback = async ({ reviewId, peerEmployeeId, user, dataScope, ipAddress, userAgent }) => {
  const review = await Review.findOne({ _id: reviewId, isDeleted: false });
  if (!review) throw new ApiError(404, 'Performance Review not found');
  if (review.status === 'Finalized') throw new ApiError(400, 'Cannot request peer feedback on an already finalized appraisal');
  await loadCycleForWrite(review.cycleId);

  const actorEmp = await getActorEmp(user);
  const isSubject = actorEmp && sameId(review.employeeId, actorEmp._id);
  if (!isSubject && !(await canActAsManager(review, actorEmp, user, dataScope))) {
    throw new ApiError(403, 'Only the employee, their manager or HR can request peer feedback for this review');
  }

  if (String(review.employeeId) === String(peerEmployeeId)) {
    throw new ApiError(400, 'Employee cannot provide peer feedback for themselves');
  }
  const peerEmp = await Employee.findOne({ _id: peerEmployeeId, status: { $in: ELIGIBLE_STATUSES }, isDeleted: false });
  if (!peerEmp) throw new ApiError(404, 'Peer employee not found or inactive');

  if (review.peerFeedbacks.some((p) => String(p.peerEmployeeId) === String(peerEmployeeId))) {
    throw new ApiError(409, 'Peer feedback already requested from this employee');
  }
  if (review.peerFeedbacks.length >= MAX_PEERS) {
    throw new ApiError(400, `A review can have at most ${MAX_PEERS} peer reviewers`);
  }

  review.peerFeedbacks.push({ peerEmployeeId, requestedBy: user._id, requestedAt: new Date(), submitted: false });
  await review.save();

  if (peerEmp.userId) {
    await notify(peerEmp.userId, {
      title: 'Peer feedback requested',
      body: 'You have been asked to give confidential feedback on a colleague.',
      type: 'performance',
      link: '/performance/my-review'
    });
  }

  await audit('REQUEST_PEER_FEEDBACK', 'Review', review._id, user, { details: { peerEmployeeId } }, ipAddress, userAgent);
  return review;
};

/** Requests addressed to the current employee (their inbox). */
export const getMyPeerRequests = async ({ user }) => {
  const actorEmp = await getActorEmp(user);
  if (!actorEmp) return [];

  const reviews = await Review.find({ 'peerFeedbacks.peerEmployeeId': actorEmp._id, isDeleted: false })
    .select('employeeId designationId departmentId cycleId peerFeedbacks status')
    .populate('employeeId', 'name employeeCode avatar')
    .populate('designationId', 'title')
    .populate('departmentId', 'name')
    .populate('cycleId', 'title status managerReviewDeadline')
    .sort({ updatedAt: -1 })
    .lean();

  return reviews.flatMap((r) =>
    r.peerFeedbacks
      .filter((p) => sameId(p.peerEmployeeId, actorEmp._id))
      .map((p) => ({
        requestId: p._id,
        reviewId: r._id,
        subject: r.employeeId,
        designation: r.designationId?.title || null,
        department: r.departmentId?.name || null,
        cycle: r.cycleId,
        requestedAt: p.requestedAt,
        dueDate: r.cycleId?.managerReviewDeadline || null,
        submitted: p.submitted,
        submittedAt: p.submittedAt || null,
        rating: p.rating ?? null,
        comments: p.comments || '',
        canSubmit: !p.submitted && r.status !== 'Finalized' && r.cycleId?.status === 'Active'
      }))
  );
};

export const submitPeerFeedback = async ({ requestId, rating, comments, user, ipAddress, userAgent }) => {
  const actorEmp = await getActorEmp(user);
  if (!actorEmp) throw new ApiError(403, 'Only company employees can submit peer feedback');

  const review = await Review.findOne({ 'peerFeedbacks._id': requestId, isDeleted: false });
  if (!review) throw new ApiError(404, 'Peer feedback request not found');
  if (review.status === 'Finalized') throw new ApiError(400, 'Cannot submit peer feedback on an already finalized appraisal');
  await loadCycleForWrite(review.cycleId);

  const peerItem = review.peerFeedbacks.id(requestId);
  if (!sameId(peerItem.peerEmployeeId, actorEmp._id)) {
    throw new ApiError(403, 'You are not authorized to fulfill this peer feedback request');
  }
  if (peerItem.submitted) throw new ApiError(400, 'You have already submitted this feedback');

  peerItem.rating = rating;
  peerItem.comments = comments;
  peerItem.submitted = true;
  peerItem.submittedAt = new Date();
  await review.save();

  await audit('SUBMIT_PEER_FEEDBACK', 'Review', review._id, user, { details: { rating } }, ipAddress, userAgent);
  return { message: 'Peer feedback submitted successfully' };
};

// =========================================================================
// HISTORY (19.8)
// =========================================================================

export const getEmployeePerformanceHistory = async ({ employeeId, user, dataScope }) => {
  const actorEmp = await getActorEmp(user);

  if (dataScope !== 'all') {
    const isSelf = actorEmp && String(actorEmp._id) === String(employeeId);
    if (!isSelf) {
      if (dataScope === 'own' || !actorEmp) {
        throw new ApiError(403, 'You do not have permission to view this employee appraisal history');
      }
      const target = await Employee.findById(employeeId).select('departmentId managerId').lean();
      const headed = await Department.exists({ _id: target?.departmentId, headId: user._id });
      const allowed = target && (sameId(target.departmentId, actorEmp.departmentId) || sameId(target.managerId, actorEmp._id) || headed);
      if (!allowed) throw new ApiError(403, 'You can only view appraisal history for your team');
    }
  }

  return Review.find({ employeeId, status: 'Finalized', isDeleted: false })
    .select('-peerFeedbacks')
    .populate('cycleId', 'title periodType periodQuarter periodYear startDate endDate')
    .populate('designationId', 'title')
    .populate('departmentId', 'name')
    .populate('finalAppraisal.finalizedBy', USER_FIELDS)
    .sort({ 'finalAppraisal.finalizedAt': -1, createdAt: -1 });
};

// =========================================================================
// REVIEWS QUERY & SCOPING
// =========================================================================

export const getReviews = async ({ query = {}, user, dataScope }) => {
  const actorEmp = await getActorEmp(user);
  const filter = { isDeleted: false };
  if (query.cycleId) filter.cycleId = query.cycleId;
  if (query.status) filter.status = query.status;
  if (query.departmentId) filter.departmentId = query.departmentId;

  if (query.mine === 'true' || query.mine === true) {
    if (!actorEmp) return [];
    filter.employeeId = actorEmp._id;
  } else {
    Object.assign(filter, await reviewScopeFilter(user, dataScope, actorEmp));
  }

  const reviews = await populateReview(Review.find(filter)).sort({ createdAt: -1 });
  return reviews.map((r) => anonymizeForSubject(r, actorEmp));
};

export const getReviewById = async ({ id, user, dataScope }) => {
  const actorEmp = await getActorEmp(user);
  const scope = await reviewScopeFilter(user, dataScope, actorEmp);
  const review = await populateReview(Review.findOne({ _id: id, isDeleted: false, ...scope }))
    .populate('peerFeedbacks.peerEmployeeId', 'name employeeCode avatar');

  if (!review) {
    const exists = await Review.exists({ _id: id, isDeleted: false });
    throw new ApiError(exists ? 403 : 404, exists ? 'Forbidden: this review is outside your access' : 'Performance Review not found');
  }
  return anonymizeForSubject(review, actorEmp);
};

