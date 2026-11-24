/**
 * @file globalSearch.controller.js
 * @description Controller Handlers for Unified Cross-Entity Search.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import * as globalSearchService from './globalSearch.service.js';

export const handleGlobalSearch = asyncHandler(async (req, res) => {
  const result = await globalSearchService.globalSearch({
    ...req.query,
    user: req.user
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Unified search results retrieved successfully'));
});
