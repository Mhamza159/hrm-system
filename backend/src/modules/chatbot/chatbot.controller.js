/**
 * @file chatbot.controller.js
 * @description HTTP layer for the HR assistant (M16). Every handler is a thin call into the service.
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import * as s from './chatbot.service.js';

const ok = (status, pick) =>
  asyncHandler(async (req, res) => {
    const data = await pick(req);
    res.status(status).json({ success: true, ...(data?.message && Object.keys(data).length === 1 ? { message: data.message } : { data }) });
  });

// Knowledge base
export const uploadPolicy = asyncHandler(async (req, res) => {
  const data = await s.uploadPolicyDoc(req.file, req.body, req.user);
  res.status(201).json({ success: true, message: 'Policy document uploaded and indexed successfully.', data });
});
export const getPolicies = ok(200, (req) => s.getPolicyDocs(req.query));
export const updatePolicy = ok(200, (req) => s.updatePolicyDoc(req.params.id, req.body));
export const deletePolicy = ok(200, (req) => s.deletePolicyDoc(req.params.id));

// Conversations
export const ask = ok(200, (req) => s.askChatbot(req.body, req.user));
export const getCapabilities = ok(200, (req) => s.getCapabilities(req.user));
export const listThreads = ok(200, async (req) => ({ items: await s.listThreads(req.user, req.query) }));
export const createThread = ok(201, (req) => s.createThread(req.user, req.body));
export const renameThread = ok(200, (req) => s.renameThread(req.params.id, req.body, req.user));
export const deleteThread = ok(200, (req) => s.deleteThread(req.params.id, req.user));
export const getThreadMessages = ok(200, (req) => s.getThreadMessages(req.params.id, req.user));
export const setFeedback = ok(200, (req) => s.setFeedback(req.params.id, req.body, req.user));
export const confirmLeave = ok(200, (req) => s.confirmLeaveAction(req.params.id, req.body, req.user));
export const getHistory = ok(200, async (req) => ({ items: await s.getChatHistory(req.user) }));
export const clearHistory = ok(200, (req) => s.clearChatHistory(req.user));

// Escalations
export const escalate = asyncHandler(async (req, res) => {
  const data = await s.escalateQuestion(req.body, req.user);
  res.status(201).json({ success: true, message: 'Question sent to HR.', data });
});
export const getMyEscalations = ok(200, async (req) => ({ items: await s.getMyEscalations(req.user) }));
export const getUnanswered = ok(200, (req) => s.getUnansweredQuestions(req.query));
export const answerUnanswered = ok(200, (req) => s.answerUnansweredQuestion(req.params.id, req.body, req.user));
export const dismissUnanswered = ok(200, (req) => s.dismissUnansweredQuestion(req.params.id, req.body, req.user));

// Settings and insights
export const getSettings = ok(200, () => s.getChatbotSettings());
export const updateSettings = ok(200, (req) => s.updateChatbotSettings(req.body, req.user));
export const getInsights = ok(200, (req) => s.getInsights(req.query));
