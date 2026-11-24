/**
 * @file teams.lifecycle.e2e.test.js
 * @description Comprehensive E2E test suite for Plan 42-02:
 * Team Data Model, Leadership Scoping, Membership History, and Lifecycle Management.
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
import { Client } from '../src/models/client.model.js';
import { env } from '../src/config/env.js';

describe('Phase 42 Plan 42-02: Team Data Model, Lifecycle, Roster & Dashboard E2E', () => {
  const testPassword = 'Password123!';

  let adminToken;
  let employeeToken;
  let adminUser;
  let employeeUser;

  let testDepartment;
  let testDesignation;
  let leaderEmployee;
  let memberEmployee1;
  let memberEmployee2;
  let testClient;
  let testProject;

  let createdTeamId;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_teams');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Team.deleteMany({});
    await Project.deleteMany({});
    await Client.deleteMany({});

    // 1. Roles
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'System Super Administrator',
      permissions: [{ action: 'manage', subject: 'all' }]
    });

    const staffRole = await Role.create({
      name: 'Employee',
      description: 'Standard Employee',
      permissions: [
        { action: 'team.view', subject: 'all' },
        { action: 'project.view', subject: 'all' }
      ]
    });

    // 2. Department & Designation
    testDepartment = await Department.create({
      name: 'Engineering Systems',
      code: 'ENG',
      description: 'Core software development'
    });

    testDesignation = await Designation.create({
      title: 'Senior Software Engineer',
      code: 'SSE',
      departmentId: testDepartment._id,
      grade: 'Senior'
    });

    const passwordHash = await bcrypt.hash(testPassword, 10);

    // 3. Admin User & Employee
    adminUser = await User.create({
      email: 'admin.teams@company.pk',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    const adminEmp = await Employee.create({
      name: 'Bilawal Admin',
      email: adminUser.email,
      employeeCode: 'EMP-ADM-001',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active',
      userId: adminUser._id
    });
    adminUser.employeeId = adminEmp._id;
    await adminUser.save();

    // 4. Staff Members
    employeeUser = await User.create({
      email: 'staff.teams@company.pk',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    leaderEmployee = await Employee.create({
      name: 'Sarah Lead',
      email: 'sarah.lead@company.pk',
      employeeCode: 'EMP-ENG-101',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });

    memberEmployee1 = await Employee.create({
      name: 'Ahmed Developer',
      email: employeeUser.email,
      employeeCode: 'EMP-ENG-102',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active',
      userId: employeeUser._id
    });
    employeeUser.employeeId = memberEmployee1._id;
    await employeeUser.save();

    memberEmployee2 = await Employee.create({
      name: 'Fatima QA',
      email: 'fatima.qa@company.pk',
      employeeCode: 'EMP-ENG-103',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });

    // 5. Auth Tokens
    adminToken = jwt.sign(
      { userId: adminUser._id, _id: adminUser._id, id: adminUser._id, email: adminUser.email, roles: ['Super Admin'] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    employeeToken = jwt.sign(
      { userId: employeeUser._id, _id: employeeUser._id, id: employeeUser._id, email: employeeUser.email, roles: ['Employee'] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    // 6. Project & Client for workload testing
    testClient = await Client.create({
      name: 'John Acme',
      companyName: 'Acme Enterprise Solutions',
      email: 'john@acme.com'
    });

    testProject = await Project.create({
      name: 'Cloud Migrations Alpha',
      code: 'PRJ-MIG-01',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      managerId: adminUser._id,
      status: 'active',
      members: [
        { employeeId: memberEmployee1._id, projectRole: 'Developer' }
      ]
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  // =========================================================================
  // 1. TEAM CREATION & VALIDATION
  // =========================================================================
  describe('Team Creation & Parameter Validation', () => {
    it('creates a team successfully, enrolling leader as Lead and writing initial history', async () => {
      const res = await request(app)
        .post('/api/v1/teams')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Core Platform Squad',
          code: 'TEAM-CORE',
          description: 'High-throughput microservices and cloud infra',
          departmentId: testDepartment._id.toString(),
          leaderId: leaderEmployee._id.toString(),
          members: [
            { employeeId: memberEmployee1._id.toString(), role: 'Senior' }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Core Platform Squad');
      expect(res.body.data.code).toBe('TEAM-CORE');
      expect(res.body.data.status).toBe('active');

      createdTeamId = res.body.data._id;

      // Verify Leader is included in members
      const teamDoc = await Team.findById(createdTeamId);
      expect(teamDoc.members).toHaveLength(2);

      const leaderEntry = teamDoc.members.find((m) => m.employeeId.toString() === leaderEmployee._id.toString());
      expect(leaderEntry).toBeDefined();
      expect(leaderEntry.role).toBe('Lead');

      // Verify initial membership history
      expect(teamDoc.membershipHistory.length).toBeGreaterThanOrEqual(2);
      expect(teamDoc.membershipHistory[0].action).toBe('added');
    });

    it('rejects duplicate team code with HTTP 409 Conflict', async () => {
      const res = await request(app)
        .post('/api/v1/teams')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Another Squad',
          code: 'TEAM-CORE',
          departmentId: testDepartment._id.toString(),
          leaderId: leaderEmployee._id.toString()
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it('rejects team creation if leader is missing or inactive', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .post('/api/v1/teams')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Orphan Squad',
          code: 'TEAM-ORPHAN',
          departmentId: testDepartment._id.toString(),
          leaderId: fakeId.toString()
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/active, valid employee/i);
    });
  });

  // =========================================================================
  // 2. TEAM RETRIEVAL & FILTERING
  // =========================================================================
  describe('Team Querying & Filtering', () => {
    it('retrieves active teams list with traditional pagination metadata', async () => {
      const res = await request(app)
        .get('/api/v1/teams')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.meta).toBeDefined();
      expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
    });

    it('filters teams by search query', async () => {
      const res = await request(app)
        .get('/api/v1/teams?search=CORE')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.some((t) => t.code === 'TEAM-CORE')).toBe(true);
    });

    it('retrieves team by ID with populated leader and active project count', async () => {
      const res = await request(app)
        .get(`/api/v1/teams/${createdTeamId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data._id).toBe(createdTeamId);
      expect(res.body.data.leaderId.name).toBe('Sarah Lead');
      expect(res.body.data.activeProjectsCount).toBe(1);
    });
  });

  // =========================================================================
  // 3. TEAM MEMBERSHIP MANAGEMENT & INVARIANTS
  // =========================================================================
  describe('Team Membership Management & Invariants', () => {
    it('adds a new member to the team and records membership audit history', async () => {
      const res = await request(app)
        .post(`/api/v1/teams/${createdTeamId}/membership`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'add',
          employeeId: memberEmployee2._id.toString(),
          role: 'Specialist',
          reason: 'QA specialist added for Q4 test automation'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const teamDoc = await Team.findById(createdTeamId);
      const addedMember = teamDoc.members.find((m) => m.employeeId.toString() === memberEmployee2._id.toString());
      expect(addedMember).toBeDefined();
      expect(addedMember.status).toBe('active');
      expect(addedMember.role).toBe('Specialist');

      const latestHistory = teamDoc.membershipHistory[teamDoc.membershipHistory.length - 1];
      expect(latestHistory.action).toBe('added');
      expect(latestHistory.reason).toBe('QA specialist added for Q4 test automation');
    });

    it('rejects adding an already active member with HTTP 400', async () => {
      const res = await request(app)
        .post(`/api/v1/teams/${createdTeamId}/membership`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'add',
          employeeId: memberEmployee2._id.toString(),
          role: 'Specialist'
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/already an active member/i);
    });

    it('changes a member role and logs role_changed event', async () => {
      const res = await request(app)
        .post(`/api/v1/teams/${createdTeamId}/membership`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'role_changed',
          employeeId: memberEmployee2._id.toString(),
          role: 'Senior',
          reason: 'Promoted to Senior QA'
        });

      expect(res.status).toBe(200);

      const teamDoc = await Team.findById(createdTeamId);
      const member = teamDoc.members.find((m) => m.employeeId.toString() === memberEmployee2._id.toString());
      expect(member.role).toBe('Senior');

      const latestHistory = teamDoc.membershipHistory[teamDoc.membershipHistory.length - 1];
      expect(latestHistory.action).toBe('role_changed');
    });

    it('blocks removing the designated Team Leader with HTTP 400', async () => {
      const res = await request(app)
        .post(`/api/v1/teams/${createdTeamId}/membership`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'remove',
          employeeId: leaderEmployee._id.toString()
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cannot remove the Team Leader/i);
    });

    it('removes a standard member, logs history, and PRESERVES their project assignments', async () => {
      const res = await request(app)
        .post(`/api/v1/teams/${createdTeamId}/membership`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'remove',
          employeeId: memberEmployee1._id.toString(),
          reason: 'Reassigned to separate business unit'
        });

      expect(res.status).toBe(200);

      // Verify member is marked inactive in team roster
      const teamDoc = await Team.findById(createdTeamId);
      const member = teamDoc.members.find((m) => m.employeeId.toString() === memberEmployee1._id.toString());
      expect(member.status).toBe('inactive');

      // CRITICAL INVARIANT: Project assignments for memberEmployee1 remain 100% intact!
      const projectDoc = await Project.findById(testProject._id);
      const projectMember = projectDoc.members.find(
        (m) => m.employeeId.toString() === memberEmployee1._id.toString()
      );
      expect(projectMember).toBeDefined();
    });
  });

  // =========================================================================
  // 4. TEAM LIFECYCLE (ARCHIVE & RESTORE)
  // =========================================================================
  describe('Team Lifecycle (Soft Archive & Restore)', () => {
    it('archives a team and excludes it from the default active list', async () => {
      const res = await request(app)
        .patch(`/api/v1/teams/${createdTeamId}/archive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Sprint scope completed' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('archived');

      // Verify exclusion from active list
      const activeRes = await request(app)
        .get('/api/v1/teams')
        .set('Authorization', `Bearer ${adminToken}`);

      const found = activeRes.body.data.some((t) => t._id === createdTeamId);
      expect(found).toBe(false);

      // Verify inclusion in archived query
      const archivedRes = await request(app)
        .get('/api/v1/teams?status=archived')
        .set('Authorization', `Bearer ${adminToken}`);

      const foundArchived = archivedRes.body.data.some((t) => t._id === createdTeamId);
      expect(foundArchived).toBe(true);
    });

    it('blocks membership changes while team is archived', async () => {
      const res = await request(app)
        .post(`/api/v1/teams/${createdTeamId}/membership`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          action: 'add',
          employeeId: memberEmployee1._id.toString()
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cannot modify membership of an archived team/i);
    });

    it('restores team to active status', async () => {
      const res = await request(app)
        .patch(`/api/v1/teams/${createdTeamId}/restore`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('active');

      // Verify it reappears in active teams list
      const activeRes = await request(app)
        .get('/api/v1/teams')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(activeRes.body.data.some((t) => t._id === createdTeamId)).toBe(true);
    });
  });

  // =========================================================================
  // 5. TEAM DASHBOARD TELEMETRY
  // =========================================================================
  describe('Team Dashboard Telemetry', () => {
    it('returns team dashboard metrics, roster, and assigned projects', async () => {
      const res = await request(app)
        .get(`/api/v1/teams/${createdTeamId}/dashboard`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.team).toBeDefined();
      expect(res.body.data.metrics).toBeDefined();
      expect(res.body.data.metrics.totalMembers).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(res.body.data.projects)).toBe(true);
    });
  });

  // =========================================================================
  // 6. RBAC / PBAC AUTHORIZATION BOUNDARY
  // =========================================================================
  describe('RBAC Authorization Boundary Checks', () => {
    it('rejects unauthorized employee attempting to charter a team with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/v1/teams')
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({
          name: 'Rogue Squad',
          code: 'TEAM-ROGUE',
          departmentId: testDepartment._id.toString(),
          leaderId: leaderEmployee._id.toString()
        });

      expect(res.status).toBe(403);
    });

    it('rejects unauthorized employee attempting to archive a team with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .patch(`/api/v1/teams/${createdTeamId}/archive`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ reason: 'Attempted unauthorized archive' });

      expect(res.status).toBe(403);
    });
  });
});
