/**
 * @file team.routes.js
 * @description Express Routes for Team Management Endpoints.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Layer: Routing Layer (authenticate -> checkPermission -> validate -> controller)
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as teamController from './team.controller.js';
import * as departmentController from '../departments/department.controller.js';
import * as activityController from './activity.controller.js';
import { queryActivitySchema } from './activity.validation.js';
import {
  createTeamSchema,
  updateTeamSchema,
  teamMembershipSchema,
  archiveTeamSchema,
  paramIdSchema
} from './team.validation.js';

export const teamRouter = Router();

teamRouter.use(authenticate);

teamRouter.get(
  '/',
  checkPermission('team.view'),
  teamController.getTeams
);

teamRouter.get(
  '/my-teams',
  checkPermission('team.view'),
  teamController.getMyTeams
);

teamRouter.get(
  '/my-overview',
  checkPermission(['team.view', 'org.view']),
  teamController.getMyTeamOverview
);

// Delegate to departmentController.getMyTeam for historical Module M4 My Team view
teamRouter.get(
  '/my',
  checkPermission('org.view'),
  departmentController.getMyTeam
);

teamRouter.post(
  '/',
  checkPermission('team.manage'),
  validate(createTeamSchema),
  teamController.createTeam
);

teamRouter.get(
  '/:id',
  checkPermission('team.view'),
  validate(paramIdSchema),
  teamController.getTeamById
);

teamRouter.patch(
  '/:id',
  checkPermission('team.manage'),
  validate(updateTeamSchema),
  teamController.updateTeam
);

teamRouter.post(
  '/:id/membership',
  checkPermission('team.manage'),
  validate(teamMembershipSchema),
  teamController.manageTeamMembership
);

teamRouter.patch(
  '/:id/archive',
  checkPermission('team.manage'),
  validate(archiveTeamSchema),
  teamController.archiveTeam
);

teamRouter.patch(
  '/:id/restore',
  checkPermission('team.manage'),
  validate(paramIdSchema),
  teamController.restoreTeam
);

teamRouter.get(
  '/:id/dashboard',
  checkPermission('team.view'),
  validate(paramIdSchema),
  teamController.getTeamDashboard
);

teamRouter.get(
  '/:id/my-team-tasks',
  checkPermission('team.view'),
  validate(paramIdSchema),
  teamController.getMyTeamTasks
);

teamRouter.get(
  '/:id/activities',
  checkPermission('team.view'),
  validate(queryActivitySchema),
  activityController.getTeamActivities
);

export default teamRouter;
