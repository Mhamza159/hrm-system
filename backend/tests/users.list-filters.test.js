import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Employee } from '../src/models/employee.model.js';
import { getUsers } from '../src/modules/users/user.service.js';

const oid = () => new mongoose.Types.ObjectId();

describe('User Access list: filters, search, pagination', () => {
  const roleDM = oid(), roleEmp = oid(), deptA = oid(), deptB = oid();
  const admin = { _id: oid(), roles: [{ name: 'Super Admin' }] };
  const ids = { mgr: oid(), a1: oid(), b1: oid(), noRole: oid() };

  beforeAll(async () => {
    const uri = env.MONGO_URI.replace('hrm_development', 'hrm_test_users_filters');
    if (!uri.includes('hrm_test')) throw new Error('Refusing to run: not a hrm_test database');
    await mongoose.connect(uri);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Promise.all([User, Employee].map((m) => m.collection.deleteMany({})));
    const u = (id, email, roles, createdAt) => ({ _id: id, email, roles, isActive: true, isDeleted: false, createdAt });
    await User.collection.insertMany([
      u(ids.mgr, 'mgr@x.com', [roleDM, roleEmp], new Date('2026-01-04')),
      u(ids.a1, 'a1@x.com', [roleEmp], new Date('2026-01-03')),
      u(ids.b1, 'b1@x.com', [roleEmp], new Date('2026-01-02')),
      u(ids.noRole, 'c++dev@x.com', [], new Date('2026-01-01'))
    ]);
    await Employee.collection.insertMany([
      { _id: oid(), userId: ids.mgr, name: 'Mgr', employeeCode: 'E1', departmentId: deptA, isDeleted: false },
      { _id: oid(), userId: ids.a1, name: 'Alice', employeeCode: 'E2', departmentId: deptA, isDeleted: false },
      { _id: oid(), userId: ids.b1, name: 'Bob', employeeCode: 'E3', departmentId: deptB, isDeleted: false }
    ]);
  });

  const emails = (r) => r.users.map((x) => x.email);

  it('treats search text literally (regex characters do not crash)', async () => {
    expect(emails(await getUsers({ search: 'c++' }, admin))).toEqual(['c++dev@x.com']);
    expect((await getUsers({ search: '(' }, admin)).total).toBe(0);
  });

  it('role filter is not overwritten by accessStatus=assigned', async () => {
    const r = await getUsers({ roleId: String(roleDM), accessStatus: 'assigned' }, admin);
    expect(emails(r)).toEqual(['mgr@x.com']);
  });

  it('paginates with page/limit as query strings', async () => {
    const p2 = await getUsers({ page: '2', limit: '2' }, admin);
    expect(p2).toMatchObject({ total: 4, page: 2, limit: 2, totalPages: 2 });
    expect(emails(p2)).toEqual(['b1@x.com', 'c++dev@x.com']);
  });

  it('department filter never widens a regular employee beyond their own account', async () => {
    const staff = { _id: ids.a1, roles: [{ name: 'Employee' }] };
    expect(emails(await getUsers({ departmentId: String(deptA) }, staff))).toEqual(['a1@x.com']);
    expect((await getUsers({ departmentId: String(deptB) }, staff)).total).toBe(0);
  });
});
