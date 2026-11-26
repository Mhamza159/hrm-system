/**
 * @file projects.multi-role.e2e.test.js
 * @description Comprehensive Multi-Role E2E Verification Suite for Phase 42 (Module M22: Projects & Teams).
 * 
 * SPECIFICATION:
 * - Plan 42-14: Multi-Role Persona Matrix & Cross-Feature Integration Workflows
 * - Personas:
 *   1. Super Admin (manage all)
 *   2. HR Manager (all-scope project/team/task oversight)
 *   3. Department Manager (department-scoped isolation)
 *   4. Team Leader (team-scoped task & approval management)
 *   5. Employee (own-scoped contributor, 403 on management mutations)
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
  Milestone,
  Template,
  Comment,
  AuditLog,
  Notification
} from '../src/models/index.js';

describe('Phase 42 Plan 42-14: Multi-Role E2E & Cross-Feature Integration Suite', { timeout: 60000 }, () => {
  let adminUser, hrUser, deptMgrUser, teamLeadUser, empUser;
  let adminEmp, hrEmp, deptMgrEmp, teamLeadEmp, empEmp;
  let adminToken, hrToken, deptMgrToken, teamLeadToken, empToken;
  let deptEng, deptMkt, testDesig, testClient;
  let engTeam, mktProject;
  let createdTemplateId, instantiatedProjectId, task1Id, task2Id, reviewTaskId;

  const testPassword = 'SecurePassword123!';

  const signToken = (user, roles) =>
    jwt.sign(
      {
        userId: user._id,
        _id: user._id,
        id: user._id,
        email: user.email,
        roles
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_multirole');
    await mongoose.connect(testDbUri);

    await Promise.all([
      Notification.deleteMany({}),
      AuditLog.deleteMany({}),
      Comment.deleteMany({}),
      Template.deleteMany({}),
      Milestone.deleteMany({}),
      Task.deleteMany({}),
      Project.deleteMany({}),
      Team.deleteMany({}),
      Employee.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      Department.deleteMany({}),
      Designation.deleteMany({}),
      Client.deleteMany({})
    ]);

    // 1. 5-Persona Roles
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'Full system administrator',
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }]
    });

    const hrManagerRole = await Role.create({
      name: 'HR Manager',
      description: 'Company-wide project & team oversight',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'all' },
        { action: 'project.manage', subject: 'all', scope: 'all' },
        { action: 'team.view', subject: 'all', scope: 'all' },
        { action: 'team.manage', subject: 'all', scope: 'all' },
        { action: 'task.view', subject: 'all', scope: 'all' },
        { action: 'task.manage', subject: 'all', scope: 'all' },
        { action: 'comment.create', subject: 'all', scope: 'all' }
      ]
    });

    const deptManagerRole = await Role.create({
      name: 'Department Manager',
      description: 'Restricted to own department',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'department' },
        { action: 'team.view', subject: 'all', scope: 'department' },
        { action: 'task.view', subject: 'all', scope: 'department' },
        { action: 'task.manage', subject: 'all', scope: 'department' },
        { action: 'comment.create', subject: 'all', scope: 'department' }
      ]
    });

    const teamLeaderRole = await Role.create({
      name: 'Team Leader',
      description: 'Scoped to assigned teams & tasks with approval rights',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'team' },
        { action: 'team.view', subject: 'all', scope: 'team' },
        { action: 'task.view', subject: 'all', scope: 'team' },
        { action: 'task.manage', subject: 'all', scope: 'team' },
        { action: 'comment.create', subject: 'all', scope: 'team' }
      ]
    });

    const employeeRole = await Role.create({
      name: 'Employee',
      description: 'Assigned contributor only',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'own' },
        { action: 'team.view', subject: 'all', scope: 'own' },
        { action: 'task.view', subject: 'all', scope: 'own' },
        { action: 'comment.create', subject: 'all', scope: 'all' }
      ]
    });

    // 2. Departments & Designation & Client
    deptEng = await Department.create({ name: 'Engineering', code: 'DEP-ENG', isActive: true });
    deptMkt = await Department.create({ name: 'Marketing', code: 'DEP-MKT', isActive: true });

    testDesig = await Designation.create({
      title: 'Staff Engineer',
      code: 'DES-ENG',
      departmentId: deptEng._id,
      grade: 'Senior',
      isActive: true
    });

    testClient = await Client.create({
      name: 'Multi-Role Client',
      companyName: 'Elvara Global Ltd',
      email: 'client@elvara.io',
      phone: '+923001112233'
    });

    const passwordHash = await bcrypt.hash(testPassword, 10);

    const createActor = async (name, email, code, roleDoc, deptDoc) => {
      const user = await User.create({
        name,
        email,
        passwordHash,
        roles: [roleDoc._id],
        isActive: true
      });
      const emp = await Employee.create({
        userId: user._id,
        name,
        email,
        employeeCode: code,
        departmentId: deptDoc._id,
        designationId: testDesig._id,
        status: 'Active'
      });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp };
    };

    ({ user: adminUser, emp: adminEmp } = await createActor('Super Admin', 'sa.mr@test.com', 'EMP-MR-SA', superAdminRole, deptEng));
    ({ user: hrUser, emp: hrEmp } = await createActor('HR Manager', 'hr.mr@test.com', 'EMP-MR-HR', hrManagerRole, deptEng));
    ({ user: deptMgrUser, emp: deptMgrEmp } = await createActor('Eng Dept Manager', 'dm.mr@test.com', 'EMP-MR-DM', deptManagerRole, deptEng));
    ({ user: teamLeadUser, emp: teamLeadEmp } = await createActor('Squad Leader', 'tl.mr@test.com', 'EMP-MR-TL', teamLeaderRole, deptEng));
    ({ user: empUser, emp: empEmp } = await createActor('Assigned Dev', 'emp.mr@test.com', 'EMP-MR-EMP', employeeRole, deptEng));

    adminToken = signToken(adminUser, ['Super Admin']);
    hrToken = signToken(hrUser, [hrManagerRole._id]);
    deptMgrToken = signToken(deptMgrUser, [deptManagerRole._id]);
    teamLeadToken = signToken(teamLeadUser, [teamLeaderRole._id]);
    empToken = signToken(empUser, [employeeRole._id]);

    // 3. Seed Engineering Squad & Isolated Marketing Project
    engTeam = await Team.create({
      name: 'Elvara Core Squad',
      code: 'TEAM-MR-ENG',
      departmentId: deptEng._id,
      leaderId: teamLeadEmp._id,
      members: [
        { employeeId: teamLeadEmp._id, role: 'Lead', status: 'active' },
        { employeeId: empEmp._id, role: 'Member', status: 'active' }
      ],
      status: 'active'
    });

    mktProject = await Project.create({
      name: 'Marketing Isolation Project',
      code: 'PRJ-MR-MKT',
      clientId: testClient._id,
      departmentId: deptMkt._id,
      managerId: adminUser._id,
      startDate: new Date('2026-04-01'),
      endDate: new Date('2026-06-30'),
      status: 'active'
    });
  });

  afterAll(async () => {
    await Promise.all([
      Notification.deleteMany({}),
      AuditLog.deleteMany({}),
      Comment.deleteMany({}),
      Template.deleteMany({}),
      Milestone.deleteMany({}),
      Task.deleteMany({}),
      Project.deleteMany({}),
      Team.deleteMany({}),
      Employee.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      Department.deleteMany({}),
      Designation.deleteMany({}),
      Client.deleteMany({})
    ]);
    await mongoose.disconnect();
  });

  // =========================================================================
  // 1. RBAC / PBAC 403 BOUNDARY MATRIX
  // =========================================================================
  describe('Role Boundary Enforcement (403 Forbidden Checks)', () => {
    it('should forbid Employee from creating projects, teams, templates, or bulk importing', async () => {
      const resProj = await request(app)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ name: 'Unauthorized Project' });
      expect(resProj.status).toBe(403);

      const resTeam = await request(app)
        .post('/api/v1/teams')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ name: 'Unauthorized Team' });
      expect(resTeam.status).toBe(403);

      const resTpl = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ name: 'Unauthorized Template', type: 'project' });
      expect(resTpl.status).toBe(403);

      const resImp = await request(app)
        .post('/api/v1/projects/import')
        .set('Authorization', `Bearer ${empToken}`)
        .attach('file', Buffer.from('a,b\n1,2'), 'unauth.csv');
      expect(resImp.status).toBe(403);
    });

    it('should isolate Department Manager to Engineering and exclude Marketing project', async () => {
      const res = await request(app)
        .get('/api/v1/projects/analytics/dashboard')
        .set('Authorization', `Bearer ${deptMgrToken}`);

      expect(res.status).toBe(200);
      const projectCodes = res.body.data.projects.map((p) => p.code);
      expect(projectCodes).not.toContain('PRJ-MR-MKT');
    });

    it('should allow HR Manager to create a Project Template', async () => {
      const res = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${hrToken}`)
        .send({
          name: 'Multi-Role Delivery Blueprint',
          type: 'project',
          category: 'Software Development',
          projectData: {
            defaultDurationDays: 21,
            milestones: [
              { name: 'Architecture Signoff', dayOffset: 7 }
            ],
            tasks: [
              {
                title: 'Foundation Setup',
                priority: 'high',
                dayOffset: 0,
                durationDays: 5,
                estimatedHours: 8,
                subtasks: [{ title: 'Create repo' }]
              },
              {
                title: 'Integration Rollout',
                priority: 'urgent',
                dayOffset: 5,
                durationDays: 9,
                estimatedHours: 16
              }
            ]
          }
        });

      expect(res.status).toBe(201);
      createdTemplateId = res.body.data._id;
      expect(createdTemplateId).toBeDefined();
    });
  });

  // =========================================================================
  // 2. END-TO-END CROSS-FEATURE WORKFLOW
  // =========================================================================
  describe('Cross-Feature Integration Lifecycle', () => {
    it('should instantiate Project from Template with Milestones & Tasks (HR Manager)', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/templates/${createdTemplateId}/instantiate-project`)
        .set('Authorization', `Bearer ${hrToken}`)
        .send({
          name: 'Elvara Multi-Role Project',
          clientId: testClient._id.toString(),
          departmentId: deptEng._id.toString(),
          teamId: engTeam._id.toString(),
          managerId: teamLeadUser._id.toString(),
          startDate: '2026-05-01'
        });

      expect(res.status).toBe(201);
      instantiatedProjectId = res.body.data.project._id;
      expect(res.body.data.milestones.length).toBe(1);
      expect(res.body.data.tasks.length).toBe(2);

      const t1 = res.body.data.tasks.find((t) => t.title === 'Foundation Setup');
      const t2 = res.body.data.tasks.find((t) => t.title === 'Integration Rollout');
      task1Id = t1._id;
      task2Id = t2._id;
    });

    it('should assign Employee, add Finish-to-Start dependency, and enforce completion gate (Team Leader)', async () => {
      // Assign empEmp to both tasks and make task2 depend on task1
      const assign1 = await request(app)
        .put(`/api/v1/tasks/${task1Id}`)
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({ assigneeIds: [empEmp._id.toString()] });
      expect(assign1.status).toBe(200);

      const dep2 = await request(app)
        .put(`/api/v1/tasks/${task2Id}`)
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({
          assigneeIds: [empEmp._id.toString()],
          dependencies: [{ taskId: task1Id, type: 'FS' }]
        });
      expect(dep2.status).toBe(200);

      // Attempt to complete task2 before task1 -> must be blocked (400/409)
      const blockedRes = await request(app)
        .put(`/api/v1/tasks/${task2Id}`)
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({ status: 'completed' });
      expect(blockedRes.status).toBeGreaterThanOrEqual(400);

      // Complete task1 -> succeeds, unblocking task2
      const complete1 = await request(app)
        .put(`/api/v1/tasks/${task1Id}`)
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({ status: 'completed' });
      expect(complete1.status).toBe(200);

      // Now complete task2 -> succeeds and rolls up project auto-progress to 100%
      const complete2 = await request(app)
        .put(`/api/v1/tasks/${task2Id}`)
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({ status: 'completed' });
      expect(complete2.status).toBe(200);

      const projRes = await request(app)
        .get(`/api/v1/projects/${instantiatedProjectId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(projRes.status).toBe(200);
      expect(projRes.body.data.progress).toBe(100);
    });

    it('should support requiresApproval -> submit-review (Employee) -> approve (Team Leader)', async () => {
      const createRes = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({
          title: 'Security Signoff Deliverable',
          projectId: instantiatedProjectId,
          assigneeIds: [empEmp._id.toString()],
          requiresApproval: true,
          priority: 'high'
        });

      expect(createRes.status).toBe(201);
      reviewTaskId = createRes.body.data._id;

      // Employee submits for review
      const submitRes = await request(app)
        .put(`/api/v1/tasks/${reviewTaskId}/submit-review`)
        .set('Authorization', `Bearer ${empToken}`)
        .send({ notes: 'Ready for review' });

      expect(submitRes.status).toBe(200);
      expect(submitRes.body.data.status).toBe('in_review');

      // Employee cannot approve own task
      const empApprove = await request(app)
        .put(`/api/v1/tasks/${reviewTaskId}/approve`)
        .set('Authorization', `Bearer ${empToken}`)
        .send({ approved: true });
      expect(empApprove.status).toBe(403);

      // Team Leader approves -> completed
      const tlApprove = await request(app)
        .put(`/api/v1/tasks/${reviewTaskId}/approve`)
        .set('Authorization', `Bearer ${teamLeadToken}`)
        .send({ approved: true, notes: 'Verified clean' });

      expect(tlApprove.status).toBe(200);
      expect(tlApprove.body.data.status).toBe('completed');
    });

    it('should post threaded comment with @mention and record project activity trail', async () => {
      const commentRes = await request(app)
        .post('/api/v1/comments')
        .set('Authorization', `Bearer ${empToken}`)
        .send({
          entityType: 'Task',
          entityId: reviewTaskId,
          content: 'Completed deliverable @[Squad Leader], please review.',
          mentions: [teamLeadUser._id.toString()]
        });

      expect(commentRes.status).toBe(201);

      const actRes = await request(app)
        .get(`/api/v1/projects/${instantiatedProjectId}/activities`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(actRes.status).toBe(200);
      expect(Array.isArray(actRes.body.data.data || actRes.body.data)).toBe(true);
    });

    it('should allow Super Admin to archive & restore the project and export scoped CSV', async () => {
      const archRes = await request(app)
        .put(`/api/v1/projects/${instantiatedProjectId}/archive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'E2E lifecycle verified' });
      expect(archRes.status).toBe(200);

      const restRes = await request(app)
        .put(`/api/v1/projects/${instantiatedProjectId}/restore`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'completed' });
      expect(restRes.status).toBe(200);

      const csvRes = await request(app)
        .get('/api/v1/projects/export?format=csv')
        .set('Authorization', `Bearer ${deptMgrToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.text).toContain('Elvara Multi-Role Project');
      expect(csvRes.text).not.toContain('PRJ-MR-MKT');
    });
  });
});
