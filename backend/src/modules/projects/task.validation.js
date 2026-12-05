/**
 * @file task.validation.js
 * @description Zod Validation Schemas for Tasks, Subtasks, and Approval Workflows.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 */

import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId format');

export const paramIdSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
});

export const subtaskItemSchema = z.object({
  _id: objectIdSchema.optional(),
  title: z.string().trim().min(2, 'Subtask title must be at least 2 characters').max(200),
  isCompleted: z.boolean().optional().default(false),
  assigneeId: objectIdSchema.nullable().optional(),
  dueDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable()
});

export const createTaskSchema = z.object({
  body: z.object({
    title: z.string().trim().min(2, 'Task title must be at least 2 characters').max(200),
    taskCode: z
      .string()
      .trim()
      .max(30)
      .transform((v) => v.toUpperCase())
      .optional()
      .or(z.literal('')),
    description: z.string().trim().max(5000).optional().default(''),
    projectId: objectIdSchema,
    assigneeIds: z.array(objectIdSchema).optional().default([]),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    status: z.enum(['todo', 'in_progress', 'in_review', 'completed', 'blocked', 'cancelled']).default('todo'),
    startDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    dueDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    estimatedHours: z.number().min(0).optional().default(0),
    requiresApproval: z.boolean().optional().default(false),
    milestoneId: objectIdSchema.nullable().optional(),
    reviewerId: objectIdSchema.nullable().optional(),
    dependencies: z
      .array(
        z.object({
          taskId: objectIdSchema,
          type: z.enum(['FS', 'SS', 'FF', 'SF']).default('FS')
        })
      )
      .optional()
      .default([]),
    isRecurring: z.boolean().optional().default(false),
    recurrence: z
      .object({
        frequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly']).nullable().optional(),
        interval: z.number().int().min(1).optional().default(1),
        endDate: z.string().datetime().or(z.date()).nullable().optional(),
        nextRunDate: z.string().datetime().or(z.date()).nullable().optional()
      })
      .optional(),
    subtasks: z.array(subtaskItemSchema).optional().default([])
  }).refine((data) => {
    if (data.startDate && data.dueDate) {
      return new Date(data.dueDate) >= new Date(data.startDate);
    }
    return true;
  }, {
    message: 'Due date cannot be earlier than start date',
    path: ['dueDate']
  })
});

export const updateTaskSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    title: z.string().trim().min(2).max(200).optional(),
    taskCode: z
      .string()
      .trim()
      .max(30)
      .transform((v) => v.toUpperCase())
      .optional(),
    description: z.string().trim().max(5000).optional(),
    projectId: objectIdSchema.optional(),
    milestoneId: objectIdSchema.nullable().optional(),
    reviewerId: objectIdSchema.nullable().optional(),
    dependencies: z
      .array(
        z.object({
          taskId: objectIdSchema,
          type: z.enum(['FS', 'SS', 'FF', 'SF']).default('FS')
        })
      )
      .optional(),
    isRecurring: z.boolean().optional(),
    recurrence: z
      .object({
        frequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly']).nullable().optional(),
        interval: z.number().int().min(1).optional(),
        endDate: z.string().datetime().or(z.date()).nullable().optional(),
        nextRunDate: z.string().datetime().or(z.date()).nullable().optional()
      })
      .optional(),
    assigneeIds: z.array(objectIdSchema).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
    status: z.enum(['todo', 'in_progress', 'in_review', 'completed', 'blocked', 'cancelled']).optional(),
    startDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    dueDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    estimatedHours: z.number().min(0).optional(),
    actualHours: z.number().min(0).optional(),
    requiresApproval: z.boolean().optional(),
    subtasks: z.array(subtaskItemSchema).optional()
  }).refine((data) => {
    if (data.startDate && data.dueDate) {
      return new Date(data.dueDate) >= new Date(data.startDate);
    }
    return true;
  }, {
    message: 'Due date cannot be earlier than start date',
    path: ['dueDate']
  })
});

export const toggleSubtaskSchema = z.object({
  params: z.object({
    id: objectIdSchema,
    subtaskId: objectIdSchema
  }),
  body: z
    .object({
      isCompleted: z.boolean().optional()
    })
    .optional()
});

export const manageSubtasksSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    subtasks: z.array(subtaskItemSchema)
  })
});

export const submitReviewSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z
    .object({
      notes: z.string().trim().max(2000).optional().default(''),
      deliverables: z.array(z.string().trim()).optional().default([])
    })
    .optional()
});

export const approveTaskSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    approved: z.boolean(),
    notes: z.string().trim().max(1000).optional().default('')
  })
});

export const reviewDecisionSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z
    .object({
      decision: z.enum(['approve', 'changes_requested', 'reject']),
      notes: z.string().trim().max(2000).optional().default('')
    })
    .refine(
      (data) => {
        if (
          (data.decision === 'changes_requested' || data.decision === 'reject') &&
          (!data.notes || data.notes.trim().length === 0)
        ) {
          return false;
        }
        return true;
      },
      {
        message: 'Feedback notes are required when requesting changes or rejecting a task.',
        path: ['notes']
      }
    )
});
