/**
 * @file comment.controller.js
 * @description Controller Handlers for Threaded Discussions, Comments, and Reactions.
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import * as commentService from './comment.service.js';
import { Comment } from '../../models/comment.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';
import { assertCanSeeEntity } from './entityAccess.js';

/** A comment is visible to whoever can see the record it was written on */
const assertCanSeeComment = async (id, user) => {
  const c = await Comment.findOne({ _id: id, isDeleted: false }).select('entityType entityId').lean();
  if (!c) throw new ApiError(404, 'Comment not found or has been deleted');
  await assertCanSeeEntity(c.entityType, c.entityId, user);
};

/**
 * 1. Create a new comment or reply.
 */
export const createComment = asyncHandler(async (req, res) => {
  await assertCanSeeEntity(req.body.entityType, req.body.entityId, req.user);
  const result = await commentService.createComment({
    entityType: req.body.entityType,
    entityId: req.body.entityId,
    parentId: req.body.parentId,
    content: req.body.content,
    mentions: req.body.mentions,
    attachments: req.body.attachments,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  return res
    .status(201)
    .json(new ApiResponse(201, result, 'Comment posted successfully'));
});

/**
 * 2. Get comments for an entity (root or threaded replies).
 */
export const getComments = asyncHandler(async (req, res) => {
  if (!req.query.entityType || !req.query.entityId) {
    if (!isUserSuperAdmin(req.user)) throw new ApiError(400, 'Choose the project, task or team whose comments to list');
  } else {
    await assertCanSeeEntity(req.query.entityType, req.query.entityId, req.user);
  }
  const { comments, meta } = await commentService.getComments({
    entityType: req.query.entityType,
    entityId: req.query.entityId,
    parentId: req.query.parentId,
    page: req.query.page,
    limit: req.query.limit
  });

  return res
    .status(200)
    .json(new ApiResponse(200, comments, 'Comments retrieved successfully', meta));
});

/**
 * 3. Get single comment by ID.
 */
export const getCommentById = asyncHandler(async (req, res) => {
  await assertCanSeeComment(req.params.id, req.user);
  const comment = await commentService.getCommentById(req.params.id);

  return res
    .status(200)
    .json(new ApiResponse(200, comment, 'Comment retrieved successfully'));
});

/**
 * 4. Update comment.
 */
export const updateComment = asyncHandler(async (req, res) => {
  const result = await commentService.updateComment({
    id: req.params.id,
    content: req.body.content,
    mentions: req.body.mentions,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Comment updated successfully'));
});

/**
 * 5. Delete comment.
 */
export const deleteComment = asyncHandler(async (req, res) => {
  const result = await commentService.deleteComment({
    id: req.params.id,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Comment deleted successfully'));
});

/**
 * 6. Toggle emoji reaction.
 */
export const toggleReaction = asyncHandler(async (req, res) => {
  await assertCanSeeComment(req.params.id, req.user);
  const result = await commentService.toggleReaction({
    id: req.params.id,
    emoji: req.body.emoji,
    user: req.user
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Reaction updated successfully'));
});
