/**
 * @file chat.routes.js
 * @description Internal Chat (M24) routes. Every route needs chat.access; group management needs
 * chat.create_group; archiving needs chat.archive. Participant checks live in the service.
 */

import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as c from './chat.controller.js';
import * as v from './chat.validation.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

const router = Router();
const access = checkPermission('chat.access', 'Chat');

router.use(['/chat', '/messages', '/conversations'], authenticate);

router.post('/chat/upload', access, upload.single('file'), c.uploadAttachment);
router.get('/chat/directory', access, validate(v.directorySchema), c.getDirectory);
router.get('/chat/users/:id', access, validate(v.userIdParamSchema), c.getUserProfile);
router.get('/chat/unread', access, c.getUnreadTotal);

router.get('/messages/search', access, validate(v.searchMessagesSchema), c.searchMessages);
router.patch('/messages/:id', access, validate(v.editMessageSchema), c.editMessage);
router.delete('/messages/:id', access, validate(v.messageIdSchema), c.deleteMessage);
router.post('/messages/:id/reactions', access, validate(v.reactionSchema), c.toggleReaction);

router.get('/conversations/sync-department', access, c.syncDepartmentChannel);
router.route('/conversations')
  .get(access, c.getConversations)
  .post(access, validate(v.createConversationSchema), (req, res, next) =>
    // Creating a group is its own permission; direct chats only need chat.access
    req.body?.type === 'group' ? checkPermission('chat.create_group', 'Chat')(req, res, next) : next(),
  c.createConversation);

router.route('/conversations/:id')
  .get(access, validate(v.idParamSchema), c.getConversation)
  .patch(access, validate(v.updateGroupSchema), c.updateGroup);

router.patch('/conversations/:id/participants', checkPermission('chat.create_group', 'Chat'), validate(v.modifyParticipantsSchema), c.modifyParticipants);
router.post('/conversations/:id/leave', access, validate(v.idParamSchema), c.leaveConversation);
router.patch('/conversations/:id/archive', checkPermission('chat.archive', 'Chat'), validate(v.archiveSchema), c.archiveConversation);
router.patch('/conversations/:id/read', access, validate(v.idParamSchema), c.markConversationAsRead);

router.route('/conversations/:id/messages')
  .get(access, validate(v.listMessagesSchema), c.getMessages)
  .post(access, validate(v.sendMessageSchema), c.sendMessage);

export default router;
