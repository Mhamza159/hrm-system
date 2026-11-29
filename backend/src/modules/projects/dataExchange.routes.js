/**
 * @file dataExchange.routes.js
 * @description Express Routes for Project & Task Export/Import Services.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Middleware Hierarchy: authenticate -> checkPermission -> multer -> controller
 * - Import Permission: Strictly gated to 'project.manage' / 'task.manage'
 */

import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import * as dataExchangeController from './dataExchange.controller.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

export const dataExchangeRouter = Router();

// Mounted at /api/v1: scope auth to own prefixes so later public routes (careers, signed downloads) stay reachable
dataExchangeRouter.use(['/projects', '/tasks'], authenticate);

// ---------------------------------------------------------------------------
// 1. PROJECT EXPORT & IMPORT
// ---------------------------------------------------------------------------
dataExchangeRouter.get(
  '/projects/export',
  checkPermission('project.view'),
  dataExchangeController.exportProjects
);

dataExchangeRouter.get(
  '/projects/import/template',
  checkPermission('project.manage'),
  dataExchangeController.getProjectImportTemplate
);

dataExchangeRouter.post(
  '/projects/import',
  checkPermission('project.manage'),
  upload.single('file'),
  dataExchangeController.importProjects
);

// ---------------------------------------------------------------------------
// 2. TASK EXPORT & IMPORT
// ---------------------------------------------------------------------------
dataExchangeRouter.get(
  '/tasks/export',
  checkPermission('task.view'),
  dataExchangeController.exportTasks
);

dataExchangeRouter.get(
  '/tasks/import/template',
  checkPermission('task.manage'),
  dataExchangeController.getTaskImportTemplate
);

dataExchangeRouter.post(
  '/tasks/import',
  checkPermission('task.manage'),
  upload.single('file'),
  dataExchangeController.importTasks
);

export default dataExchangeRouter;
