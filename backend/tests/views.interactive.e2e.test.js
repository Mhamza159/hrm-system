/**
 * @file views.interactive.e2e.test.js
 * @description Vitest E2E Test Suite for Interactive Views (Kanban, Table, Calendar, Gantt).
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-09)
 * - Kanban Status Transitions: Rapid column movement (todo -> in_progress -> in_review -> completed)
 * - Approval Gating: Automatic in_review routing when requiresApproval is enabled
 * - Schedule Boundary Queries: Filtering by startDate and dueDate ranges for Calendar and Gantt
 * - RBAC & Security: Unauthorized status mutations blocked with 403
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
  Task
} from '../src/models/index.js';

describe('Phase 42 Plan 42-09: Interactive Views (Kanban, Calendar, Gantt) E2E Suite', () => {
  let adminUser, adminToken;
  let staffUser, staffToken;
  let guestUser, guestToken;
  let testDept, testDesig;
  let testClient, testTeam, testProject;
  let kanbanTask, approvalTask, calendarTaskA, calendarTaskB;

  const testPassword = 'SecurePassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_views');
    await mongoose.connect(testDbUri);

    // Clean test collections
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
      description: 'System-wide administrator',
      permissions: [{ action: 'manage', subject: 'all' }]
    });

    const staffRole = await Role.create({
      name: 'Regular Staff',
      description: 'Can view tasks but cannot manage',
      permissions: [{ action: 'task.view', subject: 'all' }]
    });

    const guestRole = await Role.create({
      name: 'Restricted Guest',
      description: 'No access',
      permissions: []
    });

    // 2. Department & Designation
    testDept = await Department.create({
      name: 'Interactive Systems Engineering',
      code: 'ISE',
      isActive: true
    });

    testDesig = await Designation.create({
      title: 'Senior Frontend Architect',
      code: 'SFA',
      departmentId: testDept._id,
      grade: 'Lead',
      isActive: true
    });

    // 3. Client & Team
    testClient = await Client.create({
      name: 'Aether Technologies',
      companyName: 'Aether Global Inc.',
      email: 'contact@aether.global',
      phone: '+1-555-0199',
      status: 'active'
    });

    // 4. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Althea Vane',
      email: 'althea.vane@aether.corp',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    staffUser = await User.create({
      name: 'Kael Rios',
      email: 'kael.rios@aether.corp',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    guestUser = await User.create({
      name: 'Guest User',
      email: 'guest@aether.corp',
      passwordHash,
      roles: [guestRole._id],
      isActive: true
    });

    // 5. Employees
    const adminEmp = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-ADM-01',
      departmentId: testDept._id,
      designationId: testDesig._id,
      status: 'Active'
    });
    adminUser.employeeId = adminEmp._id;
    await adminUser.save();

    const staffEmp = await Employee.create({
      userId: staffUser._id,
      name: staffUser.name,
      email: staffUser.email,
      employeeCode: 'EMP-STF-01',
      departmentId: testDept._id,
      designationId: testDesig._id,
      status: 'Active'
    });
    staffUser.employeeId = staffEmp._id;
    await staffUser.save();

    // 6. Tokens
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

    staffToken = jwt.sign(
      {
        userId: staffUser._id,
        _id: staffUser._id,
        id: staffUser._id,
        email: staffUser.email,
        roles: ['Regular Staff']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    guestToken = jwt.sign(
      {
        userId: guestUser._id,
        _id: guestUser._id,
        id: guestUser._id,
        email: guestUser.email,
        roles: ['Restricted Guest']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    testTeam = await Team.create({
      name: 'Core Interface Squad',
      code: 'TEAM-CIS',
      departmentId: testDept._id,
      leaderId: adminEmp._id,
      members: [{ employeeId: adminEmp._id, role: 'Lead' }, { employeeId: staffEmp._id, role: 'Member' }],
      status: 'active'
    });

    // 5. Project
    testProject = await Project.create({
      name: 'Project Quantum Canvas',
      code: 'PRJ-QC',
      description: 'High-density multi-view task visualization platform',
      departmentId: testDept._id,
      teamId: testTeam._id,
      clientId: testClient._id,
      managerId: adminUser._id,
      status: 'in_progress',
      progress: 25,
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31')
    });

    // 6. Tasks for testing Kanban transitions, Approval gating, and Schedule views
    kanbanTask = await Task.create({
      title: 'Implement Virtualized Data Table View',
      taskCode: 'TSK-KAN-01',
      projectId: testProject._id,
      status: 'todo',
      priority: 'high',
      reporterId: adminUser._id,
      assigneeIds: [adminEmp._id],
      requiresApproval: false,
      startDate: new Date('2026-11-05'),
      dueDate: new Date('2026-11-15')
    });

    approvalTask = await Task.create({
      title: 'Architect Milestone Zero Governance Protocol',
      taskCode: 'TSK-APP-02',
      projectId: testProject._id,
      status: 'todo',
      priority: 'urgent',
      reporterId: adminUser._id,
      assigneeIds: [staffEmp._id], // assignee ≠ approver: self-approval is blocked by design
      requiresApproval: true,
      startDate: new Date('2026-11-10'),
      dueDate: new Date('2026-11-20')
    });

    calendarTaskA = await Task.create({
      title: 'Sprint 1 Initial Integration Window',
      taskCode: 'TSK-CAL-03',
      projectId: testProject._id,
      status: 'in_progress',
      priority: 'medium',
      reporterId: adminUser._id,
      assigneeIds: [adminEmp._id],
      startDate: new Date('2026-11-01'),
      dueDate: new Date('2026-11-08')
    });

    calendarTaskB = await Task.create({
      title: 'Sprint 2 Release Window',
      taskCode: 'TSK-CAL-04',
      projectId: testProject._id,
      status: 'todo',
      priority: 'high',
      reporterId: adminUser._id,
      assigneeIds: [staffEmp._id],
      startDate: new Date('2026-11-22'),
      dueDate: new Date('2026-11-30')
    });
  }, 60000);

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
        await mongoose.connection.db.dropDatabase();
      }
    } catch {
      // ignore drop errors
    }
    await mongoose.disconnect();
  }, 60000);

  // =========================================================================
  // SUITE 1: KANBAN COLUMN STATUS TRANSITIONS
  // =========================================================================
  describe('Kanban Column Status Transitions', () => {
    it('should smoothly transition task from "todo" to "in_progress"', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${kanbanTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'in_progress' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('in_progress');
    });

    it('should transition task from "in_progress" to "in_review"', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${kanbanTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'in_review' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('in_review');
    });

    it('should complete task directly when requiresApproval is false', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${kanbanTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('completed');
    });
  });

  // =========================================================================
  // SUITE 2: APPROVAL WORKFLOW GATING ON DROP
  // =========================================================================
  describe('Approval Workflow Gating on Kanban Drop', () => {
    it('should intercept "completed" status change and route to "in_review" if requiresApproval is true', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${approvalTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      // Backend automatically diverts to 'in_review' because requiresApproval is true and approvedAt is null
      expect(res.body.data.status).toBe('in_review');
    });

    it('should allow manager approval to officially complete the guarded task', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${approvalTask._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ approved: true, notes: 'Design meets all rigorous specs.' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('completed');
      expect(res.body.data.approvedBy).toBeDefined();
    });
  });

  // =========================================================================
  // SUITE 3: CALENDAR & GANTT SCHEDULE QUERY BOUNDARIES
  // =========================================================================
  describe('Schedule Query Boundaries for Calendar & Gantt', () => {
    it('should filter tasks within the early November window (2026-11-01 to 2026-11-10)', async () => {
      const res = await request(app)
        .get('/api/v1/tasks')
        .query({
          startDateFrom: '2026-11-01',
          startDateTo: '2026-11-06'
        })
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const codes = res.body.data.map((t) => t.taskCode);
      expect(codes).toContain('TSK-CAL-03');
      expect(codes).toContain('TSK-KAN-01');
      expect(codes).not.toContain('TSK-CAL-04'); // TSK-CAL-04 starts on 2026-11-22
    });

    it('should filter tasks by due date range for the late November window (2026-11-25 to 2026-11-30)', async () => {
      const res = await request(app)
        .get('/api/v1/tasks')
        .query({
          dueDateFrom: '2026-11-25',
          dueDateTo: '2026-11-30'
        })
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const codes = res.body.data.map((t) => t.taskCode);
      expect(codes).toContain('TSK-CAL-04');
      expect(codes).not.toContain('TSK-CAL-03');
    });
  });

  // =========================================================================
  // SUITE 4: RBAC & AUTHORIZATION GUARDS
  // =========================================================================
  describe('RBAC & Authorization Guards', () => {
    it('should reject status updates from staff lacking "task.manage" privilege (403 Forbidden)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${kanbanTask._id}`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ status: 'in_progress' });

      expect(res.status).toBe(403);
    });

    it('should block guest user lacking "task.view" privilege from listing tasks (403 Forbidden)', async () => {
      const res = await request(app)
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${guestToken}`);

      expect(res.status).toBe(403);
    });

    it('should block unauthenticated requests completely (401 Unauthorized)', async () => {
      const res = await request(app).get('/api/v1/tasks');
      expect(res.status).toBe(401);
    });
  });
});
