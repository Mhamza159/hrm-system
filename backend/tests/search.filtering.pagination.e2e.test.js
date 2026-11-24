/**
 * @file search.filtering.pagination.e2e.test.js
 * @description Vitest E2E Test Suite for Global Omnisearch, Advanced Multi-Criteria Filtering & Server-Side Pagination.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 * - Omnisearch: GET /api/v1/projects/search/global across Projects, Tasks, Teams, and Members
 * - RBAC Boundary: Strict permission scoping and zero unauthorized entity leakage
 * - Filtering: Overdue calculation, date bounds, priority, status
 * - Pagination: Page size clamping and pagination metadata accuracy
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

describe('Phase 42 Plan 42-08: Global Search, Filtering & Pagination E2E Suite', () => {
  let adminUser, adminToken;
  let staffUser, staffToken;
  let restrictedUser, restrictedToken;
  let testDepartment, testDesignation;
  let testClient, testTeam, testProject, overdueProject;
  let normalTask, overdueTask, completedTask;

  const testPassword = 'TestPassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_search');
    await mongoose.connect(testDbUri);

    // Clean collections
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

    const projectStaffRole = await Role.create({
      name: 'Project Staff',
      description: 'Can view projects and tasks, but not teams',
      permissions: [
        { action: 'project.view', subject: 'all' },
        { action: 'task.view', subject: 'all' }
        // Note: team.view is deliberately omitted to test RBAC isolation in search
      ]
    });

    const guestRole = await Role.create({
      name: 'Restricted Guest',
      description: 'Zero privileges',
      permissions: []
    });

    // 2. Department & Designation
    testDepartment = await Department.create({
      name: 'Cyber Quantum Systems',
      code: 'CQS',
      isActive: true
    });

    testDesignation = await Designation.create({
      title: 'Principal Cryptographer',
      code: 'PC',
      departmentId: testDepartment._id,
      grade: 'Lead',
      isActive: true
    });

    // 3. Client
    testClient = await Client.create({
      name: 'Director Thorne',
      companyName: 'Quantum Lattice Dynamics',
      email: 'thorne@quantum.test',
      phone: '+923001234567',
      industry: 'Quantum Computing'
    });

    // 4. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Dr. Evelyn Quantum',
      email: 'evelyn@quantum.test',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    staffUser = await User.create({
      name: 'Alex Crypton',
      email: 'alex@quantum.test',
      passwordHash,
      roles: [projectStaffRole._id],
      isActive: true
    });

    restrictedUser = await User.create({
      name: 'External Auditor',
      email: 'auditor@guest.test',
      passwordHash,
      roles: [guestRole._id],
      isActive: true
    });

    // 5. Employees
    const empAdmin = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-QTM-01',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    adminUser.employeeId = empAdmin._id;
    await adminUser.save();

    const empStaff = await Employee.create({
      userId: staffUser._id,
      name: staffUser.name,
      email: staffUser.email,
      employeeCode: 'EMP-QTM-02',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    staffUser.employeeId = empStaff._id;
    await staffUser.save();

    // 6. Team, Projects & Tasks
    testTeam = await Team.create({
      name: 'Quantum Vanguard Squad',
      code: 'SQUAD-QTM',
      departmentId: testDepartment._id,
      leaderId: empAdmin._id,
      members: [{ employeeId: empStaff._id, role: 'Member' }]
    });

    testProject = await Project.create({
      name: 'Quantum Key Distribution System',
      code: 'PRJ-2026-QKD',
      description: 'Next generation photonic encryption infrastructure',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      teamId: testTeam._id,
      managerId: adminUser._id,
      priority: 'high',
      status: 'active',
      progress: 65,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31')
    });

    overdueProject = await Project.create({
      name: 'Legacy Quantum Repeater',
      code: 'PRJ-2025-REP',
      description: 'Historical entanglement relay prototype',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      managerId: adminUser._id,
      priority: 'medium',
      status: 'in_progress',
      progress: 40,
      startDate: new Date('2025-01-01'),
      endDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 days in the past
    });

    normalTask = await Task.create({
      title: 'Fabricate Photonic Transceiver',
      taskCode: 'PRJ-2026-QKD-T01',
      description: 'Calibrate laser pulse polarization angle',
      projectId: testProject._id,
      assigneeIds: [empStaff._id],
      reporterId: adminUser._id,
      priority: 'urgent',
      status: 'in_progress',
      progress: 50,
      dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      subtasks: [{ title: 'Verify diode current', isCompleted: true }]
    });

    overdueTask = await Task.create({
      title: 'Quantum Vacuum Chamber Seal Test',
      taskCode: 'PRJ-2026-QKD-T02',
      description: 'Measure pressure drop in Cryo Chamber A',
      projectId: testProject._id,
      assigneeIds: [empStaff._id],
      reporterId: adminUser._id,
      priority: 'high',
      status: 'todo',
      progress: 0,
      dueDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) // 3 days ago
    });

    completedTask = await Task.create({
      title: 'Initial Quantum Architecture Spec',
      taskCode: 'PRJ-2026-QKD-T03',
      description: 'System requirement sign-off',
      projectId: testProject._id,
      assigneeIds: [empStaff._id],
      reporterId: adminUser._id,
      priority: 'low',
      status: 'completed',
      progress: 100,
      dueDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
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

    restrictedToken = jwt.sign(
      {
        userId: restrictedUser._id,
        _id: restrictedUser._id,
        id: restrictedUser._id,
        email: restrictedUser.email,
        roles: ['Restricted Guest']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );
  }, 60000);

  afterAll(async () => {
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

  describe('1. Global Omnisearch Subsystem (GET /api/v1/projects/search/global)', () => {
    it('searches simultaneously across projects, tasks, teams, and members for common keyword', async () => {
      const res = await request(app)
        .get('/api/v1/projects/search/global?q=Quantum')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.query).toBe('Quantum');
      expect(res.body.data.totalMatches).toBeGreaterThan(0);

      const results = res.body.data.results;
      expect(Array.isArray(results.projects)).toBe(true);
      expect(Array.isArray(results.tasks)).toBe(true);
      expect(Array.isArray(results.teams)).toBe(true);
      expect(Array.isArray(results.members)).toBe(true);

      // Verify matching items returned
      expect(results.projects.some((p) => p.name.includes('Quantum'))).toBe(true);
      expect(results.tasks.some((t) => t.title.includes('Quantum'))).toBe(true);
      expect(results.teams.some((tm) => tm.name.includes('Quantum'))).toBe(true);
      expect(results.members.some((m) => m.name.includes('Quantum'))).toBe(true);
    });

    it('filters results by specific domain type (e.g. type=tasks)', async () => {
      const res = await request(app)
        .get('/api/v1/projects/search/global?q=Quantum&type=tasks')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.results.tasks.length).toBeGreaterThan(0);
      expect(res.body.data.results.projects.length).toBe(0);
      expect(res.body.data.results.teams.length).toBe(0);
      expect(res.body.data.results.members.length).toBe(0);
    });

    it('rejects query shorter than 2 characters with 400 Bad Request', async () => {
      const res = await request(app)
        .get('/api/v1/projects/search/global?q=Q')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
    });

    it('blocks unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/projects/search/global?q=Quantum');
      expect(res.status).toBe(401);
    });
  });

  describe('2. Strict RBAC Boundary Isolation in Omnisearch', () => {
    it('omits teams from search results when user does not have team.view permission', async () => {
      // staffUser has project.view and task.view, but NOT team.view
      const res = await request(app)
        .get('/api/v1/projects/search/global?q=Quantum')
        .set('Authorization', `Bearer ${staffToken}`);

      expect(res.status).toBe(200);
      const results = res.body.data.results;

      // Projects and tasks should be visible
      expect(results.projects.length).toBeGreaterThan(0);
      expect(results.tasks.length).toBeGreaterThan(0);

      // Teams MUST NOT leak to unauthorized user
      expect(results.teams.length).toBe(0);
    });

    it('returns zero protected records for restricted user with no permissions', async () => {
      const res = await request(app)
        .get('/api/v1/projects/search/global?q=Quantum')
        .set('Authorization', `Bearer ${restrictedToken}`);

      expect(res.status).toBe(200);
      const results = res.body.data.results;
      expect(results.projects.length).toBe(0);
      expect(results.tasks.length).toBe(0);
      expect(results.teams.length).toBe(0);
    });
  });

  describe('3. Advanced Task Multi-Criteria Filtering', () => {
    it('filters tasks by overdue=true (isolates past-due, uncompleted items)', async () => {
      const res = await request(app)
        .get('/api/v1/tasks?overdue=true')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const tasks = res.body.data;
      expect(Array.isArray(tasks)).toBe(true);

      // Overdue task must be in the list
      const hasOverdueTask = tasks.some((t) => t.taskCode === 'PRJ-2026-QKD-T02');
      expect(hasOverdueTask).toBe(true);

      // Completed task (even if past due) MUST NOT be in overdue list
      const hasCompletedTask = tasks.some((t) => t.taskCode === 'PRJ-2026-QKD-T03');
      expect(hasCompletedTask).toBe(false);

      // Future task MUST NOT be in overdue list
      const hasFutureTask = tasks.some((t) => t.taskCode === 'PRJ-2026-QKD-T01');
      expect(hasFutureTask).toBe(false);
    });

    it('filters tasks by priority and status simultaneously', async () => {
      const res = await request(app)
        .get('/api/v1/tasks?priority=urgent&status=in_progress')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const tasks = res.body.data;
      expect(tasks.length).toBe(1);
      expect(tasks[0].taskCode).toBe('PRJ-2026-QKD-T01');
    });

    it('filters tasks by date range bounds', async () => {
      const nowIso = new Date().toISOString();
      const futureIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      const res = await request(app)
        .get(`/api/v1/tasks?dueDateFrom=${nowIso}&dueDateTo=${futureIso}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const tasks = res.body.data;
      expect(tasks.some((t) => t.taskCode === 'PRJ-2026-QKD-T01')).toBe(true);
      expect(tasks.some((t) => t.taskCode === 'PRJ-2026-QKD-T02')).toBe(false);
    });
  });

  describe('4. Advanced Project Filtering & Pagination Clamping', () => {
    it('filters projects by overdue=true', async () => {
      const res = await request(app)
        .get('/api/v1/projects?overdue=true')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const projects = res.body.data;
      expect(Array.isArray(projects)).toBe(true);
      expect(projects.some((p) => p.code === 'PRJ-2025-REP')).toBe(true);
      expect(projects.some((p) => p.code === 'PRJ-2026-QKD')).toBe(false);
    });

    it('filters projects by progress range (progressMin=50)', async () => {
      const res = await request(app)
        .get('/api/v1/projects?progressMin=50')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const projects = res.body.data;
      expect(projects.every((p) => p.progress >= 50)).toBe(true);
      expect(projects.some((p) => p.code === 'PRJ-2026-QKD')).toBe(true);
    });

    it('clamps limit to maximum 100 and returns standard pagination metadata', async () => {
      const res = await request(app)
        .get('/api/v1/projects?limit=999&page=1')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.meta).toBeDefined();
      expect(res.body.meta.limit).toBeLessThanOrEqual(100);
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta).toHaveProperty('total');
      expect(res.body.meta).toHaveProperty('pages');
    });

    it('handles out-of-bounds page smoothly with empty data array', async () => {
      const res = await request(app)
        .get('/api/v1/tasks?page=999')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.page).toBe(999);
    });
  });
});
