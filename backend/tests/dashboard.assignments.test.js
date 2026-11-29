import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Employee } from '../src/models/employee.model.js';
import { Team } from '../src/models/team.model.js';
import { Project } from '../src/models/project.model.js';
import { getManagerAssignments } from '../src/modules/dashboard/dashboard.service.js';

const oid = () => new mongoose.Types.ObjectId();

describe('Manager dashboard project-module assignments', () => {
  const mgrE = oid(), mgrU = oid(), otherE = oid(), memberE = oid();
  const user = { _id: mgrU, employeeId: mgrE };

  beforeAll(async () => {
    const uri = env.MONGO_URI.replace('hrm_development', 'hrm_test_dash_assignments');
    if (!uri.includes('hrm_test')) throw new Error('Refusing to run: not a hrm_test database');
    await mongoose.connect(uri);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Promise.all([Employee, Team, Project].map((m) => m.collection.deleteMany({})));
    await Employee.collection.insertMany([
      { _id: mgrE, name: 'Huzaifa', employeeCode: 'M1' },
      { _id: otherE, name: 'Other', employeeCode: 'O1' }
    ]);
  });

  it('lists teams I lead or belong to and projects I manage, ignoring archived and others', async () => {
    const led = oid(), joined = oid();
    await Team.collection.insertMany([
      { _id: led, name: 'Team A', code: 'TA', leaderId: mgrE, members: [{ employeeId: memberE, role: 'Member', status: 'active' }], status: 'active', isDeleted: false },
      { _id: joined, name: 'Team B', code: 'TB', leaderId: otherE, members: [{ employeeId: mgrE, role: 'Senior', status: 'active' }], status: 'active', isDeleted: false },
      { _id: oid(), name: 'Old', code: 'OLD', leaderId: mgrE, members: [], status: 'archived', isDeleted: false },
      { _id: oid(), name: 'Left', code: 'LF', leaderId: otherE, members: [{ employeeId: mgrE, status: 'inactive' }], status: 'active', isDeleted: false }
    ]);
    const managed = oid(), viaTeam = oid();
    await Project.collection.insertMany([
      { _id: managed, name: 'Payroll Revamp', code: 'P1', managerId: mgrU, members: [], status: 'active', isDeleted: false, endDate: new Date('2030-01-01') },
      { _id: viaTeam, name: 'Team A Work', code: 'P2', managerId: oid(), teamId: led, members: [], status: 'in_progress', isDeleted: false, endDate: new Date('2030-02-01') },
      { _id: oid(), name: 'Done', code: 'P3', managerId: mgrU, members: [], status: 'completed', isDeleted: false },
      { _id: oid(), name: 'Not mine', code: 'P4', managerId: oid(), members: [], status: 'active', isDeleted: false }
    ]);

    const { assignedTeams, managedProjects } = await getManagerAssignments(user, mgrE);

    const byName = Object.fromEntries(assignedTeams.map((t) => [t.name, t]));
    expect(Object.keys(byName).sort()).toEqual(['Team A', 'Team B']);
    expect(byName['Team A']).toMatchObject({ myRole: 'Team Leader', memberCount: 2 });
    expect(byName['Team B']).toMatchObject({ myRole: 'Senior', leaderName: 'Other', memberCount: 2 });

    expect(managedProjects.map((p) => p.name)).toEqual(['Payroll Revamp', 'Team A Work']);
    expect(managedProjects[0].myRole).toBe('Project Manager');
    expect(managedProjects[1]).toMatchObject({ myRole: 'Team project', teamName: 'Team A' });
  });

  it('still finds managed projects when the user has no employee profile', async () => {
    await Project.collection.insertOne({ _id: oid(), name: 'Solo', code: 'S1', managerId: mgrU, members: [], status: 'active', isDeleted: false });
    const { assignedTeams, managedProjects } = await getManagerAssignments(user, null);
    expect(assignedTeams).toEqual([]);
    expect(managedProjects.map((p) => p.name)).toEqual(['Solo']);
  });
});
