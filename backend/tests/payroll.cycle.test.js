import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { Setting } from '../src/models/setting.model.js';
import { SettingService } from '../src/modules/settings/setting.service.js';
import { payrollCycleSchema } from '../src/modules/settings/setting.validation.js';
import { computeCycleWindow, resolvePayrollCycle } from '../src/modules/payroll/payrollCycle.js';
import { calculateWorkingDaysInRange, calculateWorkingDaysInMonth } from '../src/utils/workdayHelper.js';

const iso = (d) => d.toISOString();
const custom = (endDay, disbursementDay = 1) => ({
  cycleType: 'custom_range', startDay: (endDay % 31) + 1, endDay, disbursementDay
});

describe('Payroll cycle window (Settings → Payroll Cycle)', () => {
  it('calendar month: 1st → last day, pay date = disbursementDay of next month', () => {
    const w = computeCycleWindow({ month: 2, year: 2026, cycle: { cycleType: 'calendar_month', disbursementDay: 5 } });
    expect(iso(w.cycleStartDate)).toBe('2026-02-01T00:00:00.000Z');
    expect(iso(w.cycleEndDate)).toBe('2026-02-28T23:59:59.999Z');
    expect(iso(w.payDate)).toBe('2026-03-05T00:00:00.000Z');
  });

  it('custom 26→25: "May" payroll covers 26 Apr → 25 May', () => {
    const w = computeCycleWindow({ month: 5, year: 2026, cycle: custom(25, 1) });
    expect(iso(w.cycleStartDate)).toBe('2026-04-26T00:00:00.000Z');
    expect(iso(w.cycleEndDate)).toBe('2026-05-25T23:59:59.999Z');
    expect(iso(w.payDate)).toBe('2026-06-01T00:00:00.000Z');
  });

  it('pays in the same month when disbursementDay falls after the cut-off', () => {
    const w = computeCycleWindow({ month: 5, year: 2026, cycle: custom(25, 28) });
    expect(iso(w.payDate)).toBe('2026-05-28T00:00:00.000Z');
  });

  it('January cycle reaches back into December of the previous year', () => {
    const w = computeCycleWindow({ month: 1, year: 2027, cycle: custom(25, 1) });
    expect(iso(w.cycleStartDate)).toBe('2026-12-26T00:00:00.000Z');
    expect(iso(w.payDate)).toBe('2027-02-01T00:00:00.000Z');
  });

  it('short months stay contiguous for a 30th cut-off (no gap, no overlap)', () => {
    const feb = computeCycleWindow({ month: 2, year: 2026, cycle: custom(30) });
    const mar = computeCycleWindow({ month: 3, year: 2026, cycle: custom(30) });
    expect(iso(feb.cycleStartDate)).toBe('2026-01-31T00:00:00.000Z');
    expect(iso(feb.cycleEndDate)).toBe('2026-02-28T23:59:59.999Z');
    expect(mar.cycleStartDate.getTime()).toBe(feb.cycleEndDate.getTime() + 1);
  });

  it('clamps a 31st disbursement day in a 30-day month', () => {
    const w = computeCycleWindow({ month: 3, year: 2026, cycle: { cycleType: 'calendar_month', disbursementDay: 31 } });
    expect(iso(w.payDate)).toBe('2026-04-30T00:00:00.000Z');
  });

  it('counts working days over a cross-month range', () => {
    // 26 Apr (Sun) → 25 May 2026 (Mon) = 30 days, Mon–Fri: 21; minus 1 May holiday = 20
    const n = calculateWorkingDaysInRange(
      new Date('2026-04-26T00:00:00Z'), new Date('2026-05-25T23:59:59.999Z'),
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], new Set(['2026-05-01'])
    );
    expect(n).toBe(20);
    // Monthly helper (now delegating to the range helper) keeps its result
    expect(calculateWorkingDaysInMonth(2026, 11, ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'])).toBe(21);
  });

  it('validation rejects a non-contiguous custom range', () => {
    expect(payrollCycleSchema.safeParse(custom(25)).success).toBe(true);
    expect(payrollCycleSchema.safeParse({ ...custom(25), startDay: 1 }).success).toBe(false);
    expect(payrollCycleSchema.safeParse({ cycleType: 'calendar_month', startDay: 1, endDay: 30, disbursementDay: 5 }).success).toBe(true);
  });
});

describe('Payroll cycle continuity guard (DB)', () => {
  beforeAll(async () => {
    const uri = env.MONGO_URI.replace('hrm_development', 'hrm_test_payroll_cycle');
    if (!uri.includes('hrm_test')) throw new Error('Refusing to run: not a hrm_test database');
    await mongoose.connect(uri);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await PayrollRun.collection.deleteMany({});
    await Setting.findOneAndUpdate(
      { key: 'payrollCycle' },
      { key: 'payrollCycle', value: custom(25, 1) },
      { upsert: true }
    );
    SettingService.clearCache();
  });

  it('switching from calendar month to 26→25 does not re-count 26–30 April', async () => {
    // April was already processed the old way (1 → 30 April)
    await PayrollRun.create({
      month: 4, year: 2026, status: 'paid', generatedBy: new mongoose.Types.ObjectId(),
      cycleStartDate: new Date('2026-04-01T00:00:00Z'),
      cycleEndDate: new Date('2026-04-30T23:59:59.999Z'),
      payDate: new Date('2026-04-30T00:00:00Z')
    });
    const w = await resolvePayrollCycle({ month: 5, year: 2026 });
    expect(iso(w.cycleStartDate)).toBe('2026-05-01T00:00:00.000Z');
    expect(iso(w.cycleEndDate)).toBe('2026-05-25T23:59:59.999Z');
  });

  it('uses the configured window when there is no previous run', async () => {
    const w = await resolvePayrollCycle({ month: 5, year: 2026 });
    expect(iso(w.cycleStartDate)).toBe('2026-04-26T00:00:00.000Z');
  });
});
