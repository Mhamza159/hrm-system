/**
 * @file myTeam.comprehensive.e2e.test.js
 * @description Comprehensive multi-role E2E test suite for Plan 42-24:
 * My Team Module – Automatic Team Visibility, Multi-Squad Memberships,
 * Line Reporting Integration, PBAC Task Scoping & Route Precedence Verification.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import '../src/config/db.js';
import app from '../src/app.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Designation } from '../src/models/designation.model.js';
import { Team } from '../src/models/team.model.js';
import { Project } from '../src/models/project.model.js';
import { Task } from '../src/models/task.model.js';
import { Client } from '../src/models/client.model.js';
import { env } from '../src/config/env.js';
import { Shift } from '../src/models/shift.model.js';

describe('Phase 42 Plan 42-24: My Team Comprehensive E2E', () => {
  const testPassword = 'Password123!';

  let adminToken;
  let leaderToken;
  let memberToken;
  let outsiderToken;

  let adminUser;
  let leaderUser;
  let memberUser;
  let outsiderUser;

  let deptEngineering;
  let desigLead;
  let desigSenior;
  let desigMember;

  let empAdmin;
  let empLeader;
  let empMember;
  let empDirectReport;
  let empOutsider;

  let testClient;
  let squadAlpha;
  let squadBeta;
  let testProject;
  let task1;
  let task2;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_myteam_comp');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Team.deleteMany({});
    await Project.deleteMany({});
    await Task.deleteMany({});
    await Client.deleteMany({});

    // 1. Roles
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      isSystem: true,
      permissions: [
        { action: 'team.view', subject: 'Team', scope: 'all' },
        { action: 'team.manage', subject: 'Team', scope: 'all' },
        { action: 'project.view', subject: 'Project', scope: 'all' },
        { action: 'task.view', subject: 'Task', scope: 'all' },
        { action: 'org.view', subject: 'Organization', scope: 'all' }
      ]
    });

    const employeeRole = await Role.create({
      name: 'Employee',
      isSystem: true,
      permissions: [
        { action: 'team.view', subject: 'Team', scope: 'own' },
        { action: 'project.view', subject: 'Project', scope: 'own' },
        { action: 'task.view', subject: 'Task', scope: 'own' },
        { action: 'org.view', subject: 'Organization', scope: 'all' }
      ]
    });

    // 2. Department & Designations
    deptEngineering = await Department.create({
      name: 'Engineering & Technology',
      code: 'ENG',
      isActive: true
    });

    desigLead = await Designation.create({
      title: 'Principal Lead Engineer',
      code: 'PLE',
      departmentId: deptEngineering._id,
      grade: 'Lead',
      isActive: true
    });

    desigSenior = await Designation.create({
      title: 'Senior Full Stack Engineer',
      code: 'SFE',
      departmentId: deptEngineering._id,
      grade: 'Senior',
      isActive: true
    });

    desigMember = await Designation.create({
      title: 'Associate Engineer',
      code: 'ASE',
      departmentId: deptEngineering._id,
      grade: 'Mid',
      isActive: true
    });

    // 3. Employees
    empAdmin = await Employee.create({
      name: 'Super Admin User',
      employeeCode: 'EMP-ADM-01',
      email: 'admin.myteam@elvara.test',
      departmentId: deptEngineering._id,
      designationId: desigLead._id,
      employmentStatus: 'probation',
      joiningDate: new Date('2025-01-01')
    });

    empLeader = await Employee.create({
      name: 'Squad Leader Dev',
      employeeCode: 'EMP-LEAD-01',
      email: 'lead.myteam@elvara.test',
      departmentId: deptEngineering._id,
      designationId: desigLead._id,
      employmentStatus: 'probation',
      joiningDate: new Date('2025-01-01')
    });

    empMember = await Employee.create({
      name: 'Active Member Dev',
      employeeCode: 'EMP-MEM-01',
      email: 'member.myteam@elvara.test',
      departmentId: deptEngineering._id,
      designationId: desigSenior._id,
      employmentStatus: 'probation',
      joiningDate: new Date('2025-02-01')
    });

    empDirectReport = await Employee.create({
      name: 'Direct Subordinate Staff',
      employeeCode: 'EMP-SUB-01',
      email: 'subordinate.myteam@elvara.test',
      departmentId: deptEngineering._id,
      designationId: desigMember._id,
      managerId: empLeader._id, // Reports directly to empLeader
      employmentStatus: 'probation',
      joiningDate: new Date('2025-03-01')
    });

    empOutsider = await Employee.create({
      name: 'Outsider Employee',
      employeeCode: 'EMP-OUT-01',
      email: 'outsider.myteam@elvara.test',
      departmentId: deptEngineering._id,
      designationId: desigMember._id,
      employmentStatus: 'probation',
      joiningDate: new Date('2025-04-01')
    });

    // 4. Users with hashed passwords
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Super Admin',
      email: 'admin.myteam@elvara.test',
      passwordHash,
      roles: [superAdminRole._id],
      employeeId: empAdmin._id,
      isActive: true
    });

    leaderUser = await User.create({
      name: 'Squad Leader Dev',
      email: 'lead.myteam@elvara.test',
      passwordHash,
      roles: [employeeRole._id],
      employeeId: empLeader._id,
      isActive: true
    });

    memberUser = await User.create({
      name: 'Active Member Dev',
      email: 'member.myteam@elvara.test',
      passwordHash,
      roles: [employeeRole._id],
      employeeId: empMember._id,
      isActive: true
    });

    outsiderUser = await User.create({
      name: 'Outsider Employee',
      email: 'outsider.myteam@elvara.test',
      passwordHash,
      roles: [employeeRole._id],
      employeeId: empOutsider._id,
      isActive: true
    });

    empAdmin.userId = adminUser._id;
    await empAdmin.save();

    empLeader.userId = leaderUser._id;
    await empLeader.save();

    empMember.userId = memberUser._id;
    await empMember.save();

    empOutsider.userId = outsiderUser._id;
    await empOutsider.save();

    // 5. Auth Tokens
    const generateToken = (u, r) =>
      jwt.sign(
        {
          sub: u._id,
          userId: u._id,
          email: u.email,
          roles: [r.name],
          employeeId: u.employeeId
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '2h' }
      );

    adminToken = generateToken(adminUser, superAdminRole);
    leaderToken = generateToken(leaderUser, employeeRole);
    memberToken = generateToken(memberUser, employeeRole);
    outsiderToken = generateToken(outsiderUser, employeeRole);

    // 6. Client
    testClient = await Client.create({
      name: 'Apex Strategic Contact',
      companyName: 'Apex Strategic Ltd',
      email: 'contact@apexstrategic.test',
      phone: '+92-300-1112233',
      isActive: true
    });

    // 7. Squad Alpha (empLeader is leader, empMember is active Senior member)
    squadAlpha = await Team.create({
      code: 'SQ-ALPHA',
      name: 'Squad Alpha Core Platform',
      departmentId: deptEngineering._id,
      leaderId: empLeader._id,
      status: 'active',
      members: [
        {
          employeeId: empLeader._id,
          role: 'Lead',
          status: 'active',
          joinedAt: new Date('2025-01-01')
        },
        {
          employeeId: empMember._id,
          role: 'Senior',
          status: 'active',
          joinedAt: new Date('2025-02-01')
        }
      ]
    });

    // 8. Project Phoenix assigned to Squad Alpha
    testProject = await Project.create({
      code: 'PRJ-PHOENIX',
      name: 'Project Phoenix Modernization',
      clientId: testClient._id,
      departmentId: deptEngineering._id,
      teamId: squadAlpha._id,
      managerId: empLeader._id,
      status: 'active',
      priority: 'high',
      startDate: new Date('2025-01-15'),
      targetDate: new Date('2025-06-30')
    });

    // 9. Tasks on Project Phoenix
    task1 = await Task.create({
      taskCode: 'TSK-001',
      title: 'Build Authenticated Squad Overview Endpoint',
      projectId: testProject._id,
      reporterId: leaderUser._id,
      assigneeIds: [empMember._id],
      assigneeId: empMember._id,
      status: 'in_progress',
      priority: 'high',
      dueDate: new Date('2025-05-15')
    });

    task2 = await Task.create({
      taskCode: 'TSK-002',
      title: 'Review Architecture Security Topology',
      projectId: testProject._id,
      reporterId: leaderUser._id,
      assigneeIds: [empLeader._id],
      assigneeId: empLeader._id,
      status: 'todo',
      priority: 'medium',
      dueDate: new Date('2025-05-20')
    });
  });

  afterAll(async () => {
    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Team.deleteMany({});
    await Project.deleteMany({});
    await Task.deleteMany({});
    await Client.deleteMany({});
    await mongoose.disconnect();
  });

  // =========================================================================
  // TEST SCENARIOS
  // =========================================================================

  it('GET /api/v1/teams/my-overview as regular member accurately returns squads, role, and personal tasks', async () => {
    const res = await request(app)
      .get('/api/v1/teams/my-overview')
      .set('Authorization', `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { employee, squads, directReports, isLineManager, stats } = res.body.data;

    expect(employee.employeeCode).toBe('EMP-MEM-01');
    expect(squads.length).toBe(1);

    const squad = squads[0];
    expect(squad.code).toBe('SQ-ALPHA');
    expect(squad.isLeader).toBe(false);
    expect(squad.myRole).toBe('Senior');
    expect(squad.stats.totalMembers).toBe(2);
    expect(squad.stats.totalProjects).toBe(1);
    expect(squad.myTasks.length).toBe(1);
    expect(squad.myTasks[0].taskCode).toBe('TSK-001');

    // Not a line manager, so directReports must be empty
    expect(isLineManager).toBe(false);
    expect(directReports.length).toBe(0);
    expect(stats.totalSquads).toBe(1);
  });

  it('GET /api/v1/teams/my-overview as Team Leader reflects Leader status and line reports', async () => {
    const res = await request(app)
      .get('/api/v1/teams/my-overview')
      .set('Authorization', `Bearer ${leaderToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { squads, directReports, isLineManager, stats } = res.body.data;

    expect(squads.length).toBe(1);
    expect(squads[0].isLeader).toBe(true);
    expect(squads[0].myRole).toBe('Leader');

    // Has empDirectReport reporting to empLeader
    expect(isLineManager).toBe(true);
    expect(directReports.length).toBe(1);
    expect(directReports[0].employeeCode).toBe('EMP-SUB-01');
    expect(stats.ledSquadsCount).toBe(1);
  });

  it('GET /api/v1/teams/my-overview returns empty array gracefully for unassigned employee without crashing', async () => {
    const res = await request(app)
      .get('/api/v1/teams/my-overview')
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.squads.length).toBe(0);
    expect(res.body.data.directReports.length).toBe(0);
    expect(res.body.data.isLineManager).toBe(false);
  });

  it('GET /api/v1/teams/:id/my-team-tasks as Team Leader returns all tasks across the squad projects', async () => {
    const res = await request(app)
      .get(`/api/v1/teams/${squadAlpha._id}/my-team-tasks`)
      .set('Authorization', `Bearer ${leaderToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.canViewAllTeamTasks).toBe(true);
    expect(res.body.data.tasks.length).toBe(2);
  });

  it('GET /api/v1/teams/:id/my-team-tasks as regular member only returns personal assigned task under own scope', async () => {
    const res = await request(app)
      .get(`/api/v1/teams/${squadAlpha._id}/my-team-tasks`)
      .set('Authorization', `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.canViewAllTeamTasks).toBe(false);
    expect(res.body.data.tasks.length).toBe(1);
    expect(res.body.data.tasks[0].taskCode).toBe('TSK-001');
  });

  it('GET /api/v1/teams/:id/my-team-tasks strictly blocks unassigned outsider with 403 Forbidden', async () => {
    const res = await request(app)
      .get(`/api/v1/teams/${squadAlpha._id}/my-team-tasks`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('Multiple team memberships: adding employee to second squad cleanly partitions both teams', async () => {
    squadBeta = await Team.create({
      code: 'SQ-BETA',
      name: 'Squad Beta Cloud Ops',
      departmentId: deptEngineering._id,
      leaderId: empAdmin._id,
      status: 'active',
      members: [
        {
          employeeId: empAdmin._id,
          role: 'Lead',
          status: 'active',
          joinedAt: new Date('2025-01-01')
        },
        {
          employeeId: empMember._id,
          role: 'Specialist',
          status: 'active',
          joinedAt: new Date('2025-03-01')
        }
      ]
    });

    const res = await request(app)
      .get('/api/v1/teams/my-overview')
      .set('Authorization', `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.squads.length).toBe(2);

    const alpha = res.body.data.squads.find((s) => s.code === 'SQ-ALPHA');
    const beta = res.body.data.squads.find((s) => s.code === 'SQ-BETA');

    expect(alpha.myRole).toBe('Senior');
    expect(beta.myRole).toBe('Specialist');
  });

  it('Module M4 historical endpoint GET /api/v1/teams/my continues to return line direct reports without collision', async () => {
    const res = await request(app)
      .get('/api/v1/teams/my')
      .set('Authorization', `Bearer ${leaderToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.directReports.length).toBe(1);
    expect(res.body.data.directReports[0].employeeCode).toBe('EMP-SUB-01');
  });

  it('roster members carry designation, department and assigned shift (My Team cards + squad dashboard)', async () => {
    const shift = await Shift.create({ name: 'Morning Shift', code: 'MRN-MT', startTime: '09:00', endTime: '17:00' });
    await Employee.updateOne({ _id: empMember._id }, { shiftId: shift._id });

    const overview = await request(app).get('/api/v1/teams/my-overview').set('Authorization', `Bearer ${memberToken}`);
    const me = overview.body.data.squads[0].members.find((m) => m.employeeId?.employeeCode === 'EMP-MEM-01').employeeId;
    expect(me.shiftId).toMatchObject({ name: 'Morning Shift', startTime: '09:00', endTime: '17:00' });
    expect(me.departmentId.name).toBe(deptEngineering.name);
    expect(me.designationId.title).toBe(desigSenior.title);

    const dash = await request(app).get(`/api/v1/teams/${squadAlpha._id}/dashboard`).set('Authorization', `Bearer ${adminToken}`);
    expect(dash.status).toBe(200);
    const row = dash.body.data.team.members.find((m) => m.employeeId?.employeeCode === 'EMP-MEM-01').employeeId;
    expect(row.shiftId.name).toBe('Morning Shift');
    expect(row.departmentId.name).toBe(deptEngineering.name);

    // Direct-report cards (line manager view) get the flat shape the card renders
    await Employee.updateOne({ _id: empDirectReport._id }, { shiftId: shift._id });
    const lead = await request(app).get('/api/v1/teams/my-overview').set('Authorization', `Bearer ${leaderToken}`);
    const report = lead.body.data.directReports.find((r) => r._id === empDirectReport._id.toString());
    expect(report.shift).toMatchObject({ name: 'Morning Shift', startTime: '09:00', endTime: '17:00' });
    expect(report.department).toBe(deptEngineering.name);
    expect(typeof report.designation).toBe('string');
  });

  it('Activity Trail records membership changes in plain language (no raw team snapshots)', async () => {
    const res = await request(app)
      .post(`/api/v1/teams/${squadAlpha._id}/membership`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'role_changed', employeeId: empMember._id.toString(), role: 'Specialist', reason: 'Owns the API layer' });
    expect(res.status).toBe(200);

    const feed = await request(app).get(`/api/v1/teams/${squadAlpha._id}/activities`).set('Authorization', `Bearer ${adminToken}`);
    const entry = feed.body.data.data.find((a) => a.description?.includes('Active Member Dev'));
    expect(entry.description).toBe("Changed Active Member Dev's role from Senior to Specialist");
    expect(entry.details).toMatchObject({ employee: 'Active Member Dev', newRole: 'Specialist', reason: 'Owns the API layer' });
    expect(entry.details.before).toBeNull();
    expect(JSON.stringify(entry.details)).not.toContain('buffer');
  });
});
