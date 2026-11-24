/**
 * @file events.notifications.audit.e2e.test.js
 * @description Vitest E2E Test Suite for Real-Time Event Dispatching, In-App Notifications & Audit Trail.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-07)
 * - In-App Notification Delivery: Verifies Notification model records for assignments, reviews, approvals
 * - Activity Timeline API: Verifies GET /api/v1/projects/:id/activities, /tasks/:id/activities, /teams/:id/activities
 * - Upcoming Deadlines: Automated scanner alerts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  User,
  Role,
  Department,
  Designation,
  Employee,
  Client,
  Team,
  Project,
  Task,
  Notification,
  AuditLog
} from '../src/models/index.js';
import { notifyUpcomingDeadlines } from '../src/modules/projects/projectNotification.service.js';

describe('Phase 42 Plan 42-07: Events, Notifications & Audit Trail E2E Suite', () => {
  let adminUser, adminToken;
  let employeeUser1, employeeToken1;
  let unauthorizedUser, unauthorizedToken;
  let testDepartment, testDesignation;
  let testClient, testTeam, testProject, testTask;

  const testPassword = 'TestPassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_events_audit');
    await mongoose.connect(testDbUri);

    // Clean collections
    await Notification.deleteMany({});
    await AuditLog.deleteMany({});
    await Task.deleteMany({});
    await Project.deleteMany({});
    await Team.deleteMany({});
    await Employee.deleteMany({});
    await User.deleteMany({});
    await Role.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Client.deleteMany({});

    // 1. Roles
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'Full system privileges',
      permissions: [{ action: 'manage', subject: 'all' }]
    });

    const staffRole = await Role.create({
      name: 'Project Staff',
      description: 'Standard worker role',
      permissions: [
        { action: 'project.view', subject: 'all' },
        { action: 'task.view', subject: 'all' },
        { action: 'team.view', subject: 'all' }
      ]
    });

    const unauthorizedRole = await Role.create({
      name: 'Restricted Guest',
      description: 'Zero privileges',
      permissions: []
    });

    // 2. Department & Designation
    testDepartment = await Department.create({
      name: 'Event Horizon Engineering',
      code: 'EHE',
      isActive: true
    });

    testDesignation = await Designation.create({
      title: 'Lead Cloud Architect',
      code: 'LCA',
      departmentId: testDepartment._id,
      grade: 'Lead',
      isActive: true
    });

    // 3. Client
    testClient = await Client.create({
      name: 'Director Vance',
      companyName: 'Apex Defense Solutions',
      email: 'vance@apexdefense.test',
      phone: '+923007654321',
      industry: 'Defense Aerospace'
    });

    // 4. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'General Shepherd',
      email: 'shepherd@shadow.test',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    employeeUser1 = await User.create({
      name: 'Simon Ghost Riley',
      email: 'ghost@shadow.test',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    unauthorizedUser = await User.create({
      name: 'Rogue Civilian',
      email: 'rogue@civ.test',
      passwordHash,
      roles: [unauthorizedRole._id],
      isActive: true
    });

    // 5. Employees
    const empAdmin = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-EVT-01',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    adminUser.employeeId = empAdmin._id;
    await adminUser.save();

    const emp1 = await Employee.create({
      userId: employeeUser1._id,
      name: employeeUser1.name,
      email: employeeUser1.email,
      employeeCode: 'EMP-EVT-02',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    employeeUser1.employeeId = emp1._id;
    await employeeUser1.save();

    // 6. Team & Project
    testTeam = await Team.create({
      name: 'Task Force 141',
      code: 'TF-141',
      departmentId: testDepartment._id,
      leaderId: empAdmin._id,
      members: [{ employeeId: emp1._id, role: 'Member' }]
    });

    testProject = await Project.create({
      name: 'Sub-Orbital Uplink',
      code: 'PRJ-UPLINK',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      teamId: testTeam._id,
      managerId: adminUser._id,
      priority: 'urgent',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31')
    });

    // 7. Tokens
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

    employeeToken1 = jwt.sign(
      {
        userId: employeeUser1._id,
        _id: employeeUser1._id,
        id: employeeUser1._id,
        email: employeeUser1.email,
        roles: ['Project Staff']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    unauthorizedToken = jwt.sign(
      {
        userId: unauthorizedUser._id,
        _id: unauthorizedUser._id,
        id: unauthorizedUser._id,
        email: unauthorizedUser.email,
        roles: ['Restricted Guest']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );
  }, 60000);

  afterAll(async () => {
    await Notification.deleteMany({});
    await AuditLog.deleteMany({});
    await Task.deleteMany({});
    await Project.deleteMany({});
    await Team.deleteMany({});
    await Employee.deleteMany({});
    await User.deleteMany({});
    await Role.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Client.deleteMany({});
    await mongoose.disconnect();
  }, 60000);

  describe('1. In-App Notification Dispatchers on Task Lifecycle', () => {
    it('creates in-app notification when task is assigned to an employee', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Calibrate Phased Array Antenna',
          taskCode: 'PRJ-UPLINK-T01',
          description: 'Synchronize satellite transceivers',
          projectId: testProject._id.toString(),
          assigneeIds: [employeeUser1.employeeId.toString()],
          priority: 'high',
          status: 'todo',
          requiresApproval: true
        });

      expect(res.status).toBe(201);
      testTask = res.body.data;

      // Check notification created for employeeUser1
      const notif = await Notification.findOne({
        userId: employeeUser1._id,
        title: /Task Assigned/
      });

      expect(notif).not.toBeNull();
      expect(notif.title).toContain('Task Assigned');
      expect(notif.body || notif.message).toContain('Calibrate Phased Array Antenna');
    });

    it('creates in-app notification for project manager when task is submitted for review', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${testTask._id}/submit-review`)
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({
          notes: 'Array calibration completed within nominal tolerance.'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('in_review');

      // Check notification created for adminUser (project manager)
      const notif = await Notification.findOne({
        userId: adminUser._id,
        title: /Task Review Requested/
      });

      expect(notif).not.toBeNull();
      expect(notif.body || notif.message).toContain('Calibrate Phased Array Antenna');
    });

    it('creates in-app notification for assignees when manager approves task', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${testTask._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          approved: true,
          notes: 'Signals validated by telemetry base.'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('completed');

      // Check notification created for employeeUser1
      const notif = await Notification.findOne({
        userId: employeeUser1._id,
        title: /Task Approved/
      });

      expect(notif).not.toBeNull();
      expect(notif.body || notif.message).toContain('approved and marked complete');
    });
  });

  describe('2. Project, Task & Team Activity Timelines', () => {
    it('returns chronological audit events on GET /api/v1/tasks/:id/activities', async () => {
      const res = await request(app)
        .get(`/api/v1/tasks/${testTask._id}/activities`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.data)).toBe(true);
      expect(res.body.data.data.length).toBeGreaterThan(0);

      // Verify pagination meta
      expect(res.body.data.meta).toHaveProperty('total');
      expect(res.body.data.meta).toHaveProperty('page', 1);

      // Verify event structure
      const firstEvent = res.body.data.data[0];
      expect(firstEvent).toHaveProperty('action');
      expect(firstEvent).toHaveProperty('actorId');
      expect(firstEvent).toHaveProperty('createdAt');
    });

    it('returns aggregated audit events on GET /api/v1/projects/:id/activities', async () => {
      const res = await request(app)
        .get(`/api/v1/projects/${testProject._id}/activities`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.data)).toBe(true);
      // Project timeline aggregates both project actions and task actions
      expect(res.body.data.data.length).toBeGreaterThan(0);

      const hasTaskAction = res.body.data.data.some(
        (e) => e.targetModel === 'Task' || e.module === 'task'
      );
      expect(hasTaskAction).toBe(true);
    });

    it('returns team audit events on GET /api/v1/teams/:id/activities', async () => {
      // Record an audit log for team
      await AuditLog.create({
        actorId: adminUser._id,
        actorEmail: adminUser.email,
        actorRole: 'Super Admin',
        action: 'UPDATE',
        module: 'team',
        status: 'SUCCESS',
        severity: 'LOW',
        category: 'DATA_CHANGE',
        description: 'Updated squad configuration',
        targetId: testTeam._id,
        targetModel: 'Team'
      });

      const res = await request(app)
        .get(`/api/v1/teams/${testTeam._id}/activities`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.data[0].description).toBe('Updated squad configuration');
    });

    it('supports direct query via /api/v1/activities/projects/:id', async () => {
      const res = await request(app)
        .get(`/api/v1/activities/projects/${testProject._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.data).toBeDefined();
    });
  });

  describe('3. Automated Upcoming Deadlines Scanner', () => {
    it('scans and alerts assignees of tasks due within 24 hours', async () => {
      // Create a task due in 6 hours
      const dueSoon = new Date(Date.now() + 6 * 60 * 60 * 1000);
      await Task.create({
        title: 'Emergency Fuel Pod Purge',
        taskCode: 'PRJ-UPLINK-T02',
        description: 'Purge reactive oxidizer',
        projectId: testProject._id,
        assigneeIds: [employeeUser1.employeeId],
        reporterId: adminUser._id,
        priority: 'urgent',
        status: 'in_progress',
        dueDate: dueSoon
      });

      const scanResult = await notifyUpcomingDeadlines();
      expect(scanResult.taskCount).toBeGreaterThanOrEqual(1);
      expect(scanResult.alertCount).toBeGreaterThanOrEqual(1);

      // Verify deadline notification document in database
      const deadlineNotif = await Notification.findOne({
        userId: employeeUser1._id,
        title: /Upcoming Deadline/
      });

      expect(deadlineNotif).not.toBeNull();
      expect(deadlineNotif.body || deadlineNotif.message).toContain('Emergency Fuel Pod Purge');
    });
  });

  describe('4. RBAC & Security Enforcements', () => {
    it('blocks unauthenticated requests with 401', async () => {
      const res = await request(app).get(`/api/v1/projects/${testProject._id}/activities`);
      expect(res.status).toBe(401);
    });

    it('blocks unauthorized users without project.view with 403', async () => {
      const res = await request(app)
        .get(`/api/v1/projects/${testProject._id}/activities`)
        .set('Authorization', `Bearer ${unauthorizedToken}`);

      expect(res.status).toBe(403);
    });

    it('rejects invalid ObjectId parameters with 400', async () => {
      const res = await request(app)
        .get('/api/v1/tasks/not-a-valid-objectid/activities')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
    });
  });
});
