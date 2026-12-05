/**
 * @file import.service.js
 * @description Validated Bulk Import Pipeline for Projects and Tasks with Row Diagnostics.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Layer: Service Layer (Batch Ingestion & Foreign Key Resolution)
 * - Supported File Types: .xlsx and .csv
 * - Features:
 *   1. Dry-run structural and foreign-key validation
 *   2. Detailed row-level error diagnostic collection
 *   3. Foreign key resolution (Department code -> ObjectId, Client email -> ObjectId, Assignee emails -> ObjectId[])
 *   4. Sample import template generators for Excel & CSV
 *   5. Security: Restricted to Super Admin & HR Manager
 */

import ExcelJS from 'exceljs';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Client } from '../../models/client.model.js';
import { Department } from '../../models/department.model.js';
import { User } from '../../models/user.model.js';
import { Employee } from '../../models/employee.model.js';
import { Milestone } from '../../models/milestone.model.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';

// Spreadsheet values are matched literally, never as patterns
const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = (v) => new RegExp('^' + escapeRegex(String(v).trim()) + '$', 'i');

/** Department of a department-scoped importer (null = company-wide grant) */
const importerDepartment = async (user, scope) => {
  if (!scope || scope === 'all' || isUserSuperAdmin(user)) return null;
  const me = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
  return me?.departmentId ? String(me.departmentId) : 'none';
};

/**
 * Parses raw buffer into an array of row objects using ExcelJS.
 */
const parseBufferToRows = async (buffer, mimetype) => {
  const workbook = new ExcelJS.Workbook();
  const isCsv = mimetype === 'text/csv' || (buffer && buffer.slice(0, 50).toString().includes(','));

  if (isCsv) {
    // ExcelJS csv streaming read from buffer
    const stream = new (await import('stream')).Readable();
    stream.push(buffer);
    stream.push(null);
    await workbook.csv.read(stream);
  } else {
    await workbook.xlsx.load(buffer);
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];

  const headerRow = worksheet.getRow(1);
  const headerKeys = [];
  headerRow.eachCell((cell, colNumber) => {
    headerKeys[colNumber] = String(cell.value || '').trim();
  });

  const parsedRows = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // Skip header
    const rowData = { _rowNumber: rowNumber };
    let hasContent = false;

    row.eachCell((cell, colNumber) => {
      const key = headerKeys[colNumber];
      if (key) {
        let val = cell.value;
        // Handle formula, rich text or object cell values
        if (val && typeof val === 'object') {
          if (val.text) val = val.text;
          else if (val.result) val = val.result;
          else if (val.hyperlink && val.text) val = val.text;
        }
        rowData[key] = val !== undefined && val !== null ? String(val).trim() : '';
        if (rowData[key]) hasContent = true;
      }
    });

    if (hasContent) {
      parsedRows.push(rowData);
    }
  });

  return parsedRows;
};

/**
 * Generates sample import template for Projects.
 */
export const generateProjectImportTemplate = async (format = 'xlsx') => {
  const columns = [
    { header: 'Project Code', key: 'code', width: 16 },
    { header: 'Project Name', key: 'name', width: 28 },
    { header: 'Client Email', key: 'clientEmail', width: 24 },
    { header: 'Department Code', key: 'departmentCode', width: 18 },
    { header: 'Manager Email', key: 'managerEmail', width: 24 },
    { header: 'Priority', key: 'priority', width: 14 },
    { header: 'Billing Type', key: 'billingType', width: 14 },
    { header: 'Budget (PKR)', key: 'budget', width: 16 },
    { header: 'Start Date', key: 'startDate', width: 16 },
    { header: 'End Date', key: 'endDate', width: 16 },
    { header: 'Description', key: 'description', width: 36 }
  ];

  const sampleRows = [
    {
      code: 'PRJ-2026-SAMPLE',
      name: 'Cloud Infrastructure Revamp',
      clientEmail: 'billing@acme.corp',
      departmentCode: 'DEP-ENG',
      managerEmail: 'admin@hrm.enterprise.io',
      priority: 'high',
      billingType: 'hourly',
      budget: '750000',
      startDate: '2026-04-01',
      endDate: '2026-09-30',
      description: 'Enterprise Kubernetes cluster migration and CI/CD pipelines.'
    }
  ];

  if (format === 'csv') {
    const headerLine = columns.map((c) => `"${c.header}"`).join(',');
    const sampleLine = columns.map((c) => `"${sampleRows[0][c.key]}"`).join(',');
    const content = [headerLine, sampleLine].join('\r\n');
    return {
      buffer: Buffer.from(content, 'utf-8'),
      mimetype: 'text/csv',
      filename: 'projects_import_template.csv'
    };
  }

  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('Projects Template');
  ws.columns = columns;

  const headerRow = ws.getRow(1);
  headerRow.height = 26;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F5132' }
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  sampleRows.forEach((r) => {
    const row = ws.addRow(r);
    row.height = 20;
    row.font = { size: 9 };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: 'projects_import_template.xlsx'
  };
};

/**
 * Generates sample import template for Tasks.
 */
export const generateTaskImportTemplate = async (format = 'xlsx') => {
  const columns = [
    { header: 'Task Code', key: 'taskCode', width: 16 },
    { header: 'Task Title', key: 'title', width: 30 },
    { header: 'Project Code', key: 'projectCode', width: 18 },
    { header: 'Assignee Emails', key: 'assigneeEmails', width: 30 },
    { header: 'Milestone Code', key: 'milestoneCode', width: 18 },
    { header: 'Priority', key: 'priority', width: 14 },
    { header: 'Due Date', key: 'dueDate', width: 16 },
    { header: 'Estimated Hours', key: 'estimatedHours', width: 16 },
    { header: 'Description', key: 'description', width: 36 }
  ];

  const sampleRows = [
    {
      taskCode: 'TSK-2026-SAMPLE',
      title: 'Setup Terraform Infrastructure',
      projectCode: 'PRJ-2026-SAMPLE',
      assigneeEmails: 'dev1@hrm.enterprise.io;dev2@hrm.enterprise.io',
      milestoneCode: '',
      priority: 'high',
      dueDate: '2026-04-15',
      estimatedHours: '24',
      description: 'Provision AWS VPC, subnets, and security groups with Terraform.'
    }
  ];

  if (format === 'csv') {
    const headerLine = columns.map((c) => `"${c.header}"`).join(',');
    const sampleLine = columns.map((c) => `"${sampleRows[0][c.key]}"`).join(',');
    const content = [headerLine, sampleLine].join('\r\n');
    return {
      buffer: Buffer.from(content, 'utf-8'),
      mimetype: 'text/csv',
      filename: 'tasks_import_template.csv'
    };
  }

  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('Tasks Template');
  ws.columns = columns;

  const headerRow = ws.getRow(1);
  headerRow.height = 26;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F5132' }
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  sampleRows.forEach((r) => {
    const row = ws.addRow(r);
    row.height = 20;
    row.font = { size: 9 };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: 'tasks_import_template.xlsx'
  };
};

/**
 * Executes multi-row validated Project bulk import.
 */
export const importProjects = async ({ buffer, mimetype, user, scope = 'all', ipAddress, userAgent }) => {
  const rows = await parseBufferToRows(buffer, mimetype);
  const ownDept = await importerDepartment(user, scope);
  const errors = [];
  const validProjects = [];
  const processedCodes = new Set();

  for (const row of rows) {
    const rowNum = row._rowNumber;
    const code = row['Project Code'] || row['code'];
    const name = row['Project Name'] || row['name'];
    const clientEmail = row['Client Email'] || row['clientEmail'];
    const deptCode = row['Department Code'] || row['departmentCode'];
    const managerEmail = row['Manager Email'] || row['managerEmail'];
    const priority = (row['Priority'] || row['priority'] || 'medium').toLowerCase();
    const billingType = (row['Billing Type'] || row['billingType'] || 'hourly').toLowerCase();
    const budget = row['Budget (PKR)'] || row['budget'] || 0;
    const startDate = row['Start Date'] || row['startDate'];
    const endDate = row['End Date'] || row['endDate'];
    const description = row['Description'] || row['description'] || '';

    // 1. Mandatory Fields
    if (!code) {
      errors.push({ row: rowNum, field: 'code', message: 'Project code is required' });
      continue;
    }
    if (!name) {
      errors.push({ row: rowNum, field: 'name', message: 'Project name is required' });
      continue;
    }
    if (!deptCode) {
      errors.push({ row: rowNum, field: 'departmentCode', message: 'Department code is required' });
      continue;
    }
    if (!clientEmail) {
      errors.push({ row: rowNum, field: 'clientEmail', message: 'Client email is required' });
      continue;
    }

    const normalizedCode = code.trim().toUpperCase();

    // 2. Uniqueness in Batch & DB
    if (processedCodes.has(normalizedCode)) {
      errors.push({
        row: rowNum,
        field: 'code',
        message: `Project code '${code}' duplicated within upload file`
      });
      continue;
    }
    processedCodes.add(normalizedCode);

    const existingProject = await Project.findOne({
      code: exact(normalizedCode),
      isDeleted: false
    }).lean();

    if (existingProject) {
      errors.push({
        row: rowNum,
        field: 'code',
        message: `Project code '${code}' already exists`
      });
      continue;
    }

    // 3. Foreign Key: Department
    const department = await Department.findOne({
      $or: [
        { code: exact(deptCode) },
        { name: exact(deptCode) }
      ],
      isDeleted: false
    }).lean();

    if (!department) {
      errors.push({
        row: rowNum,
        field: 'departmentCode',
        message: `Department '${deptCode}' does not exist`
      });
      continue;
    }
    if (ownDept && String(department._id) !== ownDept) {
      errors.push({ row: rowNum, field: 'departmentCode', message: 'You can only import projects into your own department' });
      continue;
    }

    // 4. Foreign Key: Client
    const client = await Client.findOne({
      $or: [
        { email: exact(clientEmail) },
        { companyName: exact(clientEmail) }
      ],
      isDeleted: false
    }).lean();

    if (!client) {
      errors.push({
        row: rowNum,
        field: 'clientEmail',
        message: `Client with email/name '${clientEmail}' does not exist`
      });
      continue;
    }

    // 5. Foreign Key: Manager
    let managerId = user._id;
    if (managerEmail) {
      const managerUser = await User.findOne({
        email: exact(managerEmail),
        isActive: true
      }).lean();
      if (managerUser) {
        managerId = managerUser._id;
      }
    }

    const budgetPaisa = Math.max(0, Math.round(Number(budget) * 100)) || 0;

    validProjects.push({
      name: name.trim(),
      code: normalizedCode,
      description: description.trim(),
      clientId: client._id,
      departmentId: department._id,
      managerId,
      priority: ['low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'medium',
      billingType: ['hourly', 'fixed', 'non_billable'].includes(billingType) ? billingType : 'hourly',
      budgetPaisa,
      startDate: startDate ? new Date(startDate) : new Date(),
      endDate: endDate ? new Date(endDate) : null,
      status: 'active',
      progress: 0
    });
  }

  // Insert valid records
  let createdCount = 0;
  if (validProjects.length > 0) {
    const inserted = await Project.create(validProjects);
    createdCount = inserted.length;

    await recordAuditLog({
      action: 'BULK_IMPORT_PROJECTS',
      performedBy: user._id,
      targetEntity: 'Project',
      description: `Bulk imported ${createdCount} projects from spreadsheet.`,
      ipAddress,
      userAgent
    });
  }

  return {
    success: true,
    importedCount: createdCount,
    failedCount: errors.length,
    errors
  };
};

/**
 * Executes multi-row validated Task bulk import.
 */
export const importTasks = async ({ buffer, mimetype, user, scope = 'all', ipAddress, userAgent }) => {
  const rows = await parseBufferToRows(buffer, mimetype);
  const ownDept = await importerDepartment(user, scope);
  const errors = [];
  const validTasks = [];
  const processedCodes = new Set();

  for (const row of rows) {
    const rowNum = row._rowNumber;
    const taskCode = row['Task Code'] || row['taskCode'];
    const title = row['Task Title'] || row['title'];
    const projectCode = row['Project Code'] || row['projectCode'];
    const assigneeEmails = row['Assignee Emails'] || row['assigneeEmails'] || '';
    const milestoneCode = row['Milestone Code'] || row['milestoneCode'];
    const priority = (row['Priority'] || row['priority'] || 'medium').toLowerCase();
    const dueDate = row['Due Date'] || row['dueDate'];
    const estimatedHours = row['Estimated Hours'] || row['estimatedHours'] || 0;
    const description = row['Description'] || row['description'] || '';

    if (!taskCode) {
      errors.push({ row: rowNum, field: 'taskCode', message: 'Task code is required' });
      continue;
    }
    if (!title) {
      errors.push({ row: rowNum, field: 'title', message: 'Task title is required' });
      continue;
    }
    if (!projectCode) {
      errors.push({ row: rowNum, field: 'projectCode', message: 'Project code is required' });
      continue;
    }

    const normalizedTaskCode = taskCode.trim().toUpperCase();

    if (processedCodes.has(normalizedTaskCode)) {
      errors.push({
        row: rowNum,
        field: 'taskCode',
        message: `Task code '${taskCode}' duplicated within file`
      });
      continue;
    }
    processedCodes.add(normalizedTaskCode);

    const existingTask = await Task.findOne({
      taskCode: exact(normalizedTaskCode),
      isDeleted: false
    }).lean();

    if (existingTask) {
      errors.push({
        row: rowNum,
        field: 'taskCode',
        message: `Task code '${taskCode}' already exists`
      });
      continue;
    }

    // Resolve Project
    const project = await Project.findOne({
      code: exact(projectCode),
      isDeleted: false
    }).lean();

    if (!project) {
      errors.push({
        row: rowNum,
        field: 'projectCode',
        message: `Project with code '${projectCode}' does not exist`
      });
      continue;
    }
    if (ownDept && String(project.departmentId) !== ownDept) {
      errors.push({ row: rowNum, field: 'projectCode', message: 'You can only import tasks into projects of your own department' });
      continue;
    }
    if (['completed', 'archived', 'cancelled'].includes(project.status)) {
      errors.push({ row: rowNum, field: 'projectCode', message: `Project '${projectCode}' is ${project.status}, so no tasks can be added` });
      continue;
    }

    // Resolve Milestone if given
    let milestoneId = null;
    if (milestoneCode) {
      const milestone = await Milestone.findOne({
        code: exact(milestoneCode),
        projectId: project._id,
        isDeleted: false
      }).lean();
      if (milestone) {
        milestoneId = milestone._id;
      }
    }

    // Resolve Assignees
    const assigneeIds = [];
    if (assigneeEmails) {
      const emailList = assigneeEmails
        .split(/[;,]/)
        .map((e) => e.trim())
        .filter(Boolean);

      if (emailList.length > 0) {
        const employees = await Employee.find({
          $or: [
            { email: { $in: emailList.map(exact) } },
            { employeeCode: { $in: emailList.map(exact) } }
          ],
          isDeleted: false,
          status: { $nin: ['Resigned', 'Terminated', 'Suspended'] }
        })
          .select('_id')
          .lean();

        employees.forEach((emp) => assigneeIds.push(emp._id));
      }
    }

    validTasks.push({
      taskCode: normalizedTaskCode,
      title: title.trim(),
      description: description.trim(),
      projectId: project._id,
      milestoneId,
      assigneeIds,
      reporterId: user._id,
      priority: ['low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'medium',
      status: 'todo',
      progress: 0,
      estimatedHours: Math.max(0, Number(estimatedHours)) || 0,
      dueDate: dueDate ? new Date(dueDate) : null
    });
  }

  let createdCount = 0;
  if (validTasks.length > 0) {
    const inserted = await Task.create(validTasks);
    createdCount = inserted.length;
    // New open tasks change their projects' progress
    const { recalculateProjectProgress } = await import('./project.service.js');
    for (const pid of new Set(validTasks.map((t) => String(t.projectId)))) {
      await recalculateProjectProgress(pid).catch(() => {});
    }

    await recordAuditLog({
      action: 'BULK_IMPORT_TASKS',
      performedBy: user._id,
      targetEntity: 'Task',
      description: `Bulk imported ${createdCount} tasks from spreadsheet.`,
      ipAddress,
      userAgent
    });
  }

  return {
    success: true,
    importedCount: createdCount,
    failedCount: errors.length,
    errors
  };
};
