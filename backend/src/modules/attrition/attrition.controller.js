/**
 * @file attrition.controller.js
 * @description HTTP handlers for Attrition Prediction (M17). Scope comes from checkPermission.
 */

import * as svc from './attrition.service.js';
import { ApiResponse } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

const ok = (res, data, message, status = 200, meta) => res.status(status).json(new ApiResponse(status, data, message, meta));
const scope = (req) => req.permissionScope || 'own';

export const getScores = asyncHandler(async (req, res) => {
  const { scores, pagination } = await svc.getAttritionScores(req.query || {}, req.user, scope(req));
  return ok(res, scores, 'Attrition risk scores retrieved.', 200, pagination);
});

export const getScoreById = asyncHandler(async (req, res) =>
  ok(res, await svc.getAttritionScoreById(req.params.id, req.user, scope(req)), 'Employee risk profile retrieved.'));

export const recalculateScores = asyncHandler(async (req, res) =>
  ok(res, await svc.recalculate({ user: req.user, scope: scope(req) }), 'Attrition risk recalculated.'));

export const getSummary = asyncHandler(async (req, res) =>
  ok(res, await svc.getSummary(req.user, scope(req)), 'Attrition summary retrieved.'));

export const getDepartmentAnalytics = asyncHandler(async (req, res) =>
  ok(res, await svc.getDepartmentRiskAnalytics(req.user, scope(req)), 'Department attrition analytics retrieved.'));

export const getTrends = asyncHandler(async (req, res) =>
  ok(res, await svc.getTrends(req.query || {}, req.user, scope(req)), 'Risk trend retrieved.'));

export const getInsight = asyncHandler(async (req, res) =>
  ok(res, await svc.getInsight(req.params.id, req.user, scope(req)), 'AI insight retrieved.'));

export const regenerateInsight = asyncHandler(async (req, res) =>
  ok(res, await svc.getInsight(req.params.id, req.user, scope(req), { force: true }), 'AI insight regenerated.'));

export const listActions = asyncHandler(async (req, res) => {
  const { actions, pagination } = await svc.listActions(req.query || {}, req.user, scope(req));
  return ok(res, actions, 'Retention actions retrieved.', 200, pagination);
});

export const createAction = asyncHandler(async (req, res) =>
  ok(res, await svc.createAction(req.params.id, req.body, req.user, scope(req)), 'Retention action created.', 201));

export const updateAction = asyncHandler(async (req, res) =>
  ok(res, await svc.updateAction(req.params.id, req.body, req.user, scope(req)), 'Retention action updated.'));

export const listOwners = asyncHandler(async (req, res) => ok(res, await svc.listOwners(), 'Owners retrieved.'));

export const getModel = asyncHandler(async (req, res) => ok(res, await svc.getModelSettings(scope(req)), 'Model settings retrieved.'));

export const updateModel = asyncHandler(async (req, res) =>
  ok(res, await svc.updateModelSettings(req.body, req.user, scope(req)), 'Model settings saved. Recalculate to apply them.'));

export const getBacktest = asyncHandler(async (req, res) => ok(res, await svc.getBacktest(scope(req)), 'Backtest computed.'));

export const addNote = asyncHandler(async (req, res) =>
  ok(res, await svc.addRetentionNote(req.params.id, req.body, req.user, scope(req)), 'Retention note logged.', 201));

export const getNotes = asyncHandler(async (req, res) =>
  ok(res, await svc.getRetentionNotes(req.params.id, req.user, scope(req)), 'Retention notes retrieved.'));
