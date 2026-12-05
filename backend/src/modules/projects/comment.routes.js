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
  checkPermission('comment.create'),
  validate(createCommentSchema),
  commentController.createComment
);

// 2. Query comments / replies
commentRouter.get(
  '/',
  authenticate,
  checkPermission(['project.view', 'task.view', 'team.view']),
  validate(queryCommentsSchema),
  commentController.getComments
);

// 3. Get single comment by ID
commentRouter.get(
  '/:id',
  authenticate,
  checkPermission(['project.view', 'task.view', 'team.view']),
  validate(paramIdSchema),
  commentController.getCommentById
);

// 4. Update comment (author within 24h)
commentRouter.put(
  '/:id',
  authenticate,
  checkPermission(['comment.create', 'project.manage', 'task.manage']),
  validate(updateCommentSchema),
  commentController.updateComment
);

// 5. Delete comment (author or manager/admin)
commentRouter.delete(
  '/:id',
  authenticate,
  checkPermission(['comment.create', 'project.manage', 'task.manage', 'team.manage']),
  validate(paramIdSchema),
  commentController.deleteComment
);

// 6. Toggle emoji reaction
commentRouter.post(
  '/:id/reaction',
  authenticate,
  // Reacting is a lightweight comment: same permission as writing one
  checkPermission('comment.create'),
  validate(toggleReactionSchema),
  commentController.toggleReaction
);
