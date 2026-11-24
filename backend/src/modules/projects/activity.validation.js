/**
 * @file activity.validation.js
 * @description Zod Validation Schemas for Project, Task, and Team Activity Streams.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-07)
 */

import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId format');

export const queryActivitySchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  query: z.object({
    page: z.coerce.number().int().positive().optional().default(1),
    limit: z.coerce.number().int().positive().max(100).optional().default(50),
    action: z.string().trim().optional(),
    category: z.string().trim().optional()
  }).optional()
});
