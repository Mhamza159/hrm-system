/**
 * Recruitment audit: department scope on every candidate action, interview panel rules,
 * the offer and technical-test lifecycle, honest AI output, public job privacy and analytics.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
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
import { Requisition } from '../src/models/requisition.model.js';
import { Interview } from '../src/models/interview.model.js';
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { emailService } from '../src/services/email.service.js';
import * as recruitmentService from '../src/modules/recruitment/recruitment.service.js';

const API = '/api/v1/recruitment';
const CV = 'Hina Baig\nBackend developer\n4 years of experience with Node.js, React, MongoDB and Docker.\nSkills: Node.js, React, MongoDB, Docker\nBS Computer Science, FAST';

describe('Recruitment audit', () => {
  let hr, engMgr, salesMgr, staff, engMgrEmp, staffEmp, engJob, salesJob;
  const token = (user) => jwt.sign({ userId: String(user._id), email: user.email, roles: user.roles.map((r) => r.name || r) }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
  const as = (user) => ({ Authorization: `Bearer ${token(user)}` });

  const makeUser = async (email, roleName, emp) => {
    const role = await Role.findOne({ name: roleName });
    const u = await User.create({ email, passwordHash: 'x', roles: [role._id], employeeId: emp?._id, isActive: true });
    if (emp) await Employee.updateOne({ _id: emp._id }, { userId: u._id });
    u.roles = [role];
    return u;
  };
  const makeEmp = (code, name, deptId, desigId) => Employee.create({
    name, email: `${code.toLowerCase()}@audit.test`, employeeCode: code, departmentId: deptId, designationId: desigId,
    joiningDate: new Date(), status: 'Active', employmentType: 'Permanent'
  });
  const candidate = (job, extra = {}) => Candidate.create({
    jobId: job._id, name: 'Hina Baig', email: `hina.${Math.random().toString(36).slice(2)}@ex.com`, phone: '+923001112233',
    cvUrl: '/uploads/resumes/x.pdf', cvText: CV, cvTextReadable: true, ...extra
  });

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_m15_audit'));
    await Promise.all([User, Role, Department, Designation, Employee, Job, Candidate, Requisition, Interview].map((m) => m.deleteMany({})));
    await seedRolesAndAdmin();

    const eng = await Department.create({ name: 'Engineering', code: 'ENGA', status: 'Active' });
    const sales = await Department.create({ name: 'Sales', code: 'SLSA', status: 'Active' });
    const engDes = await Designation.create({ title: 'Engineer', code: 'ENG-A', departmentId: eng._id, grade: 'Mid', status: 'Active' });
    const salesDes = await Designation.create({ title: 'Sales Rep', code: 'SLS-A', departmentId: sales._id, grade: 'Mid', status: 'Active' });

    engMgrEmp = await makeEmp('AUD-1', 'Eng Lead', eng._id, engDes._id);
    const salesMgrEmp = await makeEmp('AUD-2', 'Sales Lead', sales._id, salesDes._id);
    staffEmp = await makeEmp('AUD-3', 'Staff Dev', eng._id, engDes._id);
    hr = await makeUser('hr@audit.test', 'HR Manager');
    engMgr = await makeUser('aud-1@audit.test', 'Department Manager', engMgrEmp);
    salesMgr = await makeUser('aud-2@audit.test', 'Department Manager', salesMgrEmp);
    staff = await makeUser('aud-3@audit.test', 'Employee', staffEmp);

    const base = { employmentType: 'Full-time', status: 'Published', description: 'Build our HR platform end to end', minExperienceYears: 2 };
    engJob = await Job.create({ ...base, title: 'Node Engineer', slug: 'node-engineer-audit', departmentId: eng._id, designationId: engDes._id,
      requirements: ['Node.js', 'React', 'MongoDB'], minSalaryPaisa: 0, maxSalaryPaisa: 0 });
    salesJob = await Job.create({ ...base, title: 'Sales Rep', slug: 'sales-rep-audit', departmentId: sales._id, designationId: salesDes._id,
      requirements: ['Sales'], minSalaryPaisa: 10000000, maxSalaryPaisa: 15000000, isSalaryDisclosed: false });
  });

  describe('department scope on candidate actions', () => {
    it('a manager cannot screen or schedule for another department, but can for their own', async () => {
      const c = await candidate(engJob);
      expect((await request(app).post(`${API}/candidates/${c._id}/screen`).set(as(salesMgr))).status).toBe(403);
      const future = new Date(Date.now() + 2 * 86400000).toISOString();
      const sched = await request(app).post(`${API}/candidates/${c._id}/interviews`).set(as(salesMgr))
        .send({ interviewers: [String(engMgrEmp._id)], scheduledDate: future });
      expect(sched.status).toBe(403);

      const own = await request(app).post(`${API}/candidates/${c._id}/screen`).set(as(engMgr));
      expect(own.status).toBe(200);
      expect(own.body.data.parsedProfile.aiProvider).toBe('Heuristic');
      expect(own.body.data.parsedProfile.aiFailure).toBe('not_configured');
      expect(own.body.message).toMatch(/keyword match/i);
    });

    it('picking another department\'s job in the list returns nothing', async () => {
      await candidate(salesJob);
      const res = await request(app).get(`${API}/candidates?jobId=${salesJob._id}`).set(as(engMgr));
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(0);
    });

    it('a manager requests headcount for their own department only, with a matching designation', async () => {
      const body = { departmentId: String(salesJob.departmentId), designationId: String(salesJob.designationId), openingsCount: 1,
        employmentType: 'Full-time', minExperienceYears: 1, minSalaryPaisa: 100, maxSalaryPaisa: 200, justification: 'Coverage for new region' };
      expect((await request(app).post(`${API}/requisitions`).set(as(engMgr)).send(body)).status).toBe(403);
      const mismatched = { ...body, departmentId: String(engJob.departmentId) };
      expect((await request(app).post(`${API}/requisitions`).set(as(engMgr)).send(mismatched)).status).toBe(400);
      const own = { ...body, departmentId: String(engJob.departmentId), designationId: String(engJob.designationId) };
      expect((await request(app).post(`${API}/requisitions`).set(as(engMgr)).send(own)).status).toBe(201);
    });

    it('a department filter cannot widen a manager\'s requisition view', async () => {
      await Requisition.create({ departmentId: salesJob.departmentId, designationId: salesJob.designationId, requestedBy: staffEmp._id,
        minSalaryPaisa: 1, maxSalaryPaisa: 2, justification: 'Need more sales cover' });
      const res = await request(app).get(`${API}/requisitions?departmentId=${salesJob.departmentId}`).set(as(engMgr));
      expect(res.status).toBe(200);
      expect(res.body.data.items.every((r) => String(r.departmentId?._id || r.departmentId) !== String(salesJob.departmentId))).toBe(true);
    });
  });

  describe('interviews', () => {
    it('rejects a time in the past', async () => {
      const c = await candidate(engJob);
      const res = await request(app).post(`${API}/candidates/${c._id}/interviews`).set(as(hr))
        .send({ interviewers: [String(engMgrEmp._id)], scheduledDate: new Date(Date.now() - 86400000).toISOString() });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/past/i);
    });

    it('only panel members with an own grant can score, and a cancelled round cannot be scored', async () => {
      const c = await candidate(engJob);
      const sched = await request(app).post(`${API}/candidates/${c._id}/interviews`).set(as(hr))
        .send({ interviewers: [String(engMgrEmp._id)], scheduledDate: new Date(Date.now() + 3 * 86400000).toISOString() });
      expect(sched.status).toBe(201);
      const card = { technicalRating: 4, communicationRating: 4, culturalRating: 4, recommendation: 'Hire' };

      // Sales manager has interview.evaluate (own) but is not on the panel
      expect((await request(app).post(`${API}/interviews/${sched.body.data._id}/scorecard`).set(as(salesMgr)).send(card)).status).toBe(403);
      expect((await request(app).post(`${API}/interviews/${sched.body.data._id}/scorecard`).set(as(engMgr)).send(card)).status).toBe(200);

      const second = await request(app).post(`${API}/candidates/${c._id}/interviews`).set(as(hr))
        .send({ roundNumber: 2, interviewers: [String(engMgrEmp._id)], scheduledDate: new Date(Date.now() + 5 * 86400000).toISOString() });
      const cancel = await request(app).post(`${API}/interviews/${second.body.data._id}/cancel`).set(as(hr)).send({ reason: 'Candidate unwell' });
      expect(cancel.status).toBe(200);
      expect(cancel.body.data.status).toBe('Cancelled');
      expect((await request(app).post(`${API}/interviews/${second.body.data._id}/scorecard`).set(as(engMgr)).send(card)).status).toBe(400);
    });

    it('refuses interviewers who are not current employees', async () => {
      const c = await candidate(engJob);
      const res = await request(app).post(`${API}/candidates/${c._id}/interviews`).set(as(hr))
        .send({ interviewers: [String(new mongoose.Types.ObjectId())], scheduledDate: new Date(Date.now() + 86400000).toISOString() });
      expect(res.status).toBe(400);
    });
  });

  describe('technical test, offer and hire', () => {
    it('records a test result only after a test was sent', async () => {
      const c = await candidate(engJob);
      expect((await request(app).patch(`${API}/candidates/${c._id}/technical-test`).set(as(hr)).send({ status: 'Completed', score: 70 })).status).toBe(400);
      await request(app).post(`${API}/candidates/${c._id}/technical-test`).set(as(hr)).send({ testUrl: 'https://tests.example.com/t/1' });
      expect((await request(app).patch(`${API}/candidates/${c._id}/technical-test`).set(as(hr)).send({ status: 'Completed' })).status).toBe(400);
      const ok = await request(app).patch(`${API}/candidates/${c._id}/technical-test`).set(as(hr)).send({ status: 'Completed', score: 82 });
      expect(ok.status).toBe(200);
      expect(ok.body.data.technicalTest).toMatchObject({ status: 'Completed', score: 82 });
    });

    it('a declined offer closes the application and blocks the hire', async () => {
      const c = await candidate(engJob, { stage: 'Interview' });
      const offer = await request(app).post(`${API}/candidates/${c._id}/offer`).set(as(hr))
        .send({ baseSalaryPaisa: 20000000, joiningDate: '2027-01-15', probationMonths: 6 });
      expect(offer.status).toBe(200);
      expect(offer.body.data.offerDetails.probationMonths).toBe(6);
      const declined = await request(app).post(`${API}/candidates/${c._id}/offer/response`).set(as(hr)).send({ decision: 'Declined', notes: 'Took another offer' });
      expect(declined.status).toBe(200);
      expect(declined.body.data.stage).toBe('Rejected');
      expect((await request(app).post(`${API}/candidates/${c._id}/hire`).set(as(hr)).send({})).status).toBe(400);
    });

    it('an accepted offer hires without inventing a CNIC', async () => {
      const c = await candidate(engJob, { stage: 'Interview', email: 'accepts.offer@ex.com' });
      await request(app).post(`${API}/candidates/${c._id}/offer`).set(as(hr)).send({
        baseSalaryPaisa: 22000000, joiningDate: '2027-02-01',
        allowances: [{ name: 'House rent', amountPaisa: 5000000 }, { name: 'Fuel', amountPaisa: 1000000 }, { name: 'Mobile', amountPaisa: 300000 }]
      });
      expect((await request(app).post(`${API}/candidates/${c._id}/offer/response`).set(as(hr)).send({ decision: 'Accepted' })).status).toBe(200);
      const hire = await request(app).post(`${API}/candidates/${c._id}/hire`).set(as(hr)).send({});
      expect(hire.status).toBe(200);
      const emp = await Employee.findOne({ email: 'accepts.offer@ex.com' }).lean();
      expect(emp.cnic ?? '').toBe('');
      // The offer becomes the employee's salary structure (pay is not stored on Employee)
      const salary = await SalaryStructure.findOne({ employeeId: emp._id, status: 'active' }).lean();
      expect(salary).toMatchObject({ basicSalary: 22000000, houseRentAllowance: 5000000, conveyanceAllowance: 1000000, otherAllowances: 300000, grossSalary: 28300000 });
    });

    it('will not hire with no salary anywhere', async () => {
      const c = await candidate(engJob, { stage: 'Offer' });
      const res = await request(app).post(`${API}/candidates/${c._id}/hire`).set(as(hr)).send({});
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/salary/i);
      expect((await Candidate.findById(c._id)).stage).toBe('Offer');
    });

    it('escapes applicant-typed text in the hiring email', async () => {
      const spy = vi.spyOn(emailService, 'sendMail').mockResolvedValue({});
      const c = await candidate(engJob, { name: '<img src=x onerror=alert(1)>' });
      await recruitmentService.dispatchHiringEmail(c, { title: 'Node <b>Engineer</b>' });
      const html = spy.mock.calls.at(-1)[0].html;
      expect(html).not.toContain('<img src=x');
      expect(html).toContain('&lt;img');
      spy.mockRestore();
    });
  });

  describe('honest AI output', () => {
    it('an unreadable CV is stored unscored and cannot be screened', async () => {
      const binary = Buffer.alloc(600);
      for (let i = 0; i < binary.length; i++) binary[i] = (i * 53) % 256;
      const res = await request(app).post(`${API}/public/jobs/${engJob._id}/apply`)
        .field('name', 'Scan Only').field('email', 'scan.only@ex.com').field('phone', '+923004445566')
        .attach('cv', binary, { filename: 'scan.doc', contentType: 'application/msword' });
      expect(res.status).toBe(201);
      expect(res.body.data.aiScore).toBeNull();
      expect(res.body.data.parsingStatus).toBe('failed');
      expect(res.body.data.cvTextReadable).toBe(false);
      const screen = await request(app).post(`${API}/candidates/${res.body.data._id}/screen`).set(as(hr));
      expect(screen.status).toBe(422);
    });

    it('reports which engine is live without exposing keys', async () => {
      const res = await request(app).get(`${API}/ai-status`).set(as(hr));
      expect(res.status).toBe(200);
      expect(res.body.data.configured).toBe(false);
      expect(JSON.stringify(res.body)).not.toMatch(/apiKey|Bearer/);
    });
  });

  describe('jobs', () => {
    it('hides an undisclosed salary on the careers page and the internal board', async () => {
      const pub = await request(app).get(`${API}/public/jobs/${salesJob.slug}`);
      expect(pub.status).toBe(200);
      expect(pub.body.data.minSalaryPaisa).toBeUndefined();
      expect(pub.body.data.createdBy).toBeUndefined();
      const internal = await request(app).get(`${API}/jobs/internal`).set(as(staff));
      const sales = internal.body.data.items.find((j) => j.slug === salesJob.slug);
      expect(sales.maxSalaryPaisa).toBeUndefined();
    });

    it('stops listing and accepting applications once the closing date has passed', async () => {
      const closed = await Job.create({ title: 'Expired Role', slug: 'expired-role-audit', departmentId: engJob.departmentId, designationId: engJob.designationId,
        employmentType: 'Full-time', status: 'Published', description: 'No longer open for applications', closingDate: new Date(Date.now() - 2 * 86400000) });
      const list = await request(app).get(`${API}/public/jobs`);
      expect(list.body.data.items.some((j) => j.slug === 'expired-role-audit')).toBe(false);
      const apply = await request(app).post(`${API}/public/jobs/${closed._id}/apply`)
        .field('name', 'Late Comer').field('email', 'late@ex.com').field('phone', '+923001234567');
      expect(apply.status).toBe(404);
    });

    it('ignores fields HR may not set when editing a job', async () => {
      const res = await request(app).patch(`${API}/jobs/${engJob._id}`).set(as(hr)).send({ location: 'Lahore', slug: 'hijacked', isDeleted: true });
      expect(res.status).toBe(200);
      const fresh = await Job.findById(engJob._id).lean();
      expect(fresh.slug).toBe('node-engineer-audit');
      expect(fresh.isDeleted).toBe(false);
      expect(fresh.location).toBe('Lahore');
    });

    it('lists applicant counts on each job', async () => {
      const res = await request(app).get(`${API}/jobs`).set(as(hr));
      const eng = res.body.data.items.find((j) => j._id === String(engJob._id));
      expect(eng.pipeline.total).toBeGreaterThan(0);
    });
  });

  describe('referrals and analytics', () => {
    it('a referrer follows progress but never sees the assessment or CV text', async () => {
      await candidate(engJob, { referredBy: staffEmp._id, aiScore: 77, aiScreeningReason: 'internal view' });
      const res = await request(app).get(`${API}/referrals/my`).set(as(staff));
      expect(res.status).toBe(200);
      const item = res.body.data.items[0];
      expect(item.stage).toBeDefined();
      expect(item.aiScore).toBeUndefined();
      expect(item.cvText).toBeUndefined();
      expect(item.aiScreeningReason).toBeUndefined();
      expect(item.parsedProfile).toBeUndefined();
    });

    it('an employee cannot refer themselves', async () => {
      const res = await request(app).post(`${API}/referrals`).set(as(staff))
        .field('jobId', String(engJob._id)).field('name', 'Staff Dev').field('email', 'aud-3@audit.test')
        .field('phone', '+923009998877').field('referralNotes', 'Referring myself here');
      expect(res.status).toBe(400);
    });

    it('returns funnel, score bands and engines within the viewer\'s scope', async () => {
      const all = await request(app).get(`${API}/analytics`).set(as(hr));
      expect(all.status).toBe(200);
      const { totals, funnel, scoreBands, engines, weekly } = all.body.data;
      expect(totals.candidates).toBeGreaterThan(0);
      expect(funnel[0].stage).toBe('Applied');
      expect(funnel[0].reached).toBeLessThanOrEqual(totals.candidates);
      expect(funnel[0].reached).toBeGreaterThanOrEqual(funnel.at(-1).reached);
      expect(Object.values(scoreBands).reduce((a, b) => a + b, 0)).toBe(totals.candidates);
      expect(engines['Not scored']).toBeGreaterThan(0);
      expect(weekly).toHaveLength(12);

      const scoped = await request(app).get(`${API}/analytics`).set(as(salesMgr));
      expect(scoped.body.data.totals.candidates).toBeLessThan(totals.candidates);
      expect((await request(app).get(`${API}/analytics`).set(as(staff))).status).toBe(403);
    });
  });
});
