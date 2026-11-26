/**
 * @file analytics.controller.js
 * @description Controller Handler for Executive Projects & Teams Analytics.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Layer: Controller Layer (Extracts request parameters, delegates to service, standardized envelope)
 * - Standard Envelope: { success: true, statusCode: 200, data, message }
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import * as analyticsService from './analytics.service.js';

export const getProjectsDashboard = asyncHandler(async (req, res) => {
  const { timeframe, departmentId, teamId } = req.query;

  const data = await analyticsService.getProjectsDashboardMetrics({
    timeframe,
    departmentId,
    teamId,
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data,
    message: 'Executive projects analytics retrieved successfully.'
  });
});
