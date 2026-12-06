/**
 * @file chat.service.js
 * @description Internal Chat (M24): direct chats, groups, department channels,
 * messages (reply, edit, delete, reactions), read receipts, presence and search.
 *
 * Access rules:
 * - Only participants can read, post, react or mark read. No role bypass: other people's chats are private.
 * - Group settings and members: the group admin, or chat.create_group with scope 'all'.
 * - Deleting someone else's message and archiving: chat.archive (moderators).
 * Real-time: message events go to every participant's personal room (`user:<id>`), so every
 * open tab updates without having to join the conversation room first. Typing uses the room.
 */

import mongoose from 'mongoose';
import { Conversation } from '../../models/conversation.model.js';
import { Message } from '../../models/message.model.js';
import { User } from '../../models/user.model.js';
import { Employee } from '../../models/employee.model.js';
import { Department } from '../../models/department.model.js';
import { Notification } from '../../models/notification.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { notify } from '../../services/notify.service.js';
import { emitToUser, isUserOnline } from '../../services/socket.service.js';
import { userHasPermission } from '../leaves/leave.service.js';

const escapeRegex = (str) => (typeof str === 'string' ? str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '');
const idStr = (v) => String(v?._id || v);
const oid = (v) => new mongoose.Types.ObjectId(idStr(v));

const PARTICIPANT_POPULATE = {
  path: 'participants',
  select: 'email employeeId lastSeenAt',
  populate: {
    path: 'employeeId',
    select: 'name avatar departmentId designationId',
    populate: [
      { path: 'departmentId', select: 'name' },
      { path: 'designationId', select: 'title' }
    ]
  }
};

const SENDER_POPULATE = {
  path: 'senderId',
  select: 'email employeeId',
  populate: { path: 'employeeId', select: 'name avatar' }
};

const REPLY_POPULATE = {
  path: 'replyTo',
  select: 'content senderId isDeleted messageType attachments',
  populate: SENDER_POPULATE
};

const displayName = (userDoc) =>
  userDoc?.employeeId?.name || userDoc?.email?.split('@')[0] || 'Coworker';

const formatParticipant = (userDoc) => {
  if (!userDoc?._id) return null;
  const emp = userDoc.employeeId;
  return {
    _id: userDoc._id,
    email: userDoc.email,
    name: displayName(userDoc),
    avatar: emp?.avatar || '',
    designation: emp?.designationId?.title || '',
    department: emp?.departmentId?.name || '',
    isOnline: isUserOnline(userDoc._id),
    lastSeenAt: userDoc.lastSeenAt || null
  };
};

const formatMessage = (m) => {
  const sender = m.senderId;
  const reply = m.replyTo && m.replyTo._id ? m.replyTo : null;
  return {
    _id: m._id,
    conversationId: m.conversationId,
    clientId: m.clientId || null,
    senderId: sender?._id || sender,
    senderName: displayName(sender),
    senderAvatar: sender?.employeeId?.avatar || '',
    content: m.isDeleted ? '' : m.content,
    messageType: m.messageType,
    attachments: m.isDeleted ? [] : m.attachments || [],
    readBy: m.readBy || [],
    reactions: m.isDeleted ? [] : m.reactions || [],
    replyTo: reply
      ? {
          _id: reply._id,
          senderId: reply.senderId?._id || reply.senderId,
          senderName: displayName(reply.senderId),
          content: reply.isDeleted ? '' : (reply.content || '').slice(0, 200),
          hasAttachment: !reply.isDeleted && (reply.attachments || []).length > 0,
          isDeleted: Boolean(reply.isDeleted)
        }
      : null,
    editedAt: m.editedAt || null,
    isDeleted: Boolean(m.isDeleted),
    createdAt: m.createdAt,
    updatedAt: m.updatedAt
  };
};

const loadMessage = async (messageId) => {
  const m = await Message.findById(messageId).populate(SENDER_POPULATE).populate(REPLY_POPULATE).lean();
  return m ? formatMessage(m) : null;
};

const formatConversation = (conv, currentUserId, unreadCount = 0) => {
  const me = idStr(currentUserId);
  const participants = (conv.participants || []).map(formatParticipant).filter(Boolean);
  let name = conv.name;
  let otherParticipant = null;
  if (conv.type === 'direct') {
    otherParticipant = participants.find((p) => idStr(p._id) !== me) || participants[0] || null;
    name = otherParticipant?.name || 'Direct chat';
  } else if (conv.type === 'department') {
    name = conv.name || 'Department channel';
  }
  return {
    _id: conv._id,
    type: conv.type,
    name,
    rawName: conv.name,
    description: conv.description || '',
    departmentId: conv.departmentId,
    participants,
    admin: conv.admin,
    isAdmin: conv.admin ? idStr(conv.admin) === me : false,
    isArchived: Boolean(conv.isArchived),
    archivedAt: conv.archivedAt,
    archivedBy: conv.archivedBy,
    lastMessage: conv.lastMessage,
    lastMessageAt: conv.lastMessageAt,
    unreadCount,
    otherParticipant,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt
  };
};

const unreadFilter = (userId, conversationIds) => ({
  conversationId: Array.isArray(conversationIds) ? { $in: conversationIds } : conversationIds,
  senderId: { $ne: oid(userId) },
  isDeleted: false,
  messageType: { $ne: 'system' },
  'readBy.userId': { $ne: oid(userId) }
});

const unreadCountsFor = async (userId, conversationIds) => {
  if (!conversationIds.length) return new Map();
  const rows = await Message.aggregate([
    { $match: unreadFilter(userId, conversationIds) },
    { $group: { _id: '$conversationId', n: { $sum: 1 } } }
  ]);
  return new Map(rows.map((r) => [idStr(r._id), r.n]));
};

const loadFormattedConversation = async (conversationId, userId) => {
  const conv = await Conversation.findById(conversationId).populate(PARTICIPANT_POPULATE).lean();
  if (!conv) throw new ApiError(404, 'Conversation not found');
  const counts = await unreadCountsFor(userId, [conv._id]);
  return formatConversation(conv, userId, counts.get(idStr(conv._id)) || 0);
};

/** Loads a conversation and throws unless the user is a participant. */
const requireParticipant = async (conversationId, userId) => {
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw new ApiError(404, 'Conversation not found');
  if (!conv.participants.some((p) => idStr(p) === idStr(userId))) {
    throw new ApiError(403, 'You are not a participant in this conversation');
  }
  return conv;
};

const canManageGroup = (user, conv) =>
  idStr(conv.admin) === idStr(user._id) || userHasPermission(user, 'chat.create_group', ['all']);

const isModerator = (user) => userHasPermission(user, 'chat.archive', ['all']);

const emitToParticipants = (participantIds, event, payload) => {
  participantIds.forEach((p) => emitToUser(idStr(p), event, payload));
};

/** Writes a system line ("Ali added Sara") into a conversation and pushes it live. */
const postSystemMessage = async (conv, actorId, content) => {
  const now = new Date();
  const msg = await Message.create({
    conversationId: conv._id,
    senderId: actorId,
    content,
    messageType: 'system',
    readBy: [{ userId: actorId, readAt: now }]
  });
  await Conversation.updateOne(
    { _id: conv._id },
    { $set: { lastMessage: { content, senderId: actorId, sentAt: msg.createdAt, messageType: 'system' }, lastMessageAt: msg.createdAt } }
  );
  const formatted = await loadMessage(msg._id);
  emitToParticipants(conv.participants, 'chat:message', formatted);
  return formatted;
};

const nameOf = async (userId) => {
  const u = await User.findById(userId).select('email employeeId').populate('employeeId', 'name').lean();
  return displayName(u);
};

const assertActiveUsers = async (ids) => {
  const unique = [...new Set(ids.map(idStr))];
  const count = await User.countDocuments({ _id: { $in: unique }, isActive: true, isDeleted: false });
  if (count !== unique.length) throw new ApiError(404, 'One or more selected people are not active users');
  return unique;
};

// ─── Directory and profiles ────────────────────────────────────────────────

/** People the caller can start a chat with (any active user; chat.access is the gate). */
export const getDirectory = async (user, { q = '', limit = 50 } = {}) => {
  const filter = { _id: { $ne: user._id }, isActive: true, isDeleted: false };
  const term = escapeRegex(String(q).trim());
  if (term) {
    const rx = new RegExp(term, 'i');
    const emps = await Employee.find({ isDeleted: false, name: rx }).select('userId').limit(200).lean();
    filter.$or = [{ email: rx }, { _id: { $in: emps.map((e) => e.userId).filter(Boolean) } }];
  }
  const users = await User.find(filter)
    .select('email employeeId lastSeenAt')
    .populate(PARTICIPANT_POPULATE.populate)
    .limit(Math.min(Math.max(Number(limit) || 50, 1), 100))
    .lean();
  return users.map(formatParticipant).sort((a, b) => a.name.localeCompare(b.name));
};

export const getUserProfile = async (user, targetUserId) => {
  const u = await User.findOne({ _id: targetUserId, isDeleted: false })
    .select('email employeeId lastSeenAt isActive')
    .populate(PARTICIPANT_POPULATE.populate)
    .lean();
  if (!u) throw new ApiError(404, 'User not found');
  // Chats the caller shares with this person, so the profile can show "groups in common"
  const shared = await Conversation.find({
    type: { $ne: 'direct' },
    participants: { $all: [oid(user._id), oid(targetUserId)] }
  })
    .select('name type')
    .limit(20)
    .lean();
  return { ...formatParticipant(u), isActive: u.isActive, sharedConversations: shared };
};

// ─── Conversations ─────────────────────────────────────────────────────────

export const getConversations = async (user) => {
  // Keep the caller's department channel membership current before listing
  await syncDepartmentChannels(user._id).catch((err) =>
    console.warn(`[chat.service] department sync skipped: ${err.message}`)
  );
  const convs = await Conversation.find({ participants: oid(user._id) })
    .sort({ lastMessageAt: -1 })
    .populate(PARTICIPANT_POPULATE)
    .lean();
  const counts = await unreadCountsFor(user._id, convs.map((c) => c._id));
  return convs.map((c) => formatConversation(c, user._id, counts.get(idStr(c._id)) || 0));
};

export const getUnreadTotal = async (user) => {
  const convs = await Conversation.find({ participants: oid(user._id) }).select('_id').lean();
  if (!convs.length) return { total: 0 };
  const total = await Message.countDocuments(unreadFilter(user._id, convs.map((c) => c._id)));
  return { total };
};

export const getOrCreateDirectConversation = async (user, targetUserId) => {
  if (idStr(user._id) === idStr(targetUserId)) {
    throw new ApiError(400, 'You cannot start a chat with yourself');
  }
  await assertActiveUsers([targetUserId]);
  const directKey = [idStr(user._id), idStr(targetUserId)].sort().join('_');
  let conv = await Conversation.findOne({ directKey }).select('_id').lean();
  if (!conv) {
    try {
      conv = await Conversation.create({
        type: 'direct',
        directKey,
        participants: [user._id, targetUserId],
        lastMessageAt: new Date()
      });
    } catch (err) {
      // Double click / concurrent create: the unique directKey index picks a winner
      if (err.code !== 11000) throw err;
      conv = await Conversation.findOne({ directKey }).select('_id').lean();
    }
  }
  return loadFormattedConversation(conv._id, user._id);
};

export const createGroupConversation = async (user, { name, description, participants = [] }) => {
  const others = participants.map(idStr).filter((p) => p !== idStr(user._id));
  if (!others.length) throw new ApiError(400, 'Add at least one other person to the group');
  await assertActiveUsers(others);
  const conv = await Conversation.create({
    type: 'group',
    name,
    description: description || '',
    admin: user._id,
    participants: [user._id, ...new Set(others)].map(oid),
    lastMessageAt: new Date()
  });
  await postSystemMessage(conv, user._id, `${await nameOf(user._id)} created the group "${name}"`);
  emitToParticipants(conv.participants, 'chat:conversation_changed', { conversationId: conv._id });
  return loadFormattedConversation(conv._id, user._id);
};

/**
 * Keeps the caller's department channel in step with HR data: the channel holds every active
 * user of the department, and the caller is dropped from channels of departments they left.
 */
export const syncDepartmentChannels = async (userId) => {
  const employee = await Employee.findOne({ userId, isDeleted: false }).select('departmentId').lean();
  const deptId = employee?.departmentId || null;

  await Conversation.updateMany(
    { type: 'department', participants: oid(userId), ...(deptId ? { departmentId: { $ne: deptId } } : {}) },
    { $pull: { participants: oid(userId) } }
  );
  if (!deptId) return null;

  const department = await Department.findById(deptId).select('name').lean();
  if (!department) return null;

  const deptEmployees = await Employee.find({ departmentId: deptId, isDeleted: false, userId: { $ne: null } })
    .select('userId')
    .lean();
  const activeUsers = await User.find({
    _id: { $in: deptEmployees.map((e) => e.userId) },
    isActive: true,
    isDeleted: false
  })
    .select('_id')
    .lean();
  const memberIds = activeUsers.map((u) => u._id);
  if (!memberIds.some((m) => idStr(m) === idStr(userId))) memberIds.push(oid(userId));

  let deptConv = await Conversation.findOne({ type: 'department', departmentId: deptId });
  if (!deptConv) {
    try {
      deptConv = await Conversation.create({
        type: 'department',
        name: `${department.name}`,
        description: `Channel for everyone in ${department.name}`,
        departmentId: deptId,
        participants: memberIds,
        lastMessageAt: new Date()
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
      deptConv = await Conversation.findOne({ type: 'department', departmentId: deptId });
    }
  } else {
    const before = new Set(deptConv.participants.map(idStr));
    const after = new Set(memberIds.map(idStr));
    const changed = before.size !== after.size || [...after].some((id) => !before.has(id));
    if (changed) {
      await Conversation.updateOne({ _id: deptConv._id }, { $set: { participants: memberIds } });
    }
  }
  return loadFormattedConversation(deptConv._id, userId);
};

export const getConversationById = async (user, conversationId) => {
  await requireParticipant(conversationId, user._id);
  return loadFormattedConversation(conversationId, user._id);
};

export const updateGroup = async (user, conversationId, { name, description }) => {
  const conv = await requireParticipant(conversationId, user._id);
  if (conv.type !== 'group') throw new ApiError(400, 'Only group chats can be renamed');
  if (!canManageGroup(user, conv)) throw new ApiError(403, 'Only the group admin can change group details');
  if (conv.isArchived) throw new ApiError(403, 'This conversation is archived and read-only');
  const renamed = name !== undefined && name !== conv.name;
  if (name !== undefined) conv.name = name;
  if (description !== undefined) conv.description = description;
  await conv.save();
  if (renamed) await postSystemMessage(conv, user._id, `${await nameOf(user._id)} renamed the group to "${name}"`);
  emitToParticipants(conv.participants, 'chat:conversation_changed', { conversationId: conv._id });
  return loadFormattedConversation(conv._id, user._id);
};

export const modifyParticipants = async (user, conversationId, { action, userId: targetUserId }) => {
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw new ApiError(404, 'Conversation not found');
  if (conv.type !== 'group') throw new ApiError(400, 'Members can only be changed in group chats');
  if (!canManageGroup(user, conv)) throw new ApiError(403, 'Only the group admin can add or remove members');
  if (conv.isArchived) throw new ApiError(403, 'This conversation is archived and read-only');

  const target = idStr(targetUserId);
  const isMember = conv.participants.some((p) => idStr(p) === target);
  const actorName = await nameOf(user._id);
  const targetName = await nameOf(target);
  const before = [...conv.participants];

  if (action === 'add') {
    if (isMember) throw new ApiError(409, 'This person is already in the group');
    await assertActiveUsers([target]);
    conv.participants.push(oid(target));
    await conv.save();
    await postSystemMessage(conv, user._id, `${actorName} added ${targetName}`);
  } else {
    if (!isMember) throw new ApiError(404, 'This person is not in the group');
    if (target === idStr(user._id)) throw new ApiError(400, 'Use "Leave group" to leave');
    if (target === idStr(conv.admin)) throw new ApiError(400, 'The group admin cannot be removed');
    conv.participants = conv.participants.filter((p) => idStr(p) !== target);
    await conv.save();
    await postSystemMessage(conv, user._id, `${actorName} removed ${targetName}`);
    emitToUser(target, 'chat:conversation_removed', { conversationId: conv._id });
  }
  emitToParticipants(action === 'add' ? conv.participants : before, 'chat:conversation_changed', {
    conversationId: conv._id
  });
  return loadFormattedConversation(conv._id, user._id);
};

export const leaveConversation = async (user, conversationId) => {
  const conv = await requireParticipant(conversationId, user._id);
  if (conv.type !== 'group') throw new ApiError(400, 'You can only leave group chats');
  const me = idStr(user._id);
  conv.participants = conv.participants.filter((p) => idStr(p) !== me);
  // Hand the admin role to the longest-standing remaining member
  if (idStr(conv.admin) === me) conv.admin = conv.participants[0] || null;
  await conv.save();
  if (conv.participants.length) {
    await postSystemMessage(conv, user._id, `${await nameOf(user._id)} left the group`);
    emitToParticipants(conv.participants, 'chat:conversation_changed', { conversationId: conv._id });
  }
  emitToUser(me, 'chat:conversation_removed', { conversationId: conv._id });
  return { conversationId: conv._id, left: true };
};

/** Route is gated by chat.archive; archived chats are read-only for everyone. */
export const setArchived = async (user, conversationId, archived = true) => {
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw new ApiError(404, 'Conversation not found');
  conv.isArchived = archived;
  conv.archivedAt = archived ? new Date() : null;
  conv.archivedBy = archived ? user._id : null;
  await conv.save();
  emitToParticipants(conv.participants, 'chat:conversation_changed', { conversationId: conv._id });
  return loadFormattedConversation(conv._id, user._id);
};

// ─── Messages ──────────────────────────────────────────────────────────────

/**
 * Newest-first window, returned oldest-first. `before` (ISO date) loads older history;
 * a cursor rather than page numbers so new messages arriving don't shift the window.
 */
export const getMessages = async (user, conversationId, { before, limit = 40 } = {}) => {
  await requireParticipant(conversationId, user._id);
  const numLimit = Math.min(Math.max(parseInt(limit, 10) || 40, 1), 100);
  const filter = { conversationId: oid(conversationId) };
  if (before) {
    const d = new Date(before);
    if (Number.isNaN(d.getTime())) throw new ApiError(400, 'Invalid "before" cursor');
    filter.createdAt = { $lt: d };
  }
  const rows = await Message.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(numLimit + 1)
    .populate(SENDER_POPULATE)
    .populate(REPLY_POPULATE)
    .lean();
  const hasMore = rows.length > numLimit;
  const messages = rows.slice(0, numLimit).reverse().map(formatMessage);
  return { messages, meta: { limit: numLimit, hasMore, nextBefore: hasMore ? messages[0]?.createdAt : null } };
};

const notifyOfflineRecipients = async (conv, senderId, senderName, preview) => {
  const link = `/chat?c=${conv._id}`;
  const offline = conv.participants.map(idStr).filter((p) => p !== idStr(senderId) && !isUserOnline(p));
  if (!offline.length) return;
  // One unread notification per chat is enough; don't stack one per message
  const already = await Notification.find({ userId: { $in: offline }, module: 'chat', link, isRead: false })
    .select('userId')
    .lean();
  const has = new Set(already.map((n) => idStr(n.userId)));
  const targets = offline.filter((p) => !has.has(p));
  if (!targets.length) return;
  const title = conv.type === 'direct' ? `New message from ${senderName}` : `New messages in ${conv.name}`;
  await notify(targets, {
    module: 'chat',
    priority: 'normal',
    title,
    body: preview.slice(0, 100),
    link,
    channels: ['inApp']
  });
};

export const sendMessage = async (
  user,
  conversationId,
  { content = '', messageType = 'text', attachments = [], replyTo = null, clientId = null }
) => {
  const conv = await requireParticipant(conversationId, user._id);
  if (conv.isArchived) throw new ApiError(403, 'This conversation is archived and read-only');

  if (replyTo) {
    const parent = await Message.findOne({ _id: replyTo, conversationId: conv._id }).select('_id').lean();
    if (!parent) throw new ApiError(400, 'The message you are replying to is not in this conversation');
  }

  // Retried send with the same clientId: return the stored message instead of duplicating it
  if (clientId) {
    const existing = await Message.findOne({ conversationId: conv._id, senderId: user._id, clientId }).select('_id').lean();
    if (existing) return loadMessage(existing._id);
  }

  const now = new Date();
  const type = messageType === 'system' ? 'text' : messageType; // clients cannot forge system lines
  const msg = await Message.create({
    conversationId: conv._id,
    senderId: user._id,
    content,
    messageType: type,
    attachments,
    replyTo: replyTo || null,
    clientId,
    readBy: [{ userId: user._id, readAt: now }]
  });

  const preview = content || (attachments.length ? `Sent ${attachments.length === 1 ? 'an attachment' : `${attachments.length} attachments`}` : '');
  await Conversation.updateOne(
    { _id: conv._id },
    { $set: { lastMessage: { content: preview, senderId: user._id, sentAt: msg.createdAt, messageType: type }, lastMessageAt: msg.createdAt } }
  );

  const formatted = await loadMessage(msg._id);
  emitToParticipants(conv.participants, 'chat:message', formatted);

  notifyOfflineRecipients(conv, user._id, formatted.senderName, preview).catch((err) =>
    console.warn(`[chat.service] chat notification skipped: ${err.message}`)
  );
  return formatted;
};

const loadOwnMessage = async (user, messageId) => {
  const msg = await Message.findById(messageId);
  if (!msg) throw new ApiError(404, 'Message not found');
  const conv = await requireParticipant(msg.conversationId, user._id);
  if (conv.isArchived) throw new ApiError(403, 'This conversation is archived and read-only');
  if (msg.isDeleted) throw new ApiError(410, 'This message was deleted');
  if (msg.messageType === 'system') throw new ApiError(400, 'System messages cannot be changed');
  return { msg, conv };
};

const refreshLastMessageIfLatest = async (conv, msg, content) => {
  if (conv.lastMessage?.sentAt && new Date(conv.lastMessage.sentAt).getTime() === msg.createdAt.getTime()) {
    await Conversation.updateOne({ _id: conv._id }, { $set: { 'lastMessage.content': content } });
  }
};

export const editMessage = async (user, messageId, { content }) => {
  const { msg, conv } = await loadOwnMessage(user, messageId);
  if (idStr(msg.senderId) !== idStr(user._id)) throw new ApiError(403, 'You can only edit your own messages');
  if (!content && !msg.attachments.length) throw new ApiError(400, 'Message cannot be empty');
  msg.content = content;
  msg.editedAt = new Date();
  await msg.save();
  await refreshLastMessageIfLatest(conv, msg, content || 'Sent an attachment');
  const formatted = await loadMessage(msg._id);
  emitToParticipants(conv.participants, 'chat:message_updated', formatted);
  return formatted;
};

export const deleteMessage = async (user, messageId) => {
  const { msg, conv } = await loadOwnMessage(user, messageId);
  if (idStr(msg.senderId) !== idStr(user._id) && !isModerator(user)) {
    throw new ApiError(403, 'You can only delete your own messages');
  }
  msg.isDeleted = true;
  msg.deletedAt = new Date();
  msg.content = '';
  msg.attachments = [];
  msg.reactions = [];
  await msg.save();
  await refreshLastMessageIfLatest(conv, msg, 'Message deleted');
  const formatted = await loadMessage(msg._id);
  emitToParticipants(conv.participants, 'chat:message_updated', formatted);
  return formatted;
};

export const toggleReaction = async (user, messageId, emoji) => {
  const { msg, conv } = await loadOwnMessage(user, messageId);
  const me = idStr(user._id);
  const has = msg.reactions.some((r) => r.emoji === emoji && idStr(r.userId) === me);
  if (has) {
    msg.reactions = msg.reactions.filter((r) => !(r.emoji === emoji && idStr(r.userId) === me));
  } else {
    if (new Set(msg.reactions.map((r) => r.emoji)).size >= 20) throw new ApiError(400, 'Too many different reactions');
    msg.reactions.push({ emoji, userId: user._id });
  }
  await msg.save();
  const formatted = await loadMessage(msg._id);
  emitToParticipants(conv.participants, 'chat:message_updated', formatted);
  return formatted;
};

export const markConversationAsRead = async (user, conversationId) => {
  const conv = await requireParticipant(conversationId, user._id);
  const now = new Date();
  const result = await Message.updateMany(
    { conversationId: conv._id, senderId: { $ne: user._id }, 'readBy.userId': { $ne: user._id } },
    { $push: { readBy: { userId: user._id, readAt: now } } }
  );
  // Clear the bell entry for this chat as well, so the sidebar badge drops with it
  const cleared = await Notification.updateMany(
    { userId: user._id, module: 'chat', link: `/chat?c=${conv._id}`, isRead: false },
    { $set: { isRead: true, readAt: now } }
  );
  if (result.modifiedCount > 0) {
    emitToParticipants(conv.participants, 'chat:read', { conversationId: conv._id, userId: user._id, readAt: now });
  }
  if (cleared.modifiedCount > 0) emitToUser(idStr(user._id), 'notification:read', {});
  return { updatedCount: result.modifiedCount };
};

export const searchMessages = async (user, query, { page = 1, limit = 20, conversationId } = {}) => {
  const safeQuery = escapeRegex(String(query || '').trim());
  const numLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
  const numPage = Math.max(parseInt(page, 10) || 1, 1);
  if (!safeQuery) return { messages: [], meta: { page: 1, limit: numLimit, total: 0, pages: 1 } };

  const convs = await Conversation.find({ participants: oid(user._id) }).populate(PARTICIPANT_POPULATE).lean();
  const convMap = new Map(convs.map((c) => [idStr(c._id), formatConversation(c, user._id)]));
  let ids = convs.map((c) => c._id);
  if (conversationId) {
    if (!convMap.has(idStr(conversationId))) throw new ApiError(403, 'You are not a participant in this conversation');
    ids = [oid(conversationId)];
  }

  const filter = {
    conversationId: { $in: ids },
    content: { $regex: safeQuery, $options: 'i' },
    isDeleted: false,
    messageType: { $ne: 'system' }
  };
  const total = await Message.countDocuments(filter);
  const rows = await Message.find(filter)
    .sort({ createdAt: -1 })
    .skip((numPage - 1) * numLimit)
    .limit(numLimit)
    .populate(SENDER_POPULATE)
    .lean();

  const messages = rows.map((m) => {
    const conv = convMap.get(idStr(m.conversationId));
    return {
      ...formatMessage(m),
      conversationName: conv?.name || 'Chat',
      conversationType: conv?.type
    };
  });
  return { messages, meta: { page: numPage, limit: numLimit, total, pages: Math.ceil(total / numLimit) || 1 } };
};
