/**
 * @file chatbot.tools.js
 * @description Tools the HR assistant (M16) can call. Each tool declares the permission it needs;
 * a user only ever gets the tools their roles allow (PBAC), and no tool takes an employee id:
 * identity always comes from the signed-in user, team data from their permission scope.
 */

import { PolicyDoc } from '../../../models/policyDoc.model.js';
import { Policy } from '../../../models/policy.model.js';
import { UnansweredQuestion } from '../../../models/unanswered.model.js';
import { LeaveType } from '../../../models/leaveType.model.js';
import { Holiday } from '../../../models/holiday.model.js';
import { Attendance } from '../../../models/attendance.model.js';
import { Payslip } from '../../../models/payslip.model.js';
import { PayrollRun } from '../../../models/payrollRun.model.js';
import * as leaveService from '../../leaves/leave.service.js';
import { getEffectiveScopeForAction } from '../../../middlewares/checkPermission.js';
import { getEmployeeActiveAssets } from '../../assets/asset.service.js';
import { getMyAssignedTasks } from '../../onboarding/onboarding.service.js';

const { userHasPermission, normalizeToUtcMidnight } = leaveService;
const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null);
const roleNames = (user) => (user?.roles || []).map((r) => (typeof r === 'string' ? r : r?.name)).filter(Boolean);
const noProfile = { error: 'no_employee_profile', message: 'This account is not linked to an employee profile.' };

/* ------------------------------------------------------------ policy search */

const STOP_WORDS = new Set([
  'policy', 'policies', 'the', 'what', 'whats', 'regarding', 'rules', 'rule', 'about', 'is', 'are', 'in', 'for', 'company',
  'handbook', 'guidelines', 'and', 'with', 'from', 'this', 'that', 'does', 'have', 'has', 'tell', 'me', 'please', 'can',
  'you', 'how', 'many', 'much', 'our', 'any', 'kya', 'hai', 'hain', 'ki', 'ka', 'ke', 'ko', 'mein', 'main', 'batao',
  'bataein', 'mujhe', 'humari', 'hamari', 'kitna', 'kitni', 'kitne', 'konsi', 'kaun', 'kaise', 'kese', 'hota', 'hoti'
]);

export const searchTerms = (query) =>
  String(query || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

/** The ~400 characters of `text` with the most query terms in them */
export const bestSnippet = (text = '', terms = [], size = 400) => {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= size || terms.length === 0) return clean.slice(0, size) + (clean.length > size ? '…' : '');
  const lower = clean.toLowerCase();
  let best = 0;
  let bestScore = -1;
  for (let start = 0; start < lower.length; start += Math.floor(size / 4)) {
    const window = lower.slice(start, start + size);
    const score = terms.reduce((n, t) => n + (window.includes(t) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = start;
    }
  }
  return (best > 0 ? '…' : '') + clean.slice(best, best + size).trim() + (best + size < clean.length ? '…' : '');
};

/** Company Policies this user may read: Published, and in scope for their department / role */
const policyAudience = (ctx) => {
  const names = roleNames(ctx.user);
  const or = [{ scope: 'All Employees' }];
  if (ctx.employee?.departmentId) or.push({ scope: 'Department Specific', applicableDepartmentIds: ctx.employee.departmentId._id || ctx.employee.departmentId });
  if (names.length) or.push({ scope: 'Role Specific', applicableRoleNames: { $in: names } });
  if (names.some((n) => ['Super Admin', 'HR Manager', 'Department Manager'].includes(n))) or.push({ scope: 'Management Only' });
  return { status: 'Published', isDeleted: { $ne: true }, $or: or };
};

export async function searchPolicies({ query }, ctx) {
  const terms = searchTerms(query);
  if (terms.length === 0) return { found: false, results: [], message: 'Ask about a specific topic, e.g. probation or overtime.' };
  const pattern = terms.map(escapeRegex).join('|');

  const textFirst = async (Model, filter, textFields, limit) => {
    let docs = await Model.find({ ...filter, $text: { $search: terms.join(' ') } }, { score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .lean()
      .catch(() => []);
    if (!docs.length) {
      docs = await Model.find({ ...filter, $or: textFields.map((f) => ({ [f]: { $regex: pattern, $options: 'i' } })) })
        .limit(limit)
        .lean();
    }
    return docs;
  };

  const audience = policyAudience(ctx);
  const [policies, docs, faqs] = await Promise.all([
    // $and keeps the audience $or separate from the regex-fallback $or
    textFirst(Policy, { $and: [audience] }, ['title', 'description', 'content'], 3),
    textFirst(PolicyDoc, { isActive: true, isDeleted: false }, ['title', 'extractedText'], 2),
    UnansweredQuestion.find({ status: 'Answered', shareAsFaq: true, $or: [{ question: { $regex: pattern, $options: 'i' } }, { answer: { $regex: pattern, $options: 'i' } }] })
      .sort({ answeredAt: -1 })
      .limit(2)
      .lean()
  ]);

  const results = [
    ...policies.map((p) => ({
      kind: 'policy',
      refId: p._id,
      title: p.title,
      category: p.policyCode || 'Company policy',
      snippet: bestSnippet(`${p.description || ''} ${p.content || ''}`, terms),
      link: '/policies/my-policies'
    })),
    ...docs.map((d) => ({
      kind: 'document',
      refId: d._id,
      policyDocId: d._id,
      title: d.title,
      category: d.category,
      snippet: bestSnippet(d.extractedText || d.description, terms),
      link: d.fileUrl || null
    })),
    ...faqs.map((f) => ({
      kind: 'faq',
      refId: f._id,
      title: f.question.slice(0, 120),
      category: 'Answered by HR',
      snippet: f.answer.slice(0, 400),
      link: null
    }))
  ];

  return results.length
    ? { found: true, results }
    : { found: false, results: [], message: `No published policy or handbook entry covers "${query}".` };
}

/* ------------------------------------------------------------- own records */

export async function getMyLeaveBalance(_args, ctx) {
  if (!ctx.employee) return noProfile;
  const data = await leaveService.getEmployeeLeaveBalance(ctx.employee._id);
  return {
    year: data.year,
    balances: data.balances.map((b) => ({
      leaveType: b.leaveType?.name || 'Leave',
      code: b.leaveType?.code || '',
      entitledDays: b.totalEntitlement,
      usedDays: b.usedDays,
      pendingDays: b.pendingDays,
      availableDays: b.availableDays
    }))
  };
}

export async function getMyLeaves({ status } = {}, ctx) {
  if (!ctx.employee) return noProfile;
  const { items } = await leaveService.getMyLeaves(ctx.employee._id, { status: status || 'all', limit: 6 });
  return {
    leaves: items.map((l) => ({
      leaveType: l.leaveTypeId?.name || 'Leave',
      from: iso(l.startDate),
      to: iso(l.endDate),
      days: l.days,
      halfDay: l.halfDay !== 'none' ? l.halfDay : undefined,
      status: l.status
    }))
  };
}

export async function getUpcomingHolidays(_args, _ctx) {
  const today = normalizeToUtcMidnight(new Date());
  const holidays = await Holiday.find({ isActive: true, date: { $gte: today } }).sort({ date: 1 }).limit(6).lean();
  return { holidays: holidays.map((h) => ({ name: h.name, date: iso(h.date), day: fmt(h.date), daysAway: Math.round((new Date(h.date) - today) / DAY) })) };
}

export async function getMyAttendance(_args, ctx) {
  if (!ctx.employee) return noProfile;
  const today = normalizeToUtcMidnight(new Date());
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const rows = await Attendance.find({ employeeId: ctx.employee._id, date: { $gte: monthStart, $lte: today } }).lean();
  const todayRow = rows.find((r) => new Date(r.date).getTime() === today.getTime());
  const count = (s) => rows.filter((r) => r.status === s).length;
  const minutes = rows.reduce((n, r) => n + (r.workDurationMinutes || 0), 0);
  const time = (d) => (d ? new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' }) : null);
  return {
    today: todayRow
      ? { status: todayRow.status, checkIn: time(todayRow.checkIn), checkOut: time(todayRow.checkOut) }
      : { status: 'not_marked', checkIn: null, checkOut: null },
    month: `${MONTHS[today.getUTCMonth()]} ${today.getUTCFullYear()}`,
    present: count('present'),
    late: count('late'),
    halfDay: count('half_day'),
    absent: count('absent'),
    onLeave: count('on_leave'),
    hoursWorked: Math.round((minutes / 60) * 10) / 10
  };
}

export async function getMyLastPayslip(_args, ctx) {
  if (!ctx.employee) return noProfile;
  // Only payslips HR has released; drafts are still being worked on
  const slip = await Payslip.findOne({ employeeId: ctx.employee._id, status: { $in: ['approved', 'paid'] }, isDeleted: { $ne: true } })
    .sort({ year: -1, month: -1 })
    .lean();
  if (!slip) return { found: false, message: 'No released payslip yet.' };
  return {
    found: true,
    payslipId: String(slip._id),
    period: `${MONTHS[slip.month - 1]} ${slip.year}`,
    netPayPKR: (slip.netPay || 0) / 100,
    grossPayPKR: (slip.grossPay || 0) / 100,
    totalDeductionsPKR: (slip.totalDeductions || 0) / 100,
    status: slip.status,
    downloadUrl: `/api/v1/payslips/${slip._id}/pdf`
  };
}

export async function getNextPayDate(_args, _ctx) {
  const today = normalizeToUtcMidnight(new Date());
  const run = await PayrollRun.findOne({ isDeleted: { $ne: true }, payDate: { $gte: today }, status: { $ne: 'paid' } }).sort({ payDate: 1 }).lean();
  let date = run?.payDate;
  let basis = 'scheduled payroll run';
  if (!date) {
    // No run scheduled yet: salaries go out on the 1st working day of next month
    date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
    if (date.getUTCDay() === 0) date = new Date(date.getTime() + DAY);
    basis = 'company standard (1st of the month)';
  }
  return { nextPayDate: iso(date), formattedDate: fmt(date), daysRemaining: Math.max(0, Math.round((new Date(date) - today) / DAY)), basis };
}

export async function getMyProfile(_args, ctx) {
  const e = ctx.employee;
  if (!e) return noProfile;
  return {
    name: e.name,
    employeeCode: e.employeeCode,
    email: e.email,
    department: e.departmentId?.name || null,
    designation: e.designationId?.title || null,
    manager: e.managerId?.name || null,
    joiningDate: iso(e.joiningDate),
    status: e.status,
    roles: roleNames(ctx.user)
  };
}

export async function getMyAssets(_args, ctx) {
  if (!ctx.employee) return noProfile;
  const assets = await getEmployeeActiveAssets(ctx.employee._id);
  return { assets: assets.map((a) => ({ tag: a.assetTag, name: a.name, type: a.type, serialNumber: a.serialNumber || null })) };
}

export async function getMyTasks(_args, ctx) {
  const tasks = (await getMyAssignedTasks({ user: ctx.user })).filter((t) => !t.completed);
  return {
    openTasks: tasks.slice(0, 10).map((t) => ({
      title: t.title,
      for: t.isSelf ? 'you' : t.employeeName,
      checklist: t.checklistType,
      dueDate: iso(t.dueDate),
      overdue: Boolean(t.dueDate && new Date(t.dueDate) < new Date())
    })),
    total: tasks.length
  };
}

/* -------------------------------------------------------------- team tools */

export async function getTeamOnLeaveToday(_args, ctx) {
  const scope = getEffectiveScopeForAction(ctx.user, 'leave.view');
  const today = normalizeToUtcMidnight(new Date());
  const cal = await leaveService.getLeaveCalendar({ month: iso(today).slice(0, 7) }, ctx.user, scope);
  const onLeave = (cal.leaves || []).filter(
    (l) => l.status === 'approved' && new Date(l.startDate) <= today && new Date(l.endDate) >= today && String(l.employeeId?._id || l.employeeId) !== String(ctx.employee?._id)
  );
  return {
    date: iso(today),
    scope,
    count: onLeave.length,
    people: onLeave.map((l) => ({ name: l.employeeId?.name || 'Employee', leaveType: l.leaveTypeId?.name || 'Leave', until: iso(l.endDate), halfDay: l.halfDay !== 'none' ? l.halfDay : undefined }))
  };
}

export async function getMyPendingApprovals(_args, ctx) {
  const { items, meta } = await leaveService.getPendingApprovals(ctx.user, { limit: 8 });
  const mine = items.filter((l) => l.canDecide);
  return {
    total: meta?.total ?? items.length,
    waitingOnYou: mine.length,
    leaves: mine.map((l) => ({ employee: l.employeeId?.name || 'Employee', leaveType: l.leaveTypeId?.name || 'Leave', from: iso(l.startDate), to: iso(l.endDate), days: l.days })),
    link: '/leaves/approvals'
  };
}

/* ------------------------------------------------------------ leave drafts */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks a leave request and returns a draft for the user to confirm. Never submits anything:
 * the assistant shows a confirm card and the leave is applied only when the user presses Confirm.
 */
export async function draftLeaveRequest({ leaveType, startDate, endDate, halfDay = 'none', reason = '' }, ctx) {
  if (!ctx.employee) return noProfile;
  const balance = await leaveService.getEmployeeLeaveBalance(ctx.employee._id);
  const options = balance.balances.map((b) => b.leaveType?.name).filter(Boolean);

  const wanted = String(leaveType || '').trim().toLowerCase();
  const match = wanted
    ? balance.balances.find((b) => [b.leaveType?.name, b.leaveType?.code].some((v) => v && (v.toLowerCase() === wanted || v.toLowerCase().includes(wanted) || wanted.includes(v.toLowerCase().replace(/ leave$/, '')))))
    : null;
  if (!match) return { ok: false, needs: 'leaveType', message: 'Which leave type?', options };

  if (!DATE_RE.test(String(startDate || ''))) return { ok: false, needs: 'startDate', message: 'Start date is missing (YYYY-MM-DD).' };
  const end = DATE_RE.test(String(endDate || '')) ? endDate : startDate;
  const start = normalizeToUtcMidnight(startDate);
  const finish = normalizeToUtcMidnight(end);
  if (finish < start) return { ok: false, needs: 'endDate', message: 'End date is before the start date.' };
  if (start < normalizeToUtcMidnight(new Date())) return { ok: false, needs: 'startDate', message: 'Leave cannot be applied for a past date.' };

  const half = ['first_half', 'second_half'].includes(halfDay) && start.getTime() === finish.getTime() ? halfDay : 'none';
  // Calendar days; the leave service deducts weekends, holidays and half days when it is submitted
  const days = half !== 'none' ? 0.5 : Math.round((finish - start) / DAY) + 1;
  const type = await LeaveType.findById(match.leaveType._id).select('name code requiresAttachment minDaysForAttachment').lean();

  return {
    ok: true,
    draft: {
      leaveTypeId: String(match.leaveType._id),
      leaveType: match.leaveType.name,
      startDate: iso(start),
      endDate: iso(finish),
      halfDay: half,
      reason: String(reason || '').slice(0, 500),
      calendarDays: days,
      availableDays: match.availableDays,
      exceedsBalance: days > match.availableDays,
      attachmentRequired: Boolean(type?.requiresAttachment && days >= (type.minDaysForAttachment || 0))
    },
    message: 'Draft ready. The user must press Confirm on the card to submit it.'
  };
}

/* ---------------------------------------------------------------- registry */

const params = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const can = (action, scopes) => (user) => userHasPermission(user, action, scopes);

export const TOOLS = [
  {
    name: 'searchPolicies',
    description: 'Search published company policies, the HR handbook and HR-answered FAQs (leave rules, probation, timings, conduct, benefits, travel, WFH...). Use for any rule or policy question.',
    parameters: params({ query: { type: 'string', description: 'Topic keywords in English, e.g. "probation period", "overtime".' } }, ['query']),
    run: searchPolicies
  },
  { name: 'getMyLeaveBalance', description: "The user's own leave balances for this year, per leave type.", parameters: params(), run: getMyLeaveBalance },
  {
    name: 'getMyLeaves',
    description: "The user's own recent leave requests and their status.",
    parameters: params({ status: { type: 'string', enum: ['all', 'pending', 'approved', 'rejected', 'cancelled'] } }),
    run: getMyLeaves
  },
  { name: 'getUpcomingHolidays', description: 'Upcoming public / company holidays.', parameters: params(), run: getUpcomingHolidays },
  { name: 'getMyAttendance', description: "The user's own attendance today and this month (present, late, absent, hours).", parameters: params(), run: getMyAttendance },
  { name: 'getMyLastPayslip', description: "The user's own latest released payslip (net, gross, deductions) with a download link.", parameters: params(), run: getMyLastPayslip },
  { name: 'getNextPayDate', description: 'When the next salary will be paid.', parameters: params(), run: getNextPayDate },
  { name: 'getMyProfile', description: "The user's own job details: department, designation, manager, joining date, employee code.", parameters: params(), run: getMyProfile },
  { name: 'getMyAssets', description: 'Company assets (laptop, phone...) currently assigned to the user.', parameters: params(), run: getMyAssets },
  { name: 'getMyTasks', description: 'Open onboarding / exit-clearance checklist tasks assigned to the user.', parameters: params(), run: getMyTasks },
  {
    name: 'getTeamOnLeaveToday',
    description: "Who in the user's team / department (as their permissions allow) is on approved leave today.",
    parameters: params(),
    permission: can('leave.view', ['team', 'department', 'all']),
    run: getTeamOnLeaveToday
  },
  {
    name: 'getMyPendingApprovals',
    description: 'Leave requests waiting for the user to approve.',
    parameters: params(),
    permission: can('leave.approve'),
    run: getMyPendingApprovals
  },
  {
    name: 'draftLeaveRequest',
    description: 'Prepare a leave request for the user. It does NOT submit: it returns a draft shown as a confirm card that the user must press. Ask for missing leave type or dates first. Dates are YYYY-MM-DD.',
    parameters: params(
      {
        leaveType: { type: 'string', description: 'Leave type name or code, e.g. "Casual Leave".' },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        endDate: { type: 'string', description: 'YYYY-MM-DD, same as startDate for one day' },
        halfDay: { type: 'string', enum: ['none', 'first_half', 'second_half'] },
        reason: { type: 'string' }
      },
      ['leaveType', 'startDate']
    ),
    permission: can('leave.apply'),
    run: draftLeaveRequest
  }
];

/** Tools this user may use (PBAC). */
export const toolsFor = (user) => TOOLS.filter((t) => !t.permission || t.permission(user));

export const toOpenAiTools = (tools) =>
  tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));

/** Runs a tool by name, refusing any tool outside the user's allowed set. */
export async function runTool(name, args, ctx) {
  const tool = toolsFor(ctx.user).find((t) => t.name === name);
  if (!tool) return { error: 'not_allowed', message: `Tool ${name} is not available to this user.` };
  try {
    return await tool.run(args || {}, ctx);
  } catch (err) {
    return { error: 'tool_failed', message: err.message || 'Lookup failed.' };
  }
}
