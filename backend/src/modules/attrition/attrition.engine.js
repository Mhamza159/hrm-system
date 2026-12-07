/**
 * @file attrition.engine.js
 * @description Explainable flight-risk engine (M17).
 *
 * Two halves:
 * - collectSignals(employees): batch-loads every HR signal for a set of employees
 *   (one query per signal, not per employee).
 * - scoreSignals(signals, model): pure function. Each signal becomes a 0..1 value,
 *   points = value x weight; weights sum to 100, so the score is 0..100.
 *
 * Signals only count when the company actually produces that data (e.g. no
 * recognition in the whole org means "engagement" is neutral, not a penalty).
 */

import { Attendance } from '../../models/attendance.model.js';
import { Leave } from '../../models/leave.model.js';
import { SalaryStructure } from '../../models/salaryStructure.model.js';
import { EmployeeHistory } from '../../models/employeeHistory.model.js';
import Review from '../../models/review.model.js';
import Appreciation from '../../models/appreciation.model.js';
import Award from '../../models/award.model.js';
import SurveyResponse from '../../models/surveyResponse.model.js';
import Resignation from '../../models/resignation.model.js';
import { Employee } from '../../models/employee.model.js';
import { Setting } from '../../models/setting.model.js';

const DAY = 86400000;
const MONTH = 30.44 * DAY;
const clamp01 = (n) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
const idStr = (v) => String(v?._id || v);

export const SIGNALS = [
  { key: 'attendance', label: 'Attendance' },
  { key: 'compensation', label: 'Compensation' },
  { key: 'growth', label: 'Career growth' },
  { key: 'performance', label: 'Performance' },
  { key: 'engagement', label: 'Engagement' },
  { key: 'leavePattern', label: 'Leave pattern' },
  { key: 'tenure', label: 'Tenure stage' },
  { key: 'teamTurnover', label: 'Team turnover' }
];

export const DEFAULT_MODEL = {
  version: 1,
  weights: {
    attendance: 20,
    compensation: 18,
    growth: 14,
    performance: 14,
    engagement: 10,
    leavePattern: 8,
    tenure: 8,
    teamTurnover: 8
  },
  thresholds: { high: 60, medium: 35 }
};

const MODEL_KEY = 'attrition.model';

export const getModel = async () => {
  const s = await Setting.findOne({ key: MODEL_KEY }).lean();
  const v = s?.value || {};
  return {
    version: v.version || DEFAULT_MODEL.version,
    weights: { ...DEFAULT_MODEL.weights, ...(v.weights || {}) },
    thresholds: { ...DEFAULT_MODEL.thresholds, ...(v.thresholds || {}) },
    updatedAt: s?.updatedAt || null
  };
};

export const saveModel = async ({ weights, thresholds }, userId) => {
  const current = await getModel();
  const value = {
    version: current.version + 1,
    weights: { ...current.weights, ...weights },
    thresholds: { ...current.thresholds, ...thresholds }
  };
  await Setting.findOneAndUpdate(
    { key: MODEL_KEY },
    { key: MODEL_KEY, value, description: 'Attrition risk model weights and thresholds', updatedBy: userId },
    { upsert: true, new: true }
  );
  return getModel();
};

export const levelFor = (score, thresholds) =>
  score >= thresholds.high ? 'High' : score >= thresholds.medium ? 'Medium' : 'Low';

// ─── pure scoring ─────────────────────────────────────────────────────────

const months = (from, now) => (from ? Math.max(0, (now - new Date(from).getTime()) / MONTH) : null);

/**
 * @param {Object} s signals for one employee (shape built by collectSignals)
 * @param {Object} model { weights, thresholds, version }
 * @returns {{ riskScore, riskLevel, breakdown, factors, topFactors, confirmedLeaving }}
 */
export const scoreSignals = (s, model = DEFAULT_MODEL, now = Date.now()) => {
  const f = {}; // key -> { value, detail }

  // Attendance: absences weigh more than late arrivals; a sharp rise vs the previous 90 days adds more
  {
    const abs = clamp01(s.absent90 / 4);
    const late = clamp01(s.late90 / 8);
    let value = 0.6 * abs + 0.4 * late;
    const rising = s.absent90 + s.late90 >= 3 && s.absent90 + s.late90 >= 2 * (s.absentPrev90 + s.latePrev90) + 2;
    if (rising) value += 0.2;
    f.attendance = {
      value: clamp01(value),
      detail: `${s.absent90} absences and ${s.late90} late arrivals in the last 90 days${
        rising ? ` (up from ${s.absentPrev90 + s.latePrev90} in the 90 days before)` : ''
      }`
    };
  }

  // Compensation: months since the last raise; underpaid top performers are a classic flight risk
  {
    const m = months(s.lastRaiseAt, now) ?? 0;
    let value = clamp01((m - 9) / 15); // starts counting after 9 months, maxes at 24
    const topPerformer = s.lastRating >= 4;
    if (topPerformer && m >= 12) value = clamp01(value * 1.3 + 0.1);
    f.compensation = {
      value,
      detail: `${Math.round(m)} months since the last salary increase${topPerformer && m >= 12 ? ' (rated a top performer)' : ''}`
    };
  }

  // Career growth: months since the last promotion or transfer (or since joining)
  {
    const m = months(s.lastMoveAt, now) ?? 0;
    f.growth = {
      value: clamp01((m - 18) / 24), // starts after 18 months, maxes at 42
      detail: `${Math.round(m)} months without a promotion or role change`
    };
  }

  // Performance: low or falling rating, or an appraisal that is overdue
  {
    let value = 0;
    const parts = [];
    if (s.lastRating != null) {
      if (s.lastRating <= 2) value = 1;
      else if (s.lastRating <= 2.5) value = 0.8;
      else if (s.lastRating <= 3) value = 0.4;
      parts.push(`latest rating ${s.lastRating.toFixed(1)}/5`);
      if (s.prevRating != null && s.prevRating - s.lastRating >= 1) {
        value += 0.3;
        parts.push(`down from ${s.prevRating.toFixed(1)}`);
      }
      const since = months(s.lastReviewAt, now);
      if (since != null && since > 15) {
        value = Math.max(value, 0.5);
        parts.push(`last appraisal ${Math.round(since)} months ago`);
      }
    } else if (s.orgHasReviews && (months(s.joiningDate, now) ?? 0) >= 9) {
      value = 0.5;
      parts.push('no completed appraisal yet');
    } else {
      parts.push('Not scored: no appraisal data yet');
    }
    f.performance = { value: clamp01(value), scored: s.lastRating != null || value > 0, detail: parts.join(', ') };
  }

  // Engagement: recognition and survey participation lower risk; only scored if the org uses them
  {
    if (!s.orgUsesRecognition && !s.orgUsesSurveys) {
      f.engagement = { value: 0, scored: false, detail: 'Not scored: no recognition or survey activity in the company yet' };
    } else {
      let value = 0.6;
      const parts = [];
      if (s.orgUsesRecognition) {
        if (s.recognition180 > 0) value -= Math.min(0.5, 0.25 * s.recognition180);
        parts.push(`${s.recognition180} recognitions in 6 months`);
      }
      if (s.orgUsesSurveys) {
        if (s.surveys180 > 0) value -= 0.2;
        parts.push(s.surveys180 > 0 ? 'answered recent surveys' : 'skipped recent surveys');
      }
      f.engagement = { value: clamp01(value), detail: parts.join(', ') };
    }
  }

  // Leave pattern: single-day leaves stuck to weekends, or a spike vs the previous 90 days
  {
    const bridge = clamp01(s.bridgeLeaves90 / 3);
    const spike = s.leaveDays90 >= 4 && s.leaveDays90 >= 2 * s.leaveDaysPrev90 ? 0.6 : 0;
    const value = Math.max(bridge, spike);
    const parts = [`${s.leaveDays90} leave days in 90 days`];
    if (s.bridgeLeaves90) parts.push(`${s.bridgeLeaves90} single days next to a weekend`);
    if (spike) parts.push(`up from ${s.leaveDaysPrev90}`);
    f.leavePattern = { value, detail: parts.join(', ') };
  }

  // Tenure stage: risk is highest in the first months and around the 2-4 year mark
  {
    const m = months(s.joiningDate, now) ?? 0;
    const value = m < 6 ? 0.7 : m < 12 ? 0.5 : m < 24 ? 0.3 : m < 48 ? 0.5 : 0.2;
    const label = m < 12 ? 'first year' : m < 24 ? 'settled' : m < 48 ? '2-4 year mark' : 'long tenure';
    f.tenure = { value: s.isProbation ? Math.max(value, 0.7) : value, detail: `${Math.round(m)} months in the company (${s.isProbation ? 'on probation' : label})` };
  }

  // Team turnover: colleagues who resigned recently (same manager or department)
  {
    const rate = s.teamSize > 1 ? s.peerExits180 / (s.teamSize - 1) : 0;
    let value = clamp01(rate / 0.15); // 15% of the team leaving in 6 months is the ceiling
    if (s.managerLeaving) value = clamp01(value + 0.4);
    f.teamTurnover = {
      value,
      detail: `${s.peerExits180} colleague${s.peerExits180 === 1 ? '' : 's'} resigned in 6 months${s.managerLeaving ? ', and their manager is leaving' : ''}`
    };
  }

  // Signals without data are left out and the rest are scaled up, so missing data neither
  // inflates nor deflates the score
  const weights = model.weights;
  const available = SIGNALS.reduce((a, { key }) => a + (f[key].scored === false ? 0 : Number(weights[key]) || 0), 0) || 1;
  const scale = 100 / available;
  const factors = SIGNALS.map(({ key, label }) => {
    const scored = f[key].scored !== false;
    const weight = scored ? Math.round((Number(weights[key]) || 0) * scale * 10) / 10 : 0;
    const points = Math.round(f[key].value * weight * 10) / 10;
    return { key, label, value: Math.round(f[key].value * 100) / 100, weight, points, scored, detail: f[key].detail };
  });

  const breakdown = Object.fromEntries(factors.map((x) => [x.key, x.points]));
  const total = Math.round(Math.min(100, factors.reduce((a, x) => a + x.points, 0)));
  const confirmedLeaving = Boolean(s.isLeaving);
  const riskScore = confirmedLeaving ? 100 : total;
  const riskLevel = confirmedLeaving ? 'Leaving' : levelFor(total, model.thresholds);

  const ranked = [...factors].filter((x) => x.points >= 1).sort((a, b) => b.points - a.points);
  const topFactors = [
    ...(confirmedLeaving ? [`Resignation in progress: ${s.leavingDetail}`] : []),
    ...ranked.map((x) => `${x.label}: ${x.detail} (+${x.points})`)
  ];

  return { riskScore, riskLevel, breakdown, factors, topFactors, confirmedLeaving, modelScore: total };
};

// ─── batch signal collection ──────────────────────────────────────────────

const countBy = (rows, key = '_id') => new Map(rows.map((r) => [idStr(r[key]), r]));

/**
 * Loads every signal for the given employees in a fixed number of queries.
 * @param {Array} employees lean Employee docs (need _id, joiningDate, status, departmentId, managerId, userId)
 * @returns {Promise<Map<string, Object>>} employeeId -> signals
 */
export const collectSignals = async (employees, now = Date.now()) => {
  const ids = employees.map((e) => e._id);
  const d90 = new Date(now - 90 * DAY);
  const d180 = new Date(now - 180 * DAY);

  const [att, leaves, salaries, history, reviews, appreciations, awards, surveys, resignations, orgFlags] = await Promise.all([
    Attendance.aggregate([
      { $match: { employeeId: { $in: ids }, date: { $gte: d180 }, status: { $in: ['absent', 'late'] } } },
      {
        $group: {
          _id: '$employeeId',
          absent90: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'absent'] }, { $gte: ['$date', d90] }] }, 1, 0] } },
          late90: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'late'] }, { $gte: ['$date', d90] }] }, 1, 0] } },
          absentPrev90: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'absent'] }, { $lt: ['$date', d90] }] }, 1, 0] } },
          latePrev90: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'late'] }, { $lt: ['$date', d90] }] }, 1, 0] } }
        }
      }
    ]),
    Leave.find({ employeeId: { $in: ids }, status: { $in: ['approved', 'pending'] }, startDate: { $gte: d180 } })
      .select('employeeId startDate endDate days')
      .lean(),
    SalaryStructure.aggregate([
      { $match: { employeeId: { $in: ids } } },
      { $group: { _id: '$employeeId', last: { $max: '$effectiveFrom' } } }
    ]),
    EmployeeHistory.aggregate([
      { $match: { employeeId: { $in: ids }, eventType: { $in: ['Promotion', 'Transfer', 'Salary Revision'] } } },
      {
        $group: {
          _id: '$employeeId',
          lastRaise: { $max: { $cond: [{ $in: ['$eventType', ['Salary Revision', 'Promotion']] }, '$effectiveDate', null] } },
          lastMove: { $max: { $cond: [{ $in: ['$eventType', ['Promotion', 'Transfer']] }, '$effectiveDate', null] } }
        }
      }
    ]),
    Review.find({ employeeId: { $in: ids }, status: 'Finalized' })
      .select('employeeId finalAppraisal managerReview updatedAt createdAt')
      .sort({ 'finalAppraisal.finalizedAt': -1, updatedAt: -1 })
      .lean(),
    Appreciation.aggregate([
      { $match: { receiverId: { $in: ids }, isDeleted: { $ne: true }, createdAt: { $gte: d180 } } },
      { $group: { _id: '$receiverId', n: { $sum: 1 } } }
    ]),
    Award.find({ winnerId: { $in: ids }, status: { $in: ['announced', 'archived'] }, updatedAt: { $gte: d180 } }).select('winnerId').lean(),
    SurveyResponse.aggregate([
      { $match: { userId: { $in: employees.map((e) => e.userId).filter(Boolean) }, createdAt: { $gte: d180 } } },
      { $group: { _id: '$userId', n: { $sum: 1 } } }
    ]),
    Resignation.find({
      isDeleted: { $ne: true },
      status: { $in: ['submitted', 'accepted'] },
      submissionDate: { $gte: new Date(now - 365 * DAY) }
    })
      .select('employeeId status submissionDate officialLastWorkingDay intendedLastWorkingDay')
      .lean(),
    Promise.all([
      Appreciation.exists({ createdAt: { $gte: d180 } }),
      SurveyResponse.exists({ createdAt: { $gte: d180 } }),
      Review.exists({ status: 'Finalized' })
    ])
  ]);

  const attMap = countBy(att);
  const salMap = countBy(salaries);
  const histMap = countBy(history);
  const appMap = countBy(appreciations);
  const surveyMap = countBy(surveys);
  const awardCount = new Map();
  awards.forEach((a) => awardCount.set(idStr(a.winnerId), (awardCount.get(idStr(a.winnerId)) || 0) + 1));

  const reviewsBy = new Map();
  reviews.forEach((r) => {
    const k = idStr(r.employeeId);
    if (!reviewsBy.has(k)) reviewsBy.set(k, []);
    reviewsBy.get(k).push(r);
  });
  const ratingOf = (r) => {
    const v = r?.finalAppraisal?.finalRating ?? (r?.managerReview?.calculatedScore ? r.managerReview.calculatedScore / 20 : null);
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  const leavesBy = new Map();
  leaves.forEach((l) => {
    const k = idStr(l.employeeId);
    if (!leavesBy.has(k)) leavesBy.set(k, []);
    leavesBy.get(k).push(l);
  });

  // Active resignations make an employee "Leaving"; recent ones count as team turnover
  const activeResignation = new Map();
  const recentExits = [];
  resignations.forEach((r) => {
    if (['submitted', 'accepted'].includes(r.status)) activeResignation.set(idStr(r.employeeId), r);
    if (new Date(r.submissionDate).getTime() >= d180.getTime()) recentExits.push(idStr(r.employeeId));
  });
  // Team context needs every exiting employee's manager and department, not just the scored set
  const exitEmps = recentExits.length
    ? await Employee.find({ _id: { $in: recentExits } }).select('departmentId managerId').lean()
    : [];
  const teamSizes = await Employee.aggregate([
    { $match: { isDeleted: { $ne: true }, status: { $in: ['Active', 'Probation', 'Notice'] } } },
    { $group: { _id: '$departmentId', n: { $sum: 1 } } }
  ]);
  const deptSize = countBy(teamSizes);

  const [orgUsesRecognition, orgUsesSurveys, orgHasReviews] = orgFlags.map(Boolean);

  const out = new Map();
  for (const e of employees) {
    const k = idStr(e._id);
    const a = attMap.get(k) || {};
    const hist = histMap.get(k) || {};
    const myReviews = reviewsBy.get(k) || [];
    const myLeaves = leavesBy.get(k) || [];

    let leaveDays90 = 0;
    let leaveDaysPrev90 = 0;
    let bridgeLeaves90 = 0;
    myLeaves.forEach((l) => {
      const start = new Date(l.startDate);
      const days = Number(l.days) || 0;
      if (start >= d90) {
        leaveDays90 += days;
        const dow = start.getDay();
        if (days <= 1 && (dow === 1 || dow === 5)) bridgeLeaves90 += 1;
      } else {
        leaveDaysPrev90 += days;
      }
    });

    const lastRaiseCandidates = [hist.lastRaise, salMap.get(k)?.last].filter(Boolean).map((d) => new Date(d).getTime());
    const lastRaiseAt = lastRaiseCandidates.length ? new Date(Math.max(...lastRaiseCandidates)) : e.joiningDate || null;

    const peers = exitEmps.filter(
      (x) =>
        idStr(x._id) !== k &&
        ((e.managerId && idStr(x.managerId) === idStr(e.managerId)) || (e.departmentId && idStr(x.departmentId) === idStr(e.departmentId)))
    );
    const res = activeResignation.get(k);
    const lastWorkingDay = res?.officialLastWorkingDay || res?.intendedLastWorkingDay;

    out.set(k, {
      joiningDate: e.joiningDate || null,
      isProbation: e.status === 'Probation',
      absent90: a.absent90 || 0,
      late90: a.late90 || 0,
      absentPrev90: a.absentPrev90 || 0,
      latePrev90: a.latePrev90 || 0,
      leaveDays90,
      leaveDaysPrev90,
      bridgeLeaves90,
      lastRaiseAt,
      lastMoveAt: hist.lastMove || e.joiningDate || null,
      lastRating: ratingOf(myReviews[0]),
      prevRating: ratingOf(myReviews[1]),
      lastReviewAt: myReviews[0]?.finalAppraisal?.finalizedAt || myReviews[0]?.updatedAt || null,
      orgHasReviews,
      orgUsesRecognition,
      orgUsesSurveys,
      recognition180: (appMap.get(k)?.n || 0) + (awardCount.get(k) || 0),
      surveys180: e.userId ? surveyMap.get(idStr(e.userId))?.n || 0 : 0,
      teamSize: deptSize.get(idStr(e.departmentId))?.n || 1,
      peerExits180: peers.length,
      managerLeaving: Boolean(e.managerId && activeResignation.has(idStr(e.managerId))),
      isLeaving: Boolean(res) || e.status === 'Notice',
      leavingDetail: res
        ? `resignation ${res.status}${lastWorkingDay ? `, last working day ${new Date(lastWorkingDay).toISOString().slice(0, 10)}` : ''}`
        : 'serving notice period'
    });
  }
  return out;
};
