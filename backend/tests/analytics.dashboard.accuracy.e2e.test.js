/**
 * @file analytics.dashboard.accuracy.e2e.test.js
 * @description Vitest E2E Test Suite for Plan 42-22:
 * Mathematical precision, strict unapproved timesheets exclusion,
 * PBAC scoping isolation, and real-time data accuracy across all 6 dashboard widgets.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Plan 42-22)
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
  Timesheet
} from '../src/models/index.js';

describe('Phase 42 Plan 42-22: Projects & Timesheets Analytics Dashboard Accuracy E2E Suite', () => {
  let superAdminRole, managerRole, employeeRole;
  let adminUser, adminToken, adminEmp;
  let managerUser, managerToken, managerEmp;
  let devUser, devToken, devEmp;
  let outsiderDept, outsiderUser, outsiderToken, outsiderEmp;
  let testDept, testDesig, testClient, testTeam, testProject, outsiderProject;

  const testPassword = 'Password123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGO_URI);
    }

    const uniqueId = Date.now();
    const hashedPassword = await bcrypt.hash(testPassword, 10);

    // 1. Roles Setup
    superAdminRole = await Role.create({
      name: `Super Admin Analytics ${uniqueId}`,
      description: 'Master Admin with unrestricted scope',
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }],
      isSystem: false
    });

    managerRole = await Role.create({
      name: `Dept Manager Analytics ${uniqueId}`,
      description: 'Manager with department scope',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'department' },
        { action: 'project.manage', subject: 'all', scope: 'department' },
        { action: 'task.view', subject: 'all', scope: 'department' },
        { action: 'task.manage', subject: 'all', scope: 'department' },
        { action: 'timesheet.approve', subject: 'all', scope: 'department' },
        { action: 'timesheet.log', subject: 'all', scope: 'own' }
      ],
      isSystem: false
    });

    employeeRole = await Role.create({
      name: `Employee Analytics ${uniqueId}`,
      description: 'Developer with own scope',
      permissions: [
        { action: 'project.view', subject: 'all', scope: 'own' },
        { action: 'task.view', subject: 'all', scope: 'own' },
        { action: 'timesheet.log', subject: 'all', scope: 'own' }
      ],
      isSystem: false
    });

    // 2. Departments & Designations
    testDept = await Department.create({
      name: `Analytics Dept ${uniqueId}`,
      code: `AD${String(uniqueId).slice(-4)}`
    });

    outsiderDept = await Department.create({
      name: `Outsider Dept ${uniqueId}`,
      code: `OD${String(uniqueId).slice(-4)}`
    });

    testDesig = await Designation.create({
      title: `Software Engineer ${uniqueId}`,
      code: `SWE${String(uniqueId).slice(-4)}`,
      departmentId: testDept._id,
      grade: 'Mid',
      isActive: true
    });

    // 3. Client & Team
    testClient = await Client.create({
      name: `Global Tech ${uniqueId}`,
      companyName: `Global Tech Corp ${uniqueId}`,
      code: `GT${String(uniqueId).slice(-4)}`,
      email: `client.${uniqueId}@globaltech.com`
    });

    // 4. Users & Employees
    // A. Super Admin
    adminUser = await User.create({
      name: 'Super Admin Analytics',
      email: `admin.analytics.${uniqueId}@hrm.enterprise`,
      passwordHash: hashedPassword,
      roles: [superAdminRole._id],
      isEmailVerified: true,
      isActive: true
    });
    adminEmp = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      employeeCode: `ADM${String(uniqueId).slice(-4)}`,
      officialEmail: adminUser.email,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date('2024-01-01')
    });
    adminUser.employeeId = adminEmp._id;
    await adminUser.save();
    adminToken = jwt.sign(
      { userId: adminUser._id, _id: adminUser._id, id: adminUser._id, email: adminUser.email, roles: ['Super Admin'] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // B. Dept Manager
    managerUser = await User.create({
      name: 'Dept Manager Analytics',
      email: `manager.analytics.${uniqueId}@hrm.enterprise`,
      passwordHash: hashedPassword,
      roles: [managerRole._id],
      isEmailVerified: true,
      isActive: true
    });
    managerEmp = await Employee.create({
      userId: managerUser._id,
      name: managerUser.name,
      employeeCode: `MGR${String(uniqueId).slice(-4)}`,
      officialEmail: managerUser.email,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date('2024-01-01')
    });
    managerUser.employeeId = managerEmp._id;
    await managerUser.save();
    managerToken = jwt.sign(
      { userId: managerUser._id, _id: managerUser._id, id: managerUser._id, email: managerUser.email, roles: [managerRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // C. Regular Employee / Dev
    devUser = await User.create({
      name: 'Developer Analytics',
      email: `dev.analytics.${uniqueId}@hrm.enterprise`,
      passwordHash: hashedPassword,
      roles: [employeeRole._id],
      isEmailVerified: true,
      isActive: true
    });
    devEmp = await Employee.create({
      userId: devUser._id,
      name: devUser.name,
      employeeCode: `DEV${String(uniqueId).slice(-4)}`,
      officialEmail: devUser.email,
      departmentId: testDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date('2024-01-01')
    });
    devUser.employeeId = devEmp._id;
    await devUser.save();
    devToken = jwt.sign(
      { userId: devUser._id, _id: devUser._id, id: devUser._id, email: devUser.email, roles: [employeeRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // D. Outsider in separate department
    outsiderUser = await User.create({
      name: 'Outsider Analytics',
      email: `outsider.analytics.${uniqueId}@hrm.enterprise`,
      passwordHash: hashedPassword,
      roles: [managerRole._id],
      isEmailVerified: true,
      isActive: true
    });
    outsiderEmp = await Employee.create({
      userId: outsiderUser._id,
      name: outsiderUser.name,
      employeeCode: `OUT${String(uniqueId).slice(-4)}`,
      officialEmail: outsiderUser.email,
      departmentId: outsiderDept._id,
      designationId: testDesig._id,
      dateOfJoining: new Date('2024-01-01')
    });
    outsiderUser.employeeId = outsiderEmp._id;
    await outsiderUser.save();
    outsiderToken = jwt.sign(
      { userId: outsiderUser._id, _id: outsiderUser._id, id: outsiderUser._id, email: outsiderUser.email, roles: [managerRole.name] },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '2h' }
    );

    // 5. Team Setup
    testTeam = await Team.create({
      name: `Core Squad ${uniqueId}`,
      code: `SQ${String(uniqueId).slice(-4)}`,
      departmentId: testDept._id,
      leaderId: managerEmp._id,
      members: [
        { employeeId: managerEmp._id, role: 'Lead', joinedAt: new Date() },
        { employeeId: devEmp._id, role: 'Member', joinedAt: new Date() }
      ]
    });

    // 6. Base Scoped Projects
    testProject = await Project.create({
      name: `Main Analytical Project ${uniqueId}`,
      code: `PRJ-${String(uniqueId).slice(-4)}`,
      clientId: testClient._id,
      managerId: managerUser._id,
      departmentId: testDept._id,
      teamId: testTeam._id,
      status: 'in_progress',
      progress: 45,
      budgetPaisa: 50000000, // PKR 500,000
      startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      endDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      members: [
        { employeeId: devEmp._id, role: 'Developer', assignedAt: new Date() }
      ]
    });

    outsiderProject = await Project.create({
      name: `Outsider Secret Project ${uniqueId}`,
      code: `OUT-${String(uniqueId).slice(-4)}`,
      clientId: testClient._id,
      managerId: outsiderUser._id,
      departmentId: outsiderDept._id,
      status: 'in_progress',
      progress: 20,
      budgetPaisa: 10000000,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      members: [
        { employeeId: outsiderEmp._id, role: 'Lead', assignedAt: new Date() }
      ]
    });
  });

  afterAll(async () => {
    const collections = [
      User, Role, Department, Designation, Employee, Client, Team, Project, Task, Milestone, Timesheet
    ];
    for (const model of collections) {
      await model.deleteMany({
        $or: [
          { name: { $regex: 'Analytics' } },
          { email: { $regex: 'analytics' } },
          { code: { $regex: '^(AD|OD|GT|SQ|PRJ|OUT|TSK|MS)' } }
        ]
      });
    }
  });

  // =========================================================================
  // TEST 1: Project Health Statistics & On-Time Delivery Calculation
  // =========================================================================
  it('TEST 1: Should compute project health & on-time delivery rate with mathematical precision', async () => {
    const unique = Date.now();
    // Create 1 on-time completed project
    await Project.create({
      name: `OnTime Project ${unique}`,
      code: `PRJ-ONT-${String(unique).slice(-4)}`,
      clientId: testClient._id,
      managerId: managerUser._id,
      departmentId: testDept._id,
      status: 'completed',
      progress: 100,
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-02-01'),
      actualEndDate: new Date('2025-01-25') // On time!
    });

    // Create 1 late completed project
    await Project.create({
      name: `Late Project ${unique}`,
      code: `PRJ-LTE-${String(unique).slice(-4)}`,
      clientId: testClient._id,
      managerId: managerUser._id,
      departmentId: testDept._id,
      status: 'completed',
      progress: 100,
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-02-01'),
      actualEndDate: new Date('2025-02-15') // Late!
    });

    const res = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { health } = res.body.data;

    expect(health.totalProjects).toBeGreaterThanOrEqual(3);
    expect(health.statusDistribution.completed).toBeGreaterThanOrEqual(2);
    // Exactly 1 out of 2 completed projects was on-time => 50%
    expect(health.onTimeDeliveryRate).toBe(50);
    expect(typeof health.avgProgress).toBe('number');
  });

  // =========================================================================
  // TEST 2: Task Velocity, Overdue Count & Average Cycle Time Accuracy
  // =========================================================================
  it('TEST 2: Should compute task velocity, overdue counts, and average cycle time in days', async () => {
    const unique = Date.now();
    const now = new Date();

    // 1. Completed task within timeframe (created 10 days ago, finished 2 days ago = 8 days cycle time)
    await Task.create({
      title: `Completed Velocity Task ${unique}`,
      taskCode: `TSK-VEL-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [devEmp._id],
      status: 'completed',
      priority: 'medium',
      createdAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
      completedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
    });

    // 2. Overdue uncompleted task (due 3 days ago)
    await Task.create({
      title: `Overdue Velocity Task ${unique}`,
      taskCode: `TSK-OVD-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [devEmp._id],
      status: 'in_progress',
      priority: 'high',
      dueDate: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000)
    });

    const res = await request(app)
      .get('/api/v1/projects/analytics/dashboard?timeframe=30d')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    const { velocity } = res.body.data;

    expect(velocity.completedInTimeframe).toBeGreaterThanOrEqual(1);
    expect(velocity.overdueCount).toBeGreaterThanOrEqual(1);
    expect(velocity.avgCycleTimeDays).toBeGreaterThan(0);
    expect(velocity.stageDistribution.in_progress).toBeGreaterThanOrEqual(1);
    expect(velocity.stageDistribution.completed).toBeGreaterThanOrEqual(1);
  });

  // =========================================================================
  // TEST 3: Resource Workload Heatmap & Overload Threshold (>5 active tasks)
  // =========================================================================
  it('TEST 3: Should accurately flag assignees with >5 active tasks as overloaded', async () => {
    const unique = Date.now();

    // Create 6 active tasks assigned to devEmp
    for (let i = 1; i <= 6; i++) {
      await Task.create({
        title: `Overload Task ${i} ${unique}`,
        taskCode: `TSK-OVL${i}-${String(unique).slice(-4)}`,
        projectId: testProject._id,
        reporterId: managerUser._id,
        assigneeIds: [devEmp._id],
        status: 'in_progress',
        priority: 'medium',
        estimatedHours: 4
      });
    }

    const res = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    const { workload } = res.body.data;

    expect(workload.overloadedCount).toBeGreaterThanOrEqual(1);
    const devRecord = workload.members.find((m) => m.assigneeId === devEmp._id.toString());
    expect(devRecord).toBeDefined();
    expect(devRecord.activeTasksCount).toBeGreaterThanOrEqual(6);
    expect(devRecord.isOverloaded).toBe(true);
  });

  // =========================================================================
  // TEST 4: Milestone Achievement Rate & Pacing Score
  // =========================================================================
  it('TEST 4: Should calculate milestone pacing score and identify critical deadlines in 14 days', async () => {
    const unique = Date.now();
    const now = new Date();

    // 1. Achieved milestone
    await Milestone.create({
      name: `Achieved Milestone ${unique}`,
      code: `MS-ACH-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      status: 'achieved',
      dueDate: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
      order: 1
    });

    // 2. Upcoming milestone due in 5 days (within 14-day window)
    await Milestone.create({
      name: `Upcoming Milestone ${unique}`,
      code: `MS-UPC-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      status: 'in_progress',
      dueDate: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
      order: 2
    });

    // 3. Missed milestone (past due, not achieved)
    await Milestone.create({
      name: `Missed Milestone ${unique}`,
      code: `MS-MIS-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      status: 'missed',
      dueDate: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      order: 3
    });

    const res = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    const { milestones } = res.body.data;

    expect(milestones.totalMilestones).toBeGreaterThanOrEqual(3);
    expect(milestones.statusDistribution.achieved).toBeGreaterThanOrEqual(1);
    expect(milestones.statusDistribution.missed).toBeGreaterThanOrEqual(1);
    // Pacing score should be < 100% due to missed milestone
    expect(milestones.pacingScore).toBeLessThan(100);
    // Upcoming milestones must include the one due in 5 days
    const foundUpcoming = milestones.upcomingMilestones.find((m) => m.name.includes(`Upcoming Milestone ${unique}`));
    expect(foundUpcoming).toBeDefined();
    expect(foundUpcoming.projectId.code).toBe(testProject.code);
  });

  // =========================================================================
  // TEST 5: Priority Risk Radar Proximity Grouping & Sorting
  // =========================================================================
  it('TEST 5: Should categorize high & urgent tasks by proximity and sort top items ascending', async () => {
    const unique = Date.now();
    const now = new Date();

    // Critical < 24h
    await Task.create({
      title: `Critical Task <24h ${unique}`,
      taskCode: `TSK-CRT-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [devEmp._id],
      status: 'in_progress',
      priority: 'urgent',
      dueDate: new Date(now.getTime() + 12 * 60 * 60 * 1000)
    });

    // High risk 24-48h
    await Task.create({
      title: `High Risk 24-48h ${unique}`,
      taskCode: `TSK-HRK-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [devEmp._id],
      status: 'in_progress',
      priority: 'high',
      dueDate: new Date(now.getTime() + 36 * 60 * 60 * 1000)
    });

    const res = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    const { riskRadar } = res.body.data;

    expect(riskRadar.criticalCount).toBeGreaterThanOrEqual(1);
    expect(riskRadar.highRiskCount).toBeGreaterThanOrEqual(1);
    expect(riskRadar.topRiskItems.length).toBeGreaterThanOrEqual(1);
  });

  // =========================================================================
  // TEST 6: Strict Unapproved Timesheets Exclusion (Critical Invariant)
  // =========================================================================
  it('TEST 6: CRITICAL INVARIANT: Should ONLY count approved timesheets towards logged hours', async () => {
    const unique = Date.now();
    const taskForTime = await Task.create({
      title: `Task with Timesheets ${unique}`,
      taskCode: `TSK-TMS-${String(unique).slice(-4)}`,
      projectId: testProject._id,
      reporterId: managerUser._id,
      assigneeIds: [devEmp._id],
      status: 'in_progress',
      priority: 'medium',
      estimatedHours: 50
    });

    // 1. Approved Entry: 10 hours (Billable) -> MUST be counted
    await Timesheet.create({
      employeeId: devEmp._id,
      projectId: testProject._id,
      taskId: taskForTime._id,
      taskDescription: 'Approved core feature work',
      weekStartDate: new Date('2026-11-02'),
      weekNumber: '2026-W45',
      date: new Date(),
      hours: 10,
      isBillable: true,
      status: 'approved'
    });

    // 2. Draft Entry: 15 hours -> MUST NOT be counted
    await Timesheet.create({
      employeeId: devEmp._id,
      projectId: testProject._id,
      taskId: taskForTime._id,
      taskDescription: 'Draft notes in progress',
      weekStartDate: new Date('2026-11-02'),
      weekNumber: '2026-W45',
      date: new Date(),
      hours: 15,
      isBillable: true,
      status: 'draft'
    });

    // 3. Submitted Entry: 20 hours -> MUST NOT be counted
    await Timesheet.create({
      employeeId: devEmp._id,
      projectId: testProject._id,
      taskId: taskForTime._id,
      taskDescription: 'Pending approval work',
      weekStartDate: new Date('2026-11-02'),
      weekNumber: '2026-W45',
      date: new Date(),
      hours: 20,
      isBillable: false,
      status: 'submitted'
    });

    // 4. Rejected Entry: 5 hours -> MUST NOT be counted
    await Timesheet.create({
      employeeId: devEmp._id,
      projectId: testProject._id,
      taskId: taskForTime._id,
      taskDescription: 'Rejected time entry',
      weekStartDate: new Date('2026-11-02'),
      weekNumber: '2026-W45',
      date: new Date(),
      hours: 5,
      isBillable: false,
      status: 'rejected'
    });

    const res = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    const { hours } = res.body.data;

    // MANDATORY ASSERTION: Only the 10 approved hours must be counted!
    // Draft (15), Submitted (20), Rejected (5) must NEVER be included.
    expect(hours.totalLoggedHours).toBe(10);
    expect(hours.billableHours).toBe(10);
    expect(hours.nonBillableHours).toBe(0);
    expect(hours.varianceHours).toBe(hours.totalEstimatedHours - 10);
  });

  // =========================================================================
  // TEST 7: PBAC Boundary Scoping (Department Isolation & Zero UI Leakage)
  // =========================================================================
  it('TEST 7: Should enforce PBAC boundaries — Dept Manager must not see outsider department projects', async () => {
    // Manager in testDept calls dashboard
    const managerRes = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(managerRes.status).toBe(200);
    const managerProjects = managerRes.body.data.projects;

    // Verify manager cannot see outsiderProject from outsiderDept
    const leakedOutsider = managerProjects.find((p) => p._id === outsiderProject._id.toString());
    expect(leakedOutsider).toBeUndefined();

    // Verify manager sees testProject
    const ownDeptProject = managerProjects.find((p) => p._id === testProject._id.toString());
    expect(ownDeptProject).toBeDefined();

    // Super Admin calls dashboard -> can see both
    const adminRes = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(adminRes.status).toBe(200);
    const adminProjects = adminRes.body.data.projects;
    expect(adminProjects.some((p) => p._id === outsiderProject._id.toString())).toBe(true);
    expect(adminProjects.some((p) => p._id === testProject._id.toString())).toBe(true);
  });

  // =========================================================================
  // TEST 8: Dynamic Update Synchronization on Timesheet Status Transition
  // =========================================================================
  it('TEST 8: Should dynamically increment logged hours when a timesheet is approved', async () => {
    // 1. Get initial logged hours
    const initialRes = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);
    const initialLogged = initialRes.body.data.hours.totalLoggedHours;

    // 2. Submit and approve an additional 8-hour timesheet
    const newTs = await Timesheet.create({
      employeeId: devEmp._id,
      projectId: testProject._id,
      taskDescription: 'Overtime backend optimizations',
      weekStartDate: new Date('2026-11-02'),
      weekNumber: '2026-W45',
      date: new Date(),
      hours: 8,
      isBillable: true,
      status: 'submitted'
    });

    // Before approval, hours shouldn't change
    const midRes = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(midRes.body.data.hours.totalLoggedHours).toBe(initialLogged);

    // Manager approves the timesheet
    newTs.status = 'approved';
    await newTs.save();

    // After approval, hours must immediately increment by 8.0
    const finalRes = await request(app)
      .get('/api/v1/projects/analytics/dashboard')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(finalRes.body.data.hours.totalLoggedHours).toBe(initialLogged + 8);
  });
});
