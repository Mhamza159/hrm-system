/**
 * @file template.validation.js
 * @description Zod validation schemas for Project and Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Layer: Validation Middleware (Zod)
 * - Middleware contract: validate expects { body, params, query }
 */

import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
export const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid ObjectId format');

const templateMilestoneSchema = z.object({
  name: z.string().trim().min(2, 'Milestone name must be at least 2 characters').max(120),
  dayOffset: z.coerce.number().min(0, 'Day offset cannot be negative').default(0),
  description: z.string().trim().optional().default('')
});

const templateSubtaskSchema = z.object({
  title: z.string().trim().min(2, 'Subtask title must be at least 2 characters').max(150),
  description: z.string().trim().optional().default('')
});

const templateTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title must be at least 2 characters').max(150),
  description: z.string().trim().optional().default(''),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  dayOffset: z.coerce.number().min(0).default(0),
  durationDays: z.coerce.number().min(1).default(7),
  estimatedHours: z.coerce.number().min(0).default(0),
  milestoneName: z.string().trim().optional().default(''),
  subtasks: z.array(templateSubtaskSchema).optional().default([])
});

export const createTemplateSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Template name must be at least 2 characters').max(150),
    code: z.string().trim().max(40).optional(),
    description: z.string().trim().optional().default(''),
    type: z.enum(['project', 'task']).default('project'),
    category: z.string().trim().optional().default('General'),
    scope: z.enum(['global', 'department', 'team']).default('global'),
    departmentId: objectIdSchema.nullable().optional(),
    teamId: objectIdSchema.nullable().optional(),
    projectData: z
      .object({
        defaultDurationDays: z.coerce.number().min(1).default(30),
        estimatedHours: z.coerce.number().min(0).default(0),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
        milestones: z.array(templateMilestoneSchema).optional().default([]),
        tasks: z.array(templateTaskSchema).optional().default([])
      })
      .optional()
      .default({}),
    taskData: z
      .object({
        priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
        estimatedHours: z.coerce.number().min(0).default(0),
        subtasks: z.array(templateSubtaskSchema).optional().default([]),
        checklist: z.array(z.string().trim()).optional().default([])
      })
      .optional()
      .default({}),
    tags: z.array(z.string().trim()).optional().default([]),
    isActive: z.boolean().optional().default(true)
  })
});

export const updateTemplateSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2).max(150).optional(),
    code: z.string().trim().max(40).optional(),
    description: z.string().trim().optional(),
    type: z.enum(['project', 'task']).optional(),
    category: z.string().trim().optional(),
    scope: z.enum(['global', 'department', 'team']).optional(),
    departmentId: objectIdSchema.nullable().optional(),
    teamId: objectIdSchema.nullable().optional(),
    projectData: z
      .object({
        defaultDurationDays: z.coerce.number().min(1).optional(),
        estimatedHours: z.coerce.number().min(0).optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
        milestones: z.array(templateMilestoneSchema).optional(),
        tasks: z.array(templateTaskSchema).optional()
      })
      .optional(),
    taskData: z
      .object({
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
        estimatedHours: z.coerce.number().min(0).optional(),
        subtasks: z.array(templateSubtaskSchema).optional(),
        checklist: z.array(z.string().trim()).optional()
      })
      .optional(),
    tags: z.array(z.string().trim()).optional(),
    isActive: z.boolean().optional()
  })
});

export const templateParamSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
});

export const instantiateProjectSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(150),
    code: z.string().trim().max(30).optional(),
    clientId: objectIdSchema,
    departmentId: objectIdSchema,
    teamId: objectIdSchema.nullable().optional(),
    managerId: objectIdSchema,
    startDate: z.string().min(10, 'Valid start date (YYYY-MM-DD) is required'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
    description: z.string().trim().optional().default('')
  })
});

export const instantiateTaskSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    projectId: objectIdSchema,
    title: z.string().trim().min(2).max(150).optional(),
    teamId: objectIdSchema.nullable().optional(),
    milestoneId: objectIdSchema.nullable().optional(),
    assignees: z.array(objectIdSchema).optional().default([]),
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional()
  })
});

export const saveProjectAsTemplateSchema = z.object({
  params: z.object({
    projectId: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2, 'Template name is required').max(150),
    category: z.string().trim().optional().default('General'),
    scope: z.enum(['global', 'department', 'team']).default('global'),
    description: z.string().trim().optional().default('')
  })
});

export const saveTaskAsTemplateSchema = z.object({
  params: z.object({
    taskId: objectIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2, 'Template name is required').max(150),
    category: z.string().trim().optional().default('General'),
    scope: z.enum(['global', 'department', 'team']).default('global'),
    description: z.string().trim().optional().default('')
  })
});
