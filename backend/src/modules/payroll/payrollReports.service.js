/**
 * @file payrollReports.service.js
 * @description Payroll reports over a month range. Every figure comes from released slips only
 * (approved or paid, not archived), so reports never show pay that employees were not given.
 *   - summary:   totals, monthly trend, earnings/deductions by type, departments, overtime,
 *                variance against the previous period of the same length, and run status
 *   - register:  employee-wise payroll register for one month
 *   - statutory: income tax, EOBI, provident fund and social security by month and by employee
 */

import mongoose from 'mongoose';
import { Payslip } from '../../models/payslip.model.js';
import { PayrollRun } from '../../models/payrollRun.model.js';
import { Employee } from '../../models/employee.model.js';
import { ApiError } from '../../utils/ApiError.js';

const RELEASED = { status: { $in: ['approved', 'paid'] }, isDeleted: { $ne: true } };
const idx = (year, month) => year * 12 + (month - 1);
const fromIdx = (i) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });

/** "2026-03" → month index; defaults to January..this month of the current year. */
export const parsePeriod = (query = {}) => {
  const now = new Date();
  const parse = (s, fallback) => {
    if (!s) return fallback;
    const m = /^(\d{4})-(\d{1,2})$/.exec(String(s));
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new ApiError(400, 'Periods are written as YYYY-MM.');
    return idx(Number(m[1]), Number(m[2]));
  };
  const to = parse(query.to, idx(now.getFullYear(), now.getMonth() + 1));
  const from = parse(query.from, idx(fromIdx(to).year, 1));
  if (from > to) throw new ApiError(400, 'The start month must be before the end month.');
  if (to - from > 35) throw new ApiError(400, 'A report can cover at most 36 months.');
  return { from, to };
};

const periodMatch = (from, to) => ({
  $expr: {
    $and: [
      { $gte: [{ $add: [{ $multiply: ['$year', 12] }, { $subtract: ['$month', 1] }] }, from] },
      { $lte: [{ $add: [{ $multiply: ['$year', 12] }, { $subtract: ['$month', 1] }] }, to] }
    ]
  }
});

// shortcut: filters by the employee's current department, not the one they were in that month;
// upgrade by storing departmentId on the payslip when it is generated.
const departmentMatch = async (departmentId) => {
  if (!departmentId) return {};
  if (!mongoose.isValidObjectId(departmentId)) throw new ApiError(400, 'Unknown department.');
  const ids = await Employee.find({ departmentId }).distinct('_id');
  return { employeeId: { $in: ids } };
};

const SUMS = {
  gross: { $sum: '$grossPay' },
  deductions: { $sum: '$totalDeductions' },
  net: { $sum: '$netPay' },
  tax: { $sum: '$taxWithheld' },
  eobiEmployee: { $sum: '$eobiEmployee' },
  eobiEmployer: { $sum: '$eobiEmployer' },
  pfEmployee: { $sum: '$providentFundEmployee' },
  pfEmployer: { $sum: '$providentFundEmployer' },
  pessi: { $sum: '$pessiAmount' },
  overtimePay: { $sum: '$overtimePay' },
  overtimeHours: { $sum: '$overtimeHours' },
  unpaidLeaveDays: { $sum: '$unpaidLeaveDays' },
  lateDays: { $sum: '$lateDeductionDays' },
  slips: { $sum: 1 },
  people: { $addToSet: '$employeeId' }
};

const finish = (t = {}) => {
  const { people, _id, ...rest } = t;
  const out = { gross: 0, deductions: 0, net: 0, tax: 0, eobiEmployee: 0, eobiEmployer: 0, pfEmployee: 0, pfEmployer: 0, pessi: 0, overtimePay: 0, overtimeHours: 0, unpaidLeaveDays: 0, lateDays: 0, slips: 0, ...rest };
  out.employees = people ? people.length : 0;
  out.employerContributions = out.eobiEmployer + out.pfEmployer + out.pessi;
  out.employerCost = out.gross + out.employerContributions;
  return out;
};

const DEPT_LOOKUP = [
  { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'emp' } },
  { $unwind: '$emp' },
  { $lookup: { from: 'departments', localField: 'emp.departmentId', foreignField: '_id', as: 'dept' } },
  { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } }
];

export async function getPayrollSummary(query = {}) {
  const { from, to } = parsePeriod(query);
  const dept = await departmentMatch(query.departmentId);
  const match = { ...RELEASED, ...dept, ...periodMatch(from, to) };
  const span = to - from + 1;

  const [facet] = await Payslip.aggregate([
    { $match: match },
    {
      $facet: {
        totals: [{ $group: { _id: null, ...SUMS } }],
        monthly: [{ $group: { _id: { year: '$year', month: '$month' }, ...SUMS } }, { $sort: { '_id.year': 1, '_id.month': 1 } }],
        earnings: [{ $unwind: '$earnings' }, { $group: { _id: '$earnings.category', amount: { $sum: '$earnings.amount' }, lines: { $sum: 1 } } }, { $sort: { amount: -1 } }],
        deductions: [{ $unwind: '$deductions' }, { $group: { _id: '$deductions.category', amount: { $sum: '$deductions.amount' }, lines: { $sum: 1 } } }, { $sort: { amount: -1 } }],
        departments: [
          ...DEPT_LOOKUP,
          { $group: { _id: '$dept._id', name: { $first: { $ifNull: ['$dept.name', 'No department'] } }, ...SUMS } },
          { $sort: { gross: -1 } }
        ],
        overtime: [
          { $match: { overtimeHours: { $gt: 0 } } },
          ...DEPT_LOOKUP,
          {
            $group: {
              _id: '$employeeId',
              name: { $first: '$emp.name' },
              code: { $first: '$emp.employeeCode' },
              department: { $first: '$dept.name' },
              hours: { $sum: '$overtimeHours' },
              pay: { $sum: '$overtimePay' },
              months: { $sum: 1 }
            }
          },
          { $sort: { hours: -1, name: 1 } },
          { $limit: 10 }
        ]
      }
    }
  ]);

  const [prev] = await Payslip.aggregate([
    { $match: { ...RELEASED, ...dept, ...periodMatch(from - span, from - 1) } },
    { $group: { _id: null, ...SUMS } }
  ]);

  // Every month in the range appears, with its run status, even when nothing was released
  const runs = await PayrollRun.find({ isDeleted: { $ne: true }, ...periodMatch(from, to) })
    .select('month year status totalEmployees totalNetPay totalGrossPay approvedAt paidAt paymentMethod disbursementReference')
    .lean();
  const byMonth = new Map(facet.monthly.map((m) => [idx(m._id.year, m._id.month), m]));
  const runByMonth = new Map(runs.map((r) => [idx(r.year, r.month), r]));
  const monthly = [];
  for (let i = from; i <= to; i += 1) {
    const r = runByMonth.get(i);
    monthly.push({
      ...fromIdx(i),
      ...finish(byMonth.get(i)),
      run: r
        ? { _id: r._id, status: r.status, employees: r.totalEmployees, net: r.totalNetPay, approvedAt: r.approvedAt, paidAt: r.paidAt, paymentMethod: r.paidAt ? r.paymentMethod : null, reference: r.disbursementReference || '' }
        : null
    });
  }

  return {
    period: { from: fromIdx(from), to: fromIdx(to), months: span },
    previousPeriod: { from: fromIdx(from - span), to: fromIdx(from - 1) },
    totals: finish(facet.totals[0]),
    previous: finish(prev),
    monthly,
    earnings: facet.earnings.map((e) => ({ category: e._id, amount: e.amount, lines: e.lines })),
    deductions: facet.deductions.map((d) => ({ category: d._id, amount: d.amount, lines: d.lines })),
    departments: facet.departments.map((d) => ({ _id: d._id || null, name: d.name, ...finish(d) })),
    overtime: facet.overtime.map((o) => ({ employeeId: o._id, name: o.name, code: o.code, department: o.department || '', hours: o.hours, pay: o.pay, months: o.months }))
  };
}

/** Pay type buckets used by the register columns. */
const EARN = { basic: 'basic', house_rent: 'allowances', medical: 'allowances', conveyance: 'allowances', allowance: 'allowances', overtime: 'overtime', bonus: 'bonus', arrears: 'bonus', encashment: 'encashment', reimbursement: 'reimbursement' };
const DED = { tax: 'tax', eobi: 'eobi', provident_fund: 'pf', unpaid_leave: 'attendance', late_penalty: 'attendance', loan_installment: 'loans', advance: 'loans', pessi: 'other', manual: 'other' };
const COLS = ['basic', 'allowances', 'overtime', 'bonus', 'encashment', 'reimbursement', 'gross', 'tax', 'eobi', 'pf', 'attendance', 'loans', 'other', 'deductions', 'net', 'employerContributions'];

export async function getPayrollRegister(query = {}) {
  const year = Number(query.year);
  const month = Number(query.month);
  if (!year || !(month >= 1 && month <= 12)) throw new ApiError(400, 'Choose a month for the register.');
  const dept = await departmentMatch(query.departmentId);

  // shortcut: builds the whole month in memory (one slip per employee); page in the database if headcount reaches tens of thousands
  const slips = await Payslip.find({ ...RELEASED, ...dept, year, month })
    .populate({ path: 'employeeId', select: 'name employeeCode departmentId designationId', populate: [{ path: 'departmentId', select: 'name' }, { path: 'designationId', select: 'title' }] })
    .lean();

  const term = String(query.search || '').trim().toLowerCase();
  const rows = slips
    .map((s) => {
      const e = s.employeeId || {};
      const row = Object.fromEntries(COLS.map((c) => [c, 0]));
      (s.earnings || []).forEach((it) => (row[EARN[it.category] || 'allowances'] += it.amount || 0));
      (s.deductions || []).forEach((it) => (row[DED[it.category] || 'other'] += it.amount || 0));
      row.gross = s.grossPay || 0;
      row.deductions = s.totalDeductions || 0;
      row.net = s.netPay || 0;
      row.employerContributions = (s.eobiEmployer || 0) + (s.providentFundEmployer || 0) + (s.pessiAmount || 0);
      return {
        slipId: s._id,
        status: s.status,
        name: e.name || 'Employee',
        code: e.employeeCode || '',
        department: e.departmentId?.name || '',
        designation: e.designationId?.title || '',
        workingDays: s.attendanceSummary?.workingDays ?? null,
        presentDays: s.attendanceSummary?.presentDays ?? null,
        unpaidLeaveDays: s.unpaidLeaveDays || 0,
        overtimeHours: s.overtimeHours || 0,
        ...row
      };
    })
    .filter((r) => !term || `${r.name} ${r.code} ${r.department}`.toLowerCase().includes(term))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }) || a.name.localeCompare(b.name));

  const totals = Object.fromEntries(COLS.map((c) => [c, rows.reduce((a, r) => a + r[c], 0)]));
  const limit = query.limit === 'all' ? rows.length || 1 : Math.min(Math.max(Number(query.limit) || 25, 1), 200);
  const page = Math.max(Number(query.page) || 1, 1);
  const run = await PayrollRun.findOne({ year, month, isDeleted: { $ne: true } }).select('status paidAt approvedAt paymentMethod disbursementReference').lean();

  return {
    period: { year, month },
    run,
    columns: COLS,
    totals,
    rows: rows.slice((page - 1) * limit, page * limit),
    meta: { totalDocs: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)) }
  };
}

export async function getStatutoryReport(query = {}) {
  const { from, to } = parsePeriod(query);
  const dept = await departmentMatch(query.departmentId);
  const match = { ...RELEASED, ...dept, ...periodMatch(from, to) };
  const statSums = {
    tax: { $sum: '$taxWithheld' },
    gross: { $sum: '$grossPay' },
    eobiEmployee: { $sum: '$eobiEmployee' },
    eobiEmployer: { $sum: '$eobiEmployer' },
    pfEmployee: { $sum: '$providentFundEmployee' },
    pfEmployer: { $sum: '$providentFundEmployer' },
    pessi: { $sum: '$pessiAmount' },
    slips: { $sum: 1 }
  };
  const [facet] = await Payslip.aggregate([
    { $match: match },
    {
      $facet: {
        monthly: [{ $group: { _id: { year: '$year', month: '$month' }, ...statSums, taxpayers: { $sum: { $cond: [{ $gt: ['$taxWithheld', 0] }, 1, 0] } } } }, { $sort: { '_id.year': 1, '_id.month': 1 } }],
        employees: [
          { $group: { _id: '$employeeId', ...statSums } },
          { $lookup: { from: 'employees', localField: '_id', foreignField: '_id', as: 'emp' } },
          { $unwind: '$emp' },
          { $lookup: { from: 'departments', localField: 'emp.departmentId', foreignField: '_id', as: 'dept' } },
          { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } },
          { $project: { name: '$emp.name', code: '$emp.employeeCode', department: '$dept.name', tax: 1, gross: 1, eobiEmployee: 1, eobiEmployer: 1, pfEmployee: 1, pfEmployer: 1, pessi: 1, months: '$slips' } },
          { $sort: { tax: -1, name: 1 } }
        ]
      }
    }
  ]);
  const zero = { tax: 0, gross: 0, eobiEmployee: 0, eobiEmployer: 0, pfEmployee: 0, pfEmployer: 0, pessi: 0, slips: 0, taxpayers: 0 };
  const byMonth = new Map(facet.monthly.map((m) => [idx(m._id.year, m._id.month), m]));
  const monthly = [];
  for (let i = from; i <= to; i += 1) {
    const { _id, ...m } = byMonth.get(i) || zero;
    monthly.push({ ...fromIdx(i), ...zero, ...m });
  }
  const totals = Object.fromEntries(Object.keys(zero).map((k) => [k, monthly.reduce((a, m) => a + (m[k] || 0), 0)]));
  return {
    period: { from: fromIdx(from), to: fromIdx(to), months: to - from + 1 },
    totals,
    monthly,
    employees: facet.employees.map(({ _id, ...e }) => ({ employeeId: _id, ...e, department: e.department || '' }))
  };
}
