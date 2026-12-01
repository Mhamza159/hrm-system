/**
 * My Attendance → Employee Wise statement: real per-day data and attendance.view scoping.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Shift } from '../src/models/shift.model.js';
import { Attendance } from '../src/models/attendance.model.js';
import { Leave } from '../src/models/leave.model.js';
import { Holiday } from '../src/models/holiday.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const pkt = (day, hh, mm) => new Date(Date.UTC(2026, 9, day, hh - 5, mm)); // Asia/Karachi = UTC+5

describe('Employee Wise attendance statement', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_att_statement'));
    await seedRolesAndAdmin();
    const role = async (name) => (await Role.findOne({ name }))._id;
    const dept = await Department.create({ name: 'Engineering', code: 'ENG' });
    const ops = await Department.create({ name: 'Operations', code: 'OPS' });
    const shift = await Shift.create({ name: 'Morning', code: 'MRN-ST', startTime: '09:00', endTime: '18:00', breakMinutes: 60, workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] });

    let n = 0;
    const person = async (name, roleName, extra = {}) => {
      n += 1;
      const user = await User.create({ email: `st${n}@statement.test`, passwordHash: 'x', roles: [await role(roleName)] });
      const emp = await Employee.create({
        employeeCode: `ST-${n}`, name, email: `st${n}@statement.test`, phone: '03001234567',
        joiningDate: new Date('2026-01-01'), status: 'Active', userId: user._id, departmentId: dept._id, shiftId: shift._id, ...extra
      });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp, token: sign(user) };
    };

    t.manager = await person('Line Manager', 'Department Manager');
    t.dev = await person('Developer', 'Employee', { managerId: t.manager.emp._id });
    t.other = await person('Ops Person', 'Employee', { departmentId: ops._id });
    t.hr = await person('HR Person', 'HR Manager');

    // October 2026: Oct 1 is a Thursday
    await Attendance.collection.insertMany([
      { employeeId: t.dev.emp._id, date: new Date(Date.UTC(2026, 9, 5)), status: 'late', checkIn: pkt(5, 10, 20), checkOut: pkt(5, 18, 0), totalBreakMinutes: 30, workDurationMinutes: 430, overtimeMinutes: 0, overtimeApproved: false, flags: [], breaks: [], isDeleted: false },
      { employeeId: t.dev.emp._id, date: new Date(Date.UTC(2026, 9, 9)), status: 'present', checkIn: pkt(9, 9, 0), checkOut: pkt(9, 19, 0), totalBreakMinutes: 60, workDurationMinutes: 540, overtimeMinutes: 60, overtimeApproved: true, flags: [], breaks: [], isDeleted: false }
    ]);
    await Leave.collection.insertOne({ employeeId: t.dev.emp._id, leaveTypeId: new mongoose.Types.ObjectId(), startDate: new Date(Date.UTC(2026, 9, 6)), endDate: new Date(Date.UTC(2026, 9, 6)), days: 1, halfDay: 'none', status: 'approved', reason: 'Family' });
    await Holiday.collection.insertOne({ name: 'Founders Day', date: new Date(Date.UTC(2026, 9, 8)), year: 2026, type: 'company', isActive: true });
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const statement = (token, query = '') => request(app).get(`/api/v1/attendance/statement?month=2026-10${query}`).set('Authorization', `Bearer ${token}`);

  it('builds each day from stored records (late minutes, leave, holiday, absent, weekly off, overtime)', async () => {
    const res = await statement(t.dev.token);
    expect(res.status).toBe(200);
    const { days, summary, schedule, employee } = res.body.data;
    const day = (n) => days[n - 1];

    expect(employee.name).toBe('Developer');
    expect(days).toHaveLength(31);
    expect(schedule.weeklyOffDays).toEqual(['Sunday', 'Saturday']);
    expect(day(5)).toMatchObject({ status: 'late', lateMinutes: 80, breakMinutes: 30, workMinutes: 430 });
    expect(day(5).lowByMinutes).toBe(480 - 430); // 9h shift − 1h break = 8h expected
    expect(day(6)).toMatchObject({ status: 'on_leave' });
    expect(day(7)).toMatchObject({ status: 'absent' });
    expect(day(8)).toMatchObject({ status: 'holiday', holidayName: 'Founders Day' });
    expect(day(9)).toMatchObject({ status: 'present', overtimeMinutes: 60, overtimeApproved: true, lowByMinutes: 0 });
    expect(day(3)).toMatchObject({ status: 'weekly_off', isWeeklyOff: true }); // Saturday

    expect(summary).toMatchObject({
      presentDays: 2, onTimeDays: 1, lateDays: 1, leaveDays: 1, holidays: 1,
      weeklyOffDays: 9, totalWorkMinutes: 970, totalBreakMinutes: 90, overtimeMinutes: 60, approvedOvertimeMinutes: 60
    });
    // 31 days − 9 weekly offs − 1 holiday = 21 scheduled days; 2 attended
    expect(summary.absentDays).toBe(21 - 2 - 1);
    expect(summary.attendanceRate).toBe(Math.round((2 / 21) * 100));
  });

  it("an employee sees only their own statement", async () => {
    expect((await statement(t.dev.token, `&employeeId=${t.other.emp._id}`)).status).toBe(403);
    const picker = await request(app).get('/api/v1/attendance/statement/employees').set('Authorization', `Bearer ${t.dev.token}`);
    expect(picker.body.data.scope).toBe('own');
    expect(picker.body.data.employees.map((e) => e.name)).toEqual(['Developer']);
  });

  it('a team-scoped manager reaches direct reports only; HR reaches everyone', async () => {
    expect((await statement(t.manager.token, `&employeeId=${t.dev.emp._id}`)).status).toBe(200);
    expect((await statement(t.manager.token, `&employeeId=${t.other.emp._id}`)).status).toBe(403);
    const picker = await request(app).get('/api/v1/attendance/statement/employees').set('Authorization', `Bearer ${t.manager.token}`);
    expect(picker.body.data.employees.map((e) => e.name).sort()).toEqual(['Developer', 'Line Manager']);

    expect((await statement(t.hr.token, `&employeeId=${t.other.emp._id}`)).status).toBe(200);
  });
});
