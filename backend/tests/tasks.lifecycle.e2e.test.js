/**
 * @file tasks.lifecycle.e2e.test.js
 * @description Comprehensive E2E test suite for Plan 42-04:
 * Task & Subtask Schemas, Assignees, Deadlines, Cascading Progress & Approval Workflows.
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
import { Task } from '../src/models/task.model.js';
import { env } from '../src/config/env.js';

describe('Phase 42 Plan 42-04: Task & Subtask Lifecycle, Cascading Progress & Approval Workflows E2E', () => {
  const testPassword = 'Password123!';

  let adminToken;
  let employeeToken;
  let adminUser;
  let employeeUser;

  let testDepartment;
  let testDesignation;
  let testClient;
  let leaderEmployee;
  let staffEmployee1;
  let staffEmployee2;
  let testTeam;
  let testProject;

  let createdTaskId;
  let firstSubtaskId;
  let secondSubtaskId;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_tasks');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Team.deleteMany({});
    await Project.deleteMany({});
    await Client.deleteMany({});
    await Task.deleteMany({});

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
        { action: 'task.view', subject: 'all' },
        { action: 'project.view', subject: 'all' }
      ]
    });

    // 2. Department & Designation
    testDepartment = await Department.create({
      name: 'Cloud Infrastructure',
      code: 'CLOUD-INF',
      description: 'Cloud and Platform Squad'
    });

    testDesignation = await Designation.create({
      title: 'DevOps Architect',
      code: 'DOA',
      departmentId: testDepartment._id,
      grade: 'Lead'
    });

    // 3. Client
    testClient = await Client.create({
      name: 'David Cyberdyne',
      companyName: 'Cyberdyne Systems Corp',
      email: 'ops@cyberdyne.test',
      currency: 'PKR'
    });

    // 4. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);
    adminUser = await User.create({
      name: 'Lead PM Admin',
      email: 'pm.admin@cyberdyne.test',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    employeeUser = await User.create({
      name: 'Engineer Eric',
      email: 'eric.engineer@cyberdyne.test',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    // 5. Employees
    leaderEmployee = await Employee.create({
      userId: adminUser._id,
      name: 'Manager Megan',
      email: adminUser.email,
      employeeCode: 'EMP-MGR-01',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    adminUser.employeeId = leaderEmployee._id;
    await adminUser.save();

    staffEmployee1 = await Employee.create({
      userId: employeeUser._id,
      name: 'Developer Eric',
      email: employeeUser.email,
      employeeCode: 'EMP-ENG-11',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    employeeUser.employeeId = staffEmployee1._id;
    await employeeUser.save();

    staffEmployee2 = await Employee.create({
      name: 'QA Fiona',
      email: 'fiona.qa@cyberdyne.test',
      employeeCode: 'EMP-ENG-12',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });

    // 6. Squad
    testTeam = await Team.create({
      name: 'Orion Platform Squad',
      code: 'SQUAD-ORION',
      departmentId: testDepartment._id,
      leaderId: leaderEmployee._id,
      members: [
        { employeeId: staffEmployee1._id, roleInTeam: 'Senior Developer' },
        { employeeId: staffEmployee2._id, roleInTeam: 'Automation QA' }
      ]
    });

    // 7. Project
    testProject = await Project.create({
      name: 'Kubernetes Hybrid Migration',
      code: 'PRJ-K8S-001',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      teamId: testTeam._id,
      managerId: adminUser._id,
      priority: 'urgent',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31')
    });

    // 8. Auth Tokens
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
  // 1. TASK CREATION WITH AUTO-GENERATED CODE & MULTI-ASSIGNEES
  // =========================================================================
  describe('Task Authoring, Auto-Generated Codes & Multi-Assignees', () => {
    it('creates task with auto-generated task code (e.g. PRJ-K8S-001-T01) and multi-assignees', async () => {
      const parentDueDate = new Date('2026-06-30');
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Provision Multi-Region Ingress Controllers',
          description: 'Deploy ingress-nginx with cert-manager across 3 clusters',
          projectId: testProject._id.toString(),
          assigneeIds: [staffEmployee1._id.toString(), staffEmployee2._id.toString()],
          priority: 'high',
          status: 'todo',
          dueDate: parentDueDate.toISOString(),
          estimatedHours: 16,
          subtasks: [
            {
              title: 'Helm release deployment',
              dueDate: new Date('2026-06-25').toISOString()
            },
            {
              title: 'Cert-manager DNS-01 challenge configuration',
              dueDate: new Date('2026-06-28').toISOString()
            }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.taskCode).toBe('PRJ-K8S-001-T01');
      expect(res.body.data.assigneeIds.length).toBe(2);
      expect(res.body.data.subtasks.length).toBe(2);
      expect(res.body.data.progress).toBe(0);

      createdTaskId = res.body.data._id;
      firstSubtaskId = res.body.data.subtasks[0]._id;
      secondSubtaskId = res.body.data.subtasks[1]._id;
    });

    it('creates second task and increments code to T02', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'ConfigMap Secret Sync Automation',
          projectId: testProject._id.toString(),
          assigneeIds: [staffEmployee1._id.toString()]
        });

      expect(res.status).toBe(201);
      expect(res.body.data.taskCode).toBe('PRJ-K8S-001-T02');
    });

    it('rejects task creation when subtask deadline exceeds parent task deadline (HTTP 400)', async () => {
      const parentDueDate = new Date('2026-06-15');
      const invalidSubtaskDue = new Date('2026-06-20'); // Exceeds parent!

      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Invalid Deadline Task',
          projectId: testProject._id.toString(),
          dueDate: parentDueDate.toISOString(),
          subtasks: [
            {
              title: 'Tardy subtask step',
              dueDate: invalidSubtaskDue.toISOString()
            }
          ]
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('deadline cannot exceed parent task deadline');
    });
  });

  // =========================================================================
  // 2. SUBTASK CHECKLIST & CASCADING PROGRESS ENGINE
  // =========================================================================
  describe('Subtask Checklist & Dual-Level Cascading Progress', () => {
    it('toggles first subtask to complete and updates task progress to 50%', async () => {
      const res = await request(app)
        .patch(`/api/v1/tasks/${createdTaskId}/subtasks/${firstSubtaskId}/toggle`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ isCompleted: true });

      expect(res.status).toBe(200);
      expect(res.body.data.progress).toBe(50);
      expect(res.body.data.subtasks[0].isCompleted).toBe(true);
      expect(res.body.data.subtasks[0].completedAt).toBeDefined();
    });

    it('toggles second subtask to complete and updates task progress to 100% and auto-completes task', async () => {
      const res = await request(app)
        .patch(`/api/v1/tasks/${createdTaskId}/subtasks/${secondSubtaskId}/toggle`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ isCompleted: true });

      expect(res.status).toBe(200);
      expect(res.body.data.progress).toBe(100);
      expect(res.body.data.status).toBe('completed');

      // Verify cascading recalculation on parent Project
      const dbProject = await Project.findById(testProject._id).lean();
      expect(dbProject.progress).toBeGreaterThan(0);
    });

    it('reopening a subtask scales task progress back down to 50%', async () => {
      const res = await request(app)
        .patch(`/api/v1/tasks/${createdTaskId}/subtasks/${secondSubtaskId}/toggle`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ isCompleted: false });

      expect(res.status).toBe(200);
      expect(res.body.data.progress).toBe(50);
      expect(res.body.data.subtasks[1].isCompleted).toBe(false);
      expect(res.body.data.subtasks[1].completedAt).toBeNull();
    });
  });

  // =========================================================================
  // 3. APPROVAL-BASED COMPLETION WORKFLOW
  // =========================================================================
  describe('Approval-Based Completion Sign-off Workflow', () => {
    let approvalTaskId;

    it('creates a task with requiresApproval=true', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Database Vault KMS Encryption Setup',
          projectId: testProject._id.toString(),
          assigneeIds: [staffEmployee1._id.toString()],
          requiresApproval: true
        });

      expect(res.status).toBe(201);
      expect(res.body.data.requiresApproval).toBe(true);
      approvalTaskId = res.body.data._id;
    });

    it('submits task for review and transitions status to in_review', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${approvalTaskId}/submit-review`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ notes: 'Completed KMS key rotation and IAM policy attachments' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('in_review');
      expect(res.body.data.submissionNotes).toContain('Completed KMS key rotation');
    });

    it('manager reviews and approves task, transitioning it to completed with audit metadata', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${approvalTaskId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          approved: true,
          notes: 'Security verification passed. Key rotation verified.'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('completed');
      expect(res.body.data.approvedBy).toBeDefined();
      expect(res.body.data.approvedAt).toBeDefined();
    });

    it('manager can request changes returning task to in_progress', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${approvalTaskId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          approved: false,
          notes: 'Audit log policy needs tightening.'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('in_progress');
      expect(res.body.data.approvedAt).toBeNull();
    });
  });

  // =========================================================================
  // 4. SOFT-DELETION & RBAC AUTHORIZATION BOUNDARY
  // =========================================================================
  describe('Soft-Deletion & RBAC Authorization Boundary Checks', () => {
    it('allows standard employee to view tasks and filters', async () => {
      const res = await request(app)
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${employeeToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('rejects unauthorized employee from creating task with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({
          title: 'Rogue Task Creation Attempt',
          projectId: testProject._id.toString()
        });

      expect(res.status).toBe(403);
    });

    it('rejects unauthorized employee from approving task with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .put(`/api/v1/tasks/${createdTaskId}/approve`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ approved: true });

      expect(res.status).toBe(403);
    });

    it('manager successfully soft-deletes task', async () => {
      const res = await request(app)
        .delete(`/api/v1/tasks/${createdTaskId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('deleted successfully');

      const dbTask = await Task.findById(createdTaskId).lean();
      expect(dbTask.isDeleted).toBe(true);
    });
  });
});
