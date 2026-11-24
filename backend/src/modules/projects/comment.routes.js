/**
 * @file comment.routes.js
 * @description Express Router for Threaded Comments, Discussions, and Reactions.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Projects & Teams (Plan 42-06)
 * - Middleware Sequence: authenticate -> checkPermission -> validate -> controller
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as commentController from './comment.controller.js';
import {
  paramIdSchema,
  createCommentSchema,
  updateCommentSchema,
  queryCommentsSchema,
  toggleReactionSchema
} from './comment.validation.js';

export const commentRouter = Router();

// 1. Post new comment or threaded reply
commentRouter.post(
  '/',
  authenticate,
  checkPermission('comment.create', 'all'),
  validate(createCommentSchema),
  commentController.createComment
);

// 2. Query comments / replies
commentRouter.get(
  '/',
  authenticate,
  validate(queryCommentsSchema),
  commentController.getComments
);

// 3. Get single comment by ID
commentRouter.get(
  '/:id',
  authenticate,
  validate(paramIdSchema),
  commentController.getCommentById
);

// 4. Update comment (author within 24h)
commentRouter.put(
  '/:id',
  authenticate,
  validate(updateCommentSchema),
  commentController.updateComment
);

// 5. Delete comment (author or manager/admin)
commentRouter.delete(
  '/:id',
  authenticate,
  validate(paramIdSchema),
  commentController.deleteComment
);

// 6. Toggle emoji reaction
commentRouter.post(
  '/:id/reaction',
  authenticate,
  validate(toggleReactionSchema),
  commentController.toggleReaction
);
