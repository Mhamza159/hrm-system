/**
 * @file milestone.routes.js
 * @description Express routes for Project Milestones.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Middleware Hierarchy: authenticate -> checkPermission -> validate -> controller
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as milestoneController from './milestone.controller.js';
import {
  createMilestoneSchema,
  updateMilestoneSchema,
  milestoneParamSchema,
  projectParamSchema
} from './milestone.validation.js';

export const milestoneRouter = Router({ mergeParams: true });

// Mounted at /api/v1: scope auth to own prefixes so later public routes stay reachable
milestoneRouter.use(['/projects', '/milestones'], authenticate);

// List milestones under a project
milestoneRouter.get(
  '/projects/:projectId/milestones',
  checkPermission('project.view'),
  validate(projectParamSchema),
  milestoneController.getMilestones
);

// Create milestone under a project
milestoneRouter.post(
  '/projects/:projectId/milestones',
  checkPermission('project.manage'),
  validate(createMilestoneSchema),
  milestoneController.createMilestone
);

// Get single milestone
milestoneRouter.get(
  '/milestones/:id',
  checkPermission('project.view'),
  validate(milestoneParamSchema),
  milestoneController.getMilestoneById
);

// Update milestone
milestoneRouter.put(
  '/milestones/:id',
  checkPermission('project.manage'),
  validate(updateMilestoneSchema),
  milestoneController.updateMilestone
);

// Delete milestone
milestoneRouter.delete(
  '/milestones/:id',
  checkPermission('project.manage'),
  validate(milestoneParamSchema),
  milestoneController.deleteMilestone
);

export default milestoneRouter;
