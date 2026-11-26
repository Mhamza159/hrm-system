/**
 * @file export.service.js
 * @description Enterprise Multi-Format Export Engine for Projects and Tasks.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Layer: Service Layer (Streaming Document Generation)
 * - Supported Formats: Excel (.xlsx) styled with Elvara Emerald headers, and RFC 4180 CSV with CSV-injection defenses.
 * - CASL Authorization: Scoped strictly by user role permissions ('all' | 'department' | 'team' | 'own').
 */

import ExcelJS from 'exceljs';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Employee } from '../../models/employee.model.js';
import { Team } from '../../models/team.model.js';
import { buildProjectScopeFilter } from './analytics.service.js';

/**
 * Sanitizes CSV cell values against CSV injection attacks.
 * Prepends single quote if string begins with '=', '+', '-', '@', '\t', '\r'.
 */
const sanitizeCsvCell = (value) => {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `"'${str.replace(/"/g, '""')}"`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Formats date to YYYY-MM-DD string.
 */
const formatDate = (date) => {
  if (!date) return '';
  try {
    return new Date(date).toISOString().slice(0, 10);
  } catch {
    return '';
  }
};

/**
 * Exports Projects portfolio to styled Excel or CSV.
 */
export const exportProjects = async ({
  format = 'xlsx',
  status,
  departmentId,
  teamId,
  user,
  scope = 'all'
}) => {
  const filter = await buildProjectScopeFilter({ user, scope, departmentId, teamId });
  if (status) {
    filter.status = status;
  }

  const projects = await Project.find(filter)
    .populate('clientId', 'companyName email')
    .populate('departmentId', 'name code')
    .populate('managerId', 'firstName lastName email')
    .populate('teamId', 'name code')
    .sort({ createdAt: -1 })
    .lean();

  const columns = [
    { header: 'Project Code', key: 'code', width: 16 },
    { header: 'Project Name', key: 'name', width: 28 },
    { header: 'Client', key: 'client', width: 22 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Manager', key: 'manager', width: 22 },
    { header: 'Team', key: 'team', width: 18 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Priority', key: 'priority', width: 14 },
    { header: 'Progress (%)', key: 'progress', width: 14 },
    { header: 'Budget (PKR)', key: 'budget', width: 18 },
    { header: 'Start Date', key: 'startDate', width: 16 },
    { header: 'End Date', key: 'endDate', width: 16 }
  ];

  const rows = projects.map((p) => ({
    code: p.code || '',
    name: p.name || '',
    client: p.clientId?.companyName || 'Internal',
    department: p.departmentId?.name || '',
    manager: p.managerId ? `${p.managerId.firstName || ''} ${p.managerId.lastName || ''}`.trim() : '',
    team: p.teamId?.name || 'Unassigned',
    status: p.status || 'draft',
    priority: p.priority || 'medium',
    progress: p.progress || 0,
    budget: p.budgetPaisa ? (p.budgetPaisa / 100).toFixed(2) : '0.00',
    startDate: formatDate(p.startDate),
    endDate: formatDate(p.endDate)
  }));

  if (format === 'csv') {
    const headerLine = columns.map((col) => sanitizeCsvCell(col.header)).join(',');
    const rowLines = rows.map((r) =>
      columns.map((col) => sanitizeCsvCell(r[col.key])).join(',')
    );
    const csvContent = [headerLine, ...rowLines].join('\r\n');

    return {
      buffer: Buffer.from(csvContent, 'utf-8'),
      mimetype: 'text/csv',
      filename: `projects_export_${Date.now()}.csv`
    };
  }

  // Excel (.xlsx) with Elvara Emerald headers
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HRM Enterprise Suite';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Projects Portfolio', {
    views: [{ showGridLines: true }]
  });

  worksheet.columns = columns;

  const headerRow = worksheet.getRow(1);
  headerRow.height = 26;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F5132' } // Dark Emerald Green
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  rows.forEach((rowData, idx) => {
    const row = worksheet.addRow(rowData);
    row.height = 20;
    row.font = { size: 9 };
    row.alignment = { vertical: 'middle' };

    if (idx % 2 === 1) {
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' } // Slate-50 zebra stripe
      };
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();

  return {
    buffer: Buffer.from(buffer),
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: `projects_export_${Date.now()}.xlsx`
  };
};

/**
 * Exports Tasks to styled Excel or CSV.
 */
export const exportTasks = async ({
  format = 'xlsx',
  projectId,
  status,
  user,
  scope = 'all'
}) => {
  // Scoped project lookup
  const projectFilter = await buildProjectScopeFilter({ user, scope });
  const scopedProjects = await Project.find(projectFilter).select('_id').lean();
  const scopedProjectIds = scopedProjects.map((p) => p._id);

  const taskFilter = {
    isDeleted: false,
    projectId: { $in: scopedProjectIds }
  };

  if (projectId) {
    taskFilter.projectId = projectId;
  }
  if (status) {
    taskFilter.status = status;
  }

  const tasks = await Task.find(taskFilter)
    .populate('projectId', 'name code')
    .populate('milestoneId', 'name code')
    .populate('assigneeIds', 'name firstName lastName email employeeCode')
    .populate('reporterId', 'firstName lastName email')
    .sort({ createdAt: -1 })
    .lean();

  const columns = [
    { header: 'Task Code', key: 'taskCode', width: 16 },
    { header: 'Task Title', key: 'title', width: 30 },
    { header: 'Project Code', key: 'projectCode', width: 16 },
    { header: 'Project Name', key: 'projectName', width: 24 },
    { header: 'Milestone', key: 'milestone', width: 20 },
    { header: 'Assignees', key: 'assignees', width: 28 },
    { header: 'Reporter', key: 'reporter', width: 22 },
    { header: 'Stage', key: 'status', width: 16 },
    { header: 'Priority', key: 'priority', width: 14 },
    { header: 'Progress (%)', key: 'progress', width: 14 },
    { header: 'Estimated Hours', key: 'estimatedHours', width: 16 },
    { header: 'Due Date', key: 'dueDate', width: 16 }
  ];

  const rows = tasks.map((t) => ({
    taskCode: t.taskCode || '',
    title: t.title || '',
    projectCode: t.projectId?.code || '',
    projectName: t.projectId?.name || '',
    milestone: t.milestoneId?.name || 'General',
    assignees: (t.assigneeIds || [])
      .map((a) => a.name || `${a.firstName || ''} ${a.lastName || ''}`.trim() || a.email)
      .join(', '),
    reporter: t.reporterId ? `${t.reporterId.firstName || ''} ${t.reporterId.lastName || ''}`.trim() : '',
    status: t.status || 'todo',
    priority: t.priority || 'medium',
    progress: t.progress || 0,
    estimatedHours: t.estimatedHours || 0,
    dueDate: formatDate(t.dueDate)
  }));

  if (format === 'csv') {
    const headerLine = columns.map((col) => sanitizeCsvCell(col.header)).join(',');
    const rowLines = rows.map((r) =>
      columns.map((col) => sanitizeCsvCell(r[col.key])).join(',')
    );
    const csvContent = [headerLine, ...rowLines].join('\r\n');

    return {
      buffer: Buffer.from(csvContent, 'utf-8'),
      mimetype: 'text/csv',
      filename: `tasks_export_${Date.now()}.csv`
    };
  }

  // Excel (.xlsx)
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HRM Enterprise Suite';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Task Master Sheet', {
    views: [{ showGridLines: true }]
  });

  worksheet.columns = columns;

  const headerRow = worksheet.getRow(1);
  headerRow.height = 26;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F5132' } // Dark Emerald
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  rows.forEach((rowData, idx) => {
    const row = worksheet.addRow(rowData);
    row.height = 20;
    row.font = { size: 9 };
    row.alignment = { vertical: 'middle' };

    if (idx % 2 === 1) {
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' }
      };
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();

  return {
    buffer: Buffer.from(buffer),
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: `tasks_export_${Date.now()}.xlsx`
  };
};
