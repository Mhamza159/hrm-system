import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { encrypt } from '../src/utils/crypto.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

describe('Employee module audit: Leaves & Quota, scoped export', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_employee_audit'));
    await seedRolesAndAdmin();
    const sa = await User.findOne({ roles: (await Role.findOne({ name: 'Super Admin' }))._id });
    t.sa = sign(sa);

    const eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    const ops = await Department.create({ name: 'Operations', code: 'OPS' });
    const deptLeaveRole = await Role.create({
      name: 'Dept Leave Viewer',
      description: 'leave.view scoped to department',
      permissions: [{ action: 'leave.view', subject: 'Leave', scope: 'department' }]
    });
    const dmRole = await Role.findOne({ name: 'Department Manager' });

    let n = 0;
    const person = async (name, departmentId, roles, managerId = null) => {
      n += 1;
      const user = await User.create({ email: `e${n}@audit.test`, passwordHash: 'x', roles });
      const emp = await Employee.create({
        employeeCode: `AU-${n}`, name, email: `e${n}@audit.test`, phone: '03001234567', cnic: encrypt('35202-1234567-1'),
        joiningDate: new Date('2024-01-01'), status: 'Active', departmentId, managerId, userId: user._id
      });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp };
    };

    const viewer = await person('Eng Viewer', eng._id, [deptLeaveRole._id]);
    const manager = await person('Line Manager', eng._id, [dmRole._id]);
    t.engStaff = await person('Eng Staff', eng._id, [], manager.emp._id);
    t.opsStaff = await person('Ops Staff', ops._id, []);
    t.viewer = sign(viewer.user);
    t.manager = sign(manager.user);

    // Quota on record for the current year, plus a since-disabled type that still has usage
    const year = new Date().getUTCFullYear();
    const annual = await LeaveType.create({ name: 'Annual Leave', code: 'ANNUAL', daysPerYear: 14 });
    const retired = await LeaveType.create({ name: 'Retired Leave', code: 'RETIRED', daysPerYear: 5, isActive: false });
    await LeaveBalance.create({
      employeeId: t.engStaff.emp._id,
      year,
      balances: [
        { leaveTypeId: annual._id, allocatedDays: 14, usedDays: 3, pendingDays: 2 },
        { leaveTypeId: retired._id, allocatedDays: 5, usedDays: 1 }
      ]
    });
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  it("Super Admin sees another employee's real quota in Full Profile → Leaves & Quota", async () => {
    const res = await request(app).get(`/api/v1/leaves/balance?employeeId=${t.engStaff.emp._id}`).set('Authorization', `Bearer ${t.sa}`);
    expect(res.status).toBe(200);
    const codes = res.body.data.balances.map((b) => b.leaveType.code);
    expect(codes).toEqual(['ANNUAL']); // disabled leave types are not listed
    expect(res.body.data.balances[0]).toMatchObject({ allocatedDays: 14, usedDays: 3, pendingDays: 2, availableDays: 9 });
  });

  it('department-scoped leave viewers only reach their own department', async () => {
    const own = await request(app).get(`/api/v1/leaves/balance?employeeId=${t.engStaff.emp._id}`).set('Authorization', `Bearer ${t.viewer}`);
    expect(own.status).toBe(200);
    const other = await request(app).get(`/api/v1/leaves/balance?employeeId=${t.opsStaff.emp._id}`).set('Authorization', `Bearer ${t.viewer}`);
    expect(other.status).toBe(403);
  });

  it('employee export follows the report.export scope and masks CNIC outside HR', async () => {
    const res = await request(app)
      .get('/api/v1/employees/export')
      .set('Authorization', `Bearer ${t.manager}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const rows = [];
    wb.worksheets[0].eachRow((row, i) => i > 1 && rows.push(row.values));
    const names = rows.map((r) => r[2]);
    expect(names).toEqual(['Eng Staff']); // team scope = direct reports only
    expect(rows[0]).toContain('Restricted');
    expect(JSON.stringify(rows)).not.toContain('35202-1234567-1');
  });

  it('directory buckets: archived flag and status pattern return the right people', async () => {
    await Employee.updateOne({ _id: t.opsStaff.emp._id }, { status: 'Suspended' });
    const active = await request(app).get('/api/v1/employees?status=(Active|Probation|Notice)&limit=50').set('Authorization', `Bearer ${t.sa}`);
    const suspended = await request(app).get('/api/v1/employees?status=(Suspended|Terminated|Resigned)&limit=50').set('Authorization', `Bearer ${t.sa}`);
    const activeNames = active.body.data.items.map((e) => e.name);
    expect(activeNames).toContain('Eng Staff');
    expect(activeNames).not.toContain('Ops Staff');
    expect(suspended.body.data.items.map((e) => e.name)).toEqual(['Ops Staff']);
    expect(activeNames.some((nm) => /admin/i.test(nm))).toBe(false); // Super Admin record stays out of the directory
    expect(active.body.data.total).toBe(active.body.data.items.length);
  });
});
