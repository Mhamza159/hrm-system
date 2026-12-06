/**
 * @file chatbot.service.js
 * @description HR assistant (M16): conversations, asking (AI agent with the built-in engine as
 * fallback), leave confirm cards, the knowledge base, questions escalated to HR, settings and insights.
 */

import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import { PolicyDoc } from '../../models/policyDoc.model.js';
import { ChatMessage } from '../../models/chatMessage.model.js';
import { ChatThread } from '../../models/chatThread.model.js';
import { UnansweredQuestion } from '../../models/unanswered.model.js';
import { Setting } from '../../models/setting.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { Role } from '../../models/role.model.js';
import { notify } from '../../services/notify.service.js';
import { extractTextFromBuffer } from '../../services/documentParser.service.js';
import { getAvailableProviders } from '../../services/ai.service.js';
import * as leaveService from '../leaves/leave.service.js';
import { ApiError } from '../../utils/ApiError.js';
import { toolsFor, escapeRegex } from './tools/chatbot.tools.js';
import { answerWithAi } from './chatbot.agent.js';
import { answerOffline, detectLanguage, suggestionsFor } from './chatbot.intents.js';

export { escapeRegex, detectLanguage };

const DAY = 86400000;
const HISTORY_TURNS = 12;
const L = (lang, en, ur) => (lang === 'ur-roman' ? ur : en);
const page = (p, l) => {
  const pg = Math.max(1, parseInt(p, 10) || 1);
  const lim = Math.min(100, Math.max(1, parseInt(l, 10) || 20));
  return { pg, lim, skip: (pg - 1) * lim };
};

/** The signed-in user's employee record, with the names the assistant talks about */
const loadEmployee = (user) =>
  Employee.findOne({ ...(user.employeeId ? { _id: user.employeeId } : { userId: user._id }), isDeleted: { $ne: true } })
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .populate('managerId', 'name')
    .lean();

/* ------------------------------------------------------------- knowledge base */

export async function uploadPolicyDoc(file, body, user) {
  if (!file) throw new ApiError(400, 'Policy document file is required.');

  const { title, category = 'General', description = '' } = body;
  const originalName = file.originalname || 'document.pdf';
  const rawExt = path.extname(originalName).toLowerCase().replace('.', '');
  const ext = ['pdf', 'docx', 'doc', 'txt'].includes(rawExt) ? rawExt : 'pdf';

  const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'policies');
  fs.mkdirSync(uploadDir, { recursive: true });
  const safeFilename = `policy-${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
  fs.writeFileSync(path.join(uploadDir, safeFilename), file.buffer);

  // Real PDF / DOCX parsing: the assistant answers from this text
  const parsed = await extractTextFromBuffer(file.buffer, file.mimetype, originalName, null, 200000);
  const extractedText = parsed.isExtracted ? parsed.text : `${title}\nCategory: ${category}\n${description}`.trim();

  const doc = await PolicyDoc.create({
    title,
    category,
    description,
    fileUrl: `/uploads/policies/${safeFilename}`,
    fileType: ext,
    fileSize: file.size,
    extractedText,
    isActive: true,
    uploadedBy: user._id
  });
  return { ...doc.toObject(), textExtracted: parsed.isExtracted };
}

export async function getPolicyDocs({ page: p = 1, limit = 20, category, search, isActive } = {}) {
  const filter = { isDeleted: false };
  if (category && category !== 'All') filter.category = category;
  if (isActive !== undefined && isActive !== '') filter.isActive = isActive === 'true' || isActive === true;
  if (typeof search === 'string' && search.trim()) {
    const rx = { $regex: escapeRegex(search.trim()), $options: 'i' };
    filter.$or = [{ title: rx }, { description: rx }];
  }
  const { pg, lim, skip } = page(p, limit);
  const [items, total] = await Promise.all([
    PolicyDoc.find(filter).populate('uploadedBy', 'name email').sort({ createdAt: -1 }).skip(skip).limit(lim).lean(),
    PolicyDoc.countDocuments(filter)
  ]);
  return {
    items: items.map((d) => ({ ...d, textLength: (d.extractedText || '').length, extractedText: (d.extractedText || '').slice(0, 1500) })),
    total,
    page: pg,
    limit: lim,
    totalPages: Math.ceil(total / lim) || 1
  };
}

export async function updatePolicyDoc(id, data) {
  const doc = await PolicyDoc.findOne({ _id: id, isDeleted: false });
  if (!doc) throw new ApiError(404, 'Policy document not found.');
  for (const k of ['title', 'category', 'description', 'isActive']) if (data[k] !== undefined) doc[k] = data[k];
  await doc.save();
  return doc;
}

export async function deletePolicyDoc(id) {
  const doc = await PolicyDoc.findById(id);
  if (!doc || doc.isDeleted) throw new ApiError(404, 'Policy document not found.');
  doc.isDeleted = true;
  doc.isActive = false;
  await doc.save();
  return { message: 'Policy document successfully deleted.' };
}

/* -------------------------------------------------------------------- threads */

const ownThread = async (id, user) => {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw new ApiError(400, 'Invalid conversation id.');
  const thread = await ChatThread.findOne({ _id: id, userId: user._id, isDeleted: false });
  if (!thread) throw new ApiError(404, 'Conversation not found.');
  return thread;
};

export async function listThreads(user, { search } = {}) {
  const filter = { userId: user._id, isDeleted: false };
  if (typeof search === 'string' && search.trim()) filter.title = { $regex: escapeRegex(search.trim()), $options: 'i' };
  return ChatThread.find(filter).sort({ lastMessageAt: -1 }).limit(100).lean();
}

export const createThread = (user, { title } = {}) => ChatThread.create({ userId: user._id, title: title?.trim() || 'New chat' });

export async function renameThread(id, { title }, user) {
  const thread = await ownThread(id, user);
  thread.title = title.trim();
  await thread.save();
  return thread;
}

export async function deleteThread(id, user) {
  const thread = await ownThread(id, user);
  thread.isDeleted = true;
  await thread.save();
  await ChatMessage.updateMany({ threadId: thread._id }, { $set: { isCleared: true } });
  return { message: 'Conversation deleted.' };
}

/** Newest messages of a thread, returned oldest first for display */
const threadMessages = async (threadId, limit = 100) =>
  (await ChatMessage.find({ threadId, isCleared: false }).sort({ createdAt: -1, _id: -1 }).limit(limit).select('-toolCalls.result').lean()).reverse();

export async function getThreadMessages(id, user) {
  const thread = await ownThread(id, user);
  return { thread, items: await threadMessages(thread._id) };
}

/** Legacy single-conversation view: the user's latest conversation */
export async function getChatHistory(user) {
  const thread = await ChatThread.findOne({ userId: user._id, isDeleted: false }).sort({ lastMessageAt: -1 }).lean();
  return thread ? threadMessages(thread._id, 50) : [];
}

export async function clearChatHistory(user) {
  await ChatThread.updateMany({ userId: user._id, isDeleted: false }, { $set: { isDeleted: true } });
  await ChatMessage.updateMany({ userId: user._id, isCleared: false }, { $set: { isCleared: true } });
  return { message: 'Chat history cleared successfully.' };
}

/* ------------------------------------------------------------------------ ask */

export async function askChatbot({ message, threadId }, user) {
  const userQuery = String(message || '').trim();
  if (!userQuery) throw new ApiError(400, 'Message cannot be empty.');
  const language = detectLanguage(userQuery);

  const settings = await getChatbotSettings();
  if (settings.enabled === false) throw new ApiError(503, 'HR Chatbot is currently disabled by administrator.');

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const usedToday = await ChatMessage.countDocuments({ userId: user._id, role: 'user', createdAt: { $gte: todayStart } });
  if (usedToday >= settings.dailyLimitPerUser) {
    throw new ApiError(
      429,
      L(language, `Daily query limit of ${settings.dailyLimitPerUser} questions reached for today. Your limit will reset at midnight.`, `Aaj ke ${settings.dailyLimitPerUser} sawalon ki hadd (Daily query limit) poori ho gayi. Raat 12 baje dobara pooch sakte hain.`)
    );
  }

  const thread = threadId ? await ownThread(threadId, user) : await createThread(user);
  const employee = await loadEmployee(user);
  const ctx = { user, employee, language };

  // Context for the model: this thread's recent turns, before the new message is stored
  const history = (await threadMessages(thread._id, HISTORY_TURNS))
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }));

  await ChatMessage.create({ userId: user._id, employeeId: employee?._id, threadId: thread._id, role: 'user', content: userQuery, language });

  const answer = (await answerWithAi({ message: userQuery, history, ctx }).catch(() => null)) || { ...(await answerOffline(userQuery, ctx)), provider: 'offline' };

  const saved = await ChatMessage.create({
    userId: user._id,
    employeeId: employee?._id,
    threadId: thread._id,
    role: 'assistant',
    content: answer.reply,
    language,
    actions: answer.actions,
    sources: answer.sources,
    toolCalls: answer.toolCalls,
    provider: answer.provider
  });

  thread.messageCount += 2;
  thread.lastMessageAt = new Date();
  if (thread.title === 'New chat') thread.title = userQuery.replace(/\s+/g, ' ').slice(0, 60);
  await thread.save();

  return {
    reply: saved.content,
    messageId: saved._id,
    threadId: thread._id,
    threadTitle: thread.title,
    actions: saved.actions,
    sources: saved.sources,
    language,
    provider: answer.provider,
    createdAt: saved.createdAt
  };
}

/** Thumbs up / down on one of the assistant's replies */
export async function setFeedback(messageId, { rating }, user) {
  const msg = await ChatMessage.findOneAndUpdate({ _id: messageId, userId: user._id, role: 'assistant' }, { $set: { feedback: rating || null } }, { new: true }).lean();
  if (!msg) throw new ApiError(404, 'Message not found.');
  return { _id: msg._id, feedback: msg.feedback };
}

/**
 * Applies (or cancels) the leave drafted on a confirm card. The card is claimed atomically, so a
 * double click or a replay can never submit the same leave twice.
 */
export async function confirmLeaveAction(messageId, { cancel = false } = {}, user) {
  if (!mongoose.Types.ObjectId.isValid(String(messageId))) throw new ApiError(400, 'Invalid message id.');
  const claimed = await ChatMessage.findOneAndUpdate(
    { _id: messageId, userId: user._id, role: 'assistant', actions: { $elemMatch: { type: 'confirm_leave', status: 'pending' } } },
    { $set: { 'actions.$.status': cancel ? 'cancelled' : 'done' } },
    { new: true }
  );
  if (!claimed) {
    const exists = await ChatMessage.exists({ _id: messageId, userId: user._id });
    throw new ApiError(exists ? 409 : 404, exists ? 'This leave request was already confirmed or cancelled.' : 'Message not found.');
  }
  const action = claimed.actions.find((a) => a.type === 'confirm_leave');
  const lang = claimed.language;
  if (cancel) return { status: 'cancelled' };

  const d = action.payload || {};
  let leave;
  try {
    const employeeId = await leaveService.resolveEmployeeId(user);
    leave = await leaveService.applyLeave(employeeId, { leaveTypeId: d.leaveTypeId, startDate: d.startDate, endDate: d.endDate, halfDay: d.halfDay || 'none', reason: d.reason || 'Applied through the HR assistant' }, user);
  } catch (err) {
    // Hand the card back so the user can fix things and retry
    await ChatMessage.updateOne({ _id: claimed._id, 'actions.type': 'confirm_leave' }, { $set: { 'actions.$.status': 'pending' } });
    throw err;
  }

  const reply = L(
    lang,
    `Done. Your **${d.leaveType}** request (${d.startDate}${d.endDate !== d.startDate ? ` → ${d.endDate}` : ''}, ${leave.days} working day${leave.days === 1 ? '' : 's'}) was sent for approval. I'll let you know when it is decided.`,
    `Ho gaya! Aap ki **${d.leaveType}** request (${d.startDate}${d.endDate !== d.startDate ? ` → ${d.endDate}` : ''}, ${leave.days} working din) approval ke liye bhej di gayi hai. Faisla hone par notification mil jayegi.`
  );
  const note = await ChatMessage.create({
    userId: user._id,
    employeeId: leave.employeeId,
    threadId: claimed.threadId,
    role: 'assistant',
    content: reply,
    language: lang,
    provider: 'system',
    actions: [{ type: 'open_page', label: L(lang, 'Open my leaves', 'Meri leaves kholein'), payload: { path: '/leaves/my' } }]
  });
  if (claimed.threadId) await ChatThread.updateOne({ _id: claimed.threadId }, { $set: { lastMessageAt: new Date() }, $inc: { messageCount: 1 } });
  return { status: 'done', leaveId: leave._id, days: leave.days, leaveStatus: leave.status, message: note };
}

/* --------------------------------------------------------- capabilities */

export async function getCapabilities(user) {
  const settings = await getChatbotSettings();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const providers = getAvailableProviders();
  return {
    enabled: settings.enabled,
    ai: { live: providers.length > 0, provider: providers[0]?.name || null, model: providers[0]?.model || null, fallback: providers[1]?.name || null },
    tools: toolsFor(user).map((t) => t.name),
    suggestions: suggestionsFor(user),
    dailyLimit: settings.dailyLimitPerUser,
    usedToday: await ChatMessage.countDocuments({ userId: user._id, role: 'user', createdAt: { $gte: todayStart } })
  };
}

/* ------------------------------------------------------------- escalations */

/** Users allowed to answer escalated questions, found by permission rather than role name */
const answererIds = async () => {
  const roles = await Role.find({ $or: [{ name: 'Super Admin' }, { 'permissions.action': { $in: ['chatbot.unanswered.manage', 'manage'] } }] }).select('_id').lean();
  const users = await User.find({ roles: { $in: roles.map((r) => r._id) }, isActive: true }).select('_id').lean();
  return users.map((u) => u._id);
};

export async function escalateQuestion({ question, userLanguage, threadId }, user) {
  const cleanQuestion = String(question || '').trim();
  if (cleanQuestion.length < 3) throw new ApiError(400, 'Question must be at least 3 characters long.');

  // Same question already waiting: don't create a second ticket
  const existing = await UnansweredQuestion.findOne({ userId: user._id, status: 'Pending', question: { $regex: `^${escapeRegex(cleanQuestion)}$`, $options: 'i' } });
  if (existing) return existing;

  let thread = null;
  if (threadId && mongoose.Types.ObjectId.isValid(String(threadId))) thread = await ChatThread.findOne({ _id: threadId, userId: user._id }).select('_id').lean();

  const doc = await UnansweredQuestion.create({
    userId: user._id,
    employeeId: user.employeeId,
    question: cleanQuestion,
    userLanguage: userLanguage || detectLanguage(cleanQuestion),
    status: 'Pending',
    threadId: thread?._id || null
  });

  try {
    const ids = (await answererIds()).filter((id) => String(id) !== String(user._id));
    if (ids.length) {
      await notify(ids, {
        type: 'system',
        module: 'chatbot',
        title: 'New question for HR',
        body: `An employee asked the assistant something it could not answer: "${cleanQuestion.slice(0, 80)}${cleanQuestion.length > 80 ? '…' : ''}"`,
        link: '/chatbot/unanswered'
      });
    }
  } catch {
    // Notifications never block the escalation
  }
  return doc;
}

export const getMyEscalations = (user) =>
  UnansweredQuestion.find({ userId: user._id }).populate('answeredBy', 'name').sort({ createdAt: -1 }).limit(50).lean();

export async function getUnansweredQuestions({ page: p = 1, limit = 20, status, search } = {}) {
  const filter = {};
  if (status && status !== 'All') filter.status = status;
  if (typeof search === 'string' && search.trim()) filter.question = { $regex: escapeRegex(search.trim()), $options: 'i' };
  const { pg, lim, skip } = page(p, limit);
  const [items, total, counts] = await Promise.all([
    UnansweredQuestion.find(filter)
      .populate('userId', 'name email')
      .populate('employeeId', 'name employeeCode avatar departmentId')
      .populate('answeredBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(lim)
      .lean(),
    UnansweredQuestion.countDocuments(filter),
    UnansweredQuestion.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
  ]);
  return {
    items,
    total,
    page: pg,
    limit: lim,
    totalPages: Math.ceil(total / lim) || 1,
    counts: Object.fromEntries(['Pending', 'Answered', 'Dismissed'].map((s) => [s, counts.find((c) => c._id === s)?.n || 0]))
  };
}

/** Posts a message into the employee's conversation (the one the question came from, else their latest) */
const postToEmployee = async (q, content, lang) => {
  let threadId = q.threadId;
  if (!threadId || !(await ChatThread.exists({ _id: threadId, isDeleted: false }))) {
    const latest = await ChatThread.findOne({ userId: q.userId, isDeleted: false }).sort({ lastMessageAt: -1 }).select('_id').lean();
    threadId = latest?._id || (await ChatThread.create({ userId: q.userId, title: 'Answers from HR' }))._id;
  }
  await ChatMessage.create({ userId: q.userId, employeeId: q.employeeId, threadId, role: 'assistant', content, language: lang, provider: 'hr' });
  await ChatThread.updateOne({ _id: threadId }, { $set: { lastMessageAt: new Date() }, $inc: { messageCount: 1 } });
};

export async function answerUnansweredQuestion(id, { answer, shareAsFaq = false }, user) {
  const text = String(answer || '').trim();
  if (!text) throw new ApiError(400, 'Answer cannot be empty.');
  const q = await UnansweredQuestion.findById(id);
  if (!q) throw new ApiError(404, 'Unanswered question record not found.');
  const firstAnswer = q.status !== 'Answered';

  q.status = 'Answered';
  q.answer = text;
  q.shareAsFaq = Boolean(shareAsFaq);
  q.answeredBy = user._id;
  q.answeredAt = new Date();
  await q.save();

  const lang = q.userLanguage;
  try {
    await postToEmployee(
      q,
      L(lang, `**Answer from HR**\n\n> ${q.question}\n\n${text}`, `**HR ka jawab**\n\n> ${q.question}\n\n${text}`),
      lang
    );
    await notify(q.userId, {
      type: 'system',
      module: 'chatbot',
      title: firstAnswer ? 'HR answered your question' : 'HR updated their answer',
      body: `"${q.question.slice(0, 60)}${q.question.length > 60 ? '…' : ''}": ${text.slice(0, 90)}${text.length > 90 ? '…' : ''}`,
      link: '/assistant'
    });
  } catch {
    // The answer is saved; delivery problems never undo it
  }
  return q;
}

export async function dismissUnansweredQuestion(id, { reason = '' }, user) {
  const q = await UnansweredQuestion.findById(id);
  if (!q) throw new ApiError(404, 'Unanswered question record not found.');
  if (q.status !== 'Pending') throw new ApiError(409, `Only pending questions can be dismissed (this one is ${q.status.toLowerCase()}).`);
  q.status = 'Dismissed';
  q.answer = reason.trim();
  q.answeredBy = user._id;
  q.answeredAt = new Date();
  await q.save();
  try {
    await notify(q.userId, {
      type: 'system',
      module: 'chatbot',
      title: 'HR closed your question',
      body: `"${q.question.slice(0, 60)}"${reason.trim() ? `: ${reason.trim().slice(0, 90)}` : ''}`,
      link: '/assistant'
    });
  } catch {
    // non-blocking
  }
  return q;
}

/* ---------------------------------------------------------------- settings */

export async function getChatbotSettings() {
  const setting = await Setting.findOne({ key: 'chatbot' }).lean();
  const v = setting?.value || {};
  return { enabled: v.enabled !== false, dailyLimitPerUser: v.dailyLimitPerUser || 30 };
}

export async function updateChatbotSettings(data, user) {
  const merged = { ...(await getChatbotSettings()) };
  if (data.enabled !== undefined) merged.enabled = data.enabled;
  if (data.dailyLimitPerUser !== undefined) merged.dailyLimitPerUser = data.dailyLimitPerUser;
  const setting = await Setting.findOneAndUpdate({ key: 'chatbot' }, { key: 'chatbot', value: merged, updatedBy: user._id }, { upsert: true, new: true });
  return setting.value;
}

/* ---------------------------------------------------------------- insights */

export async function getInsights({ days = 14 } = {}) {
  const span = Math.min(90, Math.max(7, parseInt(days, 10) || 14));
  const since = new Date(Date.now() - (span - 1) * DAY);
  since.setHours(0, 0, 0, 0);

  const [perDay, providers, tools, feedback, users, escalations, threads] = await Promise.all([
    ChatMessage.aggregate([
      { $match: { role: 'user', createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Karachi' } }, n: { $sum: 1 } } }
    ]),
    ChatMessage.aggregate([{ $match: { role: 'assistant', createdAt: { $gte: since } } }, { $group: { _id: { $ifNull: ['$provider', 'offline'] }, n: { $sum: 1 } } }]),
    ChatMessage.aggregate([
      { $match: { role: 'assistant', createdAt: { $gte: since } } },
      { $unwind: '$toolCalls' },
      { $group: { _id: '$toolCalls.name', n: { $sum: 1 } } },
      { $sort: { n: -1 } }
    ]),
    ChatMessage.aggregate([{ $match: { role: 'assistant', feedback: { $in: ['up', 'down'] }, createdAt: { $gte: since } } }, { $group: { _id: '$feedback', n: { $sum: 1 } } }]),
    ChatMessage.distinct('userId', { role: 'user', createdAt: { $gte: since } }),
    UnansweredQuestion.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    ChatThread.countDocuments({ createdAt: { $gte: since } })
  ]);

  const byDay = new Map(perDay.map((d) => [d._id, d.n]));
  const series = Array.from({ length: span }, (_, i) => {
    const key = new Date(since.getTime() + i * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    return { date: key, questions: byDay.get(key) || 0 };
  });
  const count = (rows, k) => rows.find((r) => r._id === k)?.n || 0;
  const replies = providers.reduce((n, p) => n + p.n, 0);
  const aiReplies = providers.filter((p) => !['offline', 'hr', 'system'].includes(p._id)).reduce((n, p) => n + p.n, 0);

  return {
    days: span,
    totals: {
      questions: series.reduce((n, d) => n + d.questions, 0),
      activeUsers: users.length,
      conversations: threads,
      aiShare: replies ? Math.round((aiReplies / replies) * 100) : 0,
      helpful: count(feedback, 'up'),
      notHelpful: count(feedback, 'down')
    },
    series,
    providers: providers.map((p) => ({ name: p._id, count: p.n })),
    tools: tools.map((t) => ({ name: t._id, count: t.n })),
    escalations: { Pending: count(escalations, 'Pending'), Answered: count(escalations, 'Answered'), Dismissed: count(escalations, 'Dismissed') },
    ai: { live: getAvailableProviders().length > 0, provider: getAvailableProviders()[0]?.name || null }
  };
}
