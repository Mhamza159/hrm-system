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

// Hierarchy: CEO → Lead (Eng) → Dev (Eng);  CEO → Sales Head (Sales)
const ids = (tree) => tree.flatMap((n) => [n.name, ...ids(n.children || [])]);

describe('Org Chart PBAC/RBAC: every org.view scope and a revoked permission', () => {
  const tokens = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_orgchart_pbac'));
    const eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    const sales = await Department.create({ name: 'Sales', code: 'SAL' });

    const role = (name, scope) =>
      Role.create({ name, description: name, permissions: scope ? [{ action: 'org.view', subject: 'Organization', scope }] : [] });
    const roles = {
      all: await role('Org All', 'all'),
      department: await role('Org Dept', 'department'),
      team: await role('Org Team', 'team'),
      own: await role('Org Own', 'own'),
      none: await role('No Org Access', null)
    };

    let n = 0;
    const person = async (name, departmentId, managerId, roleDoc) => {
      n += 1;
      const user = await User.create({ email: `p${n}@pbac.test`, passwordHash: 'x', roles: [roleDoc._id] });
      const emp = await Employee.create({
        employeeCode: `PB-${n}`, name, email: `p${n}@pbac.test`, phone: '03001234567',
        joiningDate: new Date('2025-01-01'), status: 'Active', departmentId, managerId, userId: user._id
      });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp };
    };

    const ceo = await person('CEO', null, null, roles.all);
    const lead = await person('Lead', eng._id, ceo.emp._id, roles.team);
    await person('Dev', eng._id, lead.emp._id, roles.own);
    await person('Sales Head', sales._id, ceo.emp._id, roles.department);
    const outsider = await person('No Access', sales._id, ceo.emp._id, roles.none);

    const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const byName = async (name) => sign(await User.findById((await Employee.findOne({ name })).userId));
    tokens.all = sign(ceo.user);
    tokens.team = sign(lead.user);
    tokens.own = await byName('Dev');
    tokens.department = await byName('Sales Head');
    tokens.none = sign(outsider.user);
    tokens.ceoEmpId = ceo.emp._id.toString();
    tokens.engId = eng._id.toString();
    tokens.salesId = sales._id.toString();
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const chart = (token, query = '') => request(app).get(`/api/v1/org-chart${query}`).set('Authorization', `Bearer ${token}`);

  it('a role with org.view switched off gets 403 on every org chart route', async () => {
    expect((await chart(tokens.none)).status).toBe(403);
    expect((await request(app).get('/api/v1/departments/org-chart').set('Authorization', `Bearer ${tokens.none}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/org-chart')).status).toBe(401);
  });

  it("scope 'all' sees the whole company", async () => {
    const res = await chart(tokens.all);
    expect(res.status).toBe(200);
    expect(ids(res.body.data.tree).sort()).toEqual(['CEO', 'Dev', 'Lead', 'No Access', 'Sales Head']);
  });

  it("scope 'department' sees only their own department", async () => {
    const res = await chart(tokens.department);
    expect(ids(res.body.data.tree).sort()).toEqual(['No Access', 'Sales Head']);
    // Asking for another department returns nothing, not that department
    expect(ids((await chart(tokens.department, `?departmentId=${tokens.engId}`)).body.data.tree)).toEqual([]);
  });

  it("scope 'team' sees self + reports and cannot re-root at someone above them", async () => {
    expect(ids((await chart(tokens.team)).body.data.tree).sort()).toEqual(['Dev', 'Lead']);
    expect(ids((await chart(tokens.team, `?employeeId=${tokens.ceoEmpId}`)).body.data.tree).sort()).toEqual(['Dev', 'Lead']);
    // Filtering to a department they are not in must not fall back to that department's chart
    expect(ids((await chart(tokens.team, `?departmentId=${tokens.salesId}`)).body.data.tree)).toEqual([]);
  });

  it("scope 'own' sees only their own reporting line", async () => {
    const res = await chart(tokens.own);
    expect(res.status).toBe(200);
    expect(ids(res.body.data.tree).sort()).toEqual(['CEO', 'Dev', 'Lead']);
    expect(ids((await chart(tokens.own, `?employeeId=${tokens.ceoEmpId}&viewMode=team`)).body.data.tree)).not.toContain('Sales Head');
  });

  it('Department view lists every person exactly once (same headcount as Company Wide)', async () => {
    const company = (await chart(tokens.all)).body.data;
    const dept = (await chart(tokens.all, '?viewMode=department')).body.data;
    const deptNames = ids(dept.tree);
    expect(new Set(deptNames).size).toBe(deptNames.length); // no one drawn twice
    expect(deptNames.sort()).toEqual(ids(company.tree).sort());
    expect(dept.stats.totalNodes).toBe(company.stats.totalNodes);
    // A cross-department report (Lead, Engineering, reports to the CEO) heads their department's chart
    expect(dept.tree.map((n) => n.name)).toContain('Lead');
  });
});
