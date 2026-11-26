/**
 * @file task.details.pbac.test.js
 * @description Comprehensive Integration Suite for Task Details (getTaskById),
 * PBAC Scoping, Nested Populates (Designation/Dept/Avatar), and Timesheet Rollup.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-19)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Task } from '../src/models/task.model.js';
import { Project } from '../src/models/project.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Designation } from '../src/models/designation.model.js';
import { Client } from '../src/models/client.model.js';
import { Timesheet } from '../src/models/timesheet.model.js';
import * as taskService from '../src/modules/projects/task.service.js';

describe('Phase 42 Plan 42-19: Task Details & PBAC Scoping Suite', () => {
  let testDept;
  let testOtherDept;
  let testDesignation;
  let testAdminUser;
  let testEmployeeUser;
  let testOtherEmployeeUser;
  let testEmployee;
  let testOtherEmployee;
  let testProject;
  let testTask;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_task_details');
    await mongoose.connect(testDbUri);

    // Clean test collections
    await Task.deleteMany({});
    await Project.deleteMany({});
    await Employee.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Timesheet.deleteMany({});

    // 1. Departments
    testDept = await Department.create({
      name: 'Engineering',
      code: 'ENG',
      isActive: true
    });
    testOtherDept = await Department.create({
      name: 'Marketing',
      code: 'MKT',
      isActive: true
    });

    // 2. Designation
    testDesignation = await Designation.create({
      title: 'Senior Full Stack Engineer',
      code: 'SR-FSE',
      grade: 'Senior',
      departmentId: testDept._id,
      isActive: true
    });

    // 3. Users & Employees
    testAdminUser = {
      _id: new mongoose.Types.ObjectId(),
      roles: ['Super Admin'],
      name: 'Super Admin'
    };

    const empUserId = new mongoose.Types.ObjectId();
    testEmployee = await Employee.create({
      userId: empUserId,
      employeeCode: 'EMP-001',
      name: 'Alice Developer',
      email: 'alice@company.com',
      departmentId: testDept._id,
      designationId: testDesignation._id,
      avatar: 'https://avatar.com/alice.jpg',
      employmentStatus: 'active'
    });
    testEmployeeUser = {
      _id: empUserId,
      employeeId: testEmployee._id,
      roles: ['Employee'],
      name: 'Alice Developer'
    };

    const otherUserId = new mongoose.Types.ObjectId();
    testOtherEmployee = await Employee.create({
      userId: otherUserId,
      employeeCode: 'EMP-002',
      name: 'Bob Stranger',
      email: 'bob@company.com',
      departmentId: testOtherDept._id,
      designationId: testDesignation._id,
      avatar: 'https://avatar.com/bob.jpg',
      employmentStatus: 'active'
    });
    testOtherEmployeeUser = {
      _id: otherUserId,
      employeeId: testOtherEmployee._id,
      roles: ['Employee'],
      name: 'Bob Stranger'
    };

    // 4. Client & Project
    const testClient = await Client.create({
      name: 'Acme Corp',
      companyName: 'Acme International',
      email: 'contact@acme.com',
      isActive: true
    });

    testProject = await Project.create({
      name: 'ERP Cloud Modernization',
      code: 'PRJ-2026-ENG',
      departmentId: testDept._id,
      clientId: testClient._id,
      managerId: testAdminUser._id,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
      status: 'in_progress',
      billingType: 'fixed'
    });

    // 5. Task with subtasks
    testTask = await Task.create({
      projectId: testProject._id,
      title: 'Implement Multi-Assignee Modal',
      taskCode: 'TSK-2026-001',
      priority: 'high',
      status: 'in_progress',
      assigneeIds: [testEmployee._id],
      reporterId: testAdminUser._id,
      startDate: new Date('2026-11-01'),
      dueDate: new Date('2026-11-30'),
      estimatedHours: 40,
      subtasks: [
        { title: 'Write React component', isCompleted: true, completedAt: new Date() },
        { title: 'Add PBAC scoping checks', isCompleted: false }
      ]
    });

    // 6. Timesheet logged on task
    await Timesheet.create({
      employeeId: testEmployee._id,
      projectId: testProject._id,
      taskId: testTask._id,
      date: new Date('2026-11-20'),
      weekNumber: '2026-W47',
      weekStartDate: new Date('2026-11-16'),
      hours: 6.5,
      taskDescription: 'Developed UI tabs and modal frame',
      status: 'approved'
    });

    await Timesheet.create({
      employeeId: testEmployee._id,
      projectId: testProject._id,
      taskId: testTask._id,
      date: new Date('2026-11-21'),
      weekNumber: '2026-W47',
      weekStartDate: new Date('2026-11-16'),
      hours: 3.5,
      taskDescription: 'Integrated subtask checklist toggles',
      status: 'draft'
    });
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('1. Retrieves task details with deep populated assignee designation and department', async () => {
    const details = await taskService.getTaskById(testTask._id, {
      user: testAdminUser,
      scope: 'all'
    });

    expect(details).toBeDefined();
    expect(details.title).toBe('Implement Multi-Assignee Modal');
    expect(details.assigneeIds).toHaveLength(1);

    const assignee = details.assigneeIds[0];
    expect(assignee.name).toBe('Alice Developer');
    expect(assignee.employeeCode).toBe('EMP-001');
    expect(assignee.avatar).toBe('https://avatar.com/alice.jpg');
    expect(assignee.designationId?.title).toBe('Senior Full Stack Engineer');
    expect(assignee.departmentId?.name).toBe('Engineering');
  });

  it('2. Computes and rolls up timesheet hours logged on this task', async () => {
    const details = await taskService.getTaskById(testTask._id, {
      user: testAdminUser,
      scope: 'all'
    });

    expect(details.timesheets).toBeDefined();
    expect(details.timesheets.totalHours).toBe(10);
    expect(details.timesheets.approvedHours).toBe(6.5);
    expect(details.timesheets.draftHours).toBe(3.5);
    expect(details.timesheets.entries).toHaveLength(2);
  });

  it('3. PBAC scope "own": Allows assigned employee to open and view the task', async () => {
    const details = await taskService.getTaskById(testTask._id, {
      user: testEmployeeUser,
      scope: 'own'
    });

    expect(details).toBeDefined();
    expect(details.taskCode).toBe('TSK-2026-001');
  });

  it('4. PBAC scope "own": Rejects unassigned employee from opening the task (403 Forbidden)', async () => {
    await expect(
      taskService.getTaskById(testTask._id, {
        user: testOtherEmployeeUser,
        scope: 'own'
      })
    ).rejects.toThrow('You do not have permission to view this task');
  });

  it('5. PBAC scope "department": Rejects employee from different department (403 Forbidden)', async () => {
    await expect(
      taskService.getTaskById(testTask._id, {
        user: testOtherEmployeeUser,
        scope: 'department'
      })
    ).rejects.toThrow('You do not have permission to view tasks outside your department');
  });

  it('6. Super Admin bypasses all scope restrictions', async () => {
    const details = await taskService.getTaskById(testTask._id, {
      user: testAdminUser,
      scope: 'own'
    });

    expect(details).toBeDefined();
    expect(details._id.toString()).toBe(testTask._id.toString());
  });
});
