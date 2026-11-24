/**
 * @file comment.validation.js
 * @description Zod Validation Schemas for Comments, Threaded Replies, and Emoji Reactions.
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

export const createCommentSchema = z.object({
  body: z.object({
    entityType: z.enum(['Project', 'Task', 'Team'], {
      required_error: 'entityType is required (Project, Task, Team)'
    }),
    entityId: objectIdSchema,
    parentId: objectIdSchema.nullable().optional(),
    content: z
      .string({ required_error: 'Comment content is required' })
      .trim()
      .min(1, 'Comment cannot be empty')
      .max(4000, 'Comment cannot exceed 4000 characters'),
    mentions: z.array(objectIdSchema).optional().default([]),
    attachments: z.array(objectIdSchema).optional().default([])
  })
});

export const updateCommentSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    content: z
      .string({ required_error: 'Updated content is required' })
      .trim()
      .min(1, 'Comment cannot be empty')
      .max(4000, 'Comment cannot exceed 4000 characters'),
    mentions: z.array(objectIdSchema).optional().default([])
  })
});

export const queryCommentsSchema = z.object({
  query: z.object({
    entityType: z.enum(['Project', 'Task', 'Team']),
    entityId: objectIdSchema,
    parentId: objectIdSchema.optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(50)
  })
});

export const toggleReactionSchema = z.object({
  params: z.object({
    id: objectIdSchema
  }),
  body: z.object({
    emoji: z.string().trim().min(1).max(16)
  })
});
