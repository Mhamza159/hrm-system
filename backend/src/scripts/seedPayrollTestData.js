/**
 * @file seedPayrollTestData.js
 * @description Payroll test data for EXISTING employees (no users are created), 1 Jan 2026 to yesterday:
 *  - attendance on every working day that has no record yet (present, late, half day, absent, WFH,
 *    on leave, holiday), approved overtime on some days
 *  - leaves on those free days (paid Annual, unpaid Casual/Sick), plus pending, rejected and upcoming ones
 *  - WFH requests (approved for the WFH days, a few pending and rejected)
 *  - loans and salary advances (active, payroll-credited, pending, closed)
 *  - assets assigned to employees
 *  - expense claims across the year (reimbursed, rejected, withdrawn, queued for payroll, pending)
 * Holidays are not added: the 2026 calendar is already in the DB.
 *
 * Every inserted document carries `seedTag`, so `--remove` deletes exactly what this script added.
 * Existing documents are never changed, except leave balances, which get the days of the seeded
 * leaves (given back by --remove).
 *
 * Usage (from backend/):
 *   node src/scripts/seedPayrollTestData.js --dry-run   show counts, write nothing
 *   node src/scripts/seedPayrollTestData.js             write
 *   node src/scripts/seedPayrollTestData.js --remove    delete everything this script added
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Employee } from '../models/employee.model.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import { Attendance } from '../models/attendance.model.js';
import { Leave } from '../models/leave.model.js';
import { LeaveType } from '../models/leaveType.model.js';
import { LeaveBalance } from '../models/leaveBalance.model.js';
import { WFHRequest } from '../models/wfh.model.js';
import { Holiday } from '../models/holiday.model.js';
import { Loan } from '../models/loan.model.js';
import { Expense } from '../models/expense.model.js';
import { ExpenseCategory } from '../models/expenseCategory.model.js';
import { Asset } from '../models/asset.model.js';
import { Setting } from '../models/setting.model.js';
import { SalaryStructure } from '../models/salaryStructure.model.js';
import { compileAmortizationSchedule } from '../modules/loans/loanPolicy.js';

export const SEED_TAG = 'payroll-test-2026';
const MODELS = { Attendance, Leave, WFHRequest, Loan, Expense, Asset };
const START = '2026-01-01';
const DAY = 864e5;
const PKT = 5 * 3600e3;
const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const ymd = (d) => new Date(d).toISOString().slice(0, 10);
const day = (s) => new Date(`${s}T00:00:00.000Z`);
const addDays = (s, n) => ymd(day(s).getTime() + n * DAY);
/** Karachi wall-clock time on day `s` as a real UTC instant (how the app stores check-ins). */
const at = (s, minutesOfDay) => new Date(day(s).getTime() + minutesOfDay * 6e4 - PKT);
const hm = (h, m = 0) => h * 60 + m;
const pkr = (rupees) => Math.round(rupees) * 100;

/** Seeded PRNG (mulberry32): the dry run shows exactly what the write will insert. */
function rng(seedText) {
  let a = [...seedText].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  return next;
}

const LEAVE_REASONS = {
  ANNUAL: ['Family trip to Murree', 'Sister’s wedding preparations', 'Visiting parents in Multan', 'Personal errands and rest'],
  CASUAL: ['Bank and NADRA work', 'Urgent family matter', 'House shifting', 'Child’s school meeting'],
  SICK: ['Fever and flu', 'Dental treatment', 'Migraine, doctor advised rest', 'Food poisoning']
};
const WFH_REASONS = ['Internet technician visit at home', 'Waiting for a home delivery', 'Car in workshop', 'Minor cold, working remotely', 'Focus day for release work'];
const EXPENSE_TEXT = {
  TRAVEL: ['Careem rides for client visit', 'Train ticket to Lahore for vendor meeting', 'Airport transfer for training'],
  FUEL: ['Fuel for site visits this week', 'Bike fuel for bank and courier runs', 'Fuel for client meeting in DHA'],
  SUPPLIES: ['USB-C hub and HDMI cable', 'Keyboard replacement', 'Printer toner cartridge', 'External SSD for backups'],
  MEALS: ['Lunch with client team', 'Team dinner after release', 'Tea and snacks for client workshop']
};
const ASSETS = [
  { tag: 'AST-LPT-2601', name: 'Dell Latitude 5440', type: 'laptop', model: 'LAT-5440', cpu: 'Core i5-1345U', ram: 16, ssd: 512, cost: 245000 },
  { tag: 'AST-LPT-2602', name: 'HP EliteBook 840 G10', type: 'laptop', model: '840-G10', cpu: 'Core i7-1355U', ram: 16, ssd: 512, cost: 285000 },
  { tag: 'AST-LPT-2603', name: 'Lenovo ThinkPad E14', type: 'laptop', model: 'E14-G5', cpu: 'Ryzen 5 7530U', ram: 16, ssd: 512, cost: 210000 },
  { tag: 'AST-MON-2601', name: 'Dell P2422H 24" Monitor', type: 'monitor', model: 'P2422H', cost: 52000 },
  { tag: 'AST-PHN-2601', name: 'Samsung Galaxy A55', type: 'smartphone', model: 'SM-A556E', cost: 125000 }
];
// Rotated over employees (sorted by code, starting with the second). start = first recovery month.
const LOANS = [
  { type: 'loan', amount: 250000, months: 12, start: '2026-12', status: 'active', reason: 'Motorbike purchase' },
  { type: 'advance', amount: 40000, months: 2, start: '2026-12', status: 'active', reason: 'Child’s school admission fee' },
  { type: 'loan', amount: 200000, months: 10, start: '2026-12', status: 'active', reason: 'Home repair after rain damage' },
  { type: 'advance', amount: 25000, months: 1, start: '2027-01', status: 'active', viaPayroll: true, reason: 'Medical bills for mother' },
  { type: 'advance', amount: 30000, months: 3, start: '2027-01', status: 'pending_hr', reason: 'Wedding expenses in family' },
  { type: 'loan', amount: 100000, months: 4, start: '2026-02', status: 'closed', reason: 'Laptop purchase' }
];

async function load() {
  const employees = await Employee.find({ isDeleted: { $ne: true }, status: { $nin: ['Terminated', 'Resigned'] } })
    .select('name employeeCode joiningDate shiftId userId managerId status')
    .sort({ employeeCode: 1 })
    .lean();
  const roles = await Role.find({ name: { $in: ['Super Admin', 'HR Manager', 'Department Manager'] } }).select('name').lean();
  const roleId = (n) => roles.find((r) => r.name === n)?._id;
  const users = await User.find({ _id: { $in: employees.map((e) => e.userId).filter(Boolean) } }).select('roles').lean();
  const has = (u, n) => u?.roles?.some((r) => String(r) === String(roleId(n)));
  const userOf = (empId) => users.find((u) => String(u._id) === String(employees.find((e) => String(e._id) === String(empId))?.userId));
  const sa = users.find((u) => has(u, 'Super Admin'));
  const hr = users.find((u) => has(u, 'HR Manager')) || sa;
  const leaveTypes = Object.fromEntries((await LeaveType.find({ code: { $in: ['ANNUAL', 'CASUAL', 'SICK'] } }).lean()).map((t) => [t.code, t]));
  const categories = await ExpenseCategory.find({ isActive: true, isDeleted: { $ne: true } }).lean();
  const holidays = new Set((await Holiday.find({ isActive: { $ne: false }, year: 2026 }).select('date').lean()).map((h) => ymd(h.date)));
  const workingDays = (await Setting.findOne({ key: 'workingDays' }).lean())?.value || DOW.slice(1, 6);
  return { employees, users, has, userOf, sa, hr, leaveTypes, categories, holidays, workingDays };
}

/** Free = scheduled working day with no attendance record and no live leave for this employee. */
async function freeDays(e, from, to, ctx) {
  const taken = new Set((await Attendance.find({ employeeId: e._id, date: { $gte: day(from), $lte: day(to) } }).select('date').lean()).map((a) => ymd(a.date)));
  const leaves = await Leave.find({ employeeId: e._id, isDeleted: { $ne: true }, status: { $in: ['approved', 'pending'] }, endDate: { $gte: day(from) } })
    .select('startDate endDate')
    .lean();
  const onLeave = (s) => leaves.some((l) => ymd(l.startDate) <= s && s <= ymd(l.endDate));
  const joined = e.joiningDate ? ymd(e.joiningDate) : from;
  const out = [];
  for (let s = from; s <= to; s = addDays(s, 1)) {
    if (ctx.workingDays.includes(DOW[day(s).getUTCDay()]) && s >= joined && !taken.has(s) && !onLeave(s)) out.push(s);
  }
  return { out, onLeave };
}

export async function buildPlan() {
  const ctx = await load();
  const { employees, has, userOf, sa, hr, leaveTypes, categories, holidays } = ctx;
  const today = ymd(Date.now() + PKT);
  const end = addDays(today, -1);
  const plan = { Attendance: [], Leave: [], WFHRequest: [], Loan: [], Expense: [], Asset: [] };
  const balance = []; // { employeeId, leaveTypeId, field, days }
  const notes = [];

  const leaveDoc = (e, mgrUser, code, days, status, reason) => {
    const decided = status !== 'pending';
    const decisionAt = decided ? at(addDays(days[0], -2), hm(16, 20)) : null;
    const approver = mgrUser || sa;
    return {
      employeeId: e._id,
      leaveTypeId: leaveTypes[code]._id,
      startDate: day(days[0]),
      endDate: new Date(day(days.at(-1)).getTime() + DAY - 1000),
      days: days.length,
      halfDay: 'none',
      reason,
      status,
      approvalChain: [{ step: 1, approverRole: mgrUser ? 'Department Manager' : 'Super Admin', approverId: approver?._id, status, decisionAt }],
      decisionBy: decided ? approver?._id : null,
      decisionAt,
      decisionReason: status === 'rejected' ? 'Team is short-staffed that week, please pick other dates' : '',
      createdAt: at(addDays(days[0], -4), hm(11, 5))
    };
  };

  for (const e of employees) {
    const r = rng(`${SEED_TAG}:${e.employeeCode}`);
    const mgrEmp = employees.find((x) => String(x._id) === String(e.managerId));
    const mgrUser = mgrEmp ? userOf(mgrEmp._id) : null;
    const user = userOf(e._id);
    const isMgmt = has(user, 'Super Admin') || has(user, 'HR Manager') || has(user, 'Department Manager');
    const { out: free, onLeave } = await freeDays(e, START, end, ctx);

    // 1. Leave blocks on free days of months that are mostly free (fully missing months, e.g. October)
    const leaveDays = new Map(); // date -> leave code
    const byMonth = Object.groupBy(free.filter((s) => !holidays.has(s)), (s) => s.slice(0, 7));
    for (const days of Object.values(byMonth)) {
      if (days.length < 10) continue;
      const blocks = [
        { code: r() < 0.5 ? 'CASUAL' : 'SICK', len: r.int(1, 2) }, // unpaid in this company
        ...(r() < 0.7 ? [{ code: 'ANNUAL', len: r.int(2, 3) }] : [])
      ];
      for (const b of blocks) {
        for (let tries = 0; tries < 20; tries++) {
          const i = r.int(0, days.length - b.len);
          const pickDays = days.slice(i, i + b.len);
          if (pickDays.some((s) => leaveDays.has(s))) continue;
          pickDays.forEach((s) => leaveDays.set(s, b.code));
          plan.Leave.push(leaveDoc(e, mgrUser, b.code, pickDays, 'approved', r.pick(LEAVE_REASONS[b.code])));
          balance.push({ employeeId: e._id, leaveTypeId: leaveTypes[b.code]._id, field: 'usedDays', days: pickDays.length });
          break;
        }
      }
    }

    // 2. Attendance for every free day
    const presentDays = [];
    for (const s of free) {
      const base = { employeeId: e._id, date: day(s), shiftId: e.shiftId || null, flags: [], source: 'web', createdAt: at(s, hm(9, 0)) };
      let doc;
      if (holidays.has(s)) doc = { ...base, status: 'holiday' };
      else if (leaveDays.has(s)) doc = { ...base, status: 'on_leave' };
      else {
        const p = r();
        const inAt = (lo, hi) => at(s, r.int(lo, hi));
        if (p < 0.05) doc = { ...base, status: 'absent', source: 'system_auto_absent' };
        else if (p < 0.1) {
          const cin = inAt(hm(8, 55), hm(9, 10));
          const cout = inAt(hm(13, 0), hm(13, 40));
          doc = { ...base, status: 'half_day', flags: ['earlyDeparture'], checkIn: cin, checkOut: cout, workDurationMinutes: Math.round((cout - cin) / 6e4) };
        } else {
          const wfh = p < 0.2;
          const late = !wfh && p < 0.36;
          const cin = late ? inAt(hm(9, 16), hm(10, 35)) : inAt(hm(8, 45), hm(9, 14));
          const overtime = !wfh && r() < 0.09;
          const cout = overtime ? inAt(hm(19, 15), hm(20, 45)) : inAt(hm(18, 0), hm(18, 40));
          doc = {
            ...base,
            status: late ? 'late' : 'present',
            checkIn: cin,
            checkOut: cout,
            workDurationMinutes: Math.round((cout - cin) / 6e4) - 60,
            overtimeMinutes: overtime ? Math.round((cout - at(s, hm(18, 0))) / 6e4) : 0,
            overtimeApproved: overtime && r() < 0.75,
            ...(wfh ? { source: 'wfh', flags: ['wfh'] } : {})
          };
          if (wfh) {
            const decisionAt = at(addDays(s, -1), hm(17, 30));
            plan.WFHRequest.push({ employeeId: e._id, date: day(s), reason: r.pick(WFH_REASONS), status: 'approved', decisionBy: (mgrUser || sa)?._id, decisionAt, createdAt: at(addDays(s, -1), hm(10, 15)) });
          } else presentDays.push(s);
        }
      }
      plan.Attendance.push(doc);
    }

    // 3. Requests still open or turned down: pending leave + WFH ahead, a rejected leave + WFH in the past
    const ahead = [];
    for (let s = addDays(today, 3); ahead.length < 12 && s <= '2026-12-31'; s = addDays(s, 1)) {
      if (ctx.workingDays.includes(DOW[day(s).getUTCDay()]) && !holidays.has(s) && !onLeave(s)) ahead.push(s);
    }
    const idx = employees.indexOf(e);
    if (ahead.length >= 6) {
      const pendDays = ahead.slice(idx % 4, (idx % 4) + r.int(1, 2));
      plan.Leave.push(leaveDoc(e, mgrUser, 'ANNUAL', pendDays, 'pending', r.pick(LEAVE_REASONS.ANNUAL)));
      balance.push({ employeeId: e._id, leaveTypeId: leaveTypes.ANNUAL._id, field: 'pendingDays', days: pendDays.length });
      if (idx % 2 === 1) {
        // Approved unpaid leave later this month: shows up as a deduction when December is re-run
        const upDays = ahead.slice(6, 8);
        plan.Leave.push(leaveDoc(e, mgrUser, 'CASUAL', upDays, 'approved', r.pick(LEAVE_REASONS.CASUAL)));
        balance.push({ employeeId: e._id, leaveTypeId: leaveTypes.CASUAL._id, field: 'usedDays', days: upDays.length });
      }
      const wfhDay = ahead[4 + (idx % 2)];
      plan.WFHRequest.push({ employeeId: e._id, date: day(wfhDay), reason: r.pick(WFH_REASONS), status: 'pending', createdAt: at(today, hm(9, 30)) });
    }
    if (presentDays.length > 2) {
      const rej = presentDays[r.int(0, presentDays.length - 1)];
      plan.Leave.push(leaveDoc(e, mgrUser, 'CASUAL', [rej], 'rejected', r.pick(LEAVE_REASONS.CASUAL)));
      const rejW = presentDays.find((s) => s !== rej);
      plan.WFHRequest.push({ employeeId: e._id, date: day(rejW), reason: r.pick(WFH_REASONS), status: 'rejected', decisionBy: (mgrUser || sa)?._id, decisionAt: at(addDays(rejW, -1), hm(18, 0)), createdAt: at(addDays(rejW, -1), hm(12, 0)) });
    }

    // 4. Expense claims: 0-2 a month; older ones settled, recent ones still moving
    for (let m = 1; m <= Number(end.slice(5, 7)); m++) {
      const ym = `2026-${String(m).padStart(2, '0')}`;
      const n = m === 10 || m === 12 ? 1 : r() < 0.35 ? 0 : r() < 0.75 ? 1 : 2;
      for (let k = 0; k < n; k++) {
        const cat = r.pick(categories);
        const dateStr = `${ym}-${String(r.int(2, ym === end.slice(0, 7) ? Number(end.slice(8)) : 27)).padStart(2, '0')}`;
        if (dateStr > end) continue;
        const amount = Math.round((cat.maxLimitPaisa * (0.08 + r() * 0.5)) / 10000) * 10000;
        const status =
          m === 12 ? (isMgmt ? 'pending_admin' : 'pending_manager') : m === 10 ? 'approved' : r() < 0.8 ? 'reimbursed' : r() < 0.5 ? 'rejected' : 'cancelled';
        const t0 = at(dateStr, hm(15, 10));
        const t = (d, mins = 0) => new Date(t0.getTime() + d * DAY + mins * 6e4);
        const approver = (mgrUser || sa)?._id;
        const history = [{ stage: 'submission', actorId: user?._id || sa._id, decision: 'submitted', comments: 'Expense claim submitted with receipt.', timestamp: t0 }];
        const doc = {
          employeeId: e._id,
          categoryId: cat._id,
          amount,
          approvedAmount: amount,
          expenseDate: day(dateStr),
          description: r.pick(EXPENSE_TEXT[cat.code] || ['Official expense']),
          status,
          policyFlags: [],
          createdAt: t0,
          _month: dateStr.slice(0, 7).replace('-', '')
        };
        if (['approved', 'reimbursed'].includes(status)) history.push({ stage: 'manager_approval', actorId: approver, decision: 'approved', comments: 'Verified', timestamp: t(1) });
        if (status === 'approved') {
          history.push({ stage: 'payroll_queued', actorId: hr._id, decision: 'payroll_attached', comments: 'Attached to upcoming payroll cycle.', timestamp: t(3) });
          doc.reimbursement = { method: 'payroll', remarks: 'Queued for inclusion in next payroll run', disbursedBy: hr._id };
        }
        if (status === 'reimbursed') {
          history.push({ stage: 'reimbursement', actorId: hr._id, decision: 'reimbursed', comments: 'Paid by bank transfer', timestamp: t(5) });
          doc.reimbursement = { method: 'direct', paymentReference: `IBFT-${r.int(100000, 999999)}`, disbursedAt: t(5), disbursedBy: hr._id, remarks: 'Paid by bank transfer' };
        }
        if (status === 'rejected') history.push({ stage: 'manager_approval', actorId: approver, decision: 'rejected', comments: 'Not covered by policy, please attach a proper invoice', timestamp: t(1) });
        if (status === 'cancelled') {
          history.push({ stage: 'withdrawal', actorId: user?._id || sa._id, decision: 'withdrawn', comments: 'Submitted twice by mistake', timestamp: t(0, 40) });
          doc.cancelledAt = t(0, 40);
        }
        doc.approvalHistory = history;
        plan.Expense.push(doc);
      }
    }
  }

  // 5. Loans and advances (one live loan and one live advance per employee at most, as the app enforces)
  const live = await Loan.find({ status: { $in: ['pending_recommendation', 'pending_hr', 'pending_admin', 'active'] } }).select('employeeId type').lean();
  LOANS.forEach((L, i) => {
    const e = employees[(i + 1) % employees.length];
    if (!e) return;
    if (L.status !== 'closed' && live.some((x) => String(x.employeeId) === String(e._id) && x.type === L.type)) {
      notes.push(`skipped ${L.type} for ${e.employeeCode}: already has a live ${L.type}`);
      return;
    }
    const amount = pkr(L.amount);
    const mgrEmp = employees.find((x) => String(x._id) === String(e.managerId));
    const applied = at(`${L.start}-01`, hm(11, 0)).getTime() - 20 * DAY;
    const approved = new Date(applied + 5 * DAY);
    const doc = {
      type: L.type,
      employeeId: e._id,
      amount,
      repaymentTenureMonths: L.months,
      monthlyInstallment: Math.round(amount / L.months),
      remainingBalance: amount,
      totalRepaid: 0,
      reason: L.reason,
      status: L.status,
      effectiveStartMonth: L.start,
      schedule: compileAmortizationSchedule(amount, L.months, L.start),
      repayments: [],
      createdAt: new Date(applied),
      recommendation: mgrEmp ? { recommendedBy: userOf(mgrEmp._id)?._id, recommendedAt: new Date(applied + DAY), decision: 'recommended', comments: 'Genuine need, recommended' } : undefined,
      hrReview: { reviewedBy: hr._id, reviewedAt: new Date(applied + 2 * DAY), decision: 'forwarded', comments: 'Within borrowing limit' }
    };
    if (L.status === 'pending_hr') delete doc.hrReview;
    if (L.status === 'active' || L.status === 'closed') {
      doc.adminApproval = { approvedBy: sa._id, approvedAt: approved, decision: 'approved', disbursementMethod: L.viaPayroll ? 'payroll_addition' : 'bank_transfer', comments: 'Approved' };
      doc.disbursement = L.viaPayroll
        ? { status: 'pending', disbursedAt: null, reference: '', payslipId: null }
        : { status: 'disbursed', disbursedAt: new Date(approved.getTime() + DAY), reference: `IBFT-${700000 + i}`, payslipId: null };
    }
    if (L.status === 'closed') {
      // Repaid in cash month by month before payroll was running in the system
      doc.schedule.forEach((s) => Object.assign(s, { status: 'prepaid', paidAt: at(`${s.dueMonth}-28`, hm(12, 0)), notes: 'Paid in cash' }));
      doc.repayments = doc.schedule.map((s) => ({ amount: s.amount, paymentMethod: 'cash', reference: `CASH-${s.dueMonth}`, paidAt: s.paidAt, recordedBy: hr._id }));
      doc.remainingBalance = 0;
      doc.totalRepaid = amount;
    }
    plan.Loan.push(doc);
  });

  // 6. Assets handed to employees
  const takenTags = new Set((await Asset.find({ assetTag: { $in: ASSETS.map((a) => a.tag) } }).select('assetTag').lean()).map((a) => a.assetTag));
  ASSETS.forEach((A, i) => {
    const e = employees[(i + 1) % employees.length];
    if (!e || takenTags.has(A.tag)) return notes.push(`skipped asset ${A.tag}`);
    const bought = at(`2026-0${1 + i}-05`, hm(12, 0));
    const assignId = new mongoose.Types.ObjectId();
    plan.Asset.push({
      assetTag: A.tag,
      name: A.name,
      type: A.type,
      modelNumber: A.model,
      serialNumber: `SN-${A.tag.slice(4)}-${(48213 + i * 7919).toString(36).toUpperCase()}`,
      specifications: A.cpu ? { processor: A.cpu, ramGb: A.ram, storageGb: A.ssd, os: 'Windows 11 Pro' } : {},
      purchaseDate: bought,
      purchaseCostPaisa: pkr(A.cost),
      vendorName: 'Hafeez Centre, Lahore',
      warrantyExpiresAt: new Date(bought.getTime() + 365 * DAY),
      status: 'assigned',
      assignedTo: e._id,
      currentAssignmentId: assignId,
      history: [
        { action: 'created', performedBy: sa._id, date: bought, notes: 'Initial asset register entry', condition: 'new' },
        { _id: assignId, action: 'assigned', employeeId: e._id, performedBy: hr._id, date: new Date(bought.getTime() + 3 * DAY), notes: 'Issued for daily work', condition: 'new' }
      ],
      createdAt: bought
    });
  });

  return { plan, balance, notes, ctx, end };
}

/** Next free numbers, continuing the app's own sequences (LN-2026-0006, EXP-202610-0001, ...). */
async function numberDocs(plan) {
  const next = {};
  const seq = async (Model, field, prefix) => {
    if (next[prefix] === undefined) {
      const last = await Model.findOne({ [field]: { $regex: `^${prefix}\\d{4,}$` } }).sort({ [field]: -1 }).select(field).lean();
      next[prefix] = last ? parseInt(last[field].slice(prefix.length), 10) : 0;
    }
    return `${prefix}${String(++next[prefix]).padStart(4, '0')}`;
  };
  for (const l of plan.Loan) l.loanId = await seq(Loan, 'loanId', `${l.type === 'advance' ? 'ADV' : 'LN'}-2026-`);
  for (const x of plan.Expense.sort((a, b) => a.createdAt - b.createdAt)) {
    x.claimNumber = await seq(Expense, 'claimNumber', `EXP-${x._month}-`);
    delete x._month;
  }
}

function summarize({ plan, balance, notes, ctx, end }) {
  const count = (arr, key) => arr.reduce((acc, d) => ((acc[key(d)] = (acc[key(d)] || 0) + 1), acc), {});
  const code = (id) => ctx.employees.find((e) => String(e._id) === String(id))?.employeeCode;
  console.log(`Range ${START} .. ${end}, employees: ${ctx.employees.map((e) => e.employeeCode).join(', ')}`);
  console.log('Attendance by status', count(plan.Attendance, (d) => d.status));
  console.log('Attendance by month ', count(plan.Attendance, (d) => ymd(d.date).slice(0, 7)));
  console.log('Late per employee   ', count(plan.Attendance.filter((d) => d.status === 'late'), (d) => code(d.employeeId)));
  console.log('Approved overtime   ', plan.Attendance.filter((d) => d.overtimeApproved).length);
  const lt = (id) => Object.values(ctx.leaveTypes).find((t) => String(t._id) === String(id));
  console.log('Leaves              ', count(plan.Leave, (d) => `${lt(d.leaveTypeId).code}${lt(d.leaveTypeId).isPaid ? '(paid)' : '(unpaid)'}:${d.status}`));
  console.log('WFH requests        ', count(plan.WFHRequest, (d) => d.status));
  console.log('Loans               ', plan.Loan.map((l) => `${l.loanId} ${code(l.employeeId)} ${l.type} PKR ${l.amount / 100} ${l.status}${l.disbursement?.status === 'pending' ? ' (credit via payroll)' : ''}`));
  console.log('Assets              ', plan.Asset.map((a) => `${a.assetTag} -> ${code(a.assignedTo)}`));
  console.log('Expenses            ', count(plan.Expense, (d) => d.status), 'queued for payroll PKR', plan.Expense.filter((d) => d.status === 'approved').reduce((s, d) => s + d.amount, 0) / 100);
  console.log('Leave balance days  ', count(balance.flatMap((b) => Array(b.days).fill(b)), (b) => b.field));
  notes.forEach((n) => console.log('note:', n));
}

async function seed({ dryRun }) {
  for (const [name, Model] of Object.entries(MODELS)) {
    if (await Model.collection.countDocuments({ seedTag: SEED_TAG })) throw new Error(`${name} already has seeded data. Run with --remove first.`);
  }
  const result = await buildPlan();
  await numberDocs(result.plan);
  summarize(result);

  // Validate everything before the first write, so a bad document cannot leave half a seed behind
  const ready = {};
  for (const [name, docs] of Object.entries(result.plan)) {
    ready[name] = [];
    for (const d of docs) {
      const doc = new MODELS[name](d);
      await doc.validate();
      const obj = doc.toObject({ depopulate: true });
      ready[name].push({ ...obj, seedTag: SEED_TAG, createdAt: d.createdAt || new Date(), updatedAt: d.createdAt || new Date() });
    }
  }
  console.log('All documents passed schema validation.');
  if (dryRun) return console.log('Dry run: nothing written.');

  for (const [name, docs] of Object.entries(ready)) {
    if (docs.length) await MODELS[name].collection.insertMany(docs);
    console.log(`inserted ${docs.length} ${name}`);
  }
  let missed = 0;
  for (const b of result.balance) {
    const res = await LeaveBalance.updateOne(
      { employeeId: b.employeeId, year: 2026, 'balances.leaveTypeId': b.leaveTypeId },
      { $inc: { [`balances.$.${b.field}`]: b.days } }
    );
    if (!res.matchedCount) missed++;
  }
  console.log(`leave balances updated: ${result.balance.length - missed}, no 2026 balance row: ${missed}`);
}

async function remove({ dryRun }) {
  // Give back balance days first, using each leave's current status (it may have been decided in the app since)
  const leaves = await Leave.collection.find({ seedTag: SEED_TAG, status: { $in: ['approved', 'pending'] } }).toArray();
  for (const l of leaves) {
    const field = l.status === 'approved' ? 'usedDays' : 'pendingDays';
    if (!dryRun) {
      await LeaveBalance.updateOne(
        { employeeId: l.employeeId, year: new Date(l.startDate).getUTCFullYear(), 'balances.leaveTypeId': l.leaveTypeId },
        { $inc: { [`balances.$.${field}`]: -l.days } }
      );
    }
  }
  console.log(`${dryRun ? 'would give back' : 'gave back'} balance for ${leaves.length} leaves`);
  for (const [name, Model] of Object.entries(MODELS)) {
    const n = dryRun ? await Model.collection.countDocuments({ seedTag: SEED_TAG }) : (await Model.collection.deleteMany({ seedTag: SEED_TAG })).deletedCount;
    console.log(`${dryRun ? 'would delete' : 'deleted'} ${n} ${name}`);
  }
}

if (process.argv[1]?.endsWith('seedPayrollTestData.js')) {
  const dryRun = process.argv.includes('--dry-run');
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log(`DB: ${mongoose.connection.db.databaseName}${dryRun ? ' (dry run)' : ''}`);
  try {
    await (process.argv.includes('--remove') ? remove({ dryRun }) : seed({ dryRun }));
  } catch (err) {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
