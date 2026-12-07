/**
 * @file attrition.routes.js
 * @description Attrition Prediction (M17) routes, mounted at /attrition.
 * attrition.view: read scores, trends, insight, actions. attrition.manage: recalculate, write
 * actions, regenerate insight; model settings and backtest also need scope 'all' (checked in service).
 */

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as c from './attrition.controller.js';
import * as v from './attrition.validation.js';

const limiter = (max, message) =>
  rateLimit({ windowMs: 5 * 60 * 1000, max, message: { success: false, message }, standardHeaders: true, legacyHeaders: false });

const calculateLimiter = limiter(10, 'Too many recalculation requests. Please wait a few minutes.');
const insightLimiter = limiter(30, 'Too many AI insight requests. Please wait a few minutes.');

const view = checkPermission('attrition.view', 'Attrition');
const manage = checkPermission('attrition.manage', 'Attrition');

const router = Router();
router.use(authenticate);

router.post('/calculate', calculateLimiter, manage, c.recalculateScores);
router.get('/summary', view, c.getSummary);
router.get('/departments', view, c.getDepartmentAnalytics);
router.get('/trends', view, validate(v.trendsQuerySchema), c.getTrends);

router.get('/scores', view, validate(v.getAttritionQuerySchema), c.getScores);
router.get('/scores/:id', view, validate(v.idParamSchema), c.getScoreById);
router.get('/scores/:id/insight', insightLimiter, view, validate(v.insightSchema), c.getInsight);
router.post('/scores/:id/insight', insightLimiter, manage, validate(v.insightSchema), c.regenerateInsight);
router.post('/scores/:id/actions', manage, validate(v.createActionSchema), c.createAction);

router.get('/actions', view, validate(v.listActionsSchema), c.listActions);
router.patch('/actions/:id', manage, validate(v.updateActionSchema), c.updateAction);
router.get('/owners', manage, c.listOwners);

router.get('/model', manage, c.getModel);
router.put('/model', manage, validate(v.modelSchema), c.updateModel);
router.get('/backtest', manage, c.getBacktest);

// Legacy notes API (now backed by retention actions)
router.post('/:id/notes', manage, validate(v.addRetentionNoteSchema), c.addNote);
router.get('/:id/notes', view, validate(v.idParamSchema), c.getNotes);

export default router;
