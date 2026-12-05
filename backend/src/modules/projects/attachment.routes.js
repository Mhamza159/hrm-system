/**
 * @file attachment.routes.js
 * @description Express Router for 4-Level Unified Attachment & Versioning Endpoints.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Projects & Teams (Plan 42-05)
 * - Middleware Sequence: authenticate -> checkPermission -> multer -> validate -> controller
 */

import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import * as attachmentController from './attachment.controller.js';
import {
  paramIdSchema,
  uploadAttachmentSchema,
  newVersionSchema,
  queryAttachmentsSchema
} from './attachment.validation.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024 // 25 MB max
  },
  fileFilter: (req, file, cb) => {
    // Permitted mime types: documents, spreadsheets, slides, images, text, archives
    const allowed = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/svg+xml',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/csv',
      'application/zip',
      'application/x-zip-compressed',
      'application/x-rar-compressed',
      'application/x-7z-compressed'
    ];

    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new ApiError(400, `Unsupported file type: "${file.mimetype}". Allowed: Images, PDF, Office docs, CSV, ZIP.`), false);
    }
  }
});

export const attachmentRouter = Router();

// 1. Upload new attachment (Team, Project, Task, Subtask)
attachmentRouter.post(
  '/upload',
  authenticate,
  checkPermission('attachment.upload'),
  upload.single('file'),
  validate(uploadAttachmentSchema),
  attachmentController.uploadAttachment
);

// 2. Upload revision / new version of existing attachment
attachmentRouter.post(
  '/:id/version',
  authenticate,
  checkPermission('attachment.upload'),
  upload.single('file'),
  validate(newVersionSchema),
  attachmentController.uploadNewVersion
);

// 3. Query attachments by entity and filters
attachmentRouter.get(
  '/',
  authenticate,
  checkPermission(['project.view', 'task.view', 'team.view']),
  validate(queryAttachmentsSchema),
  attachmentController.getAttachments
);

// 4. Get attachment details by ID
// The file itself, for people who can see its record (files are not served publicly)
attachmentRouter.get(
  '/:id/file',
  authenticate,
  checkPermission(['project.view', 'task.view', 'team.view']),
  validate(paramIdSchema),
  attachmentController.downloadAttachmentFile
);

attachmentRouter.get(
  '/:id',
  authenticate,
  checkPermission(['project.view', 'task.view', 'team.view']),
  validate(paramIdSchema),
  attachmentController.getAttachmentById
);

// 5. Delete attachment (Soft-deletion, uploader or manager)
attachmentRouter.delete(
  '/:id',
  authenticate,
  checkPermission(['attachment.upload', 'project.manage', 'task.manage', 'team.manage']),
  validate(paramIdSchema),
  attachmentController.deleteAttachment
);
