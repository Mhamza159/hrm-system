/**
 * @file attachment.controller.js
 * @description Controller Handlers for 4-Level Attachment & Versioning Services.
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import * as attachmentService from './attachment.service.js';

/**
 * 1. Upload a new attachment at any level (Team, Project, Task, Subtask).
 */
export const uploadAttachment = asyncHandler(async (req, res) => {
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
