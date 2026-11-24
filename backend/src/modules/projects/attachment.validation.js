/**
 * @file attachment.validation.js
 * @description Zod Schemas for Attachment Validation, File Upload, and Versioning.
 */

import { z } from 'zod';
import mongoose from 'mongoose';

const objectIdSchema = z.string().refine((val) => mongoose.isValidObjectId(val), {
  message: 'Invalid MongoDB ObjectId'
});

export const paramIdSchema = z.object({
  params: z.object({
    id: objectIdSchema
  })
});

export const uploadAttachmentSchema = z.object({
  body: z.object({
    entityType: z.enum(['Team', 'Project', 'Task', 'Subtask'], {
      required_error: 'entityType is required (Team, Project, Task, Subtask)'
    }),
    entityId: objectIdSchema,
    description: z.string().max(500).optional().default('')
  })
});

export const newVersionSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    notes: z.string().max(500).optional().default('')
  })
});

export const queryAttachmentsSchema = z.object({
  query: z.object({
    entityType: z.enum(['Team', 'Project', 'Task', 'Subtask']).optional(),
    entityId: objectIdSchema.optional(),
    search: z.string().optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(50)
  })
});
