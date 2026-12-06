/**
 * @file chatbot.audit.test.js
 * @description Regression tests for the HR assistant audit: AI tool loop with failover, Roman Urdu
 * engine, PBAC tool gating, confirm-before-apply leave cards, conversations, scoped policy search,
 * escalations and payslip release rules.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Department } from '../src/models/department.model.js';
import { Employee } from '../src/models/employee.model.js';
import { ChatMessage } from '../src/models/chatMessage.model.js';
import { ChatThread } from '../src/models/chatThread.model.js';
import { UnansweredQuestion } from '../src/models/unanswered.model.js';
import { Setting } from '../src/models/setting.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { Leave } from '../src/models/leave.model.js';
import { Payslip } from '../src/models/payslip.model.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { Policy } from '../src/models/policy.model.js';
import { PolicyCategory } from '../src/models/policyCategory.model.js';
import { PolicyDoc } from '../src/models/policyDoc.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { detectLanguage, detectIntent, parseLeaveDates, isAboutSomeoneElse } from '../src/modules/chatbot/chatbot.intents.js';
import { toolsFor } from '../src/modules/chatbot/tools/chatbot.tools.js';

const token = (user, roleName) => jwt.sign({ userId: String(user._id), email: user.email, roles: [roleName] }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const MODELS = [User, Role, Department, Employee, ChatMessage, ChatThread, UnansweredQuestion, Setting, LeaveType, LeaveBalance, Leave, Payslip, PayrollRun, Policy, PolicyCategory, PolicyDoc];
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Next Monday at least 3 days away: a working day the leave service will accept */
const nextWorkday = () => {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return d;
};

describe('HR assistant audit', () => {
  let eng, sales, emp, mgr, hr, other, casual;

  const person = async (name, code, roleName, extra = {}) => {
    const role = await Role.findOne({ name: roleName });
    const user = await User.create({ name, email: `${code.toLowerCase()}@chatbot.audit`, passwordHash: 'x', roles: [role._id], status: 'active', isActive: true });
    const e = await Employee.create({ userId: user._id, employeeCode: code, name, email: user.email, departmentId: eng._id, joiningDate: new Date('2024-01-01'), status: 'Active', ...extra });
    user.employeeId = e._id;
    await user.save();
    return { user, emp: e, token: token(user, roleName) };
  };
  const ask = (who, message, threadId) => request(app).post('/api/v1/chatbot/ask').set('Authorization', `Bearer ${who.token}`).send({ message, ...(threadId ? { threadId } : {}) });
  const populated = (who) => User.findById(who.user._id).populate('roles');

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_chatbot_audit'));
    await Promise.all(MODELS.map((m) => m.deleteMany({})));
    await seedRolesAndAdmin();
    eng = await Department.create({ name: 'Engineering', code: 'ENG', isActive: true });
    sales = await Department.create({ name: 'Sales', code: 'SAL', isActive: true });

    mgr = await person('Sara Malik', 'EMP-CA-01', 'Department Manager');
    emp = await person('Hamza Tariq', 'EMP-CA-02', 'Employee', { managerId: mgr.emp._id });
    other = await person('Bilal Ahmed', 'EMP-CA-03', 'Employee', { managerId: mgr.emp._id });
    hr = await person('Hina Raza', 'EMP-CA-04', 'HR Manager');

    casual = await LeaveType.create({ name: 'Casual Leave', code: 'CL', daysPerYear: 10, isActive: true });
    for (const p of [emp, other]) {
      await LeaveBalance.create({ employeeId: p.emp._id, year: new Date().getUTCFullYear(), balances: [{ leaveTypeId: casual._id, allocatedDays: 10, carriedForwardDays: 0, usedDays: 2, pendingDays: 0, encashedDays: 0 }] });
    }
    await Setting.create({ key: 'chatbot', value: { enabled: true, dailyLimitPerUser: 200 }, updatedBy: hr.user._id });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('language, intent and dates', () => {
    it('keeps English questions with shared words in English', () => {
      expect(detectLanguage('my salary?')).toBe('en');
      expect(detectLanguage('Show my leave balance please')).toBe('en');
      expect(detectLanguage('Meri kitni chuttiyan bachi hain?')).toBe('ur-roman');
      expect(detectLanguage('agli salary kab aayegi')).toBe('ur-roman');
    });

    it('routes Roman Urdu and English phrasing to the right intent', () => {
      expect(detectIntent('Kal casual leave laga do')).toBe('leave_apply');
      expect(detectIntent('Agli salary kab aayegi?')).toBe('next_pay');
      expect(detectIntent('meri pichli salary slip dikhao')).toBe('payslip');
      expect(detectIntent('Is mahine meri haazri kaisi hai')).toBe('attendance');
      expect(detectIntent('Aaj team me kaun chutti par hai?')).toBe('team_leave');
      expect(detectIntent('What is the probation period?')).toBe('policy');
    });

    it('reads kal / parson / dates / "N din" spans', () => {
      const now = new Date(2026, 11, 7); // Mon 7 Dec 2026
      expect(parseLeaveDates('kal chutti chahiye', now)).toEqual({ startDate: '2026-12-08', endDate: '2026-12-08' });
      expect(parseLeaveDates('parson se 3 din', now)).toEqual({ startDate: '2026-12-09', endDate: '2026-12-11' });
      expect(parseLeaveDates('leave from 14 dec to 16 dec', now)).toEqual({ startDate: '2026-12-14', endDate: '2026-12-16' });
      expect(parseLeaveDates('day after tomorrow', now)).toEqual({ startDate: '2026-12-09', endDate: '2026-12-09' });
    });

    it('spots questions about other employees without false alarms', async () => {
      const ctx = { user: emp.user, employee: emp.emp };
      expect(await isAboutSomeoneElse('Show my salary details', ctx)).toBe(false);
      expect(await isAboutSomeoneElse('Can you show me my latest payslip details?', ctx)).toBe(false);
      expect(await isAboutSomeoneElse('bilal ki salary kitni hai', ctx)).toBe(true);
      expect(await isAboutSomeoneElse('What is EMP-CA-03 salary?', ctx)).toBe(true);
      expect(await isAboutSomeoneElse('uski attendance batao', ctx)).toBe(true);
    });
  });

  describe('PBAC', () => {
    it('gives team tools to managers only', async () => {
      const empTools = toolsFor(await populated(emp)).map((t) => t.name);
      const mgrTools = toolsFor(await populated(mgr)).map((t) => t.name);
      expect(empTools).not.toContain('getTeamOnLeaveToday');
      expect(empTools).not.toContain('getMyPendingApprovals');
      expect(empTools).toContain('draftLeaveRequest');
      expect(mgrTools).toEqual(expect.arrayContaining(['getTeamOnLeaveToday', 'getMyPendingApprovals']));
    });

    it('lets a manager see their team on leave today and refuses employees', async () => {
      const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
      await Leave.create({ employeeId: other.emp._id, leaveTypeId: casual._id, startDate: today, endDate: today, days: 1, reason: 'Family', status: 'approved' });

      const m = await ask(mgr, 'Aaj team me kaun chutti par hai?');
      expect(m.status).toBe(200);
      expect(m.body.data.reply).toContain('Bilal Ahmed');

      const e = await ask(emp, 'Aaj team me kaun chutti par hai?');
      expect(e.body.data.reply).toMatch(/ijazat nahi/);
      expect(e.body.data.reply).not.toContain('Bilal');
      await Leave.deleteMany({});
    });

    it('refuses peer salary questions without leaking figures', async () => {
      const r = await ask(emp, 'bilal ki salary kitni hai?');
      expect(r.body.data.reply).toMatch(/confidential/i);
      expect(r.body.data.reply).not.toMatch(/PKR/);
    });

    it('exposes capabilities per user', async () => {
      const r = await request(app).get('/api/v1/chatbot/capabilities').set('Authorization', `Bearer ${mgr.token}`);
      expect(r.status).toBe(200);
      expect(r.body.data.ai.live).toBe(false);
      expect(r.body.data.tools).toContain('getMyPendingApprovals');
      expect(r.body.data.suggestions.length).toBeGreaterThan(3);
    });
  });

  describe('AI agent', () => {
    it('runs several tool calls, fails over Gemini → OpenAI and keeps the provider', async () => {
      process.env.GEMINI_API_KEY = 'gemini-test-key';
      process.env.OPENAI_API_KEY = 'sk-test-key';
      const bodies = [];
      const fetchMock = vi.fn(async (url, init) => {
        const body = JSON.parse(init.body);
        bodies.push({ url, body });
        if (url.includes('googleapis')) return new Response('overloaded', { status: 503 });
        if (!body.messages.some((m) => m.role === 'tool')) {
          return Response.json({
            choices: [{ message: { role: 'assistant', content: null, tool_calls: [
              { id: 'c1', type: 'function', function: { name: 'getMyLeaveBalance', arguments: '{}' } },
              { id: 'c2', type: 'function', function: { name: 'getMyPendingApprovals', arguments: '{}' } }
            ] } }]
          });
        }
        return Response.json({ choices: [{ message: { role: 'assistant', content: 'Aap ki **8** casual chuttiyan baqi hain.' } }] });
      });
      vi.stubGlobal('fetch', fetchMock);

      const r = await ask(emp, 'Meri kitni chuttiyan bachi hain?');
      expect(r.status).toBe(200);
      expect(r.body.data.provider).toBe('OpenAI');
      expect(r.body.data.reply).toContain('8');

      const second = bodies.filter((b) => b.url.includes('openai')).pop().body;
      const toolMsgs = second.messages.filter((m) => m.role === 'tool');
      expect(toolMsgs).toHaveLength(2);
      expect(JSON.parse(toolMsgs[0].content).balances[0].availableDays).toBe(8);
      // An employee's model never gets the manager tool, and calling it anyway is refused
      expect(bodies[0].body.tools.map((t) => t.function.name)).not.toContain('getMyPendingApprovals');
      expect(JSON.parse(toolMsgs[1].content).error).toBe('not_allowed');
      // The user message is sent once, not twice
      expect(second.messages.filter((m) => m.role === 'user' && m.content === 'Meri kitni chuttiyan bachi hain?')).toHaveLength(1);
    });

    it('falls back to the built-in engine when every provider fails', async () => {
      process.env.GEMINI_API_KEY = 'gemini-test-key';
      vi.stubGlobal('fetch', vi.fn(async () => new Response('bad key', { status: 401 })));
      const r = await ask(emp, 'Agli salary kab aayegi?');
      expect(r.status).toBe(200);
      expect(r.body.data.provider).toBe('offline');
      expect(r.body.data.reply).toContain('Aap ki agli salary');
    });
  });

  describe('leave confirm card', () => {
    let messageId;

    it('drafts without applying', async () => {
      const day = ymd(nextWorkday());
      const r = await ask(emp, `${day} ko casual leave chahiye`);
      const card = r.body.data.actions.find((a) => a.type === 'confirm_leave');
      expect(card).toBeTruthy();
      expect(card.status).toBe('pending');
      expect(card.payload).toMatchObject({ leaveType: 'Casual Leave', startDate: day, endDate: day });
      expect(await Leave.countDocuments({ employeeId: emp.emp._id })).toBe(0);
      messageId = r.body.data.messageId;
    });

    it('cannot be confirmed by someone else', async () => {
      const r = await request(app).post(`/api/v1/chatbot/messages/${messageId}/confirm-leave`).set('Authorization', `Bearer ${other.token}`).send({});
      expect(r.status).toBe(404);
    });

    it('applies once on confirm and refuses a replay', async () => {
      const r = await request(app).post(`/api/v1/chatbot/messages/${messageId}/confirm-leave`).set('Authorization', `Bearer ${emp.token}`).send({});
      expect(r.status).toBe(200);
      expect(r.body.data.status).toBe('done');
      expect(await Leave.countDocuments({ employeeId: emp.emp._id })).toBe(1);

      const again = await request(app).post(`/api/v1/chatbot/messages/${messageId}/confirm-leave`).set('Authorization', `Bearer ${emp.token}`).send({});
      expect(again.status).toBe(409);
      expect(await Leave.countDocuments({ employeeId: emp.emp._id })).toBe(1);
      await Leave.deleteMany({});
    });

    it('asks for the leave type when it is missing', async () => {
      const r = await ask(emp, `${ymd(nextWorkday())} ko chutti chahiye`);
      expect(r.body.data.reply).toContain('Casual Leave');
      expect(r.body.data.actions.some((a) => a.type === 'confirm_leave')).toBe(false);
    });
  });

  describe('conversations', () => {
    it('keeps threads private to their owner', async () => {
      const r = await ask(emp, 'hello');
      const threadId = r.body.data.threadId;
      const mine = await request(app).get(`/api/v1/chatbot/threads/${threadId}/messages`).set('Authorization', `Bearer ${emp.token}`);
      expect(mine.status).toBe(200);
      expect(mine.body.data.items).toHaveLength(2);
      const theirs = await request(app).get(`/api/v1/chatbot/threads/${threadId}/messages`).set('Authorization', `Bearer ${other.token}`);
      expect(theirs.status).toBe(404);
      const cross = await ask(other, 'hello', threadId);
      expect(cross.status).toBe(404);
    });

    it('returns the newest messages, not the oldest', async () => {
      const thread = await ChatThread.create({ userId: other.user._id, title: 'Long', lastMessageAt: new Date(Date.now() + 1000) });
      const base = Date.now() - 100000;
      await ChatMessage.insertMany(Array.from({ length: 60 }, (_, i) => ({ userId: other.user._id, threadId: thread._id, role: i % 2 ? 'assistant' : 'user', content: `m${i}`, createdAt: new Date(base + i * 1000) })));
      const r = await request(app).get('/api/v1/chatbot/history').set('Authorization', `Bearer ${other.token}`);
      const items = r.body.data.items;
      expect(items).toHaveLength(50);
      expect(items.at(-1).content).toBe('m59');
      expect(items[0].content).toBe('m10');
    });

    it('records feedback on assistant replies only', async () => {
      const r = await ask(emp, 'thanks');
      const ok = await request(app).patch(`/api/v1/chatbot/messages/${r.body.data.messageId}/feedback`).set('Authorization', `Bearer ${emp.token}`).send({ rating: 'up' });
      expect(ok.status).toBe(200);
      expect(ok.body.data.feedback).toBe('up');
      const notMine = await request(app).patch(`/api/v1/chatbot/messages/${r.body.data.messageId}/feedback`).set('Authorization', `Bearer ${other.token}`).send({ rating: 'down' });
      expect(notMine.status).toBe(404);
    });
  });

  describe('policy search', () => {
    it('answers from published company policies in the user’s scope only', async () => {
      const cat = await PolicyCategory.create({ name: 'HR', code: 'HR' });
      await Policy.create({ title: 'Overtime Policy', policyCode: 'POL-OT', categoryId: cat._id, content: 'Overtime is paid at 1.5x of the hourly rate after 45 hours per week.', status: 'Published', scope: 'All Employees' });
      await Policy.create({ title: 'Draft Overtime Bonus', policyCode: 'POL-OT2', categoryId: cat._id, content: 'Secret overtime bonus of 3x.', status: 'Draft', scope: 'All Employees' });
      await Policy.create({ title: 'Sales Overtime Commission', policyCode: 'POL-OT3', categoryId: cat._id, content: 'Sales overtime earns commission.', status: 'Published', scope: 'Department Specific', applicableDepartmentIds: [sales._id] });

      const r = await ask(emp, 'What is the overtime policy?');
      const titles = r.body.data.sources.map((s) => s.title);
      expect(titles).toContain('Overtime Policy');
      expect(titles).not.toContain('Draft Overtime Bonus');
      expect(titles).not.toContain('Sales Overtime Commission');
      expect(r.body.data.reply).toContain('1.5x');
    });

    it('offers Ask HR when nothing matches', async () => {
      const r = await ask(emp, 'What is the pet insurance reimbursement rule?');
      expect(r.body.data.actions.some((a) => a.type === 'escalate_hr')).toBe(true);
    });
  });

  describe('escalations', () => {
    it('dedupes, posts HR’s answer into the conversation and shares only when asked', async () => {
      const first = await ask(emp, 'Is there a gym allowance?');
      const threadId = first.body.data.threadId;
      const q1 = await request(app).post('/api/v1/chatbot/escalate').set('Authorization', `Bearer ${emp.token}`).send({ question: 'Is there a gym allowance?', threadId });
      const q2 = await request(app).post('/api/v1/chatbot/escalate').set('Authorization', `Bearer ${emp.token}`).send({ question: 'is there a gym allowance?', threadId });
      expect(q1.body.data._id).toBe(q2.body.data._id);

      const ans = await request(app).patch(`/api/v1/chatbot/unanswered/${q1.body.data._id}/answer`).set('Authorization', `Bearer ${hr.token}`).send({ answer: 'Yes, PKR 5,000 per month for gym memberships.', shareAsFaq: true });
      expect(ans.status).toBe(200);
      const thread = await request(app).get(`/api/v1/chatbot/threads/${threadId}/messages`).set('Authorization', `Bearer ${emp.token}`);
      const last = thread.body.data.items.at(-1);
      expect(last.provider).toBe('hr');
      expect(last.content).toContain('PKR 5,000');

      // Shared answers become searchable for everyone
      const faq = await ask(other, 'gym allowance?');
      expect(faq.body.data.sources.some((s) => s.kind === 'faq')).toBe(true);

      const mine = await request(app).get('/api/v1/chatbot/escalations/my').set('Authorization', `Bearer ${emp.token}`);
      expect(mine.body.data.items[0].status).toBe('Answered');
    });

    it('lets HR dismiss a pending question but not an answered one', async () => {
      const q = await request(app).post('/api/v1/chatbot/escalate').set('Authorization', `Bearer ${emp.token}`).send({ question: 'Can I bring my cat to the office?' });
      const d = await request(app).patch(`/api/v1/chatbot/unanswered/${q.body.data._id}/dismiss`).set('Authorization', `Bearer ${hr.token}`).send({ reason: 'Covered in the office rules.' });
      expect(d.status).toBe(200);
      expect(d.body.data.status).toBe('Dismissed');
      const again = await request(app).patch(`/api/v1/chatbot/unanswered/${q.body.data._id}/dismiss`).set('Authorization', `Bearer ${hr.token}`).send({});
      expect(again.status).toBe(409);
      const byEmployee = await request(app).patch(`/api/v1/chatbot/unanswered/${q.body.data._id}/dismiss`).set('Authorization', `Bearer ${emp.token}`).send({});
      expect(byEmployee.status).toBe(403);
    });
  });

  describe('records', () => {
    it('shows the latest released payslip, never a draft, with the real PDF route', async () => {
      const run = await PayrollRun.create({ month: 10, year: 2026, cycleStartDate: new Date('2026-10-01'), cycleEndDate: new Date('2026-10-31'), payDate: new Date('2026-11-01'), status: 'paid', generatedBy: hr.user._id });
      const run2 = await PayrollRun.create({ month: 11, year: 2026, cycleStartDate: new Date('2026-11-01'), cycleEndDate: new Date('2026-11-30'), payDate: new Date('2026-12-01'), status: 'draft', generatedBy: hr.user._id });
      await Payslip.create({ payrollRunId: run._id, employeeId: emp.emp._id, month: 10, year: 2026, grossPay: 10000000, totalDeductions: 500000, netPay: 9500000, status: 'paid' });
      await Payslip.create({ payrollRunId: run2._id, employeeId: emp.emp._id, month: 11, year: 2026, grossPay: 99900000, totalDeductions: 0, netPay: 99900000, status: 'draft' });

      const r = await ask(emp, 'Show my last payslip');
      expect(r.body.data.reply).toContain('October 2026');
      expect(r.body.data.reply).not.toContain('999,000');
      const dl = r.body.data.actions.find((a) => a.type === 'download_payslip');
      expect(dl.payload.url).toMatch(/^\/api\/v1\/payslips\/[0-9a-f]{24}\/pdf$/);
    });

    it('rejects a text/plain upload with an .html name', async () => {
      const r = await request(app)
        .post('/api/v1/chatbot/policies')
        .set('Authorization', `Bearer ${hr.token}`)
        .field('title', 'Evil page')
        .attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'evil.html', contentType: 'text/plain' });
      expect(r.status).toBe(400);
    });

    it('serves insights to HR only', async () => {
      const ok = await request(app).get('/api/v1/chatbot/insights').set('Authorization', `Bearer ${hr.token}`);
      expect(ok.status).toBe(200);
      expect(ok.body.data.series).toHaveLength(14);
      expect(ok.body.data.totals.questions).toBeGreaterThan(5);
      const denied = await request(app).get('/api/v1/chatbot/insights').set('Authorization', `Bearer ${emp.token}`);
      expect(denied.status).toBe(403);
    });
  });
});
