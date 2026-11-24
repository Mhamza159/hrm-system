/**
 * @file template.routes.js
 * @description Express routing for Project & Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Layer: HTTP Routing Layer
 * - Security: Protected by authenticate and checkPermission.
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as templateController from './template.controller.js';
import * as templateValidation from './template.validation.js';

const router = Router();

// Apply authentication to all template routes
router.use(authenticate);

// Template CRUD
router.post(
  '/',
  checkPermission('project.manage', 'Project'),
  validate(templateValidation.createTemplateSchema),
  templateController.createTemplateHandler
);

router.get(
  '/',
  checkPermission('project.view', 'Project'),
  templateController.getTemplatesHandler
);

router.get(
  '/:id',
  checkPermission('project.view', 'Project'),
  validate(templateValidation.templateParamSchema),
  templateController.getTemplateByIdHandler
);

router.put(
  '/:id',
  checkPermission('project.manage', 'Project'),
  validate(templateValidation.updateTemplateSchema),
  templateController.updateTemplateHandler
);

router.delete(
  '/:id',
  checkPermission('project.manage', 'Project'),
  validate(templateValidation.templateParamSchema),
  templateController.deleteTemplateHandler
);

// Instantiation endpoints
router.post(
  '/:id/instantiate-project',
  checkPermission('project.manage', 'Project'),
  validate(templateValidation.instantiateProjectSchema),
  templateController.instantiateProjectHandler
);

router.post(
  '/:id/instantiate-task',
  checkPermission('task.manage', 'Task'),
  validate(templateValidation.instantiateTaskSchema),
  templateController.instantiateTaskHandler
);

// Save as Template shortcuts
router.post(
  '/from-project/:projectId',
  checkPermission('project.manage', 'Project'),
  validate(templateValidation.saveProjectAsTemplateSchema),
  templateController.saveProjectAsTemplateHandler
);

router.post(
  '/from-task/:taskId',
  checkPermission('task.manage', 'Task'),
  validate(templateValidation.saveTaskAsTemplateSchema),
  templateController.saveTaskAsTemplateHandler
);

export default router;
