/**
 * @file globalSearch.validation.js
 * @description Zod Validation Schemas for Unified Cross-Entity Search.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 */

import { z } from 'zod';

export const globalSearchSchema = z.object({
  query: z.object({
    q: z.string().trim().min(2, 'Search query must be at least 2 characters').max(100),
    type: z.enum(['all', 'projects', 'tasks', 'teams', 'members']).optional().default('all'),
    limit: z.coerce.number().int().positive().max(30).optional().default(10),
    page: z.coerce.number().int().positive().optional().default(1)
  })
});
