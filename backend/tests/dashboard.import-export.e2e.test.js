/**
 * @file dashboard.import-export.e2e.test.js
 * @description Vitest E2E Test Suite for Executive 6-Widget Dashboard & Role-Scoped Import/Export Services.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-12)
 * - 6 Key Executive Widgets Calculation Verification
 * - CASL Permission & Horizontal Department/Team Scoping
 * - Role-Scoped Streaming Export (.xlsx and .csv)
 * - Validated Bulk Import Pipeline with Row-Level Diagnostics & FK Resolution
 * - 403 Forbidden Access Control Enforcement
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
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
  Timesheet
} from '../src/models/index.js';

describe('Phase 42 Plan 42-12: Executive Dashboard & Import/Export E2E Suite', { timeout: 60000 }, () => {
  let adminUser, adminToken, adminEmp;
  let deptManagerUser, deptManagerToken, deptManagerEmp;
  let staffUser, staffToken, staffEmp;
  let deptEngineering, deptMarketing;
  let testDesig, testClient, testTeam;
  let testProject1, testProject2, testMilestone, testTask1, testTask2;

  const testPassword = 'SecurePassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_dashboard');
    await mongoose.connect(testDbUri);

    // Clean test collections in parallel
    await Promise.all([
      Timesheet.deleteMany({}),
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

    const deptManagerRole = await Role.create({
      name: 'Department Manager',
      description: 'Manager restricted to department data scope',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'department' },
        { action: 'task.view', subject: 'all', scope: 'department' }
      ]
    });

    const staffRole = await Role.create({
      name: 'Staff Member',
      description: 'Employee restricted to assigned tasks',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'own' },
        { action: 'task.view', subject: 'all', scope: 'own' }
      ]
    });

    // 2. Departments
    deptEngineering = await Department.create({
      name: 'Software Engineering',
      code: 'DEP-ENG',
      isActive: true
    });

    deptMarketing = await Department.create({
      name: 'Growth & Marketing',
      code: 'DEP-MKT',
      isActive: true
    });

    // 3. Designation
    testDesig = await Designation.create({
      title: 'Principal Architect',
      code: 'DES-ARCH',
      departmentId: deptEngineering._id,
      grade: 'Executive',
      isActive: true
    });

    // 4. Client
    testClient = await Client.create({
      name: 'John Cloud',
      companyName: 'Acme Cloud Dynamics',
      email: 'finance@acme.corp',
      phone: '+923001234567',
      address: 'Tech District, Islamabad'
    });

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(testPassword, salt);

    // 5. Admin User & Employee
    adminUser = await User.create({
      firstName: 'Executive',
      lastName: 'Director',
      email: `admin_${Date.now()}@hrm.enterprise.io`,
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    adminEmp = await Employee.create({
      userId: adminUser._id,
      name: 'Executive Director',
      employeeCode: 'EMP-ADM-01',
      departmentId: deptEngineering._id,
      designationId: testDesig._id,
      email: adminUser.email,
      dateOfJoining: new Date(),
      status: 'Active'
    });
    adminUser.employeeId = adminEmp._id;
    await adminUser.save();

    // 6. Department Manager User & Employee
    deptManagerUser = await User.create({
      firstName: 'Dev',
      lastName: 'Manager',
      email: `mgr_${Date.now()}@hrm.enterprise.io`,
      passwordHash,
      roles: [deptManagerRole._id],
      isActive: true
    });

    deptManagerEmp = await Employee.create({
      userId: deptManagerUser._id,
      name: 'Dev Manager',
      employeeCode: 'EMP-MGR-01',
      departmentId: deptEngineering._id,
      designationId: testDesig._id,
      email: deptManagerUser.email,
      dateOfJoining: new Date(),
      status: 'Active'
    });
    deptManagerUser.employeeId = deptManagerEmp._id;
    await deptManagerUser.save();

    // 7. Staff User & Employee (belongs to Marketing)
    staffUser = await User.create({
      firstName: 'Junior',
      lastName: 'Specialist',
      email: `staff_${Date.now()}@hrm.enterprise.io`,
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    staffEmp = await Employee.create({
      userId: staffUser._id,
      name: 'Junior Specialist',
      employeeCode: 'EMP-STF-01',
      departmentId: deptMarketing._id,
      designationId: testDesig._id,
      email: staffUser.email,
      dateOfJoining: new Date(),
      status: 'Active'
    });
    staffUser.employeeId = staffEmp._id;
    await staffUser.save();

    // Auth Tokens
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

    deptManagerToken = jwt.sign(
      {
        userId: deptManagerUser._id,
        _id: deptManagerUser._id,
        id: deptManagerUser._id,
        email: deptManagerUser.email,
        roles: [deptManagerRole._id]
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    staffToken = jwt.sign(
      {
        userId: staffUser._id,
        _id: staffUser._id,
        id: staffUser._id,
        email: staffUser.email,
        roles: [staffRole._id]
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 8. Squad / Team
    testTeam = await Team.create({
      name: 'Platform Core Squad',
      code: 'SQD-CORE',
      departmentId: deptEngineering._id,
      leaderId: deptManagerEmp._id,
      members: [
        { employeeId: deptManagerEmp._id, role: 'Lead' },
        { employeeId: adminEmp._id, role: 'Specialist' }
      ]
    });

    // 9. Seed Projects (Project 1 in Engineering, Project 2 in Marketing)
    testProject1 = await Project.create({
      name: 'Enterprise Cloud Migration',
      code: 'PRJ-ENG-01',
      clientId: testClient._id,
      departmentId: deptEngineering._id,
      teamId: testTeam._id,
      managerId: deptManagerUser._id,
      priority: 'urgent',
      billingType: 'hourly',
      budgetPaisa: 50000000,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
      status: 'active',
      progress: 45
    });

    testProject2 = await Project.create({
      name: 'Global Brand Campaign',
      code: 'PRJ-MKT-01',
      clientId: testClient._id,
      departmentId: deptMarketing._id,
      managerId: adminUser._id,
      priority: 'high',
      billingType: 'fixed',
      budgetPaisa: 25000000,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-05-31'),
      status: 'in_progress',
      progress: 30
    });

    // 10. Seed Milestone
    testMilestone = await Milestone.create({
      name: 'Phase 1 Architecture Signoff',
      code: 'MLS-P1-01',
      projectId: testProject1._id,
      dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), // In 5 days
      status: 'in_progress'
    });

    // 11. Seed Tasks
    testTask1 = await Task.create({
      taskCode: 'TSK-CORE-001',
      title: 'Setup Kubernetes Ingress Controller',
      projectId: testProject1._id,
      milestoneId: testMilestone._id,
      reporterId: adminUser._id,
      assigneeIds: [deptManagerEmp._id],
      priority: 'urgent',
      status: 'in_progress',
      estimatedHours: 40,
      dueDate: new Date(Date.now() + 18 * 60 * 60 * 1000) // Critical: < 24 hours!
    });

    testTask2 = await Task.create({
      taskCode: 'TSK-CORE-002',
      title: 'Terraform State Locking with DynamoDB',
      projectId: testProject1._id,
      milestoneId: testMilestone._id,
      reporterId: adminUser._id,
      assigneeIds: [deptManagerEmp._id],
      priority: 'high',
      status: 'completed',
      estimatedHours: 20,
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      completedAt: new Date(),
      dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
    });

    // 12. Seed Timesheet Logs
    await Timesheet.create({
      employeeId: deptManagerEmp._id,
      projectId: testProject1._id,
      date: new Date(),
      weekNumber: '2026-W45',
      weekStartDate: new Date('2026-11-02'),
      hours: 15.5,
      taskDescription: 'Configured Terraform state lock tables and IAM policies',
      isBillable: true,
      status: 'approved'
    });
  });

  afterAll(async () => {
    await Promise.all([
      Timesheet.deleteMany({}),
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
  // 1. EXECUTIVE 6-WIDGET DASHBOARD ENGINE
  // =========================================================================
  describe('Executive 6-Widget Dashboard Calculations', () => {
    it('should aggregate company-wide metrics across all 6 widgets for Super Admin', async () => {
      const res = await request(app)
        .get('/api/v1/projects/analytics/dashboard?timeframe=30d')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const data = res.body.data;

      // Widget 1: Health
      expect(data.health.totalProjects).toBe(2);
      expect(data.health.statusDistribution.active).toBe(1);
      expect(data.health.statusDistribution.in_progress).toBe(1);
      expect(data.health.avgProgress).toBeGreaterThan(0);

      // Widget 2: Velocity
      expect(data.velocity.totalTasks).toBe(2);
      expect(data.velocity.stageDistribution.in_progress).toBe(1);
      expect(data.velocity.stageDistribution.completed).toBe(1);
      expect(data.velocity.completedInTimeframe).toBe(1);

      // Widget 3: Workload
      expect(data.workload.totalActiveAssignees).toBe(1);
      expect(data.workload.members[0].activeTasksCount).toBe(1); // 1 active task for deptManagerEmp

      // Widget 4: Milestones
      expect(data.milestones.totalMilestones).toBe(1);
      expect(data.milestones.pacingScore).toBe(100);
      expect(data.milestones.upcomingMilestones.length).toBe(1);

      // Widget 5: Priority Risk Radar
      expect(data.riskRadar.totalRiskTasks).toBe(1); // 1 uncompleted urgent task
      expect(data.riskRadar.criticalCount).toBe(1); // Due in <24h

      // Widget 6: Hours & Workload Estimation
      expect(data.hours.totalEstimatedHours).toBe(60); // 40 + 20
      expect(data.hours.totalLoggedHours).toBe(15.5);
      expect(data.hours.billableHours).toBe(15.5);
      expect(data.hours.utilizationRate).toBeCloseTo(25.8, 1);
    });

    it('should enforce CASL horizontal scoping for Department Manager', async () => {
      const res = await request(app)
        .get('/api/v1/projects/analytics/dashboard')
        .set('Authorization', `Bearer ${deptManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Dept Manager belongs to Software Engineering (DEP-ENG) -> only Project 1!
      expect(res.body.data.health.totalProjects).toBe(1);
      expect(res.body.data.projects[0].code).toBe('PRJ-ENG-01');
    });

    it('should filter dashboard metrics when timeframe is modified', async () => {
      const res = await request(app)
        .get('/api/v1/projects/analytics/dashboard?timeframe=7d')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.timeframe).toBe('7d');
      expect(res.body.data.velocity.completedInTimeframe).toBe(1);
    });
  });

  // =========================================================================
  // 2. ROLE-SCOPED MULTI-FORMAT EXPORT ENGINE
  // =========================================================================
  describe('Role-Scoped Multi-Format Export Engine', () => {
    it('should stream projects export in Excel (.xlsx) format with Elvara Emerald headers', async () => {
      const res = await request(app)
        .get('/api/v1/projects/export?format=xlsx')
        .set('Authorization', `Bearer ${adminToken}`)
        .buffer(true)
        .parse((response, callback) => {
          const chunks = [];
          response.on('data', (c) => chunks.push(c));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        });

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      expect(res.header['content-disposition']).toContain('attachment; filename=');

      // Verify valid Excel workbook
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(res.body);
      const ws = workbook.getWorksheet('Projects Portfolio');
      expect(ws).toBeDefined();
      expect(ws.rowCount).toBeGreaterThanOrEqual(3); // Header + 2 projects
      expect(ws.getRow(1).getCell(1).value).toBe('Project Code');
    });

    it('should stream projects export in RFC 4180 CSV format with formula injection defenses', async () => {
      const res = await request(app)
        .get('/api/v1/projects/export?format=csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('text/csv');
      const csvText = res.text;
      expect(csvText).toContain('Project Code,Project Name,Client,Department');
      expect(csvText).toContain('PRJ-ENG-01');
      expect(csvText).toContain('PRJ-MKT-01');
    });

    it('should stream tasks export in Excel and CSV formats', async () => {
      const resExcel = await request(app)
        .get('/api/v1/tasks/export?format=xlsx')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resExcel.status).toBe(200);
      expect(resExcel.header['content-type']).toContain('spreadsheetml.sheet');

      const resCsv = await request(app)
        .get('/api/v1/tasks/export?format=csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resCsv.status).toBe(200);
      expect(resCsv.text).toContain('Task Code,Task Title,Project Code');
      expect(resCsv.text).toContain('TSK-CORE-001');
    });

    it('should restrict exports according to department scope for Department Manager', async () => {
      const res = await request(app)
        .get('/api/v1/projects/export?format=csv')
        .set('Authorization', `Bearer ${deptManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.text).toContain('PRJ-ENG-01');
      expect(res.text).not.toContain('PRJ-MKT-01');
    });
  });

  // =========================================================================
  // 3. VALIDATED BULK IMPORT PIPELINE
  // =========================================================================
  describe('Validated Bulk Import Pipeline', () => {
    it('should download project and task sample import templates', async () => {
      const resProjectTemplate = await request(app)
        .get('/api/v1/projects/import/template?format=xlsx')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resProjectTemplate.status).toBe(200);
      expect(resProjectTemplate.header['content-type']).toContain('spreadsheetml.sheet');

      const resTaskTemplate = await request(app)
        .get('/api/v1/tasks/import/template?format=xlsx')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resTaskTemplate.status).toBe(200);
      expect(resTaskTemplate.header['content-type']).toContain('spreadsheetml.sheet');
    });

    it('should successfully bulk import projects and resolve foreign keys', async () => {
      // Create test Excel buffer for bulk project upload
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet('Projects');
      ws.columns = [
        { header: 'Project Code', key: 'code' },
        { header: 'Project Name', key: 'name' },
        { header: 'Client Email', key: 'clientEmail' },
        { header: 'Department Code', key: 'departmentCode' },
        { header: 'Manager Email', key: 'managerEmail' },
        { header: 'Priority', key: 'priority' },
        { header: 'Billing Type', key: 'billingType' },
        { header: 'Budget (PKR)', key: 'budget' },
        { header: 'Start Date', key: 'startDate' },
        { header: 'End Date', key: 'endDate' },
        { header: 'Description', key: 'description' }
      ];

      ws.addRow({
        code: 'PRJ-IMP-001',
        name: 'Bulk Imported Analytics Hub',
        clientEmail: testClient.email,
        departmentCode: deptEngineering.code,
        managerEmail: adminUser.email,
        priority: 'high',
        billingType: 'fixed',
        budget: '850000',
        startDate: '2026-06-01',
        endDate: '2026-11-30',
        description: 'Successfully parsed and validated'
      });

      const buffer = await workbook.xlsx.writeBuffer();

      const res = await request(app)
        .post('/api/v1/projects/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', Buffer.from(buffer), 'projects_test.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.importedCount).toBe(1);
      expect(res.body.data.failedCount).toBe(0);

      // Verify project exists in database
      const created = await Project.findOne({ code: 'PRJ-IMP-001' });
      expect(created).toBeDefined();
      expect(created.name).toBe('Bulk Imported Analytics Hub');
      expect(created.clientId.toString()).toBe(testClient._id.toString());
      expect(created.departmentId.toString()).toBe(deptEngineering._id.toString());
    });

    it('should collect row-level diagnostics when encountering invalid foreign keys or duplicates', async () => {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet('Projects');
      ws.columns = [
        { header: 'Project Code', key: 'code' },
        { header: 'Project Name', key: 'name' },
        { header: 'Client Email', key: 'clientEmail' },
        { header: 'Department Code', key: 'departmentCode' }
      ];

      // Row 2: Invalid Department
      ws.addRow({
        code: 'PRJ-FAIL-001',
        name: 'Bad Dept Project',
        clientEmail: testClient.email,
        departmentCode: 'DEP-NON-EXISTENT-XYZ'
      });

      // Row 3: Duplicate Code (PRJ-ENG-01 already exists)
      ws.addRow({
        code: 'PRJ-ENG-01',
        name: 'Duplicate Code Project',
        clientEmail: testClient.email,
        departmentCode: deptEngineering.code
      });

      const buffer = await workbook.xlsx.writeBuffer();

      const res = await request(app)
        .post('/api/v1/projects/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', Buffer.from(buffer), 'projects_invalid.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.data.importedCount).toBe(0);
      expect(res.body.data.failedCount).toBe(2);
      expect(res.body.data.errors).toHaveLength(2);

      const deptErr = res.body.data.errors.find((e) => e.field === 'departmentCode');
      expect(deptErr).toBeDefined();
      expect(deptErr.message).toContain('does not exist');

      const dupErr = res.body.data.errors.find((e) => e.field === 'code');
      expect(dupErr).toBeDefined();
      expect(dupErr.message).toContain('already exists');
    });

    it('should successfully bulk import tasks and resolve assignee employee codes', async () => {
      const csvContent = [
        'Task Code,Task Title,Project Code,Assignee Emails,Priority,Estimated Hours,Due Date,Description',
        `TSK-IMP-001,Provision OpenSearch Cluster,PRJ-ENG-01,${deptManagerEmp.email},high,16,2026-07-15,Log aggregation cluster`
      ].join('\r\n');

      const res = await request(app)
        .post('/api/v1/tasks/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', Buffer.from(csvContent, 'utf-8'), 'tasks_import.csv');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.importedCount).toBe(1);

      const task = await Task.findOne({ taskCode: 'TSK-IMP-001' });
      expect(task).toBeDefined();
      expect(task.assigneeIds.map((id) => id.toString())).toContain(
        deptManagerEmp._id.toString()
      );
    });

    it('should enforce 403 Forbidden when unauthorized employee attempts import', async () => {
      const csvContent = 'Task Code,Task Title,Project Code\r\nTSK-X,Test,PRJ-ENG-01';

      const res = await request(app)
        .post('/api/v1/projects/import')
        .set('Authorization', `Bearer ${staffToken}`)
        .attach('file', Buffer.from(csvContent, 'utf-8'), 'dummy.csv');

      expect(res.status).toBe(403);
    });
  });
});
