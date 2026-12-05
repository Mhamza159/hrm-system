/**
 * @file project.validation.js
 * @description Zod Validation Schemas for Module M22 Projects & Timesheets.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Rows 22.1 to 22.7)
 * - Validation Pipeline: Request parameters, query filters, and body payloads.
 */

import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId format');

export const paramIdSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
});

// =========================================================================
// ROW 22.1: CLIENTS & PROJECTS SCHEMAS
// =========================================================================

export const createClientSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Contact name must be at least 2 characters').max(100),
    companyName: z.string().trim().min(2, 'Company name must be at least 2 characters').max(150),
    email: z.string().trim().email('Invalid email address format'),
    phone: z.string().trim().max(30).optional().default(''),
    address: z.string().trim().max(300).optional().default(''),
    currency: z.enum(['PKR', 'USD', 'EUR', 'GBP', 'AED']).default('PKR')
  })
});

export const updateClientSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    companyName: z.string().trim().min(2).max(150).optional(),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().max(30).optional(),
    address: z.string().trim().max(300).optional(),
    currency: z.enum(['PKR', 'USD', 'EUR', 'GBP', 'AED']).optional()
  })
});

export const projectMemberItemSchema = z.object({
  employeeId: objectIdSchema,
  projectRole: z.enum(['Developer', 'Lead', 'QA', 'Designer', 'DevOps', 'Consultant']).default('Developer'),
  customHourlyRatePaisa: z.number().int().min(0).default(0)
});

const validateDateRange = (data) => {
  if (data.startDate && data.endDate) {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
      return end >= start;
    }
  }
  return true;
};

export const createProjectSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(150),
    code: z
      .string()
      .trim()
      .max(30)
      .transform((val) => val.toUpperCase())
      .optional()
      .or(z.literal('')),
    description: z.string().trim().max(1000).optional().default(''),
    clientId: objectIdSchema,
    departmentId: objectIdSchema,
    teamId: objectIdSchema.nullable().optional(),
    managerId: objectIdSchema,
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    progress: z.number().min(0).max(100).optional().default(0),
    progressMode: z.enum(['auto', 'manual']).default('auto'),
    billingType: z.enum(['hourly', 'fixed', 'non_billable']).default('hourly'),
    currency: z.enum(['PKR', 'USD', 'EUR', 'GBP', 'AED']).default('PKR'),
    hourlyBillingRatePaisa: z.number().int().min(0, 'Hourly billing rate in paisa cannot be negative').default(0),
    budgetPaisa: z.number().int().min(0, 'Budget in paisa cannot be negative').default(0),
    status: z.enum(['draft', 'planning', 'active', 'in_progress', 'on_hold', 'completed', 'cancelled', 'archived']).default('active'),
    startDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    endDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    members: z.array(projectMemberItemSchema).optional().default([])
  }).refine(validateDateRange, {
    message: 'End date cannot be earlier than start date',
    path: ['endDate']
  })
});

export const updateProjectSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    name: z.string().trim().min(2).max(150).optional(),
    code: z
      .string()
      .trim()
      .max(30)
      .transform((val) => val.toUpperCase())
      .optional(),
    description: z.string().trim().max(1000).optional(),
    clientId: objectIdSchema.optional(),
    departmentId: objectIdSchema.optional(),
    teamId: objectIdSchema.nullable().optional(),
    managerId: objectIdSchema.optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
    progress: z.number().min(0).max(100).optional(),
    progressMode: z.enum(['auto', 'manual']).optional(),
    billingType: z.enum(['hourly', 'fixed', 'non_billable']).optional(),
    currency: z.enum(['PKR', 'USD', 'EUR', 'GBP', 'AED']).optional(),
    hourlyBillingRatePaisa: z.number().int().min(0).optional(),
    budgetPaisa: z.number().int().min(0).optional(),
    status: z.enum(['draft', 'planning', 'active', 'in_progress', 'on_hold', 'completed', 'cancelled', 'archived']).optional(),
    startDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable(),
    endDate: z.string().datetime().optional().nullable().or(z.date()).optional().nullable()
  }).refine(validateDateRange, {
    message: 'End date cannot be earlier than start date',
    path: ['endDate']
  })
});

export const assignProjectTeamSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    teamId: objectIdSchema.nullable().optional(),
    reason: z.string().trim().max(500).optional().default('')
  })
});

export const archiveProjectSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().max(500).optional().default('')
    })
    .optional()
});

export const restoreProjectSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().max(500).optional().default('')
    })
    .optional()
});

// =========================================================================
// ROW 22.2: PROJECT MEMBERS ASSIGNMENT SCHEMA
// =========================================================================

export const assignProjectMembersSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    members: z.array(projectMemberItemSchema)
  })
});

// =========================================================================
// ROW 22.3: TIMESHEET LOGGING SCHEMA
// =========================================================================

export const logTimesheetSchema = z.object({
  body: z.object({
    projectId: objectIdSchema,
    taskId: objectIdSchema.nullable().optional(),
    date: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid calendar date format' }),
    hours: z
      .number()
      .min(0.25, 'Minimum logged duration is 0.25 hours (15 mins)')
      .max(24.0, 'Daily logged duration cannot exceed 24.0 hours')
      .refine((h) => Number.isInteger(h * 100), { message: 'Hours must have at most 2 decimal places' }),
    taskDescription: z.string().trim().min(3, 'Task description must be at least 3 characters').max(1000),
    isBillable: z.boolean().default(true)
  })
});

export const updateTimesheetSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    hours: z.number().min(0.25).max(24.0).optional(),
    taskDescription: z.string().trim().min(3).max(1000).optional(),
    isBillable: z.boolean().optional(),
    taskId: objectIdSchema.optional(),
    date: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid calendar date format' }).optional()
  })
});

// =========================================================================
// ROW 22.4: TIMESHEET SUBMISSION & APPROVAL SCHEMA
// =========================================================================

export const submitWeekTimesheetSchema = z.object({
  body: z.object({
    weekStartDate: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid week start date' })
  })
});

export const decideTimesheetSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    decision: z.enum(['approved', 'rejected']),
    rejectionReason: z.string().trim().max(500).optional()
  }).refine(
    (data) => {
      if (data.decision === 'rejected') {
        return Boolean(data.rejectionReason && data.rejectionReason.length >= 3);
      }
      return true;
    },
    { message: 'Rejection reason of at least 3 characters is mandatory when rejecting a timesheet', path: ['rejectionReason'] }
  )
});

export const batchDecideTimesheetSchema = z.object({
  body: z.object({
    ids: z.array(objectIdSchema).min(1, 'At least one timesheet entry must be selected'),
    decision: z.enum(['approved', 'rejected']),
    rejectionReason: z.string().trim().max(1000).optional()
  }).refine(
    (data) => {
      if (data.decision === 'rejected') {
        return Boolean(data.rejectionReason && data.rejectionReason.length >= 3);
      }
      return true;
    },
    { message: 'Rejection reason of at least 3 characters is mandatory when rejecting timesheets', path: ['rejectionReason'] }
  )
});

// =========================================================================
// ROW 22.7: COMPLIANCE REMINDER SCHEMA
// =========================================================================

const dateQuery = z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid date' });

export const decidedTimesheetsQuerySchema = z.object({
  query: z.object({
    status: z.enum(['approved', 'rejected', 'all']).optional(),
    employeeId: objectIdSchema.optional(),
    departmentId: objectIdSchema.optional(),
    from: dateQuery.optional(),
    to: dateQuery.optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional()
  }).passthrough()
});

export const complianceTrendQuerySchema = z.object({
  query: z.object({
    weeks: z.coerce.number().int().min(1).max(26).optional(),
    departmentId: objectIdSchema.optional()
  }).passthrough()
});

export const remindMissingSchema = z.object({
  body: z.object({
    weekStartDate: z.string().refine((val) => !isNaN(Date.parse(val)), { message: 'Invalid week start date' }),
    employeeIds: z.array(objectIdSchema).optional()
  })
});

