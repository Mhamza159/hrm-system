/**
 * @file analytics.routes.js
 * @description Express Routes for Projects Analytics & Intelligence Dashboard.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Middleware Hierarchy: authenticate -> checkPermission -> controller
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import * as analyticsController from './analytics.controller.js';

export const analyticsRouter = Router();

analyticsRouter.use(authenticate);

// Executive 6-Widget Dashboard Endpoint
analyticsRouter.get(
  '/dashboard',
  checkPermission('project.view'),
  analyticsController.getProjectsDashboard
);

export default analyticsRouter;
