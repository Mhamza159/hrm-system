/**
 * @file payrollCycle.js
 * @description Resolves a payroll run's attendance window and pay date from the
 * `payrollCycle` company setting (Settings → Payroll Cycle).
 *
 * Convention (industry standard in PK): the "May" payroll of a custom 26→25 cycle
 * covers 26 April → 25 May. Cycles are always contiguous: a cycle starts the day
 * after the previous month's cut-off, so short months never drop or repeat a day.
 */

import { PayrollRun } from '../../models/payrollRun.model.js';
import { SalaryStructure } from '../../models/salaryStructure.model.js';
import { SettingService } from '../settings/setting.service.js';

const DEFAULT_CYCLE = { cycleType: 'calendar_month', endDay: 31, disbursementDay: 5 };

const lastDayOf = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const dayStart = (year, month, day) => new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
const dayEnd = (year, month, day) => new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));

/**
 * Pure calculation of the cycle window for a payroll month.
 * @param {{ month: number, year: number, cycle?: object }} params
 * @returns {{ cycleStartDate: Date, cycleEndDate: Date, payDate: Date }}
 */
export function computeCycleWindow({ month, year, cycle = DEFAULT_CYCLE }) {
  const isCustom = cycle?.cycleType === 'custom_range';
  const cutOff = isCustom ? Number(cycle.endDay) || 31 : 31;

  // Cut-off in month M (clamped for short months, e.g. 30 → 28 Feb)
  const endDay = Math.min(cutOff, lastDayOf(year, month));
  const cycleEndDate = dayEnd(year, month, endDay);

  // Start = day after the previous month's (clamped) cut-off
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevEndDay = Math.min(cutOff, lastDayOf(prevYear, prevMonth));
  const cycleStartDate = new Date(dayEnd(prevYear, prevMonth, prevEndDay).getTime() + 1);

  // Pay date = first occurrence of disbursementDay strictly after the cut-off
  const disb = Number(cycle?.disbursementDay) || 5;
  let pY = year;
  let pM = month;
  if (disb <= endDay) {
    pM = month === 12 ? 1 : month + 1;
    pY = month === 12 ? year + 1 : year;
  }
  const payDate = dayStart(pY, pM, Math.min(disb, lastDayOf(pY, pM)));

  return { cycleStartDate, cycleEndDate, payDate };
}

/**
 * Reads the saved cycle setting and applies the continuity guard: if the
 * immediately preceding month already has a generated run, this cycle starts
 * right after that run's end. Switching cycle type mid-year therefore never
 * double-counts (overlap) or skips (gap) attendance days.
 */
export async function resolvePayrollCycle({ month, year }) {
  const cycle = (await SettingService.getSetting('payrollCycle').catch(() => null)) || DEFAULT_CYCLE;
  const window = computeCycleWindow({ month, year, cycle });

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevRun = await PayrollRun.findOne({
    month: prevMonth,
    year: prevYear,
    isDeleted: { $ne: true },
    status: { $in: ['review', 'approved', 'paid'] }
  })
    .select('cycleEndDate')
    .lean();

  if (prevRun?.cycleEndDate && prevRun.cycleEndDate < window.cycleEndDate) {
    window.cycleStartDate = new Date(new Date(prevRun.cycleEndDate).getTime() + 1);
  }

  return window;
}

/**
 * Salary structures in effect for a payroll cycle: per employee, the latest structure that started
 * on or before the cycle end. A revision dated after the cycle (e.g. a January raise entered in
 * December) is not paid in this cycle, and the structure it replaced still is.
 * shortcut: a change in the middle of a cycle is paid in full for that cycle (no pro-rating).
 */
export async function salaryInEffectFilter(cycleEndDate, employeeId = null) {
  // Only employees who still have an active salary: if every record is superseded/historical the
  // salary was withdrawn, and history must not be paid out again.
  const withActiveSalary = await SalaryStructure.distinct('employeeId', {
    status: 'active',
    isDeleted: false,
    ...(employeeId ? { employeeId } : {})
  });
  return {
    isDeleted: false,
    status: { $in: ['active', 'superseded', 'historical'] },
    effectiveFrom: { $lte: cycleEndDate },
    employeeId: { $in: withActiveSalary }
  };
}

/**
 * The salary an employee is actually on at `date` (default: now), as a plain object, or null.
 * A revision that starts later is `active` already but not in effect yet, so "status: active" is
 * the wrong question for money.
 */
export const findSalaryInEffect = async (employeeId, date = new Date()) =>
  SalaryStructure.findOne(await salaryInEffectFilter(date, employeeId)).sort({ effectiveFrom: -1, createdAt: -1 }).lean();

export function latestPerEmployee(structures) {
  const seen = new Set();
  return [...structures]
    .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom) || new Date(b.createdAt) - new Date(a.createdAt))
    .filter((s) => {
      const key = String(s.employeeId?._id || s.employeeId);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
