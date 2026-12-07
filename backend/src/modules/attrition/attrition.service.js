/**
 * @file attrition.service.js
 * @description Attrition Prediction (M17): scoring runs, scoped reads, trends, AI insight,
 * retention actions, model settings and the accuracy backtest.
 *
 * Access: routes check attrition.view / attrition.manage; every function here narrows data to
 * the caller's permission scope (scopedEmployeeIds). Model settings and the backtest need scope 'all'.
 */

import mongoose from 'mongoose';
import { AttritionScore } from '../../models/attritionScore.model.js';
import { AttritionSnapshot } from '../../models/attritionSnapshot.model.js';
import { RetentionAction } from '../../models/retentionAction.model.js';
import { Employee } from '../../models/employee.model.js';
import { Department } from '../../models/department.model.js';
import { User } from '../../models/user.model.js';
import { Role } from '../../models/role.model.js';
import Resignation from '../../models/resignation.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { notify } from '../../services/notify.service.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { getAvailableProviders } from '../../services/ai.service.js';
import { scopedEmployeeIds } from '../../utils/scopedEmployees.js';
import { userHasPermission } from '../leaves/leave.service.js';
import { SIGNALS, collectSignals, scoreSignals, getModel, saveModel } from './attrition.engine.js';
import { generateInsight } from './attrition.ai.js';

const DAY = 86400000;
const idStr = (v) => String(v?._id || v);
const oid = (v) => new mongoose.Types.ObjectId(idStr(v));
// Notes are plain text: drop script blocks with their content, then any other tags
const stripHtml = (v) =>
  String(v || '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]*>?/gm, '')
    .trim();
const escapeRegex = (s) => (typeof s === 'string' ? s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '');
const utcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const ELIGIBLE = ['Active', 'Probation', 'Notice'];
const ALERT_LEVELS = ['High', 'Leaving'];

const EMP_FIELDS = 'name employeeCode avatar email status designationId departmentId managerId joiningDate userId';

const requireAll = (scope) => {
  if (scope !== 'all') throw new ApiError(403, 'This needs company-wide attrition access (scope: all).');
};

/** Mongo filter on employeeId for the caller's scope ({} when unrestricted). */
const scopeFilter = async (user, scope, field = 'employeeId') => {
  const ids = await scopedEmployeeIds(user, scope);
  return ids ? { [field]: { $in: ids } } : {};
};

const assertInScope = async (employeeId, user, scope) => {
  const ids = await scopedEmployeeIds(user, scope);
  if (ids && !ids.some((id) => idStr(id) === idStr(employeeId))) {
    throw new ApiError(403, 'Access denied: this employee is outside your attrition access scope.');
  }
};

const displayNameOf = async (userId) => {
  const u = await User.findById(userId).select('email employeeId').populate('employeeId', 'name').lean();
  return u?.employeeId?.name || u?.email?.split('@')[0] || 'HR';
};

// ─── recalculation ────────────────────────────────────────────────────────

let running = false;

/** Users who should hear about a new High / Leaving employee. */
const alertRecipients = async (employee) => {
  const roles = await Role.find({
    $or: [
      { name: 'Super Admin' },
      { permissions: { $elemMatch: { action: { $in: ['attrition.view', 'manage'] }, scope: 'all' } } }
    ]
  }).select('_id').lean();
  const companyWide = await User.find({ roles: { $in: roles.map((r) => r._id) }, isActive: true, isDeleted: { $ne: true } })
    .select('_id')
    .lean();
  const ids = new Set(companyWide.map((u) => idStr(u._id)));

  // The employee's manager and department head, if they can see attrition at all
  const local = [];
  if (employee.managerId) {
    const mgr = await Employee.findById(employee.managerId).select('userId').lean();
    if (mgr?.userId) local.push(mgr.userId);
  }
  if (employee.departmentId) {
    const dept = await Department.findById(employee.departmentId).select('headId').lean();
    if (dept?.headId) local.push(dept.headId);
  }
  if (local.length) {
    const users = await User.find({ _id: { $in: local }, isActive: true }).populate('roles').lean();
    users.filter((u) => userHasPermission(u, 'attrition.view')).forEach((u) => ids.add(idStr(u._id)));
  }
  return [...ids];
};

/**
 * Scores every eligible employee in scope, writes scores + today's snapshot, removes scores of
 * people who left, and alerts on new High / Leaving.
 */
export const recalculate = async ({ user = null, scope = 'all' } = {}) => {
  if (running) throw new ApiError(409, 'A risk recalculation is already running. Please wait a moment.');
  running = true;
  try {
    const ids = user ? await scopedEmployeeIds(user, scope) : null;
    const inScope = ids ? { _id: { $in: ids } } : {};
    const employees = await Employee.find({ ...inScope, isDeleted: { $ne: true }, status: { $in: ELIGIBLE } })
      .select('name employeeCode status departmentId managerId joiningDate userId')
      .lean();

    const model = await getModel();
    const signals = await collectSignals(employees);
    const previous = new Map(
      (await AttritionScore.find({ employeeId: { $in: employees.map((e) => e._id) } }).select('employeeId riskScore riskLevel').lean()).map(
        (p) => [idStr(p.employeeId), p]
      )
    );

    const now = new Date();
    const day = utcDay(now);
    const scoreOps = [];
    const snapOps = [];
    const newlyAlerting = [];
    const counts = { High: 0, Medium: 0, Low: 0, Leaving: 0 };

    for (const e of employees) {
      const r = scoreSignals(signals.get(idStr(e._id)), model, now.getTime());
      const prev = previous.get(idStr(e._id));
      counts[r.riskLevel] += 1;
      if (ALERT_LEVELS.includes(r.riskLevel) && !ALERT_LEVELS.includes(prev?.riskLevel)) newlyAlerting.push({ e, r });

      scoreOps.push({
        updateOne: {
          filter: { employeeId: e._id },
          update: {
            $set: {
              departmentId: e.departmentId || null,
              managerId: e.managerId || null,
              riskScore: r.riskScore,
              riskLevel: r.riskLevel,
              breakdown: r.breakdown,
              factors: r.factors,
              topFactors: r.topFactors,
              modelVersion: model.version,
              calculatedAt: now,
              previousScore: prev ? prev.riskScore : null,
              previousLevel: prev ? prev.riskLevel : null
            }
          },
          upsert: true
        }
      });
      snapOps.push({
        updateOne: {
          filter: { employeeId: e._id, day },
          update: {
            $set: {
              departmentId: e.departmentId || null,
              managerId: e.managerId || null,
              riskScore: r.riskScore,
              riskLevel: r.riskLevel,
              breakdown: r.breakdown,
              modelVersion: model.version
            }
          },
          upsert: true
        }
      });
    }
    if (scoreOps.length) await AttritionScore.bulkWrite(scoreOps, { ordered: false });
    if (snapOps.length) await AttritionSnapshot.bulkWrite(snapOps, { ordered: false });

    // People who left (or were deleted) no longer get a live score; their snapshots stay
    const eligibleIds = employees.map((e) => e._id);
    const staleFilter = ids ? { employeeId: { $in: ids, $nin: eligibleIds } } : { employeeId: { $nin: eligibleIds } };
    const { deletedCount: removedCount } = await AttritionScore.deleteMany(staleFilter);

    for (const { e, r } of newlyAlerting) {
      try {
        const recipients = await alertRecipients(e);
        if (!recipients.length) continue;
        const score = await AttritionScore.findOne({ employeeId: e._id }).select('_id').lean();
        await notify(recipients, {
          module: 'attrition',
          priority: r.riskLevel === 'Leaving' ? 'high' : 'urgent',
          title: r.riskLevel === 'Leaving' ? `${e.name} is leaving` : `${e.name} is now at high flight risk`,
          body:
            r.riskLevel === 'Leaving'
              ? 'A resignation is in progress. Plan the handover and an exit conversation.'
              : `Risk score ${r.riskScore}/100. Top driver: ${r.topFactors[0] || 'see profile'}.`,
          link: `/attrition/employees/${score?._id || ''}`
        });
      } catch (err) {
        console.warn(`[attrition] alert skipped for ${e._id}: ${err.message}`);
      }
    }

    return {
      evaluatedCount: employees.length,
      highRiskCount: counts.High,
      mediumRiskCount: counts.Medium,
      lowRiskCount: counts.Low,
      leavingCount: counts.Leaving,
      removedCount,
      newAlerts: newlyAlerting.length,
      modelVersion: model.version,
      calculatedAt: now
    };
  } finally {
    running = false;
  }
};

/** Kept for the cron job and older callers. */
export const runWeeklyAttritionScoring = () => recalculate();

/** Recomputes (and stores) one employee's score. */
export const calculateEmployeeRisk = async (employeeId) => {
  const e = await Employee.findById(employeeId).select('name employeeCode status departmentId managerId joiningDate userId isDeleted').lean();
  if (!e || e.isDeleted || !ELIGIBLE.includes(e.status)) return null;
  const model = await getModel();
  const r = scoreSignals((await collectSignals([e])).get(idStr(e._id)), model);
  return AttritionScore.findOneAndUpdate(
    { employeeId: e._id },
    {
      $set: {
        departmentId: e.departmentId || null,
        managerId: e.managerId || null,
        riskScore: r.riskScore,
        riskLevel: r.riskLevel,
        breakdown: r.breakdown,
        factors: r.factors,
        topFactors: r.topFactors,
        modelVersion: model.version,
        calculatedAt: new Date()
      }
    },
    { upsert: true, new: true }
  ).lean();
};

// ─── reads ────────────────────────────────────────────────────────────────

const historyFor = async (employeeIds, weeks = 12) => {
  const since = new Date(Date.now() - weeks * 7 * DAY);
  const rows = await AttritionSnapshot.find({ employeeId: { $in: employeeIds }, day: { $gte: since } })
    .select('employeeId day riskScore riskLevel')
    .sort({ day: 1 })
    .lean();
  const map = new Map();
  rows.forEach((r) => {
    const k = idStr(r.employeeId);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push({ day: r.day, riskScore: r.riskScore, riskLevel: r.riskLevel });
  });
  return map;
};

const lastActionsFor = async (employeeIds) => {
  const rows = await RetentionAction.aggregate([
    { $match: { employeeId: { $in: employeeIds } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$employeeId',
        last: { $first: { type: '$type', status: '$status', dueDate: '$dueDate', createdAt: '$createdAt' } },
        open: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } }
      }
    }
  ]);
  return new Map(rows.map((r) => [idStr(r._id), { ...r.last, openCount: r.open }]));
};

export const getAttritionScores = async (query, user, scope) => {
  const { page = 1, limit = 10, departmentId, riskLevel, search, rising, sortBy = 'riskScore', sortOrder = 'desc' } = query;
  const match = await scopeFilter(user, scope);
  if (departmentId) match.departmentId = oid(departmentId);
  if (riskLevel) match.riskLevel = riskLevel;
  if (rising === 'true' || rising === true) match.$expr = { $gte: [{ $subtract: ['$riskScore', { $ifNull: ['$previousScore', '$riskScore'] }] }, 5] };
  if (search?.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    const found = await Employee.find({ $or: [{ name: rx }, { employeeCode: rx }, { email: rx }] }).distinct('_id');
    match.employeeId = match.employeeId ? { $in: found.filter((id) => match.employeeId.$in.some((x) => idStr(x) === idStr(id))) } : { $in: found };
  }

  const dir = sortOrder === 'asc' ? 1 : -1;
  const sort =
    sortBy === 'employeeName'
      ? { 'emp.name': dir }
      : sortBy === 'change'
        ? { change: dir, riskScore: -1 }
        : { [sortBy]: dir, _id: 1 };
  const numLimit = Number(limit);
  const skip = (Number(page) - 1) * numLimit;

  const [total, rows] = await Promise.all([
    AttritionScore.countDocuments(match),
    AttritionScore.aggregate([
      { $match: match },
      { $addFields: { change: { $subtract: ['$riskScore', { $ifNull: ['$previousScore', '$riskScore'] }] } } },
      { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'emp' } },
      { $unwind: { path: '$emp', preserveNullAndEmptyArrays: true } },
      { $sort: sort },
      { $skip: skip },
      { $limit: numLimit },
      { $lookup: { from: 'departments', localField: 'departmentId', foreignField: '_id', as: 'dept' } },
      { $lookup: { from: 'designations', localField: 'emp.designationId', foreignField: '_id', as: 'desig' } },
      { $project: { notes: 0, aiInsight: 0 } }
    ])
  ]);

  const empIds = rows.map((r) => r.employeeId);
  const [history, actions] = await Promise.all([historyFor(empIds, 12), lastActionsFor(empIds)]);
  const scores = rows.map(({ emp, dept, desig, ...r }) => ({
    ...r,
    employeeId: emp
      ? {
          _id: emp._id,
          name: emp.name,
          employeeCode: emp.employeeCode,
          avatar: emp.avatar,
          email: emp.email,
          status: emp.status,
          joiningDate: emp.joiningDate,
          designation: desig[0]?.title || ''
        }
      : r.employeeId,
    departmentId: dept[0] ? { _id: dept[0]._id, name: dept[0].name, code: dept[0].code } : r.departmentId,
    history: history.get(idStr(r.employeeId)) || [],
    lastAction: actions.get(idStr(r.employeeId)) || null
  }));

  return { scores, pagination: { page: Number(page), limit: numLimit, total, pages: Math.ceil(total / numLimit) || 1 } };
};

/** Accepts a score id or an employee id. */
const findScore = async (id) =>
  (await AttritionScore.findById(id)) || (await AttritionScore.findOne({ employeeId: id }));

export const getAttritionScoreById = async (id, user, scope) => {
  const doc = await findScore(id);
  if (!doc) throw new ApiError(404, 'Attrition risk score record not found.');
  await assertInScope(doc.employeeId, user, scope);
  const score = await AttritionScore.findById(doc._id)
    .populate({ path: 'employeeId', select: EMP_FIELDS, populate: [{ path: 'designationId', select: 'title' }, { path: 'managerId', select: 'name' }] })
    .populate('departmentId', 'name code')
    .lean();
  const [history, actions, model] = await Promise.all([
    historyFor([doc.employeeId], 26),
    RetentionAction.find({ employeeId: doc.employeeId }).sort({ createdAt: -1 }).populate('ownerId', 'email employeeId').lean(),
    getModel()
  ]);
  const ownerNames = await Promise.all(actions.map((a) => (a.ownerId ? displayNameOf(a.ownerId._id) : 'Unassigned')));
  return {
    ...score,
    history: history.get(idStr(doc.employeeId)) || [],
    actions: actions.map((a, i) => ({ ...a, ownerId: a.ownerId?._id || null, ownerName: ownerNames[i] })),
    model: { weights: model.weights, thresholds: model.thresholds, version: model.version }
  };
};

/** Weekly average risk from snapshots for a scope (and optional department / employee). */
const weeklyTrend = async (match, weeks = 12) => {
  const since = utcDay(new Date(Date.now() - weeks * 7 * DAY));
  const rows = await AttritionSnapshot.aggregate([
    { $match: { ...match, day: { $gte: since } } },
    {
      $group: {
        _id: { $dateTrunc: { date: '$day', unit: 'week', startOfWeek: 'monday' } },
        avg: { $avg: '$riskScore' },
        high: { $sum: { $cond: [{ $eq: ['$riskLevel', 'High'] }, 1, 0] } },
        leaving: { $sum: { $cond: [{ $eq: ['$riskLevel', 'Leaving'] }, 1, 0] } },
        n: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);
  return rows.map((r) => ({ week: r._id, avgRisk: Math.round(r.avg), high: r.high, leaving: r.leaving, count: r.n }));
};

export const getTrends = async ({ employeeId, departmentId, weeks = 12 }, user, scope) => {
  const match = await scopeFilter(user, scope);
  if (employeeId) {
    await assertInScope(employeeId, user, scope);
    match.employeeId = oid(employeeId);
  }
  if (departmentId) match.departmentId = oid(departmentId);
  return weeklyTrend(match, Math.min(Math.max(Number(weeks) || 12, 4), 52));
};

export const getSummary = async (user, scope) => {
  const match = await scopeFilter(user, scope);
  const actionMatch = await scopeFilter(user, scope);
  const now = new Date();

  const [levels, agg, factorAgg, movers, actionCounts, upcoming, trend, model, last] = await Promise.all([
    AttritionScore.aggregate([{ $match: match }, { $group: { _id: '$riskLevel', n: { $sum: 1 } } }]),
    AttritionScore.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          avg: { $avg: { $cond: [{ $eq: ['$riskLevel', 'Leaving'] }, null, '$riskScore'] } },
          rising: { $sum: { $cond: [{ $gte: [{ $subtract: ['$riskScore', { $ifNull: ['$previousScore', '$riskScore'] }] }, 5] }, 1, 0] } },
          newHigh: { $sum: { $cond: [{ $and: [{ $eq: ['$riskLevel', 'High'] }, { $ne: ['$previousLevel', 'High'] }] }, 1, 0] } },
          total: { $sum: 1 }
        }
      }
    ]),
    AttritionScore.aggregate([
      { $match: { ...match, riskLevel: { $ne: 'Leaving' } } },
      { $unwind: '$factors' },
      { $match: { 'factors.scored': { $ne: false } } },
      { $group: { _id: '$factors.key', label: { $first: '$factors.label' }, avgPoints: { $avg: '$factors.points' }, affected: { $sum: { $cond: [{ $gte: ['$factors.points', 3] }, 1, 0] } } } },
      { $sort: { avgPoints: -1 } }
    ]),
    AttritionScore.aggregate([
      { $match: { ...match, previousScore: { $ne: null } } },
      { $addFields: { change: { $subtract: ['$riskScore', '$previousScore'] } } },
      { $match: { change: { $ne: 0 } } },
      { $sort: { change: -1 } },
      { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'emp' } },
      { $project: { riskScore: 1, riskLevel: 1, previousScore: 1, change: 1, 'emp.name': 1, 'emp.avatar': 1, 'emp.employeeCode': 1 } }
    ]),
    RetentionAction.aggregate([
      { $match: actionMatch },
      {
        $group: {
          _id: null,
          open: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
          overdue: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'open'] }, { $lt: ['$dueDate', now] }, { $ne: ['$dueDate', null] }] }, 1, 0] } },
          done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } }
        }
      }
    ]),
    RetentionAction.find({ ...actionMatch, status: 'open', dueDate: { $ne: null } })
      .sort({ dueDate: 1 })
      .limit(6)
      .populate('employeeId', 'name avatar')
      .lean(),
    weeklyTrend(match, 12),
    getModel(),
    AttritionScore.findOne(match).sort({ calculatedAt: -1 }).select('calculatedAt').lean()
  ]);

  const distribution = { Low: 0, Medium: 0, High: 0, Leaving: 0 };
  levels.forEach((l) => (distribution[l._id] = l.n));
  const shapeMover = (m) => ({
    scoreId: m._id,
    name: m.emp?.[0]?.name || 'Employee',
    avatar: m.emp?.[0]?.avatar || '',
    employeeCode: m.emp?.[0]?.employeeCode || '',
    riskScore: m.riskScore,
    riskLevel: m.riskLevel,
    change: m.change
  });

  return {
    totals: {
      employees: agg[0]?.total || 0,
      avgRisk: Math.round(agg[0]?.avg || 0),
      high: distribution.High,
      leaving: distribution.Leaving,
      rising: agg[0]?.rising || 0,
      newHigh: agg[0]?.newHigh || 0,
      openActions: actionCounts[0]?.open || 0,
      overdueActions: actionCounts[0]?.overdue || 0,
      doneActions: actionCounts[0]?.done || 0
    },
    distribution,
    drivers: factorAgg.map((f) => ({ key: f._id, label: f.label, avgPoints: Math.round(f.avgPoints * 10) / 10, affected: f.affected })),
    moversUp: movers.filter((m) => m.change > 0).slice(0, 5).map(shapeMover),
    moversDown: movers.filter((m) => m.change < 0).slice(-5).reverse().map(shapeMover),
    upcomingActions: upcoming.map((a) => ({
      _id: a._id,
      type: a.type,
      note: a.note,
      dueDate: a.dueDate,
      overdue: a.dueDate < now,
      employee: { _id: a.employeeId?._id, name: a.employeeId?.name, avatar: a.employeeId?.avatar },
      scoreId: a.scoreId
    })),
    trend,
    lastCalculatedAt: last?.calculatedAt || null,
    model: { version: model.version, thresholds: model.thresholds },
    ai: { provider: getAvailableProviders()[0]?.name || null }
  };
};

export const getDepartmentRiskAnalytics = async (user, scope) => {
  const match = await scopeFilter(user, scope);
  const rows = await AttritionScore.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$departmentId',
        totalEmployees: { $sum: 1 },
        highRisk: { $sum: { $cond: [{ $eq: ['$riskLevel', 'High'] }, 1, 0] } },
        mediumRisk: { $sum: { $cond: [{ $eq: ['$riskLevel', 'Medium'] }, 1, 0] } },
        lowRisk: { $sum: { $cond: [{ $eq: ['$riskLevel', 'Low'] }, 1, 0] } },
        leaving: { $sum: { $cond: [{ $eq: ['$riskLevel', 'Leaving'] }, 1, 0] } },
        avg: { $avg: { $cond: [{ $eq: ['$riskLevel', 'Leaving'] }, null, '$riskScore'] } },
        prevAvg: { $avg: { $cond: [{ $eq: ['$riskLevel', 'Leaving'] }, null, '$previousScore'] } },
        ...Object.fromEntries(SIGNALS.map(({ key }) => [`sig_${key}`, { $avg: `$breakdown.${key}` }]))
      }
    },
    { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
    { $sort: { avg: -1 } }
  ]);
  return rows.map((r) => ({
    departmentId: r._id ? String(r._id) : null,
    departmentName: r.dept[0]?.name || 'No department',
    departmentCode: r.dept[0]?.code || '-',
    totalEmployees: r.totalEmployees,
    highRisk: r.highRisk,
    mediumRisk: r.mediumRisk,
    lowRisk: r.lowRisk,
    leaving: r.leaving,
    averageRiskScore: Math.round(r.avg || 0),
    change: r.prevAvg != null ? Math.round((r.avg || 0) - r.prevAvg) : null,
    signals: Object.fromEntries(SIGNALS.map(({ key }) => [key, Math.round((r[`sig_${key}`] || 0) * 10) / 10]))
  }));
};

// ─── AI insight ───────────────────────────────────────────────────────────

export const getInsight = async (id, user, scope, { force = false } = {}) => {
  const score = await findScore(id);
  if (!score) throw new ApiError(404, 'Attrition risk score record not found.');
  await assertInScope(score.employeeId, user, scope);
  const { insight, fresh } = await generateInsight(score.toObject(), { force });
  if (fresh) await AttritionScore.updateOne({ _id: score._id }, { $set: { aiInsight: insight } });
  return insight;
};

// ─── retention actions ────────────────────────────────────────────────────

const ownerOk = async (ownerId) => {
  const u = await User.findOne({ _id: ownerId, isActive: true, isDeleted: { $ne: true } }).populate('roles').lean();
  if (!u || !userHasPermission(u, 'attrition.view')) throw new ApiError(400, 'The owner must be an active user with attrition access.');
};

export const listOwners = async () => {
  const roles = await Role.find({
    $or: [{ name: 'Super Admin' }, { permissions: { $elemMatch: { action: { $in: ['attrition.view', 'attrition.manage', 'manage'] } } } }]
  }).distinct('_id');
  const users = await User.find({ roles: { $in: roles }, isActive: true, isDeleted: { $ne: true } })
    .select('email employeeId')
    .populate('employeeId', 'name avatar')
    .lean();
  return users
    .map((u) => ({ _id: u._id, name: u.employeeId?.name || u.email.split('@')[0], avatar: u.employeeId?.avatar || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

export const createAction = async (id, payload, user, scope) => {
  const score = await findScore(id);
  if (!score) throw new ApiError(404, 'Attrition score document not found.');
  await assertInScope(score.employeeId, user, scope);
  const note = stripHtml(payload.note);
  if (!note) throw new ApiError(400, 'Retention note content cannot be empty or purely HTML tags.');
  const ownerId = payload.ownerId || user._id;
  if (idStr(ownerId) !== idStr(user._id)) await ownerOk(ownerId);

  const action = await RetentionAction.create({
    employeeId: score.employeeId,
    departmentId: score.departmentId,
    scoreId: score._id,
    type: payload.type || payload.actionTaken || 'One-on-One Wellness Check',
    note,
    ownerId,
    dueDate: payload.dueDate || payload.followUpDate || null,
    riskAtCreation: score.riskScore,
    source: payload.source || 'manual',
    createdBy: user._id
  });
  await recordAuditLog({
    actor: user,
    action: 'ATTRITION_ACTION_CREATED',
    entity: 'Attrition',
    entityId: action._id,
    details: { employeeId: score.employeeId, type: action.type, dueDate: action.dueDate }
  });
  if (idStr(ownerId) !== idStr(user._id)) {
    notify([ownerId], {
      module: 'attrition',
      priority: 'normal',
      title: 'Retention action assigned to you',
      body: `${action.type}: ${note.slice(0, 90)}`,
      link: `/attrition/employees/${score._id}`
    }).catch(() => {});
  }
  return action;
};

/** Counts over the whole scoped (and owner-filtered) set, so KPI tiles don't depend on the page shown. */
const actionCounts = async (base) => {
  const now = new Date();
  const [open, overdue, done30, cancelled, drop] = await Promise.all([
    RetentionAction.countDocuments({ ...base, status: 'open' }),
    RetentionAction.countDocuments({ ...base, status: 'open', dueDate: { $lt: now } }),
    RetentionAction.countDocuments({ ...base, status: 'done', completedAt: { $gte: new Date(now.getTime() - 30 * DAY) } }),
    RetentionAction.countDocuments({ ...base, status: 'cancelled' }),
    // Risk at creation minus the employee's live score, over completed actions that have both
    RetentionAction.aggregate([
      { $match: { ...base, status: 'done', riskAtCreation: { $ne: null } } },
      { $lookup: { from: AttritionScore.collection.name, localField: 'employeeId', foreignField: 'employeeId', as: 's' } },
      { $unwind: '$s' },
      { $group: { _id: null, avg: { $avg: { $subtract: ['$riskAtCreation', '$s.riskScore'] } }, n: { $sum: 1 } } }
    ])
  ]);
  const done = await RetentionAction.countDocuments({ ...base, status: 'done' });
  return { open, overdue, done, done30, cancelled, avgRiskDrop: drop[0] ? Math.round(drop[0].avg * 10) / 10 : null, riskDropSample: drop[0]?.n || 0 };
};

export const listActions = async (query, user, scope) => {
  const base = await scopeFilter(user, scope);
  if (query.ownerId) base.ownerId = oid(query.ownerId);
  if (query.mine === 'true') base.ownerId = user._id;
  if (query.employeeId) base.employeeId = base.employeeId
    ? { $in: base.employeeId.$in.filter((x) => idStr(x) === idStr(query.employeeId)) }
    : oid(query.employeeId);

  const filter = { ...base };
  if (query.status) filter.status = query.status;
  if (query.overdue === 'true') Object.assign(filter, { status: 'open', dueDate: { $lt: new Date() } });

  const limit = Math.min(Number(query.limit) || 20, 500);
  const page = Math.max(1, Number(query.page) || 1);
  const [rows, total, counts] = await Promise.all([
    RetentionAction.find(filter)
      .sort({ status: 1, dueDate: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('employeeId', 'name avatar employeeCode')
      .populate('departmentId', 'name')
      .lean(),
    RetentionAction.countDocuments(filter),
    actionCounts(base)
  ]);
  const scoreRows = await AttritionScore.find({ employeeId: { $in: rows.map((r) => r.employeeId?._id).filter(Boolean) } })
    .select('employeeId riskScore riskLevel')
    .lean();
  const current = new Map(scoreRows.map((s) => [idStr(s.employeeId), s]));
  const owners = await Promise.all(rows.map((r) => displayNameOf(r.ownerId)));
  const now = Date.now();
  const actions = rows.map((r, i) => ({
    ...r,
    ownerName: owners[i],
    overdue: r.status === 'open' && r.dueDate && new Date(r.dueDate).getTime() < now,
    currentRisk: current.get(idStr(r.employeeId?._id)) || null
  }));
  return { actions, pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1, counts } };
};

export const updateAction = async (actionId, payload, user, scope) => {
  const action = await RetentionAction.findById(actionId);
  if (!action) throw new ApiError(404, 'Retention action not found.');
  await assertInScope(action.employeeId, user, scope);
  if (payload.ownerId && idStr(payload.ownerId) !== idStr(action.ownerId)) {
    await ownerOk(payload.ownerId);
    action.ownerId = payload.ownerId;
  }
  if (payload.dueDate !== undefined) action.dueDate = payload.dueDate;
  if (payload.note !== undefined) action.note = stripHtml(payload.note) || action.note;
  if (payload.outcome !== undefined) action.outcome = stripHtml(payload.outcome);
  if (payload.status && payload.status !== action.status) {
    action.status = payload.status;
    action.completedAt = payload.status === 'done' ? new Date() : null;
  }
  await action.save();
  await recordAuditLog({
    actor: user,
    action: 'ATTRITION_ACTION_UPDATED',
    entity: 'Attrition',
    entityId: action._id,
    details: { status: action.status }
  });
  return action;
};

/** Daily: remind owners of open actions due today or overdue, once per day. */
export const sendActionReminders = async () => {
  const startOfDay = utcDay();
  const endOfDay = new Date(startOfDay.getTime() + DAY);
  const due = await RetentionAction.find({
    status: 'open',
    dueDate: { $ne: null, $lt: endOfDay },
    $or: [{ lastReminderAt: null }, { lastReminderAt: { $lt: startOfDay } }]
  })
    .populate('employeeId', 'name')
    .lean();
  for (const a of due) {
    const overdue = new Date(a.dueDate) < startOfDay;
    await notify([a.ownerId], {
      module: 'attrition',
      priority: overdue ? 'high' : 'normal',
      title: overdue ? 'Retention action overdue' : 'Retention action due today',
      body: `${a.type} for ${a.employeeId?.name || 'an employee'}: ${a.note.slice(0, 80)}`,
      link: `/attrition/employees/${a.scoreId || ''}`
    }).catch(() => {});
  }
  if (due.length) await RetentionAction.updateMany({ _id: { $in: due.map((a) => a._id) } }, { $set: { lastReminderAt: new Date() } });
  return { reminded: due.length };
};

// Legacy notes API (old UI / tests): notes are now retention actions
const actionAsNote = (a, authorName) => ({
  _id: a._id,
  note: a.note,
  actionTaken: a.type,
  authorId: a.createdBy,
  authorName,
  followUpDate: a.dueDate,
  status: a.status,
  createdAt: a.createdAt
});

export const getRetentionNotes = async (id, user, scope) => {
  const score = await findScore(id);
  if (!score) throw new ApiError(404, 'Attrition score document not found.');
  await assertInScope(score.employeeId, user, scope);
  const actions = await RetentionAction.find({ employeeId: score.employeeId }).sort({ createdAt: 1 }).lean();
  const names = await Promise.all(actions.map((a) => displayNameOf(a.createdBy)));
  return [...(score.notes || []).map((n) => n.toObject?.() || n), ...actions.map((a, i) => actionAsNote(a, names[i]))];
};

export const addRetentionNote = async (id, payload, user, scope) => {
  await createAction(id, { ...payload, type: payload.actionTaken }, user, scope);
  const score = await findScore(id);
  return { ...score.toObject(), notes: await getRetentionNotes(id, user, scope) };
};

// ─── model settings + accuracy ────────────────────────────────────────────

export const getModelSettings = async (scope) => {
  requireAll(scope);
  const model = await getModel();
  return { ...model, signals: SIGNALS };
};

export const updateModelSettings = async (payload, user, scope) => {
  requireAll(scope);
  const model = await saveModel(payload, user._id);
  await recordAuditLog({
    actor: user,
    action: 'ATTRITION_MODEL_UPDATED',
    entity: 'Attrition',
    details: { version: model.version, weights: model.weights, thresholds: model.thresholds }
  });
  return { ...model, signals: SIGNALS };
};

/**
 * How well did past readings predict real exits? For each leaver in the last 12 months, take the
 * latest reading at least 14 days before they resigned (or left). For stayers, the reading closest
 * to 90 days ago. "Flagged" = High (strict) or High+Medium (broad).
 */
export const getBacktest = async (scope) => {
  requireAll(scope);
  const yearAgo = new Date(Date.now() - 365 * DAY);

  const resignations = await Resignation.find({ status: 'accepted', isDeleted: { $ne: true }, submissionDate: { $gte: yearAgo } })
    .select('employeeId submissionDate')
    .lean();
  const terminated = await Employee.find({ status: { $in: ['Resigned', 'Terminated'] }, updatedAt: { $gte: yearAgo } })
    .select('_id updatedAt')
    .lean();
  const cutoffs = new Map();
  resignations.forEach((r) => cutoffs.set(idStr(r.employeeId), new Date(r.submissionDate)));
  terminated.forEach((t) => {
    if (!cutoffs.has(idStr(t._id))) cutoffs.set(idStr(t._id), new Date(t.updatedAt));
  });

  const leavers = [];
  for (const [empId, cutoff] of cutoffs) {
    const snap = await AttritionSnapshot.findOne({
      employeeId: empId,
      riskLevel: { $ne: 'Leaving' },
      day: { $lte: new Date(cutoff.getTime() - 14 * DAY) }
    })
      .sort({ day: -1 })
      .lean();
    if (snap) leavers.push(snap);
  }

  const stayerIds = await Employee.find({ status: { $in: ['Active', 'Probation'] }, isDeleted: { $ne: true } }).distinct('_id');
  const target = new Date(Date.now() - 90 * DAY);
  const stayers = await AttritionSnapshot.aggregate([
    { $match: { employeeId: { $in: stayerIds }, riskLevel: { $ne: 'Leaving' }, day: { $lte: target } } },
    { $sort: { day: -1 } },
    { $group: { _id: '$employeeId', riskLevel: { $first: '$riskLevel' }, riskScore: { $first: '$riskScore' } } }
  ]);

  const evaluate = (flagged) => {
    const tp = leavers.filter((s) => flagged.includes(s.riskLevel)).length;
    const fn = leavers.length - tp;
    const fp = stayers.filter((s) => flagged.includes(s.riskLevel)).length;
    const tn = stayers.length - fp;
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
    return { tp, fn, fp, tn, precision: pct(tp, tp + fp), recall: pct(tp, tp + fn), accuracy: pct(tp + tn, tp + tn + fp + fn) };
  };

  const byLevel = ['Low', 'Medium', 'High'].map((level) => ({
    level,
    leavers: leavers.filter((s) => s.riskLevel === level).length,
    stayers: stayers.filter((s) => s.riskLevel === level).length
  }));

  return {
    sample: { leavers: leavers.length, stayers: stayers.length, exitsWithoutHistory: cutoffs.size - leavers.length },
    enoughData: leavers.length >= 5 && stayers.length >= 10,
    strict: evaluate(['High']),
    broad: evaluate(['High', 'Medium']),
    byLevel,
    avgScoreLeavers: leavers.length ? Math.round(leavers.reduce((a, s) => a + s.riskScore, 0) / leavers.length) : null,
    avgScoreStayers: stayers.length ? Math.round(stayers.reduce((a, s) => a + s.riskScore, 0) / stayers.length) : null
  };
};
