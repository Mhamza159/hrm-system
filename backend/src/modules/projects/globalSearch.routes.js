/**
 * @file globalSearch.routes.js
 * @description Express Routes for Unified Cross-Entity Search.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import * as globalSearchController from './globalSearch.controller.js';
import { globalSearchSchema } from './globalSearch.validation.js';

export const globalSearchRouter = Router();

globalSearchRouter.use(authenticate);

globalSearchRouter.get(
  '/',
  validate(globalSearchSchema),
  globalSearchController.handleGlobalSearch
);
