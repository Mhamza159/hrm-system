/**
 * @file dataExchange.controller.js
 * @description Controller Handlers for Projects and Tasks Import/Export.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Layer: Controller Layer (Streaming Document Transmissions & Multi-part Uploads)
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';
import * as exportService from './export.service.js';
import * as importService from './import.service.js';

export const exportProjects = asyncHandler(async (req, res) => {
  const { format = 'xlsx', status, departmentId, teamId } = req.query;

  const { buffer, mimetype, filename } = await exportService.exportProjects({
    format,
    status,
    departmentId,
    teamId,
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.setHeader('Content-Type', mimetype);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
});

export const exportTasks = asyncHandler(async (req, res) => {
  const { format = 'xlsx', projectId, status } = req.query;

  const { buffer, mimetype, filename } = await exportService.exportTasks({
    format,
    projectId,
    status,
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.setHeader('Content-Type', mimetype);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
});

export const getProjectImportTemplate = asyncHandler(async (req, res) => {
  const { format = 'xlsx' } = req.query;

  const { buffer, mimetype, filename } = await importService.generateProjectImportTemplate(format);

  res.setHeader('Content-Type', mimetype);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
});

export const getTaskImportTemplate = asyncHandler(async (req, res) => {
  const { format = 'xlsx' } = req.query;

  const { buffer, mimetype, filename } = await importService.generateTaskImportTemplate(format);

  res.setHeader('Content-Type', mimetype);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
});

export const importProjects = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer) {
    throw new ApiError(400, 'Import file (.xlsx or .csv) is required');
  }

  const result = await importService.importProjects({
    buffer: req.file.buffer,
    mimetype: req.file.mimetype,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: result,
    message: `Projects import completed: ${result.importedCount} created, ${result.failedCount} errors.`
  });
});

export const importTasks = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer) {
    throw new ApiError(400, 'Import file (.xlsx or .csv) is required');
  }

  const result = await importService.importTasks({
    buffer: req.file.buffer,
    mimetype: req.file.mimetype,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: result,
    message: `Tasks import completed: ${result.importedCount} created, ${result.failedCount} errors.`
  });
});
