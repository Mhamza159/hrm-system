/**
 * @file comment.service.js
 * @description Domain Service for Threaded Comments, Discussions, @Mentions, and Reactions.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Projects & Teams (Plan 42-06)
 * - Polymorphic Association: Project, Task, Team
 * - Threading: Root comments and 1-level nested reply chains
 * - 24-Hour Edit Window: Authors can only edit comments within 24h of posting
 * - Real-time alerts: Dispatches notification to mentioned users and parent comment authors
 */

import mongoose from 'mongoose';
import { Comment } from '../../models/comment.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Team } from '../../models/team.model.js';
import { User } from '../../models/user.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';

/**
 * Validates existence and non-deletion status of parent entity.
 */
export const verifyEntityExists = async (entityType, entityId) => {
  if (!mongoose.isValidObjectId(entityId)) {
    throw new ApiError(400, `Invalid ${entityType} ID format: ${entityId}`);
  }

  switch (entityType) {
    case 'Project': {
      const proj = await Project.findOne({ _id: entityId, isDeleted: false });
      if (!proj) throw new ApiError(404, `Project with ID ${entityId} not found or deleted`);
      return proj;
    }
    case 'Task': {
      const task = await Task.findOne({ _id: entityId, isDeleted: false });
      if (!task) throw new ApiError(404, `Task with ID ${entityId} not found or deleted`);
      return task;
    }
    case 'Team': {
      const team = await Team.findOne({ _id: entityId, isDeleted: false });
      if (!team) throw new ApiError(404, `Team with ID ${entityId} not found or deleted`);
      return team;
    }
    default:
      throw new ApiError(400, `Unsupported entity type: ${entityType}`);
  }
};

/**
 * Extracts unique valid User ObjectIds from markdown mentions (@[Name](userId) or explicit list).
 */
export const extractMentionUserIds = (content, explicitMentions = []) => {
  const userIds = new Set(explicitMentions.map((id) => id.toString()));

  // Regex for @[User Name](userId) markdown tags
  const markdownMentionRegex = /@\[([^\]]+)\]\(([a-fA-F0-9]{24})\)/g;
  let match;
  while ((match = markdownMentionRegex.exec(content)) !== null) {
    if (mongoose.isValidObjectId(match[2])) {
      userIds.add(match[2]);
    }
  }

  return Array.from(userIds);
};

/**
 * 1. Post a new comment or threaded reply.
 */
export const createComment = async ({
  entityType,
  entityId,
  parentId,
  content,
  mentions = [],
  attachments = [],
  user,
  ipAddress,
  userAgent
}) => {
  // 1. Verify target parent entity exists
  const parentEntity = await verifyEntityExists(entityType, entityId);

  let targetParentId = null;
  let parentComment = null;

  // 2. Thread validation
  if (parentId) {
    parentComment = await Comment.findOne({
      _id: parentId,
      entityType,
      entityId,
      isDeleted: false
    });

    if (!parentComment) {
      throw new ApiError(404, 'Parent comment not found in this thread');
    }

    // Keep thread flat: if parent is already a reply, attach to root comment
    targetParentId = parentComment.parentId || parentComment._id;
  }

  // 3. Extract mentions
  const allMentionIds = extractMentionUserIds(content, mentions);

  // 4. Create comment
  const comment = await Comment.create({
    entityType,
    entityId,
    parentId: targetParentId,
    content,
    mentions: allMentionIds,
    attachments,
    authorId: user._id
  });

  // 5. Increment parent reply count
  if (targetParentId) {
    await Comment.findByIdAndUpdate(targetParentId, { $inc: { replyCount: 1 } });
  }

  // 6. Dispatch @mention notifications
  for (const mentionedId of allMentionIds) {
    if (String(mentionedId) !== String(user._id)) {
      notify({
        userId: mentionedId,
        type: 'project',
        title: `${user.name || 'A teammate'} mentioned you in a discussion`,
        message: content.length > 120 ? `${content.slice(0, 117)}...` : content,
        link: entityType === 'Task' ? `/projects/tasks` : `/projects`,
        metadata: {
          commentId: comment._id,
          entityType,
          entityId
        }
      }).catch(() => {});
    }
  }

  // 7. Notify parent comment author if replying
  if (parentComment && String(parentComment.authorId) !== String(user._id)) {
    notify({
      userId: parentComment.authorId,
      type: 'project',
      title: `${user.name || 'A teammate'} replied to your comment`,
      message: content.length > 120 ? `${content.slice(0, 117)}...` : content,
      link: entityType === 'Task' ? `/projects/tasks` : `/projects`,
      metadata: {
        commentId: comment._id,
        entityType,
        entityId
      }
    }).catch(() => {});
  }

  // 8. Audit Trail
  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Comment',
    resourceId: comment._id,
    description: `Posted ${targetParentId ? 'reply' : 'comment'} on ${entityType} (${parentEntity.name || parentEntity.title || entityId})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Comment' });

  return await getCommentById(comment._id);
};

/**
 * 2. Retrieve root comments or threaded replies with author population.
 */
export const getComments = async ({ entityType, entityId, parentId = null, page = 1, limit = 50 }) => {
  const query = {
    entityType,
    entityId,
    parentId: parentId ? new mongoose.Types.ObjectId(parentId) : null,
    isDeleted: false
  };

  const skip = (page - 1) * limit;
  // Root comments: chronological or reverse. Let's do chronological so conversations read top-to-bottom.
  const sort = parentId ? { createdAt: 1 } : { createdAt: -1 };

  const [comments, totalCount] = await Promise.all([
    Comment.find(query)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('authorId', 'name email avatar')
      .populate('mentions', 'name email')
      .populate('attachments', 'fileName fileUrl fileType fileSize')
      .populate('reactions.users', 'name')
      .lean(),
    Comment.countDocuments(query)
  ]);

  return {
    comments,
    meta: {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1
    }
  };
};

/**
 * 3. Retrieve single comment by ID.
 */
export const getCommentById = async (id) => {
  const comment = await Comment.findOne({ _id: id, isDeleted: false })
    .populate('authorId', 'name email avatar')
    .populate('mentions', 'name email')
    .populate('attachments', 'fileName fileUrl fileType fileSize')
    .populate('reactions.users', 'name')
    .lean();

  if (!comment) {
    throw new ApiError(404, 'Comment not found or has been deleted');
  }

  return comment;
};

/**
 * 4. Update comment with 24-Hour Edit Window Policy.
 */
export const updateComment = async ({ id, content, mentions = [], user, ipAddress, userAgent }) => {
  const comment = await Comment.findOne({ _id: id, isDeleted: false });
  if (!comment) {
    throw new ApiError(404, 'Comment not found or has been deleted');
  }

  // Author-only check
  if (String(comment.authorId) !== String(user._id)) {
    throw new ApiError(403, 'Only the author can edit this comment');
  }

  // 24-Hour Edit Window Enforcement
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
  const elapsed = Date.now() - new Date(comment.createdAt).getTime();
  if (elapsed > TWENTY_FOUR_HOURS_MS) {
    throw new ApiError(400, 'Comments can only be edited within 24 hours of creation');
  }

  const allMentionIds = extractMentionUserIds(content, mentions);

  comment.content = content;
  comment.mentions = allMentionIds;
  comment.isEdited = true;
  comment.editedAt = new Date();
  await comment.save();

  // Audit Trail
  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Comment',
    resourceId: comment._id,
    description: `Edited comment (${comment._id}) on ${comment.entityType} (${comment.entityId})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Comment' });

  return await getCommentById(comment._id);
};

/**
 * 5. Soft-delete comment with author or manager authorization.
 */
export const deleteComment = async ({ id, user, ipAddress, userAgent }) => {
  const comment = await Comment.findOne({ _id: id, isDeleted: false });
  if (!comment) {
    throw new ApiError(404, 'Comment not found or has been deleted');
  }

  const isAuthor = String(comment.authorId) === String(user._id);
  const isSuperAdmin = (user.roles || []).some(
    (r) => r === 'Super Admin' || r?.name === 'Super Admin'
  );
  const isManager = (user.roles || []).some((r) =>
    Array.isArray(r?.permissions) &&
    r.permissions.some((p) =>
      ['project.manage', 'task.manage', 'team.manage', 'manage'].includes(p.action)
    )
  );

  if (!isAuthor && !isSuperAdmin && !isManager) {
    throw new ApiError(403, 'You are not authorized to delete this comment (only the author or managers can delete)');
  }

  comment.isDeleted = true;
  comment.deletedBy = user._id;
  comment.deletedAt = new Date();
  await comment.save();

  // If this was a reply, decrement parent replyCount
  if (comment.parentId) {
    await Comment.findByIdAndUpdate(comment.parentId, {
      $inc: { replyCount: -1 }
    });
  }

  // Audit Log
  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Comment',
    resourceId: comment._id,
    description: `Soft-deleted comment (${comment._id}) on ${comment.entityType}`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Comment' });

  return { message: 'Comment deleted successfully', id: comment._id };
};

/**
 * 6. Toggle emoji reaction on a comment.
 */
export const toggleReaction = async ({ id, emoji, user }) => {
  const comment = await Comment.findOne({ _id: id, isDeleted: false });
  if (!comment) {
    throw new ApiError(404, 'Comment not found or has been deleted');
  }

  const existingReaction = comment.reactions.find((r) => r.emoji === emoji);

  if (existingReaction) {
    const userIndex = existingReaction.users.findIndex(
      (uid) => String(uid) === String(user._id)
    );

    if (userIndex !== -1) {
      // Remove reaction
      existingReaction.users.splice(userIndex, 1);
      if (existingReaction.users.length === 0) {
        comment.reactions = comment.reactions.filter((r) => r.emoji !== emoji);
      }
    } else {
      // Add user to existing emoji reaction
      existingReaction.users.push(user._id);
    }
  } else {
    // Add new emoji group
    comment.reactions.push({
      emoji,
      users: [user._id]
    });
  }

  await comment.save();

  broadcastCacheInvalidation({ entity: 'Comment' });

  return await getCommentById(comment._id);
};
