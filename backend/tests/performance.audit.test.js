/**
 * @file performance.audit.test.js
 * @description Regression tests for the Performance module audit:
 * names, manager linkage, no template fallback, draft -> launch lifecycle,
 * manager-review authorization, finalize guards (no salary writes), peer inbox,
 * closed-cycle lock, analytics, reminders and template coverage.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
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
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import KpiTemplate from '../src/models/kpiTemplate.model.js';
import ReviewCycle from '../src/models/reviewCycle.model.js';
import Review from '../src/models/review.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const API = '/api/v1/performance';
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().split('T')[0];

describe('Performance module audit', () => {
  const tokens = {};
  let devDesig, qaDesig, template;
  let mgrEmp, empEmp, peerEmp, probEmp;
  let cycleId, empReview, probReview, mgrReview, peerReview;

  const token = (user, roles) =>
    jwt.sign({ userId: user._id.toString(), email: user.email, roles: roles.map((r) => r.name) }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

  const mkUser = async (name, email, role, dept) => {
    const u = await User.create({ name, email, passwordHash: 'x', roles: [role._id], status: 'active', departmentId: dept._id });
    return { u, t: token(u, [role]) };
  };

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_perf_audit'));
    }
    await Promise.all([User, Role, Department, Designation, Employee, SalaryStructure, KpiTemplate, ReviewCycle, Review]
      .map((M) => M.deleteMany({})));
    await seedRolesAndAdmin();

    const [saRole, hrRole, mgrRole, empRole] = await Promise.all(
      ['Super Admin', 'HR Manager', 'Department Manager', 'Employee'].map((name) => Role.findOne({ name }))
    );
    const sa = await User.findOne({ roles: saRole._id });
    tokens.sa = token(sa, [saRole]);

    const eng = await Department.create({ name: 'Engineering', code: 'ENG', isActive: true });
    devDesig = await Designation.create({ title: 'Developer', code: 'DEV', departmentId: eng._id, grade: 'Mid', isActive: true });
    qaDesig = await Designation.create({ title: 'QA Analyst', code: 'QA', departmentId: eng._id, grade: 'Mid', isActive: true });

    const hr = await mkUser('Hina HR', 'hina.hr@perf.test', hrRole, eng);
    tokens.hr = hr.t;
    const mgr = await mkUser('Mona Manager', 'mona.mgr@perf.test', mgrRole, eng);
    tokens.mgr = mgr.t;
    const emp = await mkUser('Ehsan Employee', 'ehsan.emp@perf.test', empRole, eng);
    tokens.emp = emp.t;
    const peer = await mkUser('Pari Peer', 'pari.peer@perf.test', empRole, eng);
    tokens.peer = peer.t;

    const base = { departmentId: eng._id, joinDate: new Date('2023-01-01') };
    mgrEmp = await Employee.create({ ...base, userId: mgr.u._id, name: 'Mona Manager', email: 'mona.mgr@perf.test', employeeCode: 'PA-1', designationId: devDesig._id, status: 'Active' });
    empEmp = await Employee.create({ ...base, userId: emp.u._id, name: 'Ehsan Employee', email: 'ehsan.emp@perf.test', employeeCode: 'PA-2', designationId: devDesig._id, managerId: mgrEmp._id, status: 'Active' });
    peerEmp = await Employee.create({ ...base, userId: peer.u._id, name: 'Pari Peer', email: 'pari.peer@perf.test', employeeCode: 'PA-3', designationId: devDesig._id, managerId: mgrEmp._id, status: 'Active' });
    probEmp = await Employee.create({ ...base, name: 'Qasim QA', email: 'qasim.qa@perf.test', employeeCode: 'PA-4', designationId: qaDesig._id, managerId: mgrEmp._id, status: 'Probation' });

    template = await KpiTemplate.create({
      name: 'Developer KPIs',
      designationId: devDesig._id,
      kpis: [
        { title: 'Delivery', weightage: 60, targetCriteria: 'Sprint goals met' },
        { title: 'Quality', weightage: 40, targetCriteria: 'Low defect rate' }
      ],
      createdBy: sa._id
    });
  }, 60000);

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('Cycle lifecycle', () => {
    it('creates a cycle as Draft with no reviews, and allows editing it', async () => {
      const res = await request(app).post(`${API}/cycles`).set('Authorization', `Bearer ${tokens.hr}`).send({
        title: 'Audit Q4', periodType: 'quarterly', periodQuarter: 'Q4', periodYear: 2026,
        startDate: day(-30), endDate: day(60), selfReviewDeadline: day(10), managerReviewDeadline: day(20)
      });
      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('Draft');
      cycleId = res.body.data._id;
      expect(await Review.countDocuments({ cycleId })).toBe(0);

      const edit = await request(app).put(`${API}/cycles/${cycleId}`).set('Authorization', `Bearer ${tokens.hr}`)
        .send({ description: 'Edited while draft' });
      expect(edit.status).toBe(200);
      expect(edit.body.data.description).toBe('Edited while draft');
    });

    it('refuses to activate a draft through the status endpoint', async () => {
      const res = await request(app).patch(`${API}/cycles/${cycleId}/status`).set('Authorization', `Bearer ${tokens.hr}`).send({ status: 'Active' });
      expect(res.status).toBe(400);
    });

    it('launch creates reviews with manager set, probation included and no template fallback', async () => {
      const res = await request(app).post(`${API}/cycles/${cycleId}/launch`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('Active');

      empReview = await Review.findOne({ cycleId, employeeId: empEmp._id });
      probReview = await Review.findOne({ cycleId, employeeId: probEmp._id });
      mgrReview = await Review.findOne({ cycleId, employeeId: mgrEmp._id });
      peerReview = await Review.findOne({ cycleId, employeeId: peerEmp._id });

      expect(String(empReview.managerId)).toBe(String(mgrEmp._id));
      expect(String(empReview.templateId)).toBe(String(template._id));
      expect(empReview.kpis).toHaveLength(2);
      expect(probReview).toBeTruthy();
      expect(probReview.kpis).toHaveLength(0);
      expect(probReview.templateId).toBeNull();
    });

    it('cannot delete a launched cycle', async () => {
      const res = await request(app).delete(`${API}/cycles/${cycleId}`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status).toBe(400);
    });

    it('returns real names and per-stage stats', async () => {
      const res = await request(app).get(`${API}/reviews?cycleId=${cycleId}`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status, JSON.stringify(res.body).slice(0, 400)).toBe(200);
      const row = res.body.data.find((r) => r._id === String(empReview._id));
      expect(row.employeeId.name).toBe('Ehsan Employee');
      expect(row.managerId.name).toBe('Mona Manager');

      const cycles = await request(app).get(`${API}/cycles`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(cycles.status, JSON.stringify(cycles.body).slice(0, 400)).toBe(200);
      const c = cycles.body.data.find((x) => x._id === cycleId);
      // 4 test employees + the seeded Super Admin employee
      expect(c.stats.total).toBe(5);
      expect(c.stats.selfPending).toBe(5);
    });

    it('mine=true returns only the caller\'s own review, even for a manager', async () => {
      const res = await request(app).get(`${API}/reviews?mine=true`).set('Authorization', `Bearer ${tokens.mgr}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]._id).toBe(String(mgrReview._id));
    });
  });

  describe('Self and manager review rules', () => {
    const ratings = (review, value) => review.kpis.map((k) => ({ kpiId: String(k._id), rating: value }));

    it('manager cannot review before the self-review is in', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/manager`).set('Authorization', `Bearer ${tokens.mgr}`)
        .send({ kpiRatings: ratings(empReview, 4) });
      expect(res.status).toBe(400);
    });

    it('self-review must rate every KPI', async () => {
      const partial = await request(app).patch(`${API}/reviews/${empReview._id}/self`).set('Authorization', `Bearer ${tokens.emp}`)
        .send({ kpiRatings: ratings(empReview, 4).slice(0, 1) });
      expect(partial.status).toBe(400);

      const full = await request(app).patch(`${API}/reviews/${empReview._id}/self`).set('Authorization', `Bearer ${tokens.emp}`)
        .send({ kpiRatings: ratings(empReview, 4), overallSummary: 'Good quarter' });
      expect(full.status).toBe(200);
      expect(full.body.data.status).toBe('Manager_Review');
      expect(full.body.data.selfReview.calculatedScore).toBe(4);
    });

    it('a same-department colleague cannot do the manager review', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/manager`).set('Authorization', `Bearer ${tokens.peer}`)
        .send({ kpiRatings: ratings(empReview, 2) });
      expect(res.status).toBe(403);
    });

    it('an employee cannot manager-review themselves', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/manager`).set('Authorization', `Bearer ${tokens.emp}`)
        .send({ kpiRatings: ratings(empReview, 5) });
      expect(res.status).toBe(403);
    });

    it('cannot finalize before the manager review', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/finalize`).set('Authorization', `Bearer ${tokens.sa}`)
        .send({ finalRating: 4 });
      expect(res.status).toBe(400);
    });

    it('the direct manager completes the manager review', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/manager`).set('Authorization', `Bearer ${tokens.mgr}`)
        .send({ kpiRatings: [{ kpiId: String(empReview.kpis[0]._id), rating: 5 }, { kpiId: String(empReview.kpis[1]._id), rating: 3 }], recommendedIncrementPercent: 10 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('Ready_For_Finalization');
      expect(res.body.data.managerReview.calculatedScore).toBe(4.2);
    });
  });

  describe('Peer feedback inbox', () => {
    let requestId;

    it('a colleague cannot request peers on someone else\'s review', async () => {
      const res = await request(app).post(`${API}/reviews/${empReview._id}/peer-request`).set('Authorization', `Bearer ${tokens.peer}`)
        .send({ peerEmployeeId: String(probEmp._id) });
      expect(res.status).toBe(403);
    });

    it('the subject requests a peer, who sees it in their inbox and submits it', async () => {
      const req1 = await request(app).post(`${API}/reviews/${empReview._id}/peer-request`).set('Authorization', `Bearer ${tokens.emp}`)
        .send({ peerEmployeeId: String(peerEmp._id) });
      expect(req1.status).toBe(201);

      const inbox = await request(app).get(`${API}/peer-feedback/mine`).set('Authorization', `Bearer ${tokens.peer}`);
      expect(inbox.status).toBe(200);
      expect(inbox.body.data).toHaveLength(1);
      expect(inbox.body.data[0].subject.name).toBe('Ehsan Employee');
      expect(inbox.body.data[0].canSubmit).toBe(true);
      requestId = inbox.body.data[0].requestId;

      const submit = await request(app).post(`${API}/peer-feedback/${requestId}`).set('Authorization', `Bearer ${tokens.peer}`)
        .send({ rating: 4, comments: 'Reliable and helpful teammate' });
      expect(submit.status).toBe(200);

      const after = await request(app).get(`${API}/peer-feedback/mine`).set('Authorization', `Bearer ${tokens.peer}`);
      expect(after.body.data[0].submitted).toBe(true);
      expect(after.body.data[0].canSubmit).toBe(false);
    });
  });

  describe('Finalize', () => {
    it('records the approved increment without touching salary structures', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/finalize`).set('Authorization', `Bearer ${tokens.sa}`)
        .send({ finalRating: 4, approvedIncrementPercent: 8 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('Finalized');
      expect(res.body.data.finalAppraisal.approvedIncrementPercent).toBe(8);
      expect(await SalaryStructure.countDocuments({ employeeId: empEmp._id })).toBe(0);
    });

    it('manager review is rejected after finalize', async () => {
      const res = await request(app).patch(`${API}/reviews/${empReview._id}/manager`).set('Authorization', `Bearer ${tokens.mgr}`)
        .send({ kpiRatings: empReview.kpis.map((k) => ({ kpiId: String(k._id), rating: 1 })) });
      expect(res.status).toBe(400);
    });
  });

  describe('Analytics, reminders and cycle lock', () => {
    it('analytics counts match the finalized reviews', async () => {
      const res = await request(app).get(`${API}/cycles/${cycleId}/analytics`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status).toBe(200);
      expect(res.body.data.totalReviews).toBe(5);
      expect(res.body.data.finalizedCount).toBe(1);
      expect(res.body.data.ratingDistribution.reduce((s, d) => s + d.count, 0)).toBe(1);
      expect(res.body.data.ratingDistribution[3].count).toBe(1);
      expect(res.body.data.selfVsManager.rows[0].gap).toBe(-0.2);
      expect(res.body.data.increments.recommendedAvg).toBe(10);
    });

    it('progress reports the review without a template', async () => {
      const res = await request(app).get(`${API}/cycles/${cycleId}/progress`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status).toBe(200);
      // QA (no template) + Super Admin employee (no designation)
      expect(res.body.data.noTemplateCount).toBe(2);
      expect(res.body.data.finalizedCount).toBe(1);
    });

    it('remind notifies everyone with a pending self-review', async () => {
      const res = await request(app).post(`${API}/cycles/${cycleId}/remind`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status).toBe(200);
      // super admin, mgr and peer have logins; the probation employee does not
      expect(res.body.data.selfReminded).toBe(3);
    });

    it('a closed cycle blocks submissions until reopened', async () => {
      const close = await request(app).patch(`${API}/cycles/${cycleId}/status`).set('Authorization', `Bearer ${tokens.hr}`).send({ status: 'Closed' });
      expect(close.status).toBe(200);

      const blocked = await request(app).patch(`${API}/reviews/${peerReview._id}/self`).set('Authorization', `Bearer ${tokens.peer}`)
        .send({ kpiRatings: peerReview.kpis.map((k) => ({ kpiId: String(k._id), rating: 3 })) });
      expect(blocked.status).toBe(400);

      const reopen = await request(app).patch(`${API}/cycles/${cycleId}/status`).set('Authorization', `Bearer ${tokens.hr}`).send({ status: 'Active' });
      expect(reopen.status).toBe(200);
    });
  });

  describe('Templates', () => {
    it('coverage shows which designations lack a template', async () => {
      const res = await request(app).get(`${API}/templates/coverage`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(res.status).toBe(200);
      const dev = res.body.data.rows.find((r) => r.title === 'Developer');
      const qa = res.body.data.rows.find((r) => r.title === 'QA Analyst');
      expect(dev.template.name).toBe('Developer KPIs');
      expect(dev.employeeCount).toBe(3);
      expect(qa.template).toBeNull();
    });

    it('lists usage count and duplicates as an inactive copy', async () => {
      const list = await request(app).get(`${API}/templates`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(list.body.data.find((t) => t._id === String(template._id)).usageCount).toBe(3);

      const dup = await request(app).post(`${API}/templates/${template._id}/duplicate`).set('Authorization', `Bearer ${tokens.hr}`);
      expect(dup.status).toBe(201);
      expect(dup.body.data.name).toBe('Developer KPIs (copy)');
      expect(dup.body.data.isActive).toBe(false);
    });
  });
});
