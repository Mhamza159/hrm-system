/**
 * @file teams.comprehensive.e2e.test.js
 * @description Comprehensive multi-role E2E test suite for Plan 42-23:
 * Teams & Squad Module – RBAC/PBAC Compliance, Dashboard Telemetry, Project Linkage,
 * User Teams Scoping, and Membership History Integrity.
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

describe('Phase 42 Plan 42-23: Teams & Squad Comprehensive E2E', () => {
  const testPassword = 'Password123!';

  let adminToken;
  let deptManagerToken;
  let employeeToken;

  let adminUser;
  let deptManagerUser;
  let employeeUser;

  let deptEngineering;
  let deptMarketing;
  let desigLead;
  let desigSenior;
  let desigMember;

  let empLeader;
  let empSenior;
  let empMember;
  let empMarketing;

  let testClient;
  let testTeam;
  let testProject;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_teams_comp');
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
        { action: 'project.manage', subject: 'Project', scope: 'all' }
      ]
    });

    const deptManagerRole = await Role.create({
      name: 'Department Manager',
      isSystem: true,
      permissions: [
        { action: 'team.view', subject: 'Team', scope: 'department' },
        { action: 'team.manage', subject: 'Team', scope: 'department' },
        { action: 'project.view', subject: 'Project', scope: 'department' }
      ]
    });

    const employeeRole = await Role.create({
      name: 'Employee',
      isSystem: true,
      permissions: [
        { action: 'team.view', subject: 'Team', scope: 'own' },
        { action: 'project.view', subject: 'Project', scope: 'own' }
      ]
    });

    // 2. Departments & Designations
    deptEngineering = await Department.create({
      name: 'Engineering Systems',
      code: 'ENG',
      isDeleted: false
    });

    deptMarketing = await Department.create({
      name: 'Growth Marketing',
      code: 'MKT',
      isDeleted: false
    });

    desigLead = await Designation.create({
      title: 'Principal Lead Engineer',
      code: 'PLE',
      departmentId: deptEngineering._id,
      grade: 'Lead',
      isDeleted: false
    });

    desigSenior = await Designation.create({
      title: 'Senior Full Stack Specialist',
      code: 'SFS',
      departmentId: deptEngineering._id,
      grade: 'Senior',
      isDeleted: false
    });

    desigMember = await Designation.create({
      title: 'Software Developer',
      code: 'DEV',
      departmentId: deptEngineering._id,
      grade: 'Mid',
      isDeleted: false
    });

    const hashedPassword = await bcrypt.hash(testPassword, 10);

    // 3. Employees & Users
    adminUser = await User.create({
      email: 'admin.team@hrm.company.pk',
      passwordHash: hashedPassword,
      roles: [superAdminRole._id],
      status: 'active'
    });
    adminToken = jwt.sign(
      { sub: adminUser._id, userId: adminUser._id, email: adminUser.email, roles: ['Super Admin'] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    empLeader = await Employee.create({
      name: 'Hamza Leader',
      employeeCode: 'EMP-001',
      email: 'leader@hrm.company.pk',
      departmentId: deptEngineering._id,
      designationId: desigLead._id,
      status: 'Active',
      isDeleted: false
    });

    deptManagerUser = await User.create({
      email: 'deptmgr.team@hrm.company.pk',
      passwordHash: hashedPassword,
      roles: [deptManagerRole._id],
      employeeId: empLeader._id,
      status: 'active'
    });
    deptManagerToken = jwt.sign(
      { sub: deptManagerUser._id, userId: deptManagerUser._id, email: deptManagerUser.email, roles: ['Department Manager'], employeeId: empLeader._id },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    empLeader.userId = deptManagerUser._id;
    await empLeader.save();

    empSenior = await Employee.create({
      name: 'Bilal Senior',
      employeeCode: 'EMP-002',
      email: 'bilal@hrm.company.pk',
      departmentId: deptEngineering._id,
      designationId: desigSenior._id,
      status: 'Active',
      isDeleted: false
    });

    empMember = await Employee.create({
      name: 'Zain Developer',
      employeeCode: 'EMP-003',
      email: 'zain@hrm.company.pk',
      departmentId: deptEngineering._id,
      designationId: desigMember._id,
      status: 'Active',
      isDeleted: false
    });

    employeeUser = await User.create({
      email: 'zain.user@hrm.company.pk',
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      employeeId: empMember._id,
      status: 'active'
    });
    employeeToken = jwt.sign(
      { sub: employeeUser._id, userId: employeeUser._id, email: employeeUser.email, roles: ['Employee'], employeeId: empMember._id },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    empMember.userId = employeeUser._id;
    await empMember.save();

    empMarketing = await Employee.create({
      name: 'Sara Marketing',
      employeeCode: 'EMP-004',
      email: 'sara@hrm.company.pk',
      departmentId: deptMarketing._id,
      status: 'Active',
      isDeleted: false
    });

    // 4. Client
    testClient = await Client.create({
      name: 'Apex Contact',
      companyName: 'Apex Enterprise Corp',
      email: 'contact@apex.com',
      isDeleted: false
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  // =========================================================================
  // 1. CREATION & SCOPE GUARDS
  // =========================================================================

  it('Super Admin can charter a new team with designated leader and members', async () => {
    const res = await request(app)
      .post('/api/v1/teams')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Alpha Core Squad',
        code: 'SQUAD-ALPHA',
        description: 'Core platform engineering squad',
        departmentId: deptEngineering._id.toString(),
        leaderId: empLeader._id.toString(),
        members: [
          { employeeId: empSenior._id.toString(), role: 'Senior' },
          { employeeId: empMember._id.toString(), role: 'Member' }
        ]
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Alpha Core Squad');
    expect(res.body.data.code).toBe('SQUAD-ALPHA');
    expect(res.body.data.members).toHaveLength(3); // Leader + Senior + Member

    testTeam = res.body.data;
  });

  it('Employee is strictly blocked from chartering teams (403 Forbidden)', async () => {
    const res = await request(app)
      .post('/api/v1/teams')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        name: 'Unauthorized Squad',
        code: 'SQUAD-FAIL',
        departmentId: deptEngineering._id.toString(),
        leaderId: empMember._id.toString()
      });

    expect(res.status).toBe(403);
  });

  it('Department Manager cannot charter cross-department squads (403 Forbidden)', async () => {
    const res = await request(app)
      .post('/api/v1/teams')
      .set('Authorization', `Bearer ${deptManagerToken}`)
      .send({
        name: 'Cross Dept Squad',
        code: 'SQUAD-CROSS',
        departmentId: deptMarketing._id.toString(), // Belongs to Marketing, not Engineering
        leaderId: empMarketing._id.toString()
      });

    expect(res.status).toBe(403);
  });

  // =========================================================================
  // 2. USER TEAMS (MY TEAMS) ENDPOINT
  // =========================================================================

  it('GET /api/v1/teams/my-teams accurately returns user led and member teams', async () => {
    // 1. Employee query (member of Alpha squad)
    const empRes = await request(app)
      .get('/api/v1/teams/my-teams')
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(empRes.status).toBe(200);
    expect(empRes.body.success).toBe(true);
    expect(empRes.body.data.allTeams).toHaveLength(1);
    expect(empRes.body.data.memberTeams).toHaveLength(1);
    expect(empRes.body.data.ledTeams).toHaveLength(0);
    expect(empRes.body.data.memberTeams[0].myRole).toBe('Member');
    expect(empRes.body.data.memberTeams[0].code).toBe('SQUAD-ALPHA');

    // 2. Leader query (leader of Alpha squad)
    const leadRes = await request(app)
      .get('/api/v1/teams/my-teams')
      .set('Authorization', `Bearer ${deptManagerToken}`);

    expect(leadRes.status).toBe(200);
    expect(leadRes.body.data.ledTeams).toHaveLength(1);
    expect(leadRes.body.data.ledTeams[0].myRole).toBe('Lead');
    expect(leadRes.body.data.ledTeams[0].isLeader).toBe(true);
  });

  // =========================================================================
  // 3. MEMBERSHIP WORKFLOW & ROLE TRANSITIONS
  // =========================================================================

  it('Updates member role to "Specialist" and records immutable audit transition', async () => {
    const res = await request(app)
      .post(`/api/v1/teams/${testTeam._id}/membership`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'role_changed',
        employeeId: empMember._id.toString(),
        role: 'Specialist',
        reason: 'Promotion to Specialist'
      });

    expect(res.status).toBe(200);
    const updatedMember = res.body.data.members.find((m) => m.employeeId._id === empMember._id.toString());
    expect(updatedMember.role).toBe('Specialist');

    const history = res.body.data.membershipHistory;
    const lastHistory = history[history.length - 1];
    expect(lastHistory.action).toBe('role_changed');
    expect(lastHistory.previousRole).toBe('Member');
    expect(lastHistory.newRole).toBe('Specialist');
    expect(lastHistory.reason).toContain('Promotion');
  });

  it('Direct removal of Team Leader is blocked with 400 Bad Request', async () => {
    const res = await request(app)
      .post(`/api/v1/teams/${testTeam._id}/membership`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'remove',
        employeeId: empLeader._id.toString()
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Cannot remove the Team Leader');
  });

  // =========================================================================
  // 4. DIRECT PROJECT LINKAGE & DASHBOARD TELEMETRY
  // =========================================================================

  it('Calculates accurate task telemetry and project linkage on team dashboard', async () => {
    // 1. Assign project directly to team
    testProject = await Project.create({
      name: 'Alpha Core Microservices',
      code: 'PRJ-2026-001',
      clientId: testClient._id,
      departmentId: deptEngineering._id,
      managerId: empLeader._id,
      teamId: testTeam._id,
      status: 'active',
      progress: 50,
      isDeleted: false
    });

    // 2. Create tasks under this project
    await Task.create([
      { title: 'T1 Todo', taskCode: 'TSK-001', reporterId: empLeader._id, projectId: testProject._id, status: 'todo', isDeleted: false },
      { title: 'T2 In Prog', taskCode: 'TSK-002', reporterId: empLeader._id, projectId: testProject._id, status: 'in_progress', isDeleted: false },
      { title: 'T3 Done', taskCode: 'TSK-003', reporterId: empLeader._id, projectId: testProject._id, status: 'completed', isDeleted: false },
      { title: 'T4 Overdue', taskCode: 'TSK-004', reporterId: empLeader._id, projectId: testProject._id, status: 'in_progress', dueDate: new Date(Date.now() - 86400000), isDeleted: false }
    ]);

    // 3. Query Team Dashboard
    const res = await request(app)
      .get(`/api/v1/teams/${testTeam._id}/dashboard`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.projects).toHaveLength(1);
    expect(res.body.data.projects[0].code).toBe('PRJ-2026-001');

    const stats = res.body.data.metrics.taskStats;
    expect(stats.total).toBe(4);
    expect(stats.todo).toBe(1);
    expect(stats.inProgress).toBe(2);
    expect(stats.completed).toBe(1);
    expect(stats.overdue).toBe(1);
    expect(stats.completionRate).toBe(25); // 1 out of 4 = 25%
  });

  // =========================================================================
  // 5. ARCHIVE & RESTORE LIFECYCLE
  // =========================================================================

  it('Archives squad and verifies exclusion from default active queries', async () => {
    const archiveRes = await request(app)
      .patch(`/api/v1/teams/${testTeam._id}/archive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Sprint scope completed' });

    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.status).toBe('archived');
    expect(archiveRes.body.data.archiveReason).toBe('Sprint scope completed');

    // Default getTeams query filters for active teams
    const activeRes = await request(app)
      .get('/api/v1/teams?status=active')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(activeRes.body.data.find((t) => t._id === testTeam._id)).toBeUndefined();

    // Query archived tab
    const archRes = await request(app)
      .get('/api/v1/teams?status=archived')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(archRes.body.data.find((t) => t._id === testTeam._id)).toBeDefined();
  });

  it('Restores squad to active roster', async () => {
    const res = await request(app)
      .patch(`/api/v1/teams/${testTeam._id}/restore`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('active');
    expect(res.body.data.archivedAt).toBeNull();
  });

  it('Resolves historical Module M4 My Team endpoint GET /api/v1/teams/my without route collision (200 OK)', async () => {
    const res = await request(app)
      .get('/api/v1/teams/my')
      .set('Authorization', `Bearer ${adminToken}`);

    // Must NOT return 400 Bad Request (Invalid ObjectId)
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
