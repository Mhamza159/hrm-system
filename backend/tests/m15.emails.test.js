/**
 * Recruitment emails: every candidate touchpoint sends the right message, the offer carries its
 * letter, applicant-typed text is escaped, and each send is recorded as sent / failed /
 * not_configured on the candidate so HR can see whether the candidate was actually told.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Department } from '../src/models/department.model.js';
import { Designation } from '../src/models/designation.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Job } from '../src/models/job.model.js';
import { Candidate } from '../src/models/candidate.model.js';
import { Interview } from '../src/models/interview.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { emailService } from '../src/services/email.service.js';

const API = '/api/v1/recruitment';

describe('Recruitment emails', () => {
  let hr, hrEmp, job, sent, spy;
  const as = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: String(u._id), email: u.email, roles: ['HR Manager'] }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' })}` });
  const lastTo = (to) => [...sent].reverse().find((m) => m.to === to);
  const log = async (id) => (await Candidate.findById(id).lean()).emailLog || [];
  const make = (extra = {}) => Candidate.create({
    jobId: job._id, name: 'Mahnoor <b>Ali</b>', email: `m${Math.random().toString(36).slice(2)}@ex.com`, phone: '+923001234567',
    cvUrl: '/x.pdf', cvText: 'Mahnoor Ali, Node.js developer with 3 years of experience', cvTextReadable: true, ...extra
  });

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_m15_emails'));
    await Promise.all([User, Role, Department, Designation, Employee, Job, Candidate, Interview].map((m) => m.deleteMany({})));
    await seedRolesAndAdmin();
    const dept = await Department.create({ name: 'Engineering', code: 'ENGM', status: 'Active' });
    const des = await Designation.create({ title: 'Engineer', code: 'ENG-M', departmentId: dept._id, grade: 'Mid', status: 'Active' });
    hrEmp = await Employee.create({ name: 'Hina HR', email: 'hina.hr@mail.test', employeeCode: 'MAIL-1', departmentId: dept._id, designationId: des._id, joiningDate: new Date(), status: 'Active', employmentType: 'Permanent' });
    const role = await Role.findOne({ name: 'HR Manager' });
    hr = await User.create({ email: 'hina.hr@mail.test', passwordHash: 'x', roles: [role._id], employeeId: hrEmp._id, isActive: true });
    job = await Job.create({ title: 'Node Engineer', slug: 'node-engineer-mail', departmentId: dept._id, designationId: des._id, employmentType: 'Full-time', status: 'Published', description: 'Build the HR product APIs', requirements: ['Node.js'] });
  });
  beforeEach(() => {
    sent = [];
    spy = vi.spyOn(emailService, 'sendMail').mockImplementation(async (m) => {
      sent.push(m);
      return { success: true, messageId: 'test', provider: 'smtp' };
    });
  });
  afterAll(() => vi.restoreAllMocks());

  it('acknowledges an application and records it as sent', async () => {
    const res = await request(app).post(`${API}/public/jobs/${job._id}/apply`)
      .field('name', 'Ayan Applicant').field('email', 'ayan@ex.com').field('phone', '+923001112233')
      .attach('cv', Buffer.from('Ayan Applicant\nNode.js developer, 4 years of experience'), { filename: 'cv.txt', contentType: 'text/plain' });
    expect(res.status).toBe(201);
    const m = lastTo('ayan@ex.com');
    expect(m.subject).toBe('Application received: Node Engineer');
    expect(m.html).toContain('Node Engineer');
    expect(m.html).not.toMatch(/ELVARA|HRM Enterprise/);
    const entries = await log(res.body.data._id);
    expect(entries.at(-1)).toMatchObject({ type: 'application_received', status: 'sent' });
  });

  it('invites to an interview with escaped text and only http links, and tells the candidate when it is cancelled', async () => {
    const c = await make();
    const res = await request(app).post(`${API}/candidates/${c._id}/interviews`).set(as(hr))
      .send({ interviewers: [String(hrEmp._id)], scheduledDate: new Date(Date.now() + 86400000).toISOString(), meetingLink: 'javascript:alert(1)' });
    expect(res.status).toBe(201);
    expect(res.body.data.emailStatus.status).toBe('sent');
    const invite = lastTo(c.email);
    expect(invite.subject).toContain('Interview invitation');
    expect(invite.html).toContain('Mahnoor &lt;b&gt;Ali&lt;/b&gt;');
    expect(invite.html).not.toContain('javascript:');

    const cancel = await request(app).post(`${API}/interviews/${res.body.data._id}/cancel`).set(as(hr)).send({ reason: 'Panel unavailable' });
    expect(cancel.status).toBe(200);
    expect(lastTo(c.email).subject).toContain('Interview cancelled');
    expect((await log(c._id)).map((e) => e.type)).toEqual(['interview_invite', 'interview_cancelled']);
  });

  it('attaches the offer letter PDF to the offer email', async () => {
    const c = await make({ stage: 'Interview' });
    const res = await request(app).post(`${API}/candidates/${c._id}/offer`).set(as(hr)).send({ baseSalaryPaisa: 25000000, joiningDate: '2027-03-01' });
    expect(res.status).toBe(200);
    const m = lastTo(c.email);
    expect(m.attachments).toHaveLength(1);
    expect(m.attachments[0].filename).toMatch(/\.pdf$/);
    expect(Buffer.from(m.attachments[0].content).subarray(0, 4).toString()).toBe('%PDF');
    expect(m.html).toContain('PKR 250,000');
  });

  it('emails a rejection only when HR asks for it', async () => {
    const quiet = await make();
    await request(app).patch(`${API}/candidates/${quiet._id}/stage`).set(as(hr)).send({ stage: 'Rejected', notes: 'Not enough backend depth' });
    expect(lastTo(quiet.email)).toBeUndefined();

    const told = await make();
    const res = await request(app).patch(`${API}/candidates/${told._id}/stage`).set(as(hr)).send({ stage: 'Rejected', notes: 'Not enough backend depth', notifyCandidate: true });
    expect(res.body.data.emailStatus.status).toBe('sent');
    const m = lastTo(told.email);
    expect(m.subject).toBe('Your application for Node Engineer');
    expect(m.html).not.toContain('backend depth'); // internal reasons stay internal
  });

  it('records a failed send and does not mark the welcome email as sent, so it can go again', async () => {
    spy.mockResolvedValue({ success: false, error: 'Invalid login', provider: 'smtp' });
    const c = await make({ stage: 'Offer' });
    const res = await request(app).patch(`${API}/candidates/${c._id}/stage`).set(as(hr)).send({ stage: 'Hired' });
    expect(res.body.data.emailStatus).toMatchObject({ status: 'failed', error: 'Invalid login' });
    const fresh = await Candidate.findById(c._id).lean();
    expect(fresh.hiringEmailSentAt).toBeNull();
    expect(fresh.emailLog.at(-1)).toMatchObject({ type: 'hired', status: 'failed' });
  });

  it('reports "not configured" when the server has no email provider instead of claiming delivery', async () => {
    spy.mockResolvedValue({ success: true, simulated: true, provider: 'none' });
    const c = await make();
    await request(app).post(`${API}/candidates/${c._id}/technical-test`).set(as(hr)).send({ testUrl: 'https://tests.example.com/t/1' });
    expect((await log(c._id)).at(-1)).toMatchObject({ type: 'technical_test', status: 'not_configured' });
  });

  it('an email failure never blocks the recruitment action', async () => {
    spy.mockRejectedValue(new Error('SMTP down'));
    const c = await make({ stage: 'Interview' });
    const res = await request(app).post(`${API}/candidates/${c._id}/offer`).set(as(hr)).send({ baseSalaryPaisa: 20000000, joiningDate: '2027-03-01' });
    expect(res.status).toBe(200);
    expect(res.body.data.offerDetails.status).toBe('Issued');
    expect(res.body.data.emailStatus.status).toBe('failed');
  });
});
