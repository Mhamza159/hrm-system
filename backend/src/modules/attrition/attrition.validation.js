/**
 * @file attrition.validation.js
 * @description Zod schemas for Attrition Prediction (M17).
 */

import { z } from 'zod';
import { RETENTION_ACTION_TYPES } from '../../models/retentionAction.model.js';
import { SIGNALS } from './attrition.engine.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');
const optionalDate = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((v) => (v ? new Date(v) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), 'Invalid date');
const plainText = (max) => z.string().trim().max(max);

export const getAttritionQuerySchema = z.object({
  query: z
    .object({
      page: z.coerce.number().int().positive().default(1),
      limit: z.coerce.number().int().positive().max(100).default(10),
      departmentId: objectId.optional(),
      riskLevel: z.enum(['Low', 'Medium', 'High', 'Leaving']).optional(),
      search: z.string().trim().max(100).optional(),
      rising: z.enum(['true', 'false']).optional(),
      sortBy: z.enum(['riskScore', 'calculatedAt', 'employeeName', 'change']).default('riskScore'),
      sortOrder: z.enum(['asc', 'desc']).default('desc')
    })
    .optional()
});

export const idParamSchema = z.object({ params: z.object({ id: objectId }) });

export const trendsQuerySchema = z.object({
  query: z
    .object({
      employeeId: objectId.optional(),
      departmentId: objectId.optional(),
      weeks: z.coerce.number().int().min(4).max(52).optional()
    })
    .optional()
});

export const addRetentionNoteSchema = z.object({
  params: z.object({ id: objectId }).optional(),
  body: z.object({
    note: z
      .string({ required_error: 'Retention note is required' })
      .trim()
      .min(3, 'Retention note must be at least 3 characters')
      .max(1000, 'Retention note cannot exceed 1000 characters'),
    actionTaken: z
      .enum(RETENTION_ACTION_TYPES, { errorMap: () => ({ message: 'Invalid actionTaken category' }) })
      .default('One-on-One Wellness Check'),
    followUpDate: optionalDate
  })
});

export const createActionSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    type: z.enum(RETENTION_ACTION_TYPES).default('One-on-One Wellness Check'),
    note: z.string().trim().min(3, 'Describe the action in at least 3 characters').max(1000),
    ownerId: objectId.optional(),
    dueDate: optionalDate,
    source: z.enum(['manual', 'ai_plan']).optional()
  })
});

export const listActionsSchema = z.object({
  query: z
    .object({
      status: z.enum(['open', 'done', 'cancelled']).optional(),
      ownerId: objectId.optional(),
      employeeId: objectId.optional(),
      mine: z.enum(['true', 'false']).optional(),
      overdue: z.enum(['true', 'false']).optional(),
      page: z.coerce.number().int().positive().optional(),
      limit: z.coerce.number().int().positive().max(500).optional()
    })
    .optional()
});

export const updateActionSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      status: z.enum(['open', 'done', 'cancelled']).optional(),
      outcome: plainText(1000).optional(),
      note: plainText(1000).optional(),
      ownerId: objectId.optional(),
      dueDate: optionalDate
    })
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update')
});

export const modelSchema = z.object({
  body: z
    .object({
      weights: z.object(Object.fromEntries(SIGNALS.map(({ key }) => [key, z.number().int().min(0).max(60)]))),
      thresholds: z.object({ high: z.number().int().min(10).max(95), medium: z.number().int().min(5).max(90) })
    })
    .refine((b) => Object.values(b.weights).reduce((a, n) => a + n, 0) === 100, {
      message: 'Signal weights must add up to 100',
      path: ['weights']
    })
    .refine((b) => b.thresholds.high > b.thresholds.medium, {
      message: 'The High threshold must be above the Medium threshold',
      path: ['thresholds']
    })
});

export const insightSchema = z.object({ params: z.object({ id: objectId }) });
