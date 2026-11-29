import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Employee } from '../src/models/employee.model.js';
import { Team } from '../src/models/team.model.js';
import { Project } from '../src/models/project.model.js';
import { getTeams } from '../src/modules/projects/team.service.js';

const oid = () => new mongoose.Types.ObjectId();

// req.user from authenticate() carries employeeId as a bare ObjectId (not populated).
describe('Teams list: Department Manager scope', () => {
  const deptA = oid(), deptB = oid(), mgrE = oid(), otherE = oid();
  const user = { _id: oid(), employeeId: mgrE };

  beforeAll(async () => {
    const uri = env.MONGO_URI.replace('hrm_development', 'hrm_test_teams_dept_scope');
    if (!uri.includes('hrm_test')) throw new Error('Refusing to run: not a hrm_test database');
    await mongoose.connect(uri);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Promise.all([Employee, Team, Project].map((m) => m.collection.deleteMany({})));
    await Employee.collection.insertMany([
      { _id: mgrE, name: 'Mgr', employeeCode: 'M1', departmentId: deptA },
      { _id: otherE, name: 'Other', employeeCode: 'O1', departmentId: deptB }
    ]);
    await Team.collection.insertMany([
      { _id: oid(), name: 'Own dept', code: 'OWN', departmentId: deptA, leaderId: otherE, members: [], status: 'active', isDeleted: false },
      { _id: oid(), name: 'Led elsewhere', code: 'LED', departmentId: deptB, leaderId: mgrE, members: [], status: 'active', isDeleted: false },
      { _id: oid(), name: 'Member elsewhere', code: 'MEM', departmentId: deptB, leaderId: otherE, members: [{ employeeId: mgrE, status: 'active' }], status: 'active', isDeleted: false },
      { _id: oid(), name: 'Left elsewhere', code: 'LFT', departmentId: deptB, leaderId: otherE, members: [{ employeeId: mgrE, status: 'inactive' }], status: 'active', isDeleted: false },
      { _id: oid(), name: 'Not mine', code: 'NOT', departmentId: deptB, leaderId: otherE, members: [], status: 'active', isDeleted: false }
    ]);
  });

  it('resolves the department from the profile and adds teams led or joined elsewhere', async () => {
    const { teams } = await getTeams({ user, scope: 'department' });
    expect(teams.map((t) => t.name).sort()).toEqual(['Led elsewhere', 'Member elsewhere', 'Own dept']);
  });
});
