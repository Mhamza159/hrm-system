/**
 * @file chatbot.routes.js
 * @description Express Router for Module M16 HR Chatbot.
 * 
 * SPECIFICATION:
 * - Module: M16 HR Chatbot (BUILD-GUIDE Section 25 · Rows 16.1 to 16.9)
 * - Middleware Stack: authenticate -> checkPermission -> validate -> upload -> controller
 */

import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import * as c from './chatbot.controller.js';
import * as v from './chatbot.validation.js';

const router = Router();

// Multer in-memory storage for handbook policy documents (PDF, DOC, DOCX, TXT <= 10MB)
const ALLOWED_MIMES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain'
];

const ALLOWED_EXTS = ['.pdf', '.doc', '.docx', '.txt'];

const uploadPolicyFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10 MB maximum, 1 file
  fileFilter: (req, file, cb) => {
    const ext = (file.originalname ? file.originalname.slice(file.originalname.lastIndexOf('.')) : '').toLowerCase();
    // The extension decides (browsers send odd mimes for .doc); a text/plain .html must not get through
    const isExtAllowed = ALLOWED_EXTS.includes(ext);
    const isMimeAllowed = ALLOWED_MIMES.includes(file.mimetype) || file.mimetype === 'application/octet-stream';

    if (isExtAllowed && isMimeAllowed) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'Invalid file format. Only PDF, DOC, DOCX, and TXT files up to 10MB are accepted.'), false);
    }
  }
});

// All chatbot routes require authentication
router.use(authenticate);

const use = checkPermission('chatbot.use');
const kb = checkPermission('chatbot.policy.manage');
const hrQueue = checkPermission('chatbot.unanswered.manage');

// Knowledge base (handbook uploads the assistant answers from)
router.post('/policies', kb, uploadPolicyFile.single('file'), validate(v.policyUploadSchema), c.uploadPolicy);
router.get('/policies', kb, c.getPolicies);
router.patch('/policies/:id', kb, validate(v.policyUpdateSchema), c.updatePolicy);
router.delete('/policies/:id', kb, validate(v.policyIdParamSchema), c.deletePolicy);

// Conversations
router.get('/capabilities', use, c.getCapabilities);
router.post('/ask', use, validate(v.askChatbotSchema), c.ask);
router.get('/threads', use, c.listThreads);
router.post('/threads', use, validate(v.createThreadSchema), c.createThread);
router.get('/threads/:id/messages', use, validate(v.idParamSchema), c.getThreadMessages);
router.patch('/threads/:id', use, validate(v.renameThreadSchema), c.renameThread);
router.delete('/threads/:id', use, validate(v.idParamSchema), c.deleteThread);
router.patch('/messages/:id/feedback', use, validate(v.feedbackSchema), c.setFeedback);
// Confirm card: the leave itself is still checked by leave.apply inside the leave service rules
router.post('/messages/:id/confirm-leave', use, checkPermission('leave.apply'), validate(v.confirmLeaveSchema), c.confirmLeave);
router.get('/history', use, c.getHistory);
router.delete('/history', use, c.clearHistory);

// Questions the assistant could not answer
router.post('/escalate', use, validate(v.escalateQuestionSchema), c.escalate);
router.get('/escalations/my', use, c.getMyEscalations);
router.get('/unanswered', hrQueue, c.getUnanswered);
router.patch('/unanswered/:id/answer', hrQueue, validate(v.answerQuestionSchema), c.answerUnanswered);
router.patch('/unanswered/:id/dismiss', hrQueue, validate(v.dismissQuestionSchema), c.dismissUnanswered);

// Settings and insights
router.get('/settings', use, c.getSettings);
router.patch('/settings', checkPermission('chatbot.manage'), validate(v.chatbotSettingsSchema), c.updateSettings);
router.get('/insights', hrQueue, c.getInsights);

export default router;
