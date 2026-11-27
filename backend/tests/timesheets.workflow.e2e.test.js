/**
 * @file timesheets.workflow.e2e.test.js
 * @description Vitest E2E Test Suite for Timesheet Entry, Dynamic Task Attribution,
 * Daily 24h Cap, Roster Isolation, Manager Batch Approvals, and Task.actualHours Rollup.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Rows 22.3, 22.4 · Plan 42-21)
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
  Timesheet
} from '../src/models/index.js';

describe('Phase 42 Plan 42-21: Timesheet Workflow, Batch Approvals & Task Rollup E2E Suite', () => {
  let superAdminRole, managerRole, employeeRole;
  let adminUser, adminToken, adminEmp;
  let managerUser, managerToken, managerEmp;
  let devUser, devToken, devEmp;
  let outsiderUser, outsiderToken, outsiderEmp;
  let testDept, testDesig, testClient, testTeam, testProject, testTask;

  const testPassword = 'Password123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGO_URI);
    }

    const uniqueId = Date.now();

    // 1. Setup Roles with exact permissions
    superAdminRole = await Role.create({
      name: `Super Admin ${uniqueId}`,
      description: 'Full privileges',
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }],
      isSystem: false
    });

    managerRole = await Role.create({
      name: `Project Manager ${uniqueId}`,
      description: 'Manages projects, tasks, and timesheets',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'all' },
        { action: 'project.manage', subject: 'all', scope: 'all' },
        { action: 'task.view', subject: 'all', scope: 'all' },
        { action: 'task.manage', subject: 'all', scope: 'all' },
        { action: 'timesheet.log', subject: 'all', scope: 'all' },
        { action: 'timesheet.approve', subject: 'all', scope: 'all' }
      ],
      isSystem: false
    });

    employeeRole = await Role.create({
      name: `Employee ${uniqueId}`,
      description: 'Squad developer',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'all' },
        { action: 'task.view', subject: 'all', scope: 'all' },
        { action: 'timesheet.log', subject: 'all', scope: 'all' }
      ],
      isSystem: false
    });

    // 2. Setup Department & Designation
    testDept = await Department.create({
      name: `Engineering Dept ${uniqueId}`,
      code: `ENG${String(uniqueId).slice(-4)}`
    });

    testDesig = await Designation.create({
      title: `Senior Fullstack Dev ${uniqueId}`,
      code: `SFD${String(uniqueId).slice(-4)}`,
      departmentId: testDept._id,
      grade: 'Lead',
      isActive: true
    });

    const hashedPassword = await bcrypt.hash(testPassword, 10);

    // 3. Super Admin Persona
    adminUser = await User.create({
      name: 'Super Admin User',
      email: `admin.ts.${uniqueId}@hrm.test`,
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

    // 4. Project Manager Persona
    managerUser = await User.create({
      name: 'Project Manager Persona',
      email: `pm.ts.${uniqueId}@hrm.test`,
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
        roles: [managerRole.name]
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 5. Developer Persona (Direct Report to Manager)
    devUser = await User.create({
      name: 'Developer Persona',
      email: `dev.ts.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      isEmailVerified: true,
      isActive: true
    });
    devEmp = await Employee.create({
      userId: devUser._id,
      name: devUser.name,
      employeeCode: `EMP-DEV-${uniqueId}`,
      departmentId: testDept._id,
      designationId: testDesig._id,
      managerId: managerEmp._id, // Reports to managerEmp
      dateOfJoining: new Date()
    });
    devToken = jwt.sign(
      {
        userId: devUser._id,
        _id: devUser._id,
        id: devUser._id,
        email: devUser.email,
        roles: [employeeRole.name]
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 6. Outsider Employee (Not in project roster)
    outsiderUser = await User.create({
      name: 'Outsider Persona',
      email: `outsider.ts.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      isEmailVerified: true,
      isActive: true
    });
    outsiderEmp = await Employee.create({
      userId: outsiderUser._id,
      name: outsiderUser.name,
      employeeCode: `EMP-OUT-${uniqueId}`,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date()
    });
    outsiderToken = jwt.sign(
      {
        userId: outsiderUser._id,
        _id: outsiderUser._id,
        id: outsiderUser._id,
        email: outsiderUser.email,
        roles: [employeeRole.name]
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 7. Setup Project Charter & Squad
    testClient = await Client.create({
      name: `Test Client ${uniqueId}`,
      companyName: 'Enterprise Corp',
      email: `client.${uniqueId}@enterprise.com`
    });

    testTeam = await Team.create({
      name: `Core Squad ${uniqueId}`,
      code: `SQD-${String(uniqueId).slice(-4)}`,
      departmentId: testDept._id,
      leaderId: managerEmp._id,
      members: [
        { employeeId: managerEmp._id, role: 'Lead' },
        { employeeId: devEmp._id, role: 'Member' }
      ]
    });

    testProject = await Project.create({
      name: `Timesheet Test Project ${uniqueId}`,
      code: `PRJ-${String(uniqueId).slice(-4)}`,
      clientId: testClient._id,
      departmentId: testDept._id,
      managerId: managerUser._id,
      teamId: testTeam._id,
      status: 'in_progress',
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31'),
      members: [
        { employeeId: managerEmp._id, projectRole: 'Lead' },
        { employeeId: devEmp._id, projectRole: 'Developer' }
      ]
    });

    // 8. Create Actionable Task
    testTask = await Task.create({
      title: 'Build Secure Auth Architecture',
      taskCode: `TSK-${String(uniqueId).slice(-4)}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [devEmp._id],
      status: 'in_progress',
      estimatedHours: 40.0,
      actualHours: 0.0,
      startDate: new Date('2026-11-20'),
      dueDate: new Date('2026-11-30')
    });
  });

  afterAll(async () => {
    if (testProject?._id) {
      await Timesheet.deleteMany({ projectId: testProject._id });
      await Task.deleteMany({ projectId: testProject._id });
      await Project.deleteOne({ _id: testProject._id });
    }
    if (testTeam?._id) await Team.deleteOne({ _id: testTeam._id });
    if (testClient?._id) await Client.deleteOne({ _id: testClient._id });
    if (adminEmp?._id) await Employee.deleteOne({ _id: adminEmp._id });
    if (managerEmp?._id) await Employee.deleteOne({ _id: managerEmp._id });
    if (devEmp?._id) await Employee.deleteOne({ _id: devEmp._id });
    if (outsiderEmp?._id) await Employee.deleteOne({ _id: outsiderEmp._id });
    if (adminUser?._id) await User.deleteOne({ _id: adminUser._id });
    if (managerUser?._id) await User.deleteOne({ _id: managerUser._id });
    if (devUser?._id) await User.deleteOne({ _id: devUser._id });
    if (outsiderUser?._id) await User.deleteOne({ _id: outsiderUser._id });
    if (superAdminRole?._id) await Role.deleteOne({ _id: superAdminRole._id });
    if (managerRole?._id) await Role.deleteOne({ _id: managerRole._id });
    if (employeeRole?._id) await Role.deleteOne({ _id: employeeRole._id });
    if (testDesig?._id) await Designation.deleteOne({ _id: testDesig._id });
    if (testDept?._id) await Department.deleteOne({ _id: testDept._id });
  });

  let loggedTimesheet1Id;
  let loggedTimesheet2Id;

  it('Test 1: Project member logs daily timesheet entry linked to task', async () => {
    const res = await request(app)
      .post('/api/v1/timesheets/log')
      .set('Authorization', `Bearer ${devToken}`)
      .send({
        projectId: testProject._id.toString(),
        taskId: testTask._id.toString(),
        date: '2026-11-23',
        hours: 8.0,
        taskDescription: 'Designed JWT authentication flow and schemas',
        isBillable: true
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.hours).toBe(8.0);
    expect(res.body.data.status).toBe('draft');
    expect(res.body.data.taskId).toBe(testTask._id.toString());
    loggedTimesheet1Id = res.body.data._id;
  });

  it('Test 2: Enforces daily 24.0h cumulative cap (rejects 25h attempt)', async () => {
    const res = await request(app)
      .post('/api/v1/timesheets/log')
      .set('Authorization', `Bearer ${devToken}`)
      .send({
        projectId: testProject._id.toString(),
        taskId: testTask._id.toString(),
        date: '2026-11-23',
        hours: 25.0,
        taskDescription: 'Attempting impossible duration',
        isBillable: true
      });

    expect(res.status).toBe(400);
  });

  it('Test 3: Enforces project roster isolation (non-member employee is blocked with 403)', async () => {
    const res = await request(app)
      .post('/api/v1/timesheets/log')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({
        projectId: testProject._id.toString(),
        date: '2026-11-24',
        hours: 6.0,
        taskDescription: 'Unauthorized time logging attempt',
        isBillable: true
      });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/not assigned to this project/i);
  });

  it('Test 4: Employee logs second entry for the week and submits entire week for approval', async () => {
    const res2 = await request(app)
      .post('/api/v1/timesheets/log')
      .set('Authorization', `Bearer ${devToken}`)
      .send({
        projectId: testProject._id.toString(),
        taskId: testTask._id.toString(),
        date: '2026-11-24',
        hours: 7.5,
        taskDescription: 'Implemented unit test suites for token validation',
        isBillable: true
      });

    expect(res2.status).toBe(201);
    loggedTimesheet2Id = res2.body.data._id;

    // Submit week starting Monday 2026-11-23
    const submitRes = await request(app)
      .post('/api/v1/timesheets/submit')
      .set('Authorization', `Bearer ${devToken}`)
      .send({
        weekStartDate: '2026-11-23'
      });

    expect(submitRes.status).toBe(200);
    expect(submitRes.body.success).toBe(true);

    // Verify timesheets status transitioned to 'submitted'
    const check1 = await Timesheet.findById(loggedTimesheet1Id);
    const check2 = await Timesheet.findById(loggedTimesheet2Id);
    expect(check1.status).toBe('submitted');
    expect(check2.status).toBe('submitted');
  });

  it('Test 5: Segregation of duties - Manager cannot approve own timesheet submissions (403)', async () => {
    // Manager logs own entry to project
    const mgrLogRes = await request(app)
      .post('/api/v1/timesheets/log')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        projectId: testProject._id.toString(),
        date: '2026-11-25',
        hours: 4.0,
        taskDescription: 'Sprint planning and sprint backlog grooming',
        isBillable: true
      });
    expect(mgrLogRes.status).toBe(201);
    const mgrLogId = mgrLogRes.body.data._id;

    // Manager attempts to self-approve own log via single decide
    const selfDecideRes = await request(app)
      .patch(`/api/v1/timesheets/${mgrLogId}/decide`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'approved' });

    expect(selfDecideRes.status).toBe(403);
    expect(selfDecideRes.body.message).toMatch(/cannot approve or reject your own/i);

    // Manager attempts to self-approve own log via batch decide
    const selfBatchRes = await request(app)
      .put('/api/v1/timesheets/batch-decide')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        ids: [mgrLogId],
        decision: 'approved'
      });

    expect(selfBatchRes.status).toBe(403);
    expect(selfBatchRes.body.message).toMatch(/cannot approve or reject your own/i);
  });

  it('Test 6: Manager batch-approves subordinate timesheet entries via PUT /batch-decide', async () => {
    const res = await request(app)
      .put('/api/v1/timesheets/batch-decide')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        ids: [loggedTimesheet1Id, loggedTimesheet2Id],
        decision: 'approved'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.count).toBe(2);
    expect(res.body.data.decision).toBe('approved');

    // Verify both are now approved
    const check1 = await Timesheet.findById(loggedTimesheet1Id);
    const check2 = await Timesheet.findById(loggedTimesheet2Id);
    expect(check1.status).toBe('approved');
    expect(check2.status).toBe('approved');
    expect(check1.approvedBy.toString()).toBe(managerUser._id.toString());
  });

  it('Test 7: Automatic Task.actualHours Rollup updates task hours to match approved timesheets', async () => {
    // 8.0h + 7.5h = 15.5h
    const updatedTask = await Task.findById(testTask._id);
    expect(updatedTask.actualHours).toBe(15.5);
  });

  it('Test 8: Approved timesheet immutability - Cannot edit or delete locked approved logs', async () => {
    // Attempt edit
    const editRes = await request(app)
      .put(`/api/v1/timesheets/${loggedTimesheet1Id}`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({
        hours: 10.0,
        taskDescription: 'Tampering with approved hours'
      });
    expect(editRes.status).toBe(400);
    expect(editRes.body.message).toMatch(/locked and cannot be modified/i);

    // Attempt delete
    const deleteRes = await request(app)
      .delete(`/api/v1/timesheets/${loggedTimesheet1Id}`)
      .set('Authorization', `Bearer ${devToken}`);
    expect(deleteRes.status).toBe(400);
    expect(deleteRes.body.message).toMatch(/locked and cannot be deleted/i);
  });
});
