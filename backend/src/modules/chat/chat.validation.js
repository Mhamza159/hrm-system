/**
 * @file chat.validation.js
 * @description Zod schemas for Internal Chat (M24).
 */

import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
const numeric = z.string().regex(/^\d+$/).optional();

// Cloud uploads are https; local uploads are served from /uploads/chat on the API host
const attachmentUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (u) => /^https:\/\/[^\s]+$/.test(u) || /^\/uploads\/chat\/[\w.-]+$/.test(u),
    'Attachment URL must be HTTPS or an uploaded chat file'
  );

export const idParamSchema = z.object({ params: z.object({ id: objectId }) });

export const createConversationSchema = z.object({
  body: z
    .object({
      type: z.enum(['direct', 'group']).default('direct'),
      participantId: objectId.optional(),
      name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(100).optional(),
      description: z.string().trim().max(500).optional(),
      participants: z.array(objectId).max(256, 'A group can have at most 256 members').optional()
    })
    .refine(
      (d) =>
        d.type === 'direct'
          ? Boolean(d.participantId)
          : Boolean(d.name && Array.isArray(d.participants) && d.participants.length >= 1),
      { message: 'For direct chat, participantId is required. For group chat, name and participants are required.' }
    )
});

export const updateGroupSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(100).optional(),
      description: z.string().trim().max(500).optional()
    })
    .refine((d) => d.name !== undefined || d.description !== undefined, { message: 'Nothing to update' })
});

export const modifyParticipantsSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ action: z.enum(['add', 'remove']), userId: objectId })
});

export const archiveSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ archived: z.boolean().optional().default(true) }).optional().default({})
});

export const sendMessageSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      content: z.string().trim().max(5000, 'Message cannot exceed 5000 characters').optional().default(''),
      messageType: z.enum(['text', 'file', 'image']).optional().default('text'),
      attachments: z
        .array(
          z.object({
            url: attachmentUrl,
            fileType: z.string().max(120).optional().default('application/octet-stream'),
            fileName: z.string().max(255).optional().default('attachment'),
            fileSize: z.number().min(0).max(10 * 1024 * 1024, 'File size cannot exceed 10MB').optional().default(0)
          })
        )
        .max(10, 'At most 10 attachments per message')
        .optional()
        .default([]),
      replyTo: objectId.nullable().optional(),
      clientId: z.string().trim().max(64).nullable().optional()
    })
    .refine((d) => Boolean(d.content || d.attachments.length > 0), {
      message: 'Message must have content or at least one attachment'
    })
});

export const listMessagesSchema = z.object({
  params: z.object({ id: objectId }),
  query: z
    .object({
      before: z.string().datetime({ offset: true }).optional(),
      limit: numeric,
      page: numeric
    })
    .optional()
});

export const messageIdSchema = z.object({ params: z.object({ id: objectId }) });

export const editMessageSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ content: z.string().trim().max(5000, 'Message cannot exceed 5000 characters') })
});

export const reactionSchema = z.object({
  params: z.object({ id: objectId }),
  // Emoji only: short, and no letters, digits or markup
  body: z.object({
    emoji: z
      .string()
      .trim()
      .min(1)
      .max(16)
      .refine((e) => !/[\p{L}\p{N}<>&"'`]/u.test(e), 'Reaction must be an emoji')
  })
});

export const searchMessagesSchema = z.object({
  query: z.object({
    q: z.string({ required_error: 'Search query is required' }).trim().min(1).max(100),
    conversationId: objectId.optional(),
    page: numeric,
    limit: numeric
  })
});

export const directorySchema = z.object({
  query: z.object({ q: z.string().trim().max(100).optional(), limit: numeric }).optional()
});

export const userIdParamSchema = z.object({ params: z.object({ id: objectId }) });
