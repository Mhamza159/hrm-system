/**
 * @file milestones.dependencies.recurring.e2e.test.js
 * @description Vitest E2E Test Suite for Milestones, DAG Circular Dependency Detection, and Recurring Tasks.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Milestones: Target completion dates, deliverable tracking, dynamic progress rollup
 * - Dependencies: Directed Acyclic Graph (DAG) cycle detection ($A \rightarrow B \rightarrow C \rightarrow A$), FS completion gate
 * - Recurring Tasks: Interval-based generation, date shifting, checklist reset
 * - RBAC & Authorization: Multi-role permission scoping (403 Forbidden enforcement)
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
  Milestone
} from '../src/models/index.js';

describe('Phase 42 Plan 42-10: Milestones, DAG Dependencies & Recurring Tasks E2E Suite', () => {
  let adminUser, adminToken, adminEmp;
  let staffUser, staffToken, staffEmp;
  let guestUser, guestToken;
  let testDept, testDesig, testClient, testTeam, testProject;
  let taskA, taskB, taskC;

  const testPassword = 'SecurePassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_milestones');
    await mongoose.connect(testDbUri);

    // Clean test collections
    await Milestone.deleteMany({});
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
      name: 'Project Staff',
      description: 'Can view projects and tasks, but cannot manage',
      permissions: [
        { action: 'project.view', subject: 'all' },
        { action: 'task.view', subject: 'all' }
      ]
    });

    const guestRole = await Role.create({
      name: 'Restricted Guest',
      description: 'No permissions',
      permissions: []
    });

    // 2. Department & Designation
    testDept = await Department.create({
      name: 'Applied Algorithms & Systems',
      code: 'AAS',
      isActive: true
    });

    testDesig = await Designation.create({
      title: 'Principal Systems Architect',
      code: 'PSA',
      departmentId: testDept._id,
      grade: 'Lead',
      isActive: true
    });

    // 3. Client & Team
    testClient = await Client.create({
      name: 'Kryos Corporation',
      companyName: 'Kryos Global Dynamics',
      email: 'contact@kryos.global',
      phone: '+1-555-0811',
      status: 'active'
    });

    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Dr. Valerius Drake',
      email: 'valerius@kryos.corp',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    staffUser = await User.create({
      name: 'Selene Mercer',
      email: 'selene@kryos.corp',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    guestUser = await User.create({
      name: 'Guest Observer',
      email: 'guest@kryos.corp',
      passwordHash,
      roles: [guestRole._id],
      isActive: true
    });

    adminEmp = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-KRS-01',
      departmentId: testDept._id,
      designationId: testDesig._id,
      status: 'Active'
    });
    adminUser.employeeId = adminEmp._id;
    await adminUser.save();

    staffEmp = await Employee.create({
      userId: staffUser._id,
      name: staffUser.name,
      email: staffUser.email,
      employeeCode: 'EMP-KRS-02',
      departmentId: testDept._id,
      designationId: testDesig._id,
      status: 'Active'
    });
    staffUser.employeeId = staffEmp._id;
    await staffUser.save();

    // Tokens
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
        roles: ['Project Staff']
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
      name: 'Algorithm Engineering Team',
      code: 'TEAM-AET',
      departmentId: testDept._id,
      leaderId: adminEmp._id,
      members: [{ employeeId: adminEmp._id, role: 'Lead' }, { employeeId: staffEmp._id, role: 'Member' }],
      status: 'active'
    });

    testProject = await Project.create({
      name: 'Autonomous Graph Analytics Platform',
      code: 'PRJ-AGAP',
      description: 'Distributed graph cycle detection and schedule engine',
      departmentId: testDept._id,
      teamId: testTeam._id,
      clientId: testClient._id,
      managerId: adminUser._id,
      status: 'in_progress',
      progress: 0,
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31')
    });

    // 4. Tasks for testing dependencies and cycles
    taskA = await Task.create({
      title: 'Task Alpha: Ingest Data Graph',
      taskCode: 'TSK-AET-01',
      projectId: testProject._id,
      status: 'todo',
      priority: 'high',
      reporterId: adminUser._id,
      assigneeIds: [adminEmp._id],
      dependencies: []
    });

    taskB = await Task.create({
      title: 'Task Beta: Execute Graph Reduction',
      taskCode: 'TSK-AET-02',
      projectId: testProject._id,
      status: 'todo',
      priority: 'high',
      reporterId: adminUser._id,
      assigneeIds: [adminEmp._id],
      dependencies: []
    });

    taskC = await Task.create({
      title: 'Task Gamma: Export Topological Output',
      taskCode: 'TSK-AET-03',
      projectId: testProject._id,
      status: 'todo',
      priority: 'medium',
      reporterId: adminUser._id,
      assigneeIds: [staffEmp._id],
      dependencies: []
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
  // SUITE 1: PROJECT MILESTONES LIFECYCLE & PROGRESS ROLLUP
  // =========================================================================
  describe('1. Project Milestones Lifecycle & Progress Rollup', () => {
    let createdMilestoneId;

    it('creates a new project milestone successfully (POST /api/v1/projects/:projectId/milestones)', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/${testProject._id}/milestones`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Architecture Sign-off & MVP Delivery',
          code: 'MLS-01',
          description: 'Delivery of core schema, DAG validation, and recurring engine',
          dueDate: '2026-11-30',
          order: 1
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Architecture Sign-off & MVP Delivery');
      expect(res.body.data.code).toBe('MLS-01');
      expect(res.body.data.progress).toBe(0);
      createdMilestoneId = res.body.data._id;
    });

    it('rejects duplicate milestone code within the same project (409 Conflict)', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/${testProject._id}/milestones`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Duplicate Milestone Code',
          code: 'MLS-01',
          dueDate: '2026-11-30'
        });

      expect(res.status).toBe(409);
    });

    it('lists milestones for the project (GET /api/v1/projects/:projectId/milestones)', async () => {
      const res = await request(app)
        .get(`/api/v1/projects/${testProject._id}/milestones`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((m) => m._id === createdMilestoneId)).toBe(true);
    });

    it('dynamically aggregates progress from associated tasks', async () => {
      // Assign Task Alpha to this milestone
      await request(app)
        .put(`/api/v1/tasks/${taskA._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          milestoneId: createdMilestoneId,
          status: 'completed'
        });

      // Fetch milestone and verify progress rollup
      const res = await request(app)
        .get(`/api/v1/milestones/${createdMilestoneId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.progress).toBe(100);
      expect(res.body.data.status).toBe('achieved');
    });

    it('updates milestone metadata (PUT /api/v1/milestones/:id)', async () => {
      const res = await request(app)
        .put(`/api/v1/milestones/${createdMilestoneId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          description: 'Updated deliverable description criteria'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.description).toBe('Updated deliverable description criteria');
    });
  });

  // =========================================================================
  // SUITE 2: DIRECTED ACYCLIC GRAPH (DAG) CYCLE DETECTION
  // =========================================================================
  describe('2. Directed Acyclic Graph (DAG) Cycle Detection', () => {
    it('rejects self-dependency: Task A cannot depend on Task A (400 Bad Request)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${taskA._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dependencies: [{ taskId: taskA._id, type: 'FS' }]
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cannot depend on itself/i);
    });

    it('allows valid directional dependency: Task B depends on Task A (A -> B)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${taskB._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dependencies: [{ taskId: taskA._id, type: 'FS' }]
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('detects and rejects 2-node mutual cycle: Task A depending on Task B (B -> A when A -> B)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${taskA._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dependencies: [{ taskId: taskB._id, type: 'FS' }]
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/circular dependency detected/i);
    });

    it('allows transitive path: Task C depends on Task B (A -> B -> C)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${taskC._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dependencies: [{ taskId: taskB._id, type: 'FS' }]
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('detects and rejects 3-node transitive cycle: Task A depending on Task C (C -> A when A -> B -> C)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${taskA._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dependencies: [{ taskId: taskC._id, type: 'FS' }]
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/circular dependency detected/i);
    });
  });

  // =========================================================================
  // SUITE 3: PREDECESSOR COMPLETION GATE (FINISH-TO-START)
  // =========================================================================
  describe('3. Predecessor Completion Gate (Finish-to-Start FS)', () => {
    let parentTask, dependentTask;

    beforeAll(async () => {
      parentTask = await Task.create({
        title: 'Core Engine Deployment Gate',
        taskCode: 'TSK-GATE-01',
        projectId: testProject._id,
        status: 'in_progress',
        priority: 'urgent',
        reporterId: adminUser._id,
        assigneeIds: [adminEmp._id],
        dependencies: []
      });

      dependentTask = await Task.create({
        title: 'Downstream Consumer Verification',
        taskCode: 'TSK-GATE-02',
        projectId: testProject._id,
        status: 'todo',
        priority: 'high',
        reporterId: adminUser._id,
        assigneeIds: [staffEmp._id],
        dependencies: [{ taskId: parentTask._id, type: 'FS' }]
      });
    });

    it('blocks dependent task completion if prerequisite task is still in_progress (400 Bad Request)', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${dependentTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Required predecessor dependencies have not been completed/i);
    });

    it('allows dependent task completion once prerequisite task is completed', async () => {
      // 1. Complete parent task first
      await request(app)
        .put(`/api/v1/tasks/${parentTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });

      // 2. Complete dependent task
      const res = await request(app)
        .put(`/api/v1/tasks/${dependentTask._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('completed');
    });
  });

  // =========================================================================
  // SUITE 4: RECURRING TASK GENERATION ENGINE
  // =========================================================================
  describe('4. Recurring Task Generation Engine', () => {
    let recurringTemplate;

    beforeAll(async () => {
      recurringTemplate = await Task.create({
        title: 'Weekly Systems Health Audit & Ledger Sync',
        taskCode: 'TSK-REC-TEMPLATE',
        projectId: testProject._id,
        status: 'todo',
        priority: 'medium',
        reporterId: adminUser._id,
        assigneeIds: [adminEmp._id],
        isRecurring: true,
        recurrence: {
          frequency: 'weekly',
          interval: 1,
          nextRunDate: new Date(Date.now() - 24 * 60 * 60 * 1000) // 1 day in the past (due!)
        },
        subtasks: [{ title: 'Check server uptime', isCompleted: true }]
      });
    });

    it('generates a cloned actionable task instance when trigger endpoint is invoked', async () => {
      const res = await request(app)
        .post('/api/v1/tasks/process-recurring')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);

      const generated = res.body.data[0];
      expect(generated.title).toBe(recurringTemplate.title);
      expect(generated.status).toBe('todo');
      expect(generated.progress).toBe(0);
      expect(generated.isRecurring).toBe(false); // Instance itself is non-recurring
      expect(generated.subtasks[0].isCompleted).toBe(false); // Subtask checklist reset

      // Verify template nextRunDate advanced into the future
      const updatedTemplate = await Task.findById(recurringTemplate._id);
      expect(new Date(updatedTemplate.recurrence.nextRunDate).getTime()).toBeGreaterThan(Date.now());
    });
  });

  // =========================================================================
  // SUITE 5: RBAC & AUTHORIZATION GUARDS
  // =========================================================================
  describe('5. RBAC & Authorization Guards', () => {
    it('blocks staff lacking "project.manage" privilege from creating milestones (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/${testProject._id}/milestones`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          name: 'Unauthorized Milestone',
          code: 'MLS-UNAUTH',
          dueDate: '2026-12-01'
        });

      expect(res.status).toBe(403);
    });

    it('blocks guest lacking "project.view" privilege from listing milestones (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/v1/projects/${testProject._id}/milestones`)
        .set('Authorization', `Bearer ${guestToken}`);

      expect(res.status).toBe(403);
    });

    it('blocks staff lacking "task.manage" privilege from triggering process-recurring (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/tasks/process-recurring')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(403);
    });
  });
});
