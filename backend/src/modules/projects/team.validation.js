/**
 * @file team.validation.js
 * @description Zod Validation Schemas for Team Management APIs.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Layer: Validation Middleware (Zod)
 */

import { z } from 'zod';

const mongoIdRegex = /^[0-9a-fA-F]{24}$/;
const mongoIdSchema = z.string().regex(mongoIdRegex, 'Invalid MongoDB ObjectId identifier');

export const createTeamSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Team name must be at least 2 characters').max(120, 'Team name cannot exceed 120 characters'),
    code: z.string().trim().min(2, 'Team code must be at least 2 characters').max(30, 'Team code cannot exceed 30 characters').toUpperCase(),
    description: z.string().trim().max(1000, 'Description cannot exceed 1000 characters').optional().default(''),
    departmentId: mongoIdSchema,
    leaderId: mongoIdSchema,
    members: z.array(
      z.object({
        employeeId: mongoIdSchema,
        role: z.enum(['Member', 'Lead', 'Senior', 'Specialist']).optional().default('Member')
      })
    ).optional().default([])
  })
});

export const updateTeamSchema = z.object({
  params: z.object({
    id: mongoIdSchema
  }),
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    leaderId: mongoIdSchema.optional()
  })
});

export const teamMembershipSchema = z.object({
  params: z.object({
    id: mongoIdSchema
  }),
  body: z.object({
    action: z.enum(['add', 'remove', 'role_changed']),
    employeeId: mongoIdSchema,
    role: z.enum(['Member', 'Lead', 'Senior', 'Specialist']).optional().default('Member'),
    reason: z.string().trim().max(500).optional().default('')
  })
});

export const archiveTeamSchema = z.object({
  params: z.object({
    id: mongoIdSchema
  }),
  body: z.object({
    reason: z.string().trim().max(500).optional().default('')
  })
});

export const paramIdSchema = z.object({
  params: z.object({
    id: mongoIdSchema
  })
});
