/**
 * @file security.loopholes.remediation.e2e.test.js
 * @description Forensic Security & Integration Verification Suite for Phase 42 Bug Assessment Fixes.
 * 
 * TESTS COVERED:
 * 1. Analytics PBAC Scope Overwrite Defense (403 when requesting foreign department)
 * 2. Peer Review Unauthorized Bypass Gate (403 when unauthorized employee attempts task review decision)
 * 3. Timesheet Anti-IDOR Gate (403 when employee attempts to edit/delete peer's timesheet)
 * 4. Timesheet Date-Shift 24.0h Cap Enforcement (400 when shifting date breaches daily 24h limit)
 * 5. Timesheet Team Scope Enforcement (403 when team lead attempts to decide foreign team member)
 * 6. Team-Assigned Member Timesheet Logging (201 when logging time via project.teamId membership)
 * 7. Populated Project Object Recalculation Safety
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
import { recalculateProjectProgress } from '../src/modules/projects/project.service.js';

describe('Phase 42 Security Loopholes & Integration Disconnects Remediation Suite', () => {
  let superAdminRole, deptManagerRole, teamLeadRole, employeeRole;
  let adminUser, adminToken;
  let dept1ManagerUser, dept1ManagerToken, dept1ManagerEmp;
  let teamLeadUser, teamLeadToken, teamLeadEmp;
  let emp1User, emp1Token, emp1Emp;
  let emp2User, emp2Token, emp2Emp;
  let dept1, dept2, testDesig, testClient, squad1, squad2, testProject1, testProject2, task1, task2;

  const testPassword = 'Password123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGO_URI);
    }

    const uniqueId = Date.now();

    // 1. Roles Setup
    superAdminRole = await Role.create({
      name: `Super Admin ${uniqueId}`,
      description: 'Super admin',
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }],
      isSystem: false
    });

    deptManagerRole = await Role.create({
      name: `Dept Manager ${uniqueId}`,
      description: 'Department Scope Manager',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'department' },
        { action: 'timesheet.approve', subject: 'all', scope: 'department' }
      ],
      isSystem: false
    });

    teamLeadRole = await Role.create({
      name: `Team Lead ${uniqueId}`,
      description: 'Team Scope Lead',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'team' },
        { action: 'timesheet.approve', subject: 'all', scope: 'team' },
        { action: 'task.view', subject: 'all', scope: 'team' }
      ],
      isSystem: false
    });

    employeeRole = await Role.create({
      name: `Employee ${uniqueId}`,
      description: 'Standard employee',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'own' },
        { action: 'task.view', subject: 'all', scope: 'own' },
        { action: 'timesheet.log', subject: 'all', scope: 'own' }
      ],
      isSystem: false
    });

    // 2. Organization Units
    dept1 = await Department.create({
      name: `Engineering Dept ${uniqueId}`,
      code: `ENG-${String(uniqueId).slice(-4)}`
    });

    dept2 = await Department.create({
      name: `Finance Dept ${uniqueId}`,
      code: `FIN-${String(uniqueId).slice(-4)}`
    });

    testDesig = await Designation.create({
      title: `Specialist ${uniqueId}`,
      code: `SPEC-${String(uniqueId).slice(-4)}`,
      departmentId: dept1._id,
      grade: 'Lead',
      isActive: true
    });

    const hashedPassword = await bcrypt.hash(testPassword, 10);

    // 3. User Personas
    // Dept 1 Manager
    dept1ManagerUser = await User.create({
      name: 'Engineering Head',
      email: `eng.head.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [deptManagerRole._id],
      isEmailVerified: true,
      isActive: true
    });
    dept1ManagerEmp = await Employee.create({
      userId: dept1ManagerUser._id,
      name: dept1ManagerUser.name,
      employeeCode: `EMP-EH-${uniqueId}`,
      departmentId: dept1._id,
      designationId: testDesig._id,
      dateOfJoining: new Date()
    });
    dept1ManagerToken = jwt.sign(
      { userId: dept1ManagerUser._id, _id: dept1ManagerUser._id, id: dept1ManagerUser._id, email: dept1ManagerUser.email, roles: [deptManagerRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // Team Lead in Dept 1
    teamLeadUser = await User.create({
      name: 'Squad 1 Lead',
      email: `sq1.lead.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [teamLeadRole._id],
      isEmailVerified: true,
      isActive: true
    });
    teamLeadEmp = await Employee.create({
      userId: teamLeadUser._id,
      name: teamLeadUser.name,
      employeeCode: `EMP-TL-${uniqueId}`,
      departmentId: dept1._id,
      designationId: testDesig._id,
      managerId: dept1ManagerEmp._id,
      dateOfJoining: new Date()
    });
    teamLeadToken = jwt.sign(
      { userId: teamLeadUser._id, _id: teamLeadUser._id, id: teamLeadUser._id, email: teamLeadUser.email, roles: [teamLeadRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // Employee 1 (reports to Team Lead, member of Squad 1)
    emp1User = await User.create({
      name: 'Alice Developer',
      email: `alice.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      isEmailVerified: true,
      isActive: true
    });
    emp1Emp = await Employee.create({
      userId: emp1User._id,
      name: emp1User.name,
      employeeCode: `EMP-A-${uniqueId}`,
      departmentId: dept1._id,
      designationId: testDesig._id,
      managerId: teamLeadEmp._id,
      dateOfJoining: new Date()
    });
    emp1Token = jwt.sign(
      { userId: emp1User._id, _id: emp1User._id, id: emp1User._id, email: emp1User.email, roles: [employeeRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // Employee 2 (in Dept 1, but in Squad 2, reports to Dept Manager)
    emp2User = await User.create({
      name: 'Bob Outsider',
      email: `bob.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      isEmailVerified: true,
      isActive: true
    });
    emp2Emp = await Employee.create({
      userId: emp2User._id,
      name: emp2User.name,
      employeeCode: `EMP-B-${uniqueId}`,
      departmentId: dept1._id,
      designationId: testDesig._id,
      managerId: dept1ManagerEmp._id, // Bob does NOT report to Team Lead
      dateOfJoining: new Date()
    });
    emp2Token = jwt.sign(
      { userId: emp2User._id, _id: emp2User._id, id: emp2User._id, email: emp2User.email, roles: [employeeRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // Admin
    adminUser = await User.create({
      name: 'Admin Boss',
      email: `admin.${uniqueId}@hrm.test`,
      passwordHash: hashedPassword,
      roles: [superAdminRole._id],
      isEmailVerified: true,
      isActive: true
    });
    adminToken = jwt.sign(
      { userId: adminUser._id, _id: adminUser._id, id: adminUser._id, email: adminUser.email, roles: ['Super Admin'] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 4. Teams & Projects
    squad1 = await Team.create({
      name: `Squad Alpha ${uniqueId}`,
      code: `SQA-${String(uniqueId).slice(-4)}`,
      departmentId: dept1._id,
      leaderId: teamLeadEmp._id,
      members: [
        { employeeId: teamLeadEmp._id, role: 'Lead' },
        { employeeId: emp1Emp._id, role: 'Member' }
      ]
    });

    squad2 = await Team.create({
      name: `Squad Beta ${uniqueId}`,
      code: `SQB-${String(uniqueId).slice(-4)}`,
      departmentId: dept1._id,
      leaderId: dept1ManagerEmp._id,
      members: [
        { employeeId: dept1ManagerEmp._id, role: 'Lead' },
        { employeeId: emp2Emp._id, role: 'Member' }
      ]
    });

    testClient = await Client.create({
      name: `Client Secure ${uniqueId}`,
      companyName: 'CyberCorp',
      email: `client.${uniqueId}@cyber.test`
    });

    testProject1 = await Project.create({
      name: `Security Defense Alpha ${uniqueId}`,
      code: `SEC-${String(uniqueId).slice(-4)}`,
      clientId: testClient._id,
      departmentId: dept1._id,
      managerId: teamLeadUser._id,
      teamId: squad1._id,
      status: 'in_progress',
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31'),
      members: [
        { employeeId: teamLeadEmp._id, projectRole: 'Lead' },
        { employeeId: emp1Emp._id, projectRole: 'Developer' }
      ]
    });

    testProject2 = await Project.create({
      name: `Finance Audit Project ${uniqueId}`,
      code: `FIN-${String(uniqueId).slice(-4)}`,
      clientId: testClient._id,
      departmentId: dept2._id, // Belongs to Dept 2!
      managerId: adminUser._id,
      status: 'in_progress',
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31'),
      members: []
    });

    task1 = await Task.create({
      title: 'Alice Task in Review',
      taskCode: `TSK1-${String(uniqueId).slice(-4)}`,
      projectId: testProject1._id,
      reporterId: teamLeadUser._id,
      assigneeIds: [emp1Emp._id],
      status: 'in_review',
      requiresApproval: true,
      reviewerId: teamLeadUser._id,
      priority: 'high',
      startDate: new Date('2026-11-01'),
      dueDate: new Date('2026-11-30')
    });

    task2 = await Task.create({
      title: 'Team Assigned Task (No Direct Project Member)',
      taskCode: `TSK2-${String(uniqueId).slice(-4)}`,
      projectId: testProject1._id,
      reporterId: teamLeadUser._id,
      assigneeIds: [emp1Emp._id],
      status: 'in_progress',
      priority: 'medium',
      startDate: new Date('2026-11-01'),
      dueDate: new Date('2026-11-30')
    });
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({ email: { $regex: /@hrm\.test$/ } }),
      Role.deleteMany({ name: { $regex: /Super Admin|Dept Manager|Team Lead|Employee/ } }),
      Department.deleteMany({ _id: { $in: [dept1?._id, dept2?._id] } }),
      Designation.deleteMany({ _id: testDesig?._id }),
      Employee.deleteMany({ _id: { $in: [dept1ManagerEmp?._id, teamLeadEmp?._id, emp1Emp?._id, emp2Emp?._id] } }),
      Client.deleteMany({ _id: testClient?._id }),
      Team.deleteMany({ _id: { $in: [squad1?._id, squad2?._id] } }),
      Project.deleteMany({ _id: { $in: [testProject1?._id, testProject2?._id] } }),
      Task.deleteMany({ _id: { $in: [task1?._id, task2?._id] } }),
      Timesheet.deleteMany({ employeeId: { $in: [emp1Emp?._id, emp2Emp?._id] } })
    ]);
  });

  // =========================================================================
  // TEST 1: ANALYTICS PBAC SCOPE OVERWRITE DEFENSE
  // =========================================================================
  it('1. Enforces PBAC Scope Defense: Department Manager CANNOT view foreign department analytics (403)', async () => {
    // Dept 1 Manager attempts to query analytics by specifying departmentId=dept2._id
    const res = await request(app)
      .get(`/api/v1/projects/analytics/dashboard?departmentId=${dept2._id}`)
      .set('Authorization', `Bearer ${dept1ManagerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Unauthorized: Cannot view analytics outside your assigned department');
  });

  // =========================================================================
  // TEST 2: PEER REVIEW UNAUTHORIZED BYPASS GATE
  // =========================================================================
  it('2. Blocks Unauthorized Peer Review: Colleague without authority cannot approve or reject task (403)', async () => {
    // Bob (emp2) only has task.view, is not assignee, not PM, not designated reviewer, and not team lead
    const res = await request(app)
      .put(`/api/v1/tasks/${task1._id}/review-decision`)
      .set('Authorization', `Bearer ${emp2Token}`)
      .send({
        decision: 'approve',
        notes: 'Malicious peer bypass approval'
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('You are not authorized to make a review decision on this task');
  });

  // =========================================================================
  // TEST 3: TIMESHEET ANTI-IDOR GATE (UPDATE & DELETE)
  // =========================================================================
  it('3. Anti-IDOR Enforcement: Employee CANNOT modify or delete another employee timesheet entry (403)', async () => {
    // 1. Create a draft timesheet owned by Alice (emp1)
    const aliceTimesheet = await Timesheet.create({
      employeeId: emp1Emp._id,
      projectId: testProject1._id,
      taskId: task1._id,
      date: new Date('2026-11-09T00:00:00.000Z'),
      hours: 4.0,
      taskDescription: 'Alice confidential task work',
      weekStartDate: new Date('2026-11-09T00:00:00.000Z'),
      weekNumber: '2026-W46',
      status: 'draft'
    });

    // 2. Bob (emp2) attempts to edit Alice's timesheet (IDOR)
    const editRes = await request(app)
      .put(`/api/v1/timesheets/${aliceTimesheet._id}`)
      .set('Authorization', `Bearer ${emp2Token}`)
      .send({
        hours: 1.0,
        taskDescription: 'Tampered by Bob'
      });

    expect(editRes.status).toBe(403);
    expect(editRes.body.success).toBe(false);
    expect(editRes.body.message).toContain('You are not authorized to modify another employee\'s timesheet entry');

    // 3. Bob attempts to delete Alice's timesheet (IDOR)
    const deleteRes = await request(app)
      .delete(`/api/v1/timesheets/${aliceTimesheet._id}`)
      .set('Authorization', `Bearer ${emp2Token}`);

    expect(deleteRes.status).toBe(403);
    expect(deleteRes.body.success).toBe(false);
    expect(deleteRes.body.message).toContain('You are not authorized to delete another employee\'s timesheet entry');
  });

  // =========================================================================
  // TEST 4: DATE-SHIFT 24.0H DAILY CAP ENFORCEMENT
  // =========================================================================
  it('4. Daily Cap Protection: Shifting timesheet date to an already-full day is rejected (400)', async () => {
    // 1. Alice already has 20 hours logged on Nov 10
    await Timesheet.create({
      employeeId: emp1Emp._id,
      projectId: testProject1._id,
      date: new Date('2026-11-10T00:00:00.000Z'),
      hours: 20.0,
      taskDescription: 'Heavy workload day',
      weekStartDate: new Date('2026-11-09T00:00:00.000Z'),
      weekNumber: '2026-W46',
      status: 'draft'
    });

    // 2. Alice has an 8-hour timesheet on Nov 11
    const tsNov11 = await Timesheet.create({
      employeeId: emp1Emp._id,
      projectId: testProject1._id,
      date: new Date('2026-11-11T00:00:00.000Z'),
      hours: 8.0,
      taskDescription: 'Regular day',
      weekStartDate: new Date('2026-11-09T00:00:00.000Z'),
      weekNumber: '2026-W46',
      status: 'draft'
    });

    // 3. Alice attempts to edit tsNov11 by shifting its date to Nov 10 (20 + 8 = 28h > 24h cap)
    const shiftRes = await request(app)
      .put(`/api/v1/timesheets/${tsNov11._id}`)
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        date: '2026-11-10'
      });

    expect(shiftRes.status).toBe(400);
    expect(shiftRes.body.success).toBe(false);
    expect(shiftRes.body.message).toContain('Daily logged time across all projects cannot exceed 24.0 hours');
  });

  // =========================================================================
  // TEST 5: PBAC TEAM SCOPE ENFORCEMENT ON TIMESHEET APPROVALS
  // =========================================================================
  it('5. Team Scope Isolation: Team Lead cannot approve timesheet of peer squad member in same department (403)', async () => {
    // Bob (emp2) is in Dept 1, but is NOT in Squad 1 and does NOT report to Team Lead
    const bobTimesheet = await Timesheet.create({
      employeeId: emp2Emp._id,
      projectId: testProject1._id,
      date: new Date('2026-11-12T00:00:00.000Z'),
      hours: 6.0,
      taskDescription: 'Bob squad 2 work',
      weekStartDate: new Date('2026-11-09T00:00:00.000Z'),
      weekNumber: '2026-W46',
      status: 'submitted'
    });

    // Team Lead attempts to approve Bob's timesheet
    const leadDecideRes = await request(app)
      .patch(`/api/v1/timesheets/${bobTimesheet._id}/decide`)
      .set('Authorization', `Bearer ${teamLeadToken}`)
      .send({
        decision: 'approved'
      });

    expect(leadDecideRes.status).toBe(403);
    expect(leadDecideRes.body.success).toBe(false);
    expect(leadDecideRes.body.message).toContain('You do not have authorization to decide timesheets outside your assigned team or direct reports');
  });

  // =========================================================================
  // TEST 6: TEAM-ASSIGNED MEMBER TIMESHEET LOGGING
  // =========================================================================
  it('6. Squad Membership Time Logging: Employee assigned via Team can log time without redundant project member entry', async () => {
    // Create Project 3 assigned to Squad 1, but Alice is NOT in project.members list
    const project3 = await Project.create({
      name: `Squad Driven Project ${Date.now()}`,
      code: `SQD-${String(Date.now()).slice(-4)}`,
      clientId: testClient._id,
      departmentId: dept1._id,
      managerId: dept1ManagerUser._id,
      teamId: squad1._id, // Squad 1 contains Alice (emp1)
      status: 'in_progress',
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31'),
      members: [] // Alice is NOT explicitly here!
    });

    const logRes = await request(app)
      .post('/api/v1/timesheets')
      .set('Authorization', `Bearer ${emp1Token}`)
      .send({
        projectId: project3._id,
        date: '2026-11-13',
        hours: 5.5,
        taskDescription: 'Logged time as squad member'
      });

    expect(logRes.status).toBe(201);
    expect(logRes.body.success).toBe(true);
    expect(logRes.body.data.hours).toBe(5.5);
  });

  // =========================================================================
  // TEST 7: POPULATED PROJECT OBJECT SAFETY IN PROGRESS RECALCULATION
  // =========================================================================
  it('7. Recalculate Project Progress gracefully handles populated project document without CastError', async () => {
    const populatedTask = await Task.findOne({ _id: task1._id }).populate('projectId');
    expect(populatedTask.projectId).toBeDefined();
    expect(typeof populatedTask.projectId).toBe('object');

    // Passing populated object directly to recalculateProjectProgress
    const progressResult = await recalculateProjectProgress(populatedTask.projectId);
    expect(progressResult).toBeDefined();
    expect(typeof progressResult.progress).toBe('number');
  });
});
