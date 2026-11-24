/**
 * @file templates.e2e.test.js
 * @description Vitest E2E Test Suite for Reusable Project Charters and Task Checklists Infrastructure.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-11)
 * - Template Models: Project Charters (milestones, tasks, day offsets) & Task Checklists
 * - Instantiation Engines: Automated Project & Task creation with date shifting & subtask generation
 * - "Save as Template" shortcuts: Reverse-extraction from live projects and tasks
 * - RBAC Enforcement: 403 Forbidden for unauthorized roles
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
  Template
} from '../src/models/index.js';

describe('Phase 42 Plan 42-11: Project & Task Templates Infrastructure E2E Suite', { timeout: 30000 }, () => {
  let adminUser, adminToken, adminEmp;
  let staffUser, staffToken, staffEmp;
  let guestUser, guestToken;
  let testDept, testDesig, testClient, testTeam, testProject;
  let createdProjectTemplate, createdTaskTemplate;

  const testPassword = 'SecurePassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_templates');
    await mongoose.connect(testDbUri);

    // Clean test collections in parallel
    await Promise.all([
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

    // 1. Roles
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'System-wide administrator',
      permissions: [{ action: 'manage', subject: 'all' }]
    });

    const employeeRole = await Role.create({
      name: 'Employee',
      description: 'Can view projects and tasks, but cannot manage',
      permissions: [
        { action: 'project.view', subject: 'all' },
        { action: 'task.view', subject: 'all' }
      ]
    });

    const guestRole = await Role.create({
      name: 'Guest',
      description: 'Restricted Guest',
      permissions: []
    });

    // 2. Department & Designation
    testDept = await Department.create({
      name: 'Engineering - Templates',
      code: 'ENG-TPL',
      isActive: true
    });

    testDesig = await Designation.create({
      title: 'Full Stack Engineer',
      departmentId: testDept._id,
      code: 'FSE-TPL',
      grade: 'Lead',
      isActive: true
    });

    testClient = await Client.create({
      name: 'Acme Templates Client',
      companyName: 'Acme Global Templates Corp',
      email: 'alice@acmetpl.com',
      phone: '+1-555-0811',
      status: 'active'
    });

    // 3. Users & Employees
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Admin Leader',
      email: 'admin.tpl@test.com',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    staffUser = await User.create({
      name: 'Staff Member',
      email: 'staff.tpl@test.com',
      passwordHash,
      roles: [employeeRole._id],
      isActive: true
    });

    guestUser = await User.create({
      name: 'Guest User',
      email: 'guest.tpl@test.com',
      passwordHash,
      roles: [guestRole._id],
      isActive: true
    });

    adminEmp = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-ADM-TPL',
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
      employeeCode: 'EMP-STF-TPL',
      departmentId: testDept._id,
      designationId: testDesig._id,
      status: 'Active'
    });
    staffUser.employeeId = staffEmp._id;
    await staffUser.save();

    // 4. Tokens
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
        roles: ['Employee']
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
        roles: ['Guest']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    testTeam = await Team.create({
      name: 'Sprint Alpha Team',
      code: 'TEAM-TPL-ALPHA',
      departmentId: testDept._id,
      leaderId: adminEmp._id,
      members: [{ employeeId: staffEmp._id, role: 'Member', status: 'active' }],
      status: 'active'
    });

    testProject = await Project.create({
      name: 'Sample Live Project for Template',
      code: 'PRJ-TPL-LIVE',
      clientId: testClient._id,
      departmentId: testDept._id,
      teamId: testTeam._id,
      managerId: adminUser._id,
      startDate: new Date('2026-03-01'),
      endDate: new Date('2026-03-31'),
      status: 'active',
      priority: 'high'
    });
  }, 120000);

  afterAll(async () => {
    await mongoose.connection.close();
  });

  // =========================================================================
  // 1. TEMPLATE CREATION & CODE AUTO-GENERATION
  // =========================================================================

  describe('1. Template Creation & Code Generation', () => {
    it('should create a project charter template with auto-generated code and milestones/tasks', async () => {
      const res = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Standard 4-Week Sprint Charter',
          description: 'Production blueprint for agile development sprints',
          type: 'project',
          category: 'Software Development',
          scope: 'global',
          projectData: {
            defaultDurationDays: 28,
            priority: 'high',
            milestones: [
              { name: 'Sprint Planning & Design Review', dayOffset: 7, description: 'Finalize UX and scope' },
              { name: 'Feature Code Complete', dayOffset: 21, description: 'All PRs merged and unit-tested' },
              { name: 'Sprint Demo & Release', dayOffset: 28, description: 'Shipped to production' }
            ],
            tasks: [
              {
                title: 'Architecture Blueprint & Data Models',
                priority: 'urgent',
                dayOffset: 0,
                durationDays: 5,
                estimatedHours: 24,
                milestoneName: 'Sprint Planning & Design Review',
                subtasks: [
                  { title: 'Define MongoDB collections & indexes' },
                  { title: 'Draft API validation contracts' }
                ]
              },
              {
                title: 'Backend Controller & Route Implementation',
                priority: 'high',
                dayOffset: 6,
                durationDays: 10,
                estimatedHours: 40,
                milestoneName: 'Feature Code Complete',
                subtasks: [{ title: 'Write controller endpoints' }]
              }
            ]
          }
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Standard 4-Week Sprint Charter');
      expect(res.body.data.code).toMatch(/^TPL-PRJ-\d+/);
      expect(res.body.data.type).toBe('project');
      expect(res.body.data.projectData.milestones.length).toBe(3);
      expect(res.body.data.projectData.tasks.length).toBe(2);

      createdProjectTemplate = res.body.data;
    });

    it('should create a task checklist template with auto-generated code', async () => {
      const res = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'PR Quality Assurance Checklist',
          description: 'Mandatory pre-merge checklist for all engineering pull requests',
          type: 'task',
          category: 'Software Development',
          scope: 'global',
          taskData: {
            priority: 'medium',
            estimatedHours: 2,
            checklist: [
              'Zero console warnings or errors',
              'Oxlint passes with 0 errors',
              'Automated integration tests pass 100% green',
              'Security audit verifies no OWASP Top 10 leaks'
            ]
          }
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('PR Quality Assurance Checklist');
      expect(res.body.data.code).toMatch(/^TPL-TSK-\d+/);
      expect(res.body.data.type).toBe('task');
      expect(res.body.data.taskData.checklist.length).toBe(4);

      createdTaskTemplate = res.body.data;
    });

    it('should reject template creation when duplicate code is supplied', async () => {
      const res = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Duplicate Code Template',
          code: createdProjectTemplate.code,
          type: 'project'
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('already exists');
    });
  });

  // =========================================================================
  // 2. TEMPLATE RETRIEVAL, FILTERING & DETAIL
  // =========================================================================

  describe('2. Template Retrieval & Filtering', () => {
    it('should retrieve all non-deleted templates with populated creator details', async () => {
      const res = await request(app)
        .get('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
      expect(res.body.data[0].createdById).toHaveProperty('email');
    });

    it('should filter templates by type=project', async () => {
      const res = await request(app)
        .get('/api/v1/projects/templates?type=project')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.every((t) => t.type === 'project')).toBe(true);
    });

    it('should filter templates by type=task', async () => {
      const res = await request(app)
        .get('/api/v1/projects/templates?type=task')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.every((t) => t.type === 'task')).toBe(true);
    });

    it('should get template details by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/projects/templates/${createdProjectTemplate._id}`)
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data._id).toBe(createdProjectTemplate._id);
      expect(res.body.data.code).toBe(createdProjectTemplate.code);
    });
  });

  // =========================================================================
  // 3. TEMPLATE UPDATE & SOFT DELETE
  // =========================================================================

  describe('3. Template Update & Soft Delete', () => {
    it('should update template properties and retain audit integrity', async () => {
      const res = await request(app)
        .put(`/api/v1/projects/templates/${createdProjectTemplate._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Standard 4-Week Enterprise Sprint Charter',
          description: 'Updated enterprise sprint charter'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Standard 4-Week Enterprise Sprint Charter');
      expect(res.body.data.description).toBe('Updated enterprise sprint charter');
    });

    it('should soft delete template and exclude it from standard listings', async () => {
      // Create a throwaway template
      const createRes = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Throwaway Template for Deletion',
          type: 'task'
        });

      const tplId = createRes.body.data._id;

      const deleteRes = await request(app)
        .delete(`/api/v1/projects/templates/${tplId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(deleteRes.status).toBe(200);

      const fetchRes = await request(app)
        .get(`/api/v1/projects/templates/${tplId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(fetchRes.status).toBe(404);
    });
  });

  // =========================================================================
  // 4. PROJECT INSTANTIATION FROM TEMPLATE
  // =========================================================================

  describe('4. Project Instantiation Engine', () => {
    it('should instantiate a complete Project charter with computed milestone dates and task subtasks', async () => {
      const startDate = '2026-06-01';

      const res = await request(app)
        .post(`/api/v1/projects/templates/${createdProjectTemplate._id}/instantiate-project`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Q3 Payment Gateway Integration',
          clientId: testClient._id,
          departmentId: testDept._id,
          teamId: testTeam._id,
          managerId: adminUser._id,
          startDate,
          priority: 'urgent'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      const { project, milestones, tasks } = res.body.data;

      // Verify Project
      expect(project.name).toBe('Q3 Payment Gateway Integration');
      expect(project.priority).toBe('urgent');
      expect(project.code).toMatch(/^PRJ-\d{4}-\d+/);
      expect(new Date(project.startDate).toISOString().slice(0, 10)).toBe(startDate);

      // Verify Milestones: 3 created with correct target due dates
      expect(milestones.length).toBe(3);
      // Milestone 1: offset 7d -> 2026-06-08
      expect(milestones[0].name).toBe('Sprint Planning & Design Review');
      expect(new Date(milestones[0].dueDate).toISOString().slice(0, 10)).toBe('2026-06-08');

      // Verify Tasks: 2 created
      expect(tasks.length).toBe(2);
      expect(tasks[0].title).toBe('Architecture Blueprint & Data Models');
      expect(tasks[0].priority).toBe('urgent');
      expect(tasks[0].milestoneId).toBe(milestones[0]._id);
      expect(tasks[0].subtasks.length).toBe(2);
      expect(tasks[0].subtasks[0].title).toBe('Define MongoDB collections & indexes');

      // Verify Template usageCount incremented
      const updatedTpl = await Template.findById(createdProjectTemplate._id);
      expect(updatedTpl.usageCount).toBe(1);
    });

    it('should reject project instantiation when template type is task', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/templates/${createdTaskTemplate._id}/instantiate-project`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Invalid Instantiation Attempt',
          clientId: testClient._id,
          departmentId: testDept._id,
          managerId: adminUser._id,
          startDate: '2026-06-01'
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('is a task template, not a project template');
    });
  });

  // =========================================================================
  // 5. TASK INSTANTIATION FROM TEMPLATE
  // =========================================================================

  describe('5. Task Instantiation Engine', () => {
    it('should instantiate an actionable task from a task checklist template', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/templates/${createdTaskTemplate._id}/instantiate-task`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          projectId: testProject._id,
          title: 'Code Review - PR #142 Stripe Webhook',
          assignees: [staffEmp._id],
          startDate: '2026-03-10',
          dueDate: '2026-03-12',
          priority: 'high'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);

      const task = res.body.data;
      expect(task.title).toBe('Code Review - PR #142 Stripe Webhook');
      expect(task.priority).toBe('high');
      expect(task.subtasks.length).toBe(4);
      expect(task.subtasks[0].title).toBe('Zero console warnings or errors');
      expect(task.subtasks[1].title).toBe('Oxlint passes with 0 errors');

      // Verify Template usageCount incremented
      const updatedTpl = await Template.findById(createdTaskTemplate._id);
      expect(updatedTpl.usageCount).toBe(1);
    });
  });

  // =========================================================================
  // 6. SAVE AS TEMPLATE SHORTCUTS
  // =========================================================================

  describe('6. Save As Template Shortcuts', () => {
    it('should save a live project and its milestones/tasks as a new project template', async () => {
      // Add a milestone and task to testProject
      const ms = await Milestone.create({
        name: 'Alpha Launch Gate',
        code: `MLS-${testProject.code}-01`,
        projectId: testProject._id,
        dueDate: new Date('2026-03-15')
      });

      await Task.create({
        title: 'Deploy to Staging Environment',
        taskCode: 'TSK-LIVE-001',
        projectId: testProject._id,
        reporterId: adminUser._id,
        milestoneId: ms._id,
        startDate: new Date('2026-03-05'),
        dueDate: new Date('2026-03-10'),
        priority: 'high',
        subtasks: [{ title: 'Configure ENV variables' }]
      });

      const res = await request(app)
        .post(`/api/v1/projects/templates/from-project/${testProject._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Live Project Captured Template',
          category: 'Software Development',
          scope: 'global',
          description: 'Generated from successful live project'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Live Project Captured Template');
      expect(res.body.data.code).toMatch(/^TPL-PRJ-\d+/);
      expect(res.body.data.projectData.milestones.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.projectData.tasks.length).toBeGreaterThanOrEqual(1);
    }, 20000);

    it('should save an existing task and its checklist as a new task template', async () => {
      const task = await Task.create({
        title: 'Release Deployment Task',
        taskCode: 'TSK-LIVE-REL-01',
        projectId: testProject._id,
        reporterId: adminUser._id,
        priority: 'urgent',
        estimatedHours: 6,
        subtasks: [
          { title: 'Run database migration dry-run' },
          { title: 'Switch CDN traffic to new cluster' },
          { title: 'Monitor Datadog error rates for 30 minutes' }
        ]
      });

      const res = await request(app)
        .post(`/api/v1/projects/templates/from-task/${task._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Zero-Downtime Deployment Checklist',
          category: 'Infrastructure',
          scope: 'global',
          description: 'Checklist for deploying production services'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Zero-Downtime Deployment Checklist');
      expect(res.body.data.code).toMatch(/^TPL-TSK-\d+/);
      expect(res.body.data.taskData.checklist.length).toBe(3);
    });
  });

  // =========================================================================
  // 7. RBAC & PERMISSION BOUNDARIES
  // =========================================================================

  describe('7. RBAC & Permission Boundaries', () => {
    it('should reject template creation from employee lacking project.manage with 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/v1/projects/templates')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          name: 'Unauthorized Template Attempt',
          type: 'project'
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should reject project instantiation from employee lacking project.manage with 403 Forbidden', async () => {
      const res = await request(app)
        .post(`/api/v1/projects/templates/${createdProjectTemplate._id}/instantiate-project`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({
          name: 'Unauthorized Project Instantiation',
          clientId: testClient._id,
          departmentId: testDept._id,
          managerId: staffUser._id,
          startDate: '2026-06-01'
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should reject unauthenticated template requests with 401 Unauthorized', async () => {
      const res = await request(app).get('/api/v1/projects/templates');
      expect(res.status).toBe(401);
    });
  });
});
