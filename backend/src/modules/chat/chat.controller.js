/**
 * @file chat.controller.js
 * @description HTTP handlers for Internal Chat (M24). Thin: services do the access checks.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiResponse } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { isCloudinaryConfigured, uploadBufferToCloudinary } from '../../config/cloudinary.js';
import * as chatService from './chat.service.js';

const ok = (res, data, message, status = 200, meta) =>
  res.status(status).json(new ApiResponse(status, data, message, meta));

export const getConversations = asyncHandler(async (req, res) =>
  ok(res, await chatService.getConversations(req.user), 'Conversations retrieved'));

export const getUnreadTotal = asyncHandler(async (req, res) =>
  ok(res, await chatService.getUnreadTotal(req.user), 'Unread count retrieved'));

export const createConversation = asyncHandler(async (req, res) => {
  const { type = 'direct', participantId, name, description, participants } = req.body;
  const result =
    type === 'direct'
      ? await chatService.getOrCreateDirectConversation(req.user, participantId)
      : await chatService.createGroupConversation(req.user, { name, description, participants });
  return ok(res, result, 'Conversation ready', 201);
});

export const getConversation = asyncHandler(async (req, res) =>
  ok(res, await chatService.getConversationById(req.user, req.params.id), 'Conversation retrieved'));

export const syncDepartmentChannel = asyncHandler(async (req, res) =>
  ok(res, await chatService.syncDepartmentChannels(req.user._id), 'Department channel synchronized'));

export const updateGroup = asyncHandler(async (req, res) =>
  ok(res, await chatService.updateGroup(req.user, req.params.id, req.body), 'Group updated'));

export const modifyParticipants = asyncHandler(async (req, res) =>
  ok(res, await chatService.modifyParticipants(req.user, req.params.id, req.body), 'Group members updated'));

export const leaveConversation = asyncHandler(async (req, res) =>
  ok(res, await chatService.leaveConversation(req.user, req.params.id), 'You left the group'));

export const archiveConversation = asyncHandler(async (req, res) => {
  const archived = req.body?.archived !== false;
  const result = await chatService.setArchived(req.user, req.params.id, archived);
  return ok(res, result, archived ? 'Conversation archived' : 'Conversation restored');
});

export const getMessages = asyncHandler(async (req, res) => {
  const { messages, meta } = await chatService.getMessages(req.user, req.params.id, req.query);
  return ok(res, messages, 'Messages retrieved', 200, meta);
});

export const sendMessage = asyncHandler(async (req, res) =>
  ok(res, await chatService.sendMessage(req.user, req.params.id, req.body), 'Message sent', 201));

export const editMessage = asyncHandler(async (req, res) =>
  ok(res, await chatService.editMessage(req.user, req.params.id, req.body), 'Message edited'));

export const deleteMessage = asyncHandler(async (req, res) =>
  ok(res, await chatService.deleteMessage(req.user, req.params.id), 'Message deleted'));

export const toggleReaction = asyncHandler(async (req, res) =>
  ok(res, await chatService.toggleReaction(req.user, req.params.id, req.body.emoji), 'Reaction updated'));

export const markConversationAsRead = asyncHandler(async (req, res) =>
  ok(res, await chatService.markConversationAsRead(req.user, req.params.id), 'Conversation marked as read'));

export const searchMessages = asyncHandler(async (req, res) => {
  const { messages, meta } = await chatService.searchMessages(req.user, req.query.q, req.query);
  return ok(res, messages, 'Message search completed', 200, meta);
});

export const getDirectory = asyncHandler(async (req, res) =>
  ok(res, await chatService.getDirectory(req.user, req.query || {}), 'Directory retrieved'));

export const getUserProfile = asyncHandler(async (req, res) =>
  ok(res, await chatService.getUserProfile(req.user, req.params.id), 'Profile retrieved'));

// The stored extension comes from the verified mime type, never from the uploaded file name,
// so a file named "x.html" sent as image/png can't be served back as HTML from /uploads.
const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/webm': '.weba',
  'video/mp4': '.mp4'
};

export const uploadAttachment = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No file uploaded');
  const { originalname, mimetype, size, buffer } = req.file;
  const ext = MIME_EXT[mimetype];
  if (!ext) throw new ApiError(400, 'Unsupported file type. Allowed: images, PDF, Office documents, text, zip, audio, mp4.');

  let url;
  if (isCloudinaryConfigured()) {
    const result = await uploadBufferToCloudinary(buffer, { folder: 'hrm_chat_attachments', resource_type: 'auto' });
    url = result.secure_url;
  } else {
    const dir = path.resolve(process.cwd(), 'uploads', 'chat');
    await fs.promises.mkdir(dir, { recursive: true });
    const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    await fs.promises.writeFile(path.join(dir, safeName), buffer);
    url = `/uploads/chat/${safeName}`;
  }

  return ok(res, {
    url,
    fileName: path.basename(originalname).slice(0, 255),
    fileType: mimetype,
    fileSize: size
  }, 'Attachment uploaded');
});
