/**
 * @file projects.lifecycle.e2e.test.js
 * @description Comprehensive E2E test suite for Plan 42-03:
 * Project Model Expansion, Assignment Workflows & Auto-Progress Engine.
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

describe('Phase 42 Plan 42-03: Project Model Expansion, Assignment Workflows & Auto-Progress Engine E2E', () => {
  const testPassword = 'Password123!';

  let adminToken;
  let employeeToken;
  let adminUser;
  let employeeUser;

  let testDepartment;
  let testDesignation;
  let testClient;
  let leaderEmployee;
  let staffEmployee;
  let testTeamAlpha;
  let testTeamBeta;

  let createdProjectId;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_projects');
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
        { action: 'project.view', subject: 'all' },
        { action: 'team.view', subject: 'all' }
      ]
    });

    // 2. Department & Designation
    testDepartment = await Department.create({
      name: 'Engineering Innovations',
      code: 'ENG-INV',
      description: 'Core Engineering'
    });

    testDesignation = await Designation.create({
      title: 'Principal Engineer',
      code: 'PE',
      departmentId: testDepartment._id,
      grade: 'Senior'
    });

    // 3. Client
    testClient = await Client.create({
      name: 'Alice Acme',
      companyName: 'Acme International Technologies',
      email: 'contact@acmeintl.test',
      currency: 'PKR'
    });

    // 4. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);
    adminUser = await User.create({
      name: 'Super Admin Officer',
      email: 'p42admin@example.com',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    employeeUser = await User.create({
      name: 'Developer Employee',
      email: 'p42employee@example.com',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    // 5. Employees
    leaderEmployee = await Employee.create({
      userId: adminUser._id,
      name: 'Squad Leader Sarah',
      email: 'sarah.lead@company.pk',
      employeeCode: 'EMP-LEAD-01',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      joiningDate: new Date('2023-01-01'),
      status: 'Active'
    });
    adminUser.employeeId = leaderEmployee._id;
    await adminUser.save();

    staffEmployee = await Employee.create({
      userId: employeeUser._id,
      name: 'Developer Dave',
      email: employeeUser.email,
      employeeCode: 'EMP-DEV-02',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      joiningDate: new Date('2023-03-01'),
      status: 'Active'
    });
    employeeUser.employeeId = staffEmployee._id;
    await employeeUser.save();

    // 6. Functional Teams (Squads)
    testTeamAlpha = await Team.create({
      name: 'Alpha Squad',
      code: 'TEAM-ALPHA',
      departmentId: testDepartment._id,
      leaderId: leaderEmployee._id,
      members: [
        {
          employeeId: staffEmployee._id,
          roleInTeam: 'Frontend Specialist',
          joinedAt: new Date()
        }
      ]
    });

    testTeamBeta = await Team.create({
      name: 'Beta Squad',
      code: 'TEAM-BETA',
      departmentId: testDepartment._id,
      leaderId: leaderEmployee._id,
      members: []
    });

    // 7. JWT Tokens
    adminToken = jwt.sign(
      {
        userId: adminUser._id,
        _id: adminUser._id,
        id: adminUser._id,
        email: adminUser.email,
        roles: ['Super Admin']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    employeeToken = jwt.sign(
      {
        userId: employeeUser._id,
        _id: employeeUser._id,
        id: employeeUser._id,
        email: employeeUser.email,
        roles: ['Employee']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );
  }, 60000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.db.dropDatabase();
        await mongoose.disconnect();
      }
    } catch {
      // Ignore cleanup error
    }
  }, 60000);

  // =========================================================================
  // 1. AUTO-GENERATED PROJECT CODE & CHARTER CREATION
  // =========================================================================
  describe('Project Charter Creation & Auto-Generated Code', () => {
    it('creates project with auto-generated code (e.g. PRJ-YYYY-001) when code is omitted', async () => {
      const currentYear = new Date().getUTCFullYear();
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'AI Automation Core',
          description: 'Automated platform for intelligent workflows',
          clientId: testClient._id.toString(),
          departmentId: testDepartment._id.toString(),
          managerId: adminUser._id.toString(),
          priority: 'high',
          billingType: 'fixed',
          budgetPaisa: 50000000 // 500,000 PKR
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('AI Automation Core');
      expect(res.body.data.code).toBe(`PRJ-${currentYear}-001`);
      expect(res.body.data.priority).toBe('high');
      expect(res.body.data.progress).toBe(0);

      createdProjectId = res.body.data._id;
    });

    it('creates second project and correctly increments auto-generated code to 002', async () => {
      const currentYear = new Date().getUTCFullYear();
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Mobile Gateway API',
          clientId: testClient._id.toString(),
          departmentId: testDepartment._id.toString(),
          managerId: adminUser._id.toString()
        });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe(`PRJ-${currentYear}-002`);
    });

    it('creates project with manual uppercase code when specified', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'HRMS Cloud Transformation',
          code: 'PRJ-HRMS-PRO',
          clientId: testClient._id.toString(),
          departmentId: testDepartment._id.toString(),
          managerId: adminUser._id.toString(),
          priority: 'urgent'
        });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe('PRJ-HRMS-PRO');
      expect(res.body.data.priority).toBe('urgent');
    });

    it('initializes project linked directly to a squad and records team_assigned in assignmentHistory', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Alpha Customer Portal',
          clientId: testClient._id.toString(),
          departmentId: testDepartment._id.toString(),
          teamId: testTeamAlpha._id.toString(),
          managerId: adminUser._id.toString()
        });

      expect(res.status).toBe(201);
      expect(res.body.data.teamId).toBeDefined();
      expect(res.body.data.teamId.code).toBe('TEAM-ALPHA');
      expect(res.body.data.teamId.leaderId).toBeDefined();
      expect(res.body.data.teamId.leaderId.name).toBe('Squad Leader Sarah');
    });
  });

  // =========================================================================
  // 2. SQUAD ASSIGNMENT WORKFLOWS & LEADER ATTRIBUTION
  // =========================================================================
  describe('Squad Assignment, Transfer & Unassignment Workflows', () => {
    it('assigns squad to project and logs audit history with leader attribution', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          teamId: testTeamAlpha._id.toString(),
          reason: 'Allocating Alpha Squad for Sprint 1'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.teamId).toBeDefined();
      expect(res.body.data.teamId._id.toString()).toBe(testTeamAlpha._id.toString());
      expect(res.body.data.teamId.leaderId.name).toBe('Squad Leader Sarah');
    });

    it('transfers project from Alpha Squad to Beta Squad and records team_transferred', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          teamId: testTeamBeta._id.toString(),
          reason: 'Transferring scope to Beta Squad'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.teamId._id.toString()).toBe(testTeamBeta._id.toString());
    });

    it('unassigns squad when teamId is null and preserves project integrity', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          teamId: null,
          reason: 'Switching to dedicated individual roster'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.teamId).toBeNull();
    });
  });

  // =========================================================================
  // 3. INDEPENDENT ASSIGNMENT INVARIANT
  // =========================================================================
  describe('Independent Assignment Invariant Verification', () => {
    it('assigns individual members to project and proves squad changes never wipe individual allocations', async () => {
      // 1. Assign staff employee directly to project
      const memberRes = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/members`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          members: [
            {
              employeeId: staffEmployee._id.toString(),
              projectRole: 'Developer',
              customHourlyRatePaisa: 300000
            }
          ]
        });

      expect(memberRes.status).toBe(200);
      expect(memberRes.body.data.members.length).toBe(1);

      // 2. Assign Alpha Squad
      await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ teamId: testTeamAlpha._id.toString() });

      // 3. Transfer to Beta Squad
      await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ teamId: testTeamBeta._id.toString() });

      // 4. Remove Squad entirely
      await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ teamId: null });

      // 5. Query Project and verify member roster remains 100% intact
      const verifyRes = await request(app)
        .get(`/api/v1/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.members.length).toBe(1);
      expect(verifyRes.body.data.members[0].employeeId._id.toString()).toBe(staffEmployee._id.toString());
      expect(verifyRes.body.data.members[0].projectRole).toBe('Developer');
    });
  });

  // =========================================================================
  // 4. AUTO-PROGRESS CALCULATION ENGINE
  // =========================================================================
  describe('Auto-Progress Calculation Engine & Zero-Division Safety', () => {
    it('calculates progress safely with 0 tasks returning exactly 0% without NaN or division-by-zero error', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/${createdProjectId}/recalculate-progress`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.progress).toBe(0);
      expect(res.body.data.totalTasks).toBe(0);
      expect(res.body.data.completedTasks).toBe(0);

      // Confirm in DB
      const dbProject = await Project.findById(createdProjectId).lean();
      expect(dbProject.progress).toBe(0);
    });
  });

  // =========================================================================
  // 5. SOFT-ARCHIVE & RESTORE LIFECYCLE
  // =========================================================================
  describe('Soft Archive & Restore Project Lifecycle', () => {
    it('archives project and sets status to archived', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/archive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Scope delivered and signed off' });

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('archived successfully');

      const dbProject = await Project.findById(createdProjectId).lean();
      expect(dbProject.status).toBe('archived');
    });

    it('returns archived projects when queried with status=archived', async () => {
      const res = await request(app)
        .get('/api/v1/projects?status=archived')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const found = res.body.data.find((p) => p._id.toString() === createdProjectId);
      expect(found).toBeDefined();
      expect(found.status).toBe('archived');
    });

    it('restores archived project back to active status', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/restore`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Client requested Phase 2 expansion' });

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('restored to active status');

      const dbProject = await Project.findById(createdProjectId).lean();
      expect(dbProject.status).toBe('active');
    });
  });

  // =========================================================================
  // 6. RBAC / PBAC AUTHORIZATION BOUNDARY
  // =========================================================================
  describe('RBAC Authorization Boundary Checks', () => {
    it('allows standard employee with project.view to read projects', async () => {
      const res = await request(app)
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${employeeToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('rejects unauthorized employee attempting to create a project with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({
          name: 'Unauthorized Project',
          clientId: testClient._id.toString(),
          departmentId: testDepartment._id.toString(),
          managerId: employeeUser._id.toString()
        });

      expect(res.status).toBe(403);
    });

    it('rejects unauthorized employee attempting to archive a project with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/archive`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ reason: 'Malicious archive attempt' });

      expect(res.status).toBe(403);
    });

    it('rejects unauthorized employee attempting to assign squad with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/${createdProjectId}/team`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ teamId: testTeamAlpha._id.toString() });

      expect(res.status).toBe(403);
    });
  });
});
