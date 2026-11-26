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

export const deliverableItemSchema = z.object({
  title: z.string().trim().min(1, 'Deliverable title cannot be empty').max(200),
  isCompleted: z.boolean().default(false),
  completedAt: z.string().datetime().or(z.date()).nullable().optional()
});

const validateMilestoneDates = (data) => {
  if (data.startDate && data.dueDate) {
    const s = new Date(data.startDate);
    const d = new Date(data.dueDate);
    if (!isNaN(s.getTime()) && !isNaN(d.getTime())) {
      return d >= s;
    }
  }
  return true;
};

export const createMilestoneSchema = z.object({
  params: z.object({
    projectId: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2, 'Milestone name must be at least 2 characters').max(150),
    code: z
      .string()
      .trim()
      .max(30)
      .transform((val) => val.toUpperCase())
      .optional()
      .or(z.literal('')),
    description: z.string().trim().max(2000).optional().default(''),
    ownerId: objectIdSchema.nullable().optional(),
    startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).or(z.date()).nullable().optional(),
    dueDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).or(z.date()),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    order: z.number().int().min(0).optional().default(0),
    deliverables: z.array(deliverableItemSchema).optional().default([]),
    dependencies: z.array(objectIdSchema).optional().default([])
  }).refine(validateMilestoneDates, {
    message: 'Target due date cannot be earlier than start date',
    path: ['dueDate']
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
      .max(30)
      .transform((val) => val.toUpperCase())
      .optional(),
    description: z.string().trim().max(2000).optional(),
    ownerId: objectIdSchema.nullable().optional(),
    startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).or(z.date()).nullable().optional(),
    dueDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).or(z.date()).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
    status: z.enum(['pending', 'in_progress', 'achieved', 'missed']).optional(),
    order: z.number().int().min(0).optional(),
    achievedAt: z.string().datetime().or(z.date()).nullable().optional(),
    deliverables: z.array(deliverableItemSchema).optional(),
    dependencies: z.array(objectIdSchema).optional()
  }).refine(validateMilestoneDates, {
    message: 'Target due date cannot be earlier than start date',
    path: ['dueDate']
  })
});
