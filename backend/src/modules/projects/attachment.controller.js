/**
 * @file attachment.controller.js
 * @description Controller Handlers for 4-Level Attachment & Versioning Services.
 */

import fs from 'fs';
import path from 'path';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import * as attachmentService from './attachment.service.js';
import { Attachment } from '../../models/attachment.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';
import { assertCanSeeEntity } from './entityAccess.js';

/**
 * Sends the current version of a file to someone who can see its record. Local files are read
 * from disk; remote ones (Cloudinary) are fetched here so the browser never needs the raw URL.
 */
export const downloadAttachmentFile = asyncHandler(async (req, res) => {
  await assertCanSeeAttachment(req.params.id, req.user);
  const a = await Attachment.findOne({ _id: req.params.id, isDeleted: false }).lean();
  const safeName = String(a.fileName || 'file').replace(/[^\w.\- ]+/g, '_');
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${safeName}"`);
  res.setHeader('Content-Type', a.fileType || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, no-store');
  if (/^https?:\/\//i.test(a.fileUrl)) {
    const remote = await fetch(a.fileUrl, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!remote?.ok) throw new ApiError(502, 'The file could not be fetched from storage');
    return res.end(Buffer.from(await remote.arrayBuffer()));
  }
  const rel = String(a.fileUrl || '').replace(/^\/+/, '');
  const full = path.resolve(process.cwd(), rel);
  if (!full.startsWith(path.resolve(process.cwd(), 'uploads')) || !fs.existsSync(full)) {
    throw new ApiError(404, 'The stored file is missing');
  }
  return fs.createReadStream(full).pipe(res);
});

/** Files are visible to whoever can see the record they are attached to */
const assertCanSeeAttachment = async (id, user) => {
  const a = await Attachment.findOne({ _id: id, isDeleted: false }).select('entityType entityId').lean();
  if (!a) throw new ApiError(404, 'Attachment not found or has been deleted');
  await assertCanSeeEntity(a.entityType, a.entityId, user);
};

/**
 * 1. Upload a new attachment at any level (Team, Project, Task, Subtask).
 */
export const uploadAttachment = asyncHandler(async (req, res) => {
  await assertCanSeeEntity(req.body.entityType, req.body.entityId, req.user);
  const result = await attachmentService.uploadAttachment({
    file: req.file,
    entityType: req.body.entityType,
    entityId: req.body.entityId,
    description: req.body.description,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  return res
    .status(201)
    .json(new ApiResponse(201, result, 'Attachment uploaded successfully'));
});

/**
 * 2. Upload a new version for an existing attachment.
 */
export const uploadNewVersion = asyncHandler(async (req, res) => {
  await assertCanSeeAttachment(req.params.id, req.user);
  const result = await attachmentService.uploadNewVersion({
    id: req.params.id,
    file: req.file,
    notes: req.body.notes,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'New attachment version uploaded successfully'));
});

/**
 * 3. Query attachments by entity and filters.
 */
export const getAttachments = asyncHandler(async (req, res) => {
  // A list is always of one record's files (only the Super Admin may list across records)
  if (!req.query.entityType || !req.query.entityId) {
    if (!isUserSuperAdmin(req.user)) throw new ApiError(400, 'Choose the project, task or team whose files to list');
  } else {
    await assertCanSeeEntity(req.query.entityType, req.query.entityId, req.user);
  }
  const { attachments, meta } = await attachmentService.getAttachments({
    entityType: req.query.entityType,
    entityId: req.query.entityId,
    search: req.query.search,
    page: req.query.page,
    limit: req.query.limit
  });

  return res
    .status(200)
    .json(new ApiResponse(200, attachments, 'Attachments retrieved successfully', meta));
});

/**
 * 4. Get attachment details by ID.
 */
export const getAttachmentById = asyncHandler(async (req, res) => {
  await assertCanSeeAttachment(req.params.id, req.user);
  const attachment = await attachmentService.getAttachmentById(req.params.id);

  return res
    .status(200)
    .json(new ApiResponse(200, attachment, 'Attachment retrieved successfully'));
});

/**
 * 5. Delete attachment.
 */
export const deleteAttachment = asyncHandler(async (req, res) => {
  const result = await attachmentService.deleteAttachment({
    id: req.params.id,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Attachment deleted successfully'));
});
