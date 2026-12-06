/**
 * @file chat.audit.test.js
 * @description Internal Chat audit fixes: privacy, directory, replies/edit/delete/reactions,
 * idempotent sends, cursor paging, group admin rules, read receipts and upload safety.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Conversation } from '../src/models/conversation.model.js';
import { Message } from '../src/models/message.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const TAG = 'chat-audit';
const emails = ['a', 'b', 'c', 'd'].map((x) => `${x}-${TAG}@hrm.company.pk`);

describe('Internal Chat audit', () => {
  let alice, bob, carol, dave, superAdmin; // dave has no employee record and is deactivated mid-suite
  let tA, tB, tC, tSA;
  let dept, direct, group;

  const token = (u) =>
    jwt.sign({ userId: u._id.toString(), email: u.email, roles: u.roles.map((r) => r.name || r) }, env.JWT_ACCESS_SECRET, {
      expiresIn: '1h'
    });
  const api = (t) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', `Bearer ${t}`),
    post: (url, body) => request(app).post(`/api/v1${url}`).set('Authorization', `Bearer ${t}`).send(body),
    patch: (url, body) => request(app).patch(`/api/v1${url}`).set('Authorization', `Bearer ${t}`).send(body),
    del: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', `Bearer ${t}`)
  });

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await mongoose.connect(env.MONGO_URI);
    await seedRolesAndAdmin();
    const empRole = await Role.findOne({ name: 'Employee' });
    const saRole = await Role.findOne({ name: 'Super Admin' });
    dept = await Department.findOneAndUpdate(
      { code: 'CHAT-AUD' },
      { name: 'Chat Audit Dept', code: 'CHAT-AUD' },
      { upsert: true, new: true }
    );
    const mk = async (email) =>
      User.findOneAndUpdate(
        { email },
        { email, passwordHash: '$2b$12$e8Y...testHash', roles: [empRole._id], isActive: true, isDeleted: false },
        { upsert: true, new: true }
      ).populate('roles');
    [alice, bob, carol, dave] = await Promise.all(emails.map(mk));
    const names = ['Alice Audit', 'Bob Audit', 'Carol Audit'];
    for (const [i, u] of [alice, bob, carol].entries()) {
      const emp = await Employee.findOneAndUpdate(
        { userId: u._id },
        { userId: u._id, name: names[i], departmentId: dept._id, employeeCode: `EMP-CA-${i}`, joiningDate: new Date() },
        { upsert: true, new: true }
      );
      await User.updateOne({ _id: u._id }, { employeeId: emp._id });
    }
    superAdmin = await User.findOne({ roles: saRole._id }).populate('roles');
    [tA, tB, tC, tSA] = [alice, bob, carol, superAdmin].map(token);
  });

  afterAll(async () => {
    const convs = await Conversation.find({ participants: { $in: [alice._id, bob._id, carol._id] } }).select('_id');
    await Message.deleteMany({ conversationId: { $in: convs.map((c) => c._id) } });
    await Conversation.deleteMany({ _id: { $in: convs.map((c) => c._id) } });
    await Employee.deleteMany({ employeeCode: /^EMP-CA-/ });
    await User.deleteMany({ email: { $in: emails } });
    await Department.deleteMany({ code: 'CHAT-AUD' });
  });

  it('directory is open to plain employees (chat.access) and excludes self and inactive users', async () => {
    await User.updateOne({ _id: dave._id }, { isActive: false });
    const res = await api(tA).get('/chat/directory?q=audit');
    expect(res.status).toBe(200);
    const ids = res.body.data.map((u) => String(u._id));
    expect(ids).toContain(String(bob._id));
    expect(ids).not.toContain(String(alice._id));
    expect(ids).not.toContain(String(dave._id));
    const b = res.body.data.find((u) => String(u._id) === String(bob._id));
    expect(b).toMatchObject({ name: 'Bob Audit', department: 'Chat Audit Dept', isOnline: false });
    expect(b).toHaveProperty('lastSeenAt');
  });

  it('cannot start a chat with an inactive user', async () => {
    const res = await api(tA).post('/conversations', { type: 'direct', participantId: String(dave._id) });
    expect(res.status).toBe(404);
  });

  it('direct chat: messages, idempotent clientId, replies and cursor paging', async () => {
    const c = await api(tA).post('/conversations', { type: 'direct', participantId: String(bob._id) });
    expect(c.status).toBe(201);
    direct = c.body.data._id;
    expect(c.body.data.name).toBe('Bob Audit');

    const first = await api(tA).post(`/conversations/${direct}/messages`, { content: 'hello', clientId: 'cid-1' });
    const again = await api(tA).post(`/conversations/${direct}/messages`, { content: 'hello', clientId: 'cid-1' });
    expect(first.status).toBe(201);
    expect(again.body.data._id).toBe(first.body.data._id);
    expect(await Message.countDocuments({ conversationId: direct })).toBe(1);

    const reply = await api(tB).post(`/conversations/${direct}/messages`, { content: 'hi back', replyTo: first.body.data._id });
    expect(reply.body.data.replyTo).toMatchObject({ senderName: 'Alice Audit', content: 'hello' });

    for (let i = 0; i < 4; i++) await api(tA).post(`/conversations/${direct}/messages`, { content: `m${i}` });
    const page1 = await api(tB).get(`/conversations/${direct}/messages?limit=3`);
    expect(page1.body.data.map((m) => m.content)).toEqual(['m1', 'm2', 'm3']);
    expect(page1.body.meta.hasMore).toBe(true);
    const page2 = await api(tB).get(
      `/conversations/${direct}/messages?limit=3&before=${encodeURIComponent(page1.body.meta.nextBefore)}`
    );
    expect(page2.body.data.map((m) => m.content)).toEqual(['hello', 'hi back', 'm0']);
  });

  it('cannot reply to a message from another conversation, or forge a system message', async () => {
    const other = await api(tA).post('/conversations', { type: 'direct', participantId: String(carol._id) });
    const foreign = await api(tA).post(`/conversations/${other.body.data._id}/messages`, { content: 'x' });
    const bad = await api(tA).post(`/conversations/${direct}/messages`, { content: 'y', replyTo: foreign.body.data._id });
    expect(bad.status).toBe(400);
    const forged = await api(tA).post(`/conversations/${direct}/messages`, { content: 'z', messageType: 'system' });
    expect(forged.status).toBe(400);
  });

  it('privacy: non-participants (Super Admin included) cannot read, post, mark read or search a DM', async () => {
    expect((await api(tC).get(`/conversations/${direct}/messages`)).status).toBe(403);
    expect((await api(tSA).get(`/conversations/${direct}/messages`)).status).toBe(403);
    expect((await api(tSA).get(`/conversations/${direct}`)).status).toBe(403);
    expect((await api(tC).post(`/conversations/${direct}/messages`, { content: 'intrude' })).status).toBe(403);
    expect((await api(tC).patch(`/conversations/${direct}/read`)).status).toBe(403);
    expect((await api(tC).get(`/messages/search?q=hello&conversationId=${direct}`)).status).toBe(403);
    const s = await api(tC).get('/messages/search?q=hello');
    expect(s.body.data.some((m) => String(m.conversationId) === String(direct))).toBe(false);
  });

  it('unread counts, mark read and the unread total', async () => {
    const list = await api(tB).get('/conversations');
    const row = list.body.data.find((c) => c._id === direct);    expect(row.unreadCount).toBe(5); // hello + m0..m3 from Alice
    expect((await api(tB).get('/chat/unread')).body.data.total).toBeGreaterThanOrEqual(5);
    const read = await api(tB).patch(`/conversations/${direct}/read`);
    expect(read.body.data.updatedCount).toBe(5);
    const after = await api(tB).get('/conversations');
    expect(after.body.data.find((c) => c._id === direct).unreadCount).toBe(0);
  });

  it('edit and delete: only the sender, tombstone keeps its place, reactions toggle', async () => {
    const msg = await api(tA).post(`/conversations/${direct}/messages`, { content: 'typo' });
    const id = msg.body.data._id;
    expect((await api(tB).patch(`/messages/${id}`, { content: 'hacked' })).status).toBe(403);
    const edited = await api(tA).patch(`/messages/${id}`, { content: 'fixed' });
    expect(edited.body.data).toMatchObject({ content: 'fixed' });
    expect(edited.body.data.editedAt).toBeTruthy();

    const r1 = await api(tB).post(`/messages/${id}/reactions`, { emoji: '👍' });
    expect(r1.body.data.reactions).toHaveLength(1);
    const r2 = await api(tB).post(`/messages/${id}/reactions`, { emoji: '👍' });
    expect(r2.body.data.reactions).toHaveLength(0);
    expect((await api(tB).post(`/messages/${id}/reactions`, { emoji: '<b>' })).status).toBe(400);
    expect((await api(tC).post(`/messages/${id}/reactions`, { emoji: '👍' })).status).toBe(403);

    expect((await api(tB).del(`/messages/${id}`)).status).toBe(403);
    const del = await api(tA).del(`/messages/${id}`);
    expect(del.body.data).toMatchObject({ isDeleted: true, content: '' });
    const list = await api(tA).get(`/conversations/${direct}/messages`);
    expect(list.body.data.at(-1)).toMatchObject({ _id: id, isDeleted: true, content: '' });
    expect((await api(tA).patch(`/messages/${id}`, { content: 'back' })).status).toBe(410);
    const conv = await Conversation.findById(direct).lean();
    expect(conv.lastMessage.content).toBe('Message deleted');
  });

  it('groups: admin manages members, others cannot; leave hands admin on; system lines are posted', async () => {
    const g = await api(tA).post('/conversations', { type: 'group', name: 'Audit squad', participants: [String(bob._id)] });
    expect(g.status).toBe(201);
    group = g.body.data._id;
    expect(g.body.data.isAdmin).toBe(true);

    expect((await api(tB).patch(`/conversations/${group}/participants`, { action: 'add', userId: String(carol._id) })).status).toBe(403);
    expect((await api(tB).patch(`/conversations/${group}`, { name: 'Bob rules' })).status).toBe(403);
    const add = await api(tA).patch(`/conversations/${group}/participants`, { action: 'add', userId: String(carol._id) });
    expect(add.status).toBe(200);
    expect((await api(tA).patch(`/conversations/${group}/participants`, { action: 'add', userId: String(carol._id) })).status).toBe(409);
    const ren = await api(tA).patch(`/conversations/${group}`, { name: 'Audit crew' });
    expect(ren.body.data.name).toBe('Audit crew');

    const leave = await api(tA).post(`/conversations/${group}/leave`);
    expect(leave.status).toBe(200);
    const conv = await Conversation.findById(group).lean();
    expect(String(conv.admin)).toBe(String(bob._id));
    expect(conv.participants.map(String)).not.toContain(String(alice._id));
    expect((await api(tA).get(`/conversations/${group}/messages`)).status).toBe(403);

    const lines = (await api(tB).get(`/conversations/${group}/messages`)).body.data.filter((m) => m.messageType === 'system');
    expect(lines.map((m) => m.content)).toEqual([
      'Alice Audit created the group "Audit squad"',
      'Alice Audit added Carol Audit',
      'Alice Audit renamed the group to "Audit crew"',
      'Alice Audit left the group'
    ]);
  });

  it('department channel holds every active user of the department', async () => {
    const res = await api(tA).get('/conversations');
    const ch = res.body.data.find((c) => c.type === 'department' && String(c.departmentId) === String(dept._id));
    expect(ch).toBeTruthy();
    const ids = ch.participants.map((p) => String(p._id));
    expect(ids).toEqual(expect.arrayContaining([String(alice._id), String(bob._id), String(carol._id)]));
  });

  it('archive is read-only and can be restored (chat.archive only)', async () => {
    expect((await api(tB).patch(`/conversations/${group}/archive`, {})).status).toBe(403);
    expect((await api(tSA).patch(`/conversations/${group}/archive`, { archived: true })).status).toBe(200);
    expect((await api(tB).post(`/conversations/${group}/messages`, { content: 'still here?' })).status).toBe(403);
    const restore = await api(tSA).patch(`/conversations/${group}/archive`, { archived: false });
    expect(restore.status).toBe(200);
    expect((await api(tB).post(`/conversations/${group}/messages`, { content: 'back' })).status).toBe(201);
  });

  it('profile shows work details and groups in common', async () => {
    const res = await api(tB).get(`/chat/users/${carol._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Carol Audit', department: 'Chat Audit Dept' });
    expect(res.body.data.sharedConversations.map((c) => c.name)).toContain('Audit crew');
  });

  it('upload stores the extension of the verified mime type, not the file name', async () => {
    const res = await request(app)
      .post('/api/v1/chat/upload')
      .set('Authorization', `Bearer ${tA}`)
      .attach('file', Buffer.from('fake'), { filename: 'evil.html', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.data.url).toMatch(/^(https:\/\/|\/uploads\/chat\/).+\.png$/);
    if (res.body.data.url.startsWith('/uploads/')) await fs.promises.rm(path.resolve(process.cwd(), `.${res.body.data.url}`), { force: true });
    const bad = await request(app)
      .post('/api/v1/chat/upload')
      .set('Authorization', `Bearer ${tA}`)
      .attach('file', Buffer.from('<svg/>'), { filename: 'x.svg', contentType: 'image/svg+xml' });
    expect(bad.status).toBe(400);
  });
});
