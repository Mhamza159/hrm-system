/**
 * @file attachment.service.js
 * @description Domain Service for 4-Level Unified Attachment Management, File Storage, & Versioning.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Projects & Teams (Plan 42-05)
 * - 4-Level Association: Team, Project, Task, Subtask
 * - Storage Strategy: Cloudinary cloud media storage with fallback to local filesystem (uploads/attachments/)
 * - Versioning: Incremental snapshot history preserving past versions upon revisions
 * - Access Control: RBAC/PBAC scoping & original uploader / manager deletion rules
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { Attachment } from '../../models/attachment.model.js';
import { Team } from '../../models/team.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { isCloudinaryConfigured, uploadBufferToCloudinary, deleteFromCloudinary } from '../../config/cloudinary.js';

/**
 * Stores an uploaded file buffer either to Cloudinary or the local filesystem.
 * @param {Object} file - Multer file object
 * @returns {Promise<{ fileUrl: string, publicId: string|null }>}
 */
export const storeUploadedFile = async (file) => {
  if (isCloudinaryConfigured()) {
    const result = await uploadBufferToCloudinary(file.buffer, {
      folder: 'hrm_project_attachments',
      resource_type: 'auto'
    });
    return {
      fileUrl: result.secure_url,
      publicId: result.public_id
    };
  }

  // Local filesystem fallback (used for tests and environments without Cloudinary credentials)
  const uploadsDir = path.resolve(process.cwd(), 'uploads', 'attachments');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const ext = path.extname(file.originalname) || '';
  const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const targetPath = path.join(uploadsDir, safeName);
  fs.writeFileSync(targetPath, file.buffer);

  return {
    fileUrl: `/uploads/attachments/${safeName}`,
    publicId: safeName
  };
};

/**
 * Validates existence and non-deletion status of the target parent entity.
 * @param {string} entityType - 'Team' | 'Project' | 'Task' | 'Subtask'
 * @param {string|mongoose.Types.ObjectId} entityId - Target entity ID
 */
export const verifyEntityExists = async (entityType, entityId) => {
  if (!mongoose.isValidObjectId(entityId)) {
    throw new ApiError(400, `Invalid ${entityType} ID format: ${entityId}`);
  }

  switch (entityType) {
    case 'Team': {
      const team = await Team.findOne({ _id: entityId, isDeleted: false });
      if (!team) throw new ApiError(404, `Team with ID ${entityId} not found or has been deleted`);
      return team;
    }
    case 'Project': {
      const project = await Project.findOne({ _id: entityId, isDeleted: false });
      if (!project) throw new ApiError(404, `Project with ID ${entityId} not found or has been deleted`);
      return project;
    }
    case 'Task': {
      const task = await Task.findOne({ _id: entityId, isDeleted: false });
      if (!task) throw new ApiError(404, `Task with ID ${entityId} not found or has been deleted`);
      return task;
    }
    case 'Subtask': {
      const taskWithSubtask = await Task.findOne({
        'subtasks._id': entityId,
        isDeleted: false
      });
      if (!taskWithSubtask) {
        throw new ApiError(404, `Subtask with ID ${entityId} not found in any active task`);
      }
      return taskWithSubtask;
    }
    default:
      throw new ApiError(400, `Unsupported entity type: ${entityType}`);
  }
};

/**
 * 1. Upload a new attachment at any of the 4 entity levels.
 */
export const uploadAttachment = async ({ file, entityType, entityId, description, user, ipAddress, userAgent }) => {
  if (!file) {
    throw new ApiError(400, 'File buffer is required for attachment upload');
  }

  // 1. Verify target parent entity exists
  await verifyEntityExists(entityType, entityId);

  // 2. Upload file to Cloudinary or disk
  const { fileUrl, publicId } = await storeUploadedFile(file);

  // 3. Create attachment document
  const attachment = await Attachment.create({
    entityType,
    entityId,
    fileName: file.originalname,
    fileUrl,
    fileType: file.mimetype,
    fileSize: file.size,
    publicId,
    description: description || '',
    version: 1,
    versionHistory: [],
    uploadedBy: user._id
  });

  // 4. Audit Trail
  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Attachment',
    resourceId: attachment._id,
    description: `Uploaded attachment "${file.originalname}" (${(file.size / 1024).toFixed(1)} KB) to ${entityType} (${entityId})`,
    ipAddress,
    userAgent
  });

  // 5. Invalidation
  broadcastCacheInvalidation({ entity: 'Attachment' });

  return await getAttachmentById(attachment._id);
};

/**
 * 2. Upload a new version for an existing attachment.
 */
export const uploadNewVersion = async ({ id, file, notes, user, ipAddress, userAgent }) => {
  if (!file) {
    throw new ApiError(400, 'File buffer is required for new version upload');
  }

  const attachment = await Attachment.findOne({ _id: id, isDeleted: false });
  if (!attachment) {
    throw new ApiError(404, 'Attachment not found or has been deleted');
  }
  // Replacing a file is for whoever uploaded it, or a manager of that record
  if (attachment.uploadedBy.toString() !== user._id.toString()) {
    const { canManageEntity } = await import('./entityAccess.js');
    if (!(await canManageEntity(attachment.entityType, attachment.entityId, user))) {
      throw new ApiError(403, 'Only the person who uploaded this file, or a manager of this record, can upload a new version');
    }
  }

  // 1. Archive current version details into history
  attachment.versionHistory.push({
    version: attachment.version,
    fileName: attachment.fileName,
    fileUrl: attachment.fileUrl,
    fileSize: attachment.fileSize,
    fileType: attachment.fileType,
    publicId: attachment.publicId,
    uploadedBy: attachment.uploadedBy,
    uploadedAt: attachment.updatedAt || new Date(),
    notes: notes || attachment.description || ''
  });

  // 2. Upload new version to storage
  const { fileUrl, publicId } = await storeUploadedFile(file);

  // 3. Update attachment current metadata
  attachment.version += 1;
  attachment.fileName = file.originalname;
  attachment.fileUrl = fileUrl;
  attachment.fileSize = file.size;
  attachment.fileType = file.mimetype;
  attachment.publicId = publicId;
  attachment.uploadedBy = user._id;
  if (notes) {
    attachment.description = notes;
  }

  await attachment.save();

  // 4. Audit Trail
  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Attachment',
    resourceId: attachment._id,
    description: `Uploaded revision v${attachment.version} for attachment "${file.originalname}"`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Attachment' });

  return await getAttachmentById(attachment._id);
};

/**
 * 3. Retrieve attachments with optional entityType/entityId filtering and pagination.
 */
export const getAttachments = async ({ entityType, entityId, search, page = 1, limit = 50 }) => {
  const query = { isDeleted: false };

  if (entityType) query.entityType = entityType;
  if (entityId) query.entityId = entityId;

  if (search) {
    query.fileName = { $regex: search, $options: 'i' };
  }

  const skip = (page - 1) * limit;

  const [attachments, totalCount] = await Promise.all([
    Attachment.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('uploadedBy', 'name email avatar')
      .populate('versionHistory.uploadedBy', 'name email')
      .lean(),
    Attachment.countDocuments(query)
  ]);

  return {
    attachments,
    meta: {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1
    }
  };
};

/**
 * 4. Retrieve single attachment by ID with populated author & history.
 */
export const getAttachmentById = async (id) => {
  const attachment = await Attachment.findOne({ _id: id, isDeleted: false })
    .populate('uploadedBy', 'name email avatar')
    .populate('versionHistory.uploadedBy', 'name email')
    .lean();

  if (!attachment) {
    throw new ApiError(404, 'Attachment not found or has been deleted');
  }

  return attachment;
};

/**
 * 5. Soft-delete an attachment with ownership or manager authorization.
 */
export const deleteAttachment = async ({ id, user, ipAddress, userAgent }) => {
  const attachment = await Attachment.findOne({ _id: id, isDeleted: false });
  if (!attachment) {
    throw new ApiError(404, 'Attachment not found or has been deleted');
  }

  // Authorization check:
  // User must be the original uploader OR Super Admin OR possess manage permissions
  const isUploader = attachment.uploadedBy.toString() === user._id.toString();
  // Someone else's file: only a manager of that very record (inside their scope) may remove it
  const { canManageEntity } = await import('./entityAccess.js');
  const hasManagePerm = !isUploader && (await canManageEntity(attachment.entityType, attachment.entityId, user));

  if (!isUploader && !hasManagePerm) {
    throw new ApiError(403, 'You are not authorized to delete this attachment (only uploader or managers allowed)');
  }

  // Soft delete flag
  attachment.isDeleted = true;
  attachment.deletedBy = user._id;
  attachment.deletedAt = new Date();
  await attachment.save();

  // If Cloudinary asset exists, attempt cleanup
  if (isCloudinaryConfigured() && attachment.publicId) {
    await deleteFromCloudinary(attachment.publicId, 'auto');
  }

  // Audit Log
  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Attachment',
    resourceId: attachment._id,
    description: `Soft-deleted attachment "${attachment.fileName}" (v${attachment.version})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Attachment' });

  return { message: 'Attachment deleted successfully', id: attachment._id };
};
