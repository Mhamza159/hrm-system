/**
 * @file chatbot.validation.js
 * @description Zod validation schemas for Module M16 HR Chatbot.
 * 
 * SPECIFICATION:
 * - Module: M16 HR Chatbot (BUILD-GUIDE Section 25 · Rows 16.1 to 16.9)
 */

import { z } from 'zod';

export const policyUploadSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200, 'Title cannot exceed 200 characters'),
    category: z.enum(['General', 'Leave', 'Attendance', 'Conduct', 'Benefits', 'Travel', 'Security', 'Probation']).default('General'),
    description: z.string().trim().max(1000).optional().default('')
  })
});

export const policyUpdateSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid Policy Document ID')
  }),
  body: z.object({
    title: z.string().trim().min(3).max(200).optional(),
    category: z.enum(['General', 'Leave', 'Attendance', 'Conduct', 'Benefits', 'Travel', 'Security', 'Probation']).optional(),
    description: z.string().trim().max(1000).optional(),
    isActive: z.boolean().optional()
  })
});

export const policyIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid Policy Document ID')
  })
});

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

export const askChatbotSchema = z.object({
  body: z.object({
    message: z.string().trim().min(1, 'Message cannot be empty').max(2000, 'Message cannot exceed 2000 characters'),
    threadId: objectId.optional()
  })
});

export const escalateQuestionSchema = z.object({
  body: z.object({
    question: z.string().trim().min(3, 'Question must be at least 3 characters').max(1000, 'Question cannot exceed 1000 characters'),
    userLanguage: z.enum(['en', 'ur-roman']).optional(),
    threadId: objectId.optional()
  })
});

export const answerQuestionSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid Unanswered Question ID')
  }),
  body: z.object({
    answer: z.string().trim().min(2, 'Answer must be at least 2 characters').max(2000, 'Answer cannot exceed 2000 characters'),
    shareAsFaq: z.boolean().optional()
  })
});

export const dismissQuestionSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ reason: z.string().trim().max(500).optional().default('') }).optional().default({})
});

// allowedRoles is accepted for old clients but ignored: access is the chatbot.use permission
export const chatbotSettingsSchema = z.object({
  body: z.object({
    enabled: z.boolean().optional(),
    dailyLimitPerUser: z.number().int().min(1).max(1000).optional(),
    allowedRoles: z.array(z.string()).optional()
  })
});

export const idParamSchema = z.object({ params: z.object({ id: objectId }) });

export const createThreadSchema = z.object({
  body: z.object({ title: z.string().trim().max(120).optional() }).optional().default({})
});

export const renameThreadSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ title: z.string().trim().min(1, 'Title cannot be empty').max(120) })
});

export const feedbackSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ rating: z.enum(['up', 'down']).nullable() })
});

export const confirmLeaveSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ cancel: z.boolean().optional().default(false) }).optional().default({})
});

