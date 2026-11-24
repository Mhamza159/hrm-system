/**
 * @file milestone.validation.js
 * @description Zod Validation Schemas for Project Milestones.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 */

import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId format');

export const projectParamSchema = z.object({
  params: z.object({
    projectId: objectIdSchema
  })
});

export const milestoneParamSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
});

export const createMilestoneSchema = z.object({
  params: z.object({
    projectId: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2, 'Milestone name must be at least 2 characters').max(150),
    code: z
      .string()
      .trim()
      .min(2, 'Milestone code must be at least 2 characters')
      .max(30)
      .transform((val) => val.toUpperCase()),
    description: z.string().trim().max(2000).optional().default(''),
    dueDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).or(z.date()),
    order: z.number().int().min(0).optional().default(0)
  })
});

export const updateMilestoneSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2).max(150).optional(),
    code: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .transform((val) => val.toUpperCase())
      .optional(),
    description: z.string().trim().max(2000).optional(),
    dueDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).or(z.date()).optional(),
    status: z.enum(['pending', 'in_progress', 'achieved', 'missed']).optional(),
    order: z.number().int().min(0).optional(),
    achievedAt: z.string().datetime().or(z.date()).nullable().optional()
  })
});
