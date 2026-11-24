/**
 * @file activity.routes.js
 * @description Standalone and direct routes for Project, Task, and Team Activity Streams.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-07)
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as activityController from './activity.controller.js';
import { queryActivitySchema } from './activity.validation.js';

export const activityRouter = Router();

activityRouter.use(authenticate);

activityRouter.get(
  '/projects/:id',
  checkPermission('project.view'),
  validate(queryActivitySchema),
  activityController.getProjectActivities
);

activityRouter.get(
  '/tasks/:id',
  checkPermission('task.view'),
  validate(queryActivitySchema),
  activityController.getTaskActivities
);

activityRouter.get(
  '/teams/:id',
  checkPermission('team.view'),
  validate(queryActivitySchema),
  activityController.getTeamActivities
);
