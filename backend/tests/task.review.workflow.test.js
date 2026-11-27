/**
 * @file task.review.workflow.test.js
 * @description Vitest E2E Test Suite for In-Review Task Workflow, Reviewer vs Approver Decoupling,
 * Self-Approval Ban, Multi-Cycle Review History, and Dashboard Sync.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-20)
 * - Self-Approval Protection: 403 Forbidden when task assignee attempts to approve own task
 * - Reviewer Scope: Reviewer can inspect work & request changes; approval requires task.manage
 * - Multi-Cycle History: reviewHistory preserves previous review cycles on rework and resubmission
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

describe('Phase 42 Plan 42-20: In-Review Task & Approval Workflow E2E Suite', () => {
  let superAdminRole, managerRole, employeeRole;
  let adminUser, adminToken, adminEmp;
  let managerUser, managerToken, managerEmp;
  let assigneeUser, assigneeToken, assigneeEmp;
  let testDept, testDesig, testClient, testTeam, testProject;
  let testTask;

  const testPassword = 'Password123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGO_URI);
    }

    const uniqueId = Date.now();

    // 1. Setup Roles
    superAdminRole = await Role.create({
      name: `Super Admin ${uniqueId}`,
      description: 'Full system privileges',
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }],
      isSystem: false
    });

    managerRole = await Role.create({
      name: `Project Manager ${uniqueId}`,
      description: 'Manages projects and tasks',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'all' },
        { action: 'project.manage', subject: 'all', scope: 'all' },
        { action: 'task.view', subject: 'all', scope: 'all' },
        { action: 'task.manage', subject: 'all', scope: 'all' }
      ],
      isSystem: false
    });

    employeeRole = await Role.create({
      name: `Employee ${uniqueId}`,
      description: 'Squad member',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'all' },
        { action: 'task.view', subject: 'all', scope: 'all' }
      ],
      isSystem: false
    });

    // 2. Setup Department & Designation
    testDept = await Department.create({
      name: `Review QA Dept ${uniqueId}`,
      code: `RQA${String(uniqueId).slice(-4)}`
    });

    testDesig = await Designation.create({
      title: `QA Lead Engineer ${uniqueId}`,
      code: `QAL${String(uniqueId).slice(-4)}`,
      departmentId: testDept._id,
      grade: 'Lead',
      isActive: true
    });

    const hashedPassword = await bcrypt.hash(testPassword, 10);

    // 3. Create Admin Persona
    adminUser = await User.create({
      name: 'Review Admin',
      email: `admin.review.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [superAdminRole._id],
      isEmailVerified: true,
      isActive: true
    });
    adminEmp = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      employeeCode: `EMP-ADM-${uniqueId}`,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date()
    });
    adminToken = jwt.sign(
      {
        userId: adminUser._id,
        _id: adminUser._id,
        id: adminUser._id,
        email: adminUser.email,
        roles: ['Super Admin']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 4. Create Manager Persona
    managerUser = await User.create({
      name: 'Project Manager Persona',
      email: `pm.review.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [managerRole._id],
      isEmailVerified: true,
      isActive: true
    });
    managerEmp = await Employee.create({
      userId: managerUser._id,
      name: managerUser.name,
      employeeCode: `EMP-MGR-${uniqueId}`,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date()
    });
    managerToken = jwt.sign(
      {
        userId: managerUser._id,
        _id: managerUser._id,
        id: managerUser._id,
        email: managerUser.email,
        roles: ['Project Manager']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 5. Create Assignee Persona
    assigneeUser = await User.create({
      name: 'Task Assignee Persona',
      email: `assignee.review.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      isEmailVerified: true,
      isActive: true
    });
    assigneeEmp = await Employee.create({
      userId: assigneeUser._id,
      name: assigneeUser.name,
      employeeCode: `EMP-ASG-${uniqueId}`,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date()
    });
    assigneeToken = jwt.sign(
      {
        userId: assigneeUser._id,
        _id: assigneeUser._id,
        id: assigneeUser._id,
        email: assigneeUser.email,
        roles: ['Employee']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 6. Setup Client, Team, Project
    testClient = await Client.create({
      name: `Review Corp ${uniqueId}`,
      companyName: `Review Corp Ltd`,
      email: `corp.${uniqueId}@client.test`,
      phone: '+1-555-0811',
      status: 'active'
    });

    testTeam = await Team.create({
      name: `Review Squad ${uniqueId}`,
      code: `SQD${String(uniqueId).slice(-4)}`,
      departmentId: testDept._id,
      leaderId: managerEmp._id,
      members: [
        { employeeId: managerEmp._id, role: 'Lead' },
        { employeeId: assigneeEmp._id, role: 'Member' }
      ],
      status: 'active'
    });

    testProject = await Project.create({
      name: `Review Workflow App ${uniqueId}`,
      code: `PRJ-REV-${uniqueId}`,
      clientId: testClient._id,
      departmentId: testDept._id,
      teamId: testTeam._id,
      managerId: managerUser._id,
      status: 'in_progress'
    });

    // 7. Create Test Task
    testTask = await Task.create({
      title: 'Implement Cryptographic Signatures',
      taskCode: `TSK-REV-${uniqueId}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [assigneeEmp._id],
      status: 'in_progress',
      subtasks: [
        { title: 'Define RSA Key Generator', isCompleted: true },
        { title: 'Write Signature Verification Test', isCompleted: true }
      ]
    });
  });

  afterAll(async () => {
    if (testProject?._id) {
      await Task.deleteMany({ projectId: testProject._id });
      await Project.deleteOne({ _id: testProject._id });
    }
    if (testTeam?._id) await Team.deleteOne({ _id: testTeam._id });
    if (testClient?._id) await Client.deleteOne({ _id: testClient._id });
    if (testDept?._id) await Department.deleteOne({ _id: testDept._id });
    if (testDesig?._id) await Designation.deleteOne({ _id: testDesig._id });

    if (superAdminRole?._id) await Role.deleteOne({ _id: superAdminRole._id });
    if (managerRole?._id) await Role.deleteOne({ _id: managerRole._id });
    if (employeeRole?._id) await Role.deleteOne({ _id: employeeRole._id });

    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id });
    if (adminEmp?._id) await Employee.deleteOne({ _id: adminEmp._id });
    if (managerUser?._id) await User.deleteOne({ _id: managerUser._id });
    if (managerEmp?._id) await Employee.deleteOne({ _id: managerEmp._id });
    if (assigneeUser?._id) await User.deleteOne({ _id: assigneeUser._id });
    if (assigneeEmp?._id) await Employee.deleteOne({ _id: assigneeEmp._id });
  });

  it('1. Assignee submits task for review with notes', async () => {
    const res = await request(app)
      .put(`/api/v1/tasks/${testTask._id}/submit-review`)
      .set('Authorization', `Bearer ${assigneeToken}`)
      .send({ notes: 'Completed RSA signatures and unit tests.' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('in_review');
    expect(res.body.data.submittedBy).toBeDefined();
    expect(res.body.data.submittedAt).toBeDefined();
    expect(res.body.data.reviewHistory).toHaveLength(1);
    expect(res.body.data.reviewHistory[0].decision).toBe('resubmitted');
  });

  it('2. Enforces Self-Approval Ban: Assignee CANNOT approve own task', async () => {
    const res = await request(app)
      .put(`/api/v1/tasks/${testTask._id}/review-decision`)
      .set('Authorization', `Bearer ${assigneeToken}`)
      .send({
        decision: 'approve',
        notes: 'Attempting self-approval.'
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Self-approval is prohibited');
  });

  it('3. Manager requests changes with feedback notes, moving task back to in_progress', async () => {
    const res = await request(app)
      .put(`/api/v1/tasks/${testTask._id}/review-decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        decision: 'changes_requested',
        notes: 'Please add 2048-bit key length validation.'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('in_progress');
    expect(res.body.data.approvedBy).toBeNull();
    expect(res.body.data.reviewHistory).toHaveLength(2);
    expect(res.body.data.reviewHistory[1].decision).toBe('changes_requested');
    expect(res.body.data.reviewHistory[1].notes).toContain('2048-bit key length');
  });

  it('4. Rejects request_changes or reject when feedback notes are omitted', async () => {
    const res = await request(app)
      .put(`/api/v1/tasks/${testTask._id}/review-decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        decision: 'changes_requested',
        notes: '   '
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('5. Assignee resubmits after rework, preserving all review history', async () => {
    const res = await request(app)
      .put(`/api/v1/tasks/${testTask._id}/submit-review`)
      .set('Authorization', `Bearer ${assigneeToken}`)
      .send({ notes: 'Updated key validation to strictly enforce 2048-bit.' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_review');
    expect(res.body.data.reviewHistory).toHaveLength(3);
    expect(res.body.data.reviewHistory[2].decision).toBe('resubmitted');
  });

  it('6. Authorized Manager approves task, setting 100% progress and completed status', async () => {
    const res = await request(app)
      .put(`/api/v1/tasks/${testTask._id}/review-decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        decision: 'approve',
        notes: 'Verified 2048-bit key validation. Quality approved.'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('completed');
    expect(res.body.data.progress).toBe(100);
    expect(res.body.data.approvedBy).toBeDefined();
    expect(res.body.data.approvedAt).toBeDefined();
    expect(res.body.data.reviewHistory).toHaveLength(4);
    expect(res.body.data.reviewHistory[3].decision).toBe('approved');
  });
});
