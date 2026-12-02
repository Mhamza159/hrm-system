/**
 * @file expense.audit.test.js
 * @description Expenses audit fixes: claims without a receipt where none is required, future dates,
 * monthly category caps, duplicate flags, withdrawal, approving more than claimed, the manager limit
 * read from the role, direct payment of a claim already in an unpaid payroll, private receipts,
 * reviewer flags, management claims routed to the Super Admin, analytics and category usage.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { ExpenseCategory } from '../src/models/expenseCategory.model.js';
import { Expense } from '../src/models/expense.model.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { Payslip } from '../src/models/payslip.model.js';

const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const PKR = (n) => n * 100;
const token = (u) => jwt.sign({ userId: u._id, email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('Expenses audit', () => {
  let sa, hr, mgr, ana, ben, dept, other, travel, meals, anaEmp, saUser;

  async function person(name, code, roleId, deptId, extra = {}) {
    const emp = await Employee.create({ employeeCode: code, name, email: `${code.toLowerCase()}@exp.test`, phone: '+923001112233', departmentId: deptId, status: 'Active', joiningDate: new Date('2022-01-01'), ...extra });
    const user = await User.create({ email: emp.email, passwordHash: 'x', roles: [roleId], employeeId: emp._id, isActive: true });
    emp.userId = user._id;
    await emp.save();
    return { emp, user, token: token(user) };
  }
  const claim = (who, categoryId, amount, { date = day(-1), file = true, description = 'Client visit costs' } = {}) => {
    const r = request(app).post('/api/v1/expenses').set('Authorization', `Bearer ${who}`).field('categoryId', String(categoryId)).field('amount', amount).field('expenseDate', date).field('description', description);
    return file ? r.attach('receipt', PNG, 'receipt.png') : r;
  };
  const decide = (who, id, body) => request(app).patch(`/api/v1/expenses/${id}/decide`).set('Authorization', `Bearer ${who}`).send(body);

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI);
    await Promise.all([User, Role, Employee, Department, ExpenseCategory, Expense, PayrollRun, Payslip].map((M) => M.deleteMany({})));

    const saRole = await Role.create({ name: 'Super Admin', isSystem: true, permissions: [{ action: 'manage', subject: 'all', scope: 'all' }] });
    const hrRole = await Role.create({
      name: 'HR Manager',
      isSystem: true,
      permissions: [
        ...['expense.view', 'expense.approve', 'expense.reimburse'].map((action) => ({ action, subject: 'Expense', scope: 'all' })),
        { action: 'expense.create', subject: 'Expense', scope: 'own' },
        { action: 'expense.settings', subject: 'ExpenseCategory', scope: 'all' },
        { action: 'report.view', subject: 'Report', scope: 'all' }
      ]
    });
    // A tighter approval ceiling than the PKR 15,000 default: PKR 5,000
    const mgrRole = await Role.create({
      name: 'Department Manager',
      isSystem: true,
      permissions: [
        { action: 'expense.view', subject: 'Expense', scope: 'team' },
        { action: 'expense.create', subject: 'Expense', scope: 'own' },
        { action: 'expense.approve', subject: 'Expense', scope: 'team', limit: 500000 },
        { action: 'report.view', subject: 'Report', scope: 'team' }
      ]
    });
    const empRole = await Role.create({
      name: 'Employee',
      isSystem: true,
      permissions: [
        { action: 'expense.view', subject: 'Expense', scope: 'own' },
        { action: 'expense.create', subject: 'Expense', scope: 'own' },
        { action: 'report.view', subject: 'Report', scope: 'own' }
      ]
    });
    dept = await Department.create({ name: 'Sales', code: 'SAL', status: 'active' });
    other = await Department.create({ name: 'Ops', code: 'OPS', status: 'active' });

    const s = await person('Sana Admin', 'X-SA', saRole._id, dept._id);
    sa = s.token;
    saUser = s.user;
    hr = (await person('Hira HR', 'X-HR', hrRole._id, dept._id)).token;
    const m = await person('Maria Manager', 'X-MGR', mgrRole._id, dept._id);
    mgr = m.token;
    const a = await person('Ana Sales', 'X-01', empRole._id, dept._id, { managerId: m.emp._id });
    ana = a.token;
    anaEmp = a.emp;
    ben = (await person('Ben Ops', 'X-02', empRole._id, other._id)).token;

    travel = await ExpenseCategory.create({ name: 'Travel', code: 'TRV', maxLimitPaisa: PKR(20000), monthlyLimitPaisa: PKR(30000), requiresReceipt: true });
    meals = await ExpenseCategory.create({ name: 'Team meals', code: 'MEAL', maxLimitPaisa: 0, requiresReceipt: false });
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('accepts a claim without a receipt when the category does not require one, and refuses future dates', async () => {
    const res = await claim(ana, meals._id, PKR(1500), { file: false });
    expect(res.status).toBe(201);
    expect(res.body.data.receiptUrl).toBe('');
    expect((await claim(ana, meals._id, PKR(1500), { date: day(3) })).status).toBe(422);
  });

  it('flags a possible duplicate and enforces the monthly category limit', async () => {
    const first = await claim(ana, travel._id, PKR(12000), { date: day(0) });
    expect(first.status).toBe(201);
    const twin = await claim(ana, travel._id, PKR(12000), { date: day(0) });
    expect(twin.body.data.policyFlags).toContain('possible_duplicate');
    // 24,000 used of 30,000 this month
    const over = await claim(ana, travel._id, PKR(8000), { date: day(0) });
    expect(over.status).toBe(422);
    expect(over.body.message).toMatch(/monthly Travel limit/);
    // Withdrawing frees the room again
    const w = await request(app).post(`/api/v1/expenses/${twin.body.data._id}/cancel`).set('Authorization', `Bearer ${ana}`).send({ reason: 'Submitted twice' });
    expect(w.body.data.status).toBe('cancelled');
    expect((await claim(ana, travel._id, PKR(8000), { date: day(0) })).status).toBe(201);
  });

  it('lets only the applicant withdraw, once, and a withdrawn claim cannot be decided', async () => {
    const c = await claim(ana, meals._id, PKR(900), { file: false, description: 'Lunch with vendor' });
    const id = c.body.data._id;
    expect((await request(app).post(`/api/v1/expenses/${id}/cancel`).set('Authorization', `Bearer ${ben}`).send({})).status).toBe(403);
    expect((await request(app).post(`/api/v1/expenses/${id}/cancel`).set('Authorization', `Bearer ${ana}`).send({})).status).toBe(200);
    expect((await request(app).post(`/api/v1/expenses/${id}/cancel`).set('Authorization', `Bearer ${ana}`).send({})).status).toBe(409);
    expect((await decide(hr, id, { decision: 'approve', comments: 'Looks fine' })).status).toBe(400);
  });

  it('never approves more than was claimed, and records a reduced approval', async () => {
    const c = await claim(ana, meals._id, PKR(2000), { file: false, description: 'Team dinner' });
    const id = c.body.data._id;
    expect((await decide(hr, id, { decision: 'approve', comments: 'Looks fine', approvedAmount: PKR(2500) })).status).toBe(422);
    const ok = await decide(hr, id, { decision: 'approve', comments: 'Alcohol not covered', approvedAmount: PKR(1600) });
    expect(ok.body.data.approvedAmount).toBe(PKR(1600));
    expect(ok.body.data.approvalHistory.at(-1).comments).toMatch(/1,600 of PKR 2,000/);
  });

  it('reads the manager approval limit from the role and flags what the manager may do', async () => {
    const c = await claim(ana, travel._id, PKR(6000), { date: day(-2), description: 'Train to Lahore office' });
    const queue = await request(app).get('/api/v1/expenses/pending-approvals').set('Authorization', `Bearer ${mgr}`);
    const row = queue.body.data.find((r) => r._id === c.body.data._id);
    expect(row.awaitingYou).toBe(true);
    expect(row.escalates).toBe(true); // 6,000 is above this manager's 5,000
    const res = await decide(mgr, c.body.data._id, { decision: 'approve', comments: 'Fine by me' });
    expect(res.body.data.status).toBe('pending_admin');
  });

  it('routes a Department Manager’s own claim straight to the Super Admin', async () => {
    const c = await claim(mgr, meals._id, PKR(700), { file: false, description: 'Snacks for sales review' });
    expect(c.body.data.status).toBe('pending_admin');
    const hrView = await request(app).get(`/api/v1/expenses/${c.body.data._id}`).set('Authorization', `Bearer ${hr}`);
    expect(hrView.body.data.permissions.decisions).toEqual([]);
    const saView = await request(app).get(`/api/v1/expenses/${c.body.data._id}`).set('Authorization', `Bearer ${sa}`);
    expect(saView.body.data.permissions.decisions).toEqual(['approve', 'reject']);
  });

  it('refuses to pay directly a claim already in a payroll that is not paid yet', async () => {
    const c = await claim(ana, meals._id, PKR(1200), { file: false, description: 'Courier for contract' });
    const id = c.body.data._id;
    await decide(hr, id, { decision: 'approve', comments: 'Looks fine' });
    const run = await PayrollRun.create({ month: 1, year: 2031, status: 'draft', totalEmployees: 1, generatedBy: saUser._id, cycleStartDate: new Date(2031, 0, 1), cycleEndDate: new Date(2031, 0, 31), payDate: new Date(2031, 0, 31) });
    await Payslip.create({
      payrollRunId: run._id, employeeId: anaEmp._id, month: 1, year: 2031, grossPay: PKR(1200), netPay: PKR(1200), totalDeductions: 0,
      earnings: [{ name: `Expense Reimbursement (${c.body.data.claimNumber})`, category: 'reimbursement', amount: PKR(1200) }], deductions: []
    });
    const res = await request(app).patch(`/api/v1/expenses/${id}/reimburse`).set('Authorization', `Bearer ${hr}`).send({ method: 'direct', paymentReference: 'FT-1' });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/January 2031 payroll/);
  });

  it('serves receipts only to people who may see the claim', async () => {
    const c = await claim(ana, travel._id, PKR(3000), { date: day(-5), description: 'Taxi to airport' });
    const id = c.body.data._id;
    const own = await request(app).get(`/api/v1/expenses/${id}/receipt`).set('Authorization', `Bearer ${ana}`);
    expect(own.status).toBe(200);
    expect((await request(app).get(`/api/v1/expenses/${id}/receipt`).set('Authorization', `Bearer ${ben}`)).status).toBe(403);
    expect((await request(app).get(c.body.data.receiptUrl)).status).toBe(404);
  });

  it('passes a Cloudinary receipt through the server instead of redirecting the browser', async () => {
    const remote = await Expense.create({
      claimNumber: 'EXP-209901-0001', employeeId: anaEmp._id, categoryId: travel._id, amount: PKR(100), approvedAmount: PKR(100), expenseDate: new Date(), description: 'Stored in Cloudinary',
      receiptUrl: 'https://res.cloudinary.com/demo/image/upload/v1/hrm_expenses/r.png', receiptMimeType: 'image/png', status: 'cancelled'
    });
    const seen = [];
    vi.stubGlobal('fetch', async (url) => {
      seen.push(String(url));
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    });
    try {
      const res = await request(app).get(`/api/v1/expenses/${remote._id}/receipt`).set('Authorization', `Bearer ${ana}`).buffer(true);
      expect(res.status).toBe(200); // not a 302 the browser would have to follow cross-origin
      expect(res.headers['content-type']).toMatch(/image\/png/);
      expect(Buffer.compare(res.body, PNG)).toBe(0);
      expect(seen).toEqual(['https://res.cloudinary.com/demo/image/upload/v1/hrm_expenses/r.png']);
      // Someone who may not see the claim never triggers the fetch
      expect((await request(app).get(`/api/v1/expenses/${remote._id}/receipt`).set('Authorization', `Bearer ${ben}`)).status).toBe(403);
      expect(seen).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
      await Expense.deleteOne({ _id: remote._id });
    }
  });

  it('reports analytics within the caller’s scope, and category usage for policy owners', async () => {
    const res = await request(app).get('/api/v1/expenses/reports/analytics').set('Authorization', `Bearer ${hr}`);
    expect(res.status).toBe(200);
    expect(res.body.data.trend).toHaveLength(6);
    expect(res.body.data.totals.claims).toBeGreaterThan(5);
    expect(res.body.data.flags.possible_duplicate).toBe(1);
    expect(res.body.data.byCategory.map((c) => c.name)).toEqual(expect.arrayContaining(['Travel', 'Team meals']));

    const mine = await request(app).get('/api/v1/expenses/reports/analytics').set('Authorization', `Bearer ${ben}`);
    expect(mine.body.data.totals.claims).toBe(0); // Ben sees only his own

    const usage = await request(app).get('/api/v1/expenses/categories/usage').set('Authorization', `Bearer ${hr}`);
    expect(usage.body.data[String(travel._id)].claimsMonth).toBeGreaterThan(0);
    expect((await request(app).get('/api/v1/expenses/categories/usage').set('Authorization', `Bearer ${ana}`)).status).toBe(403);

    const my = await request(app).get('/api/v1/expenses/my').set('Authorization', `Bearer ${ana}`);
    expect(my.body.meta.summary.cancelled.count).toBe(2);
    expect(my.body.meta.thisMonthByCategory[String(travel._id)]).toBeGreaterThan(0);
  });
});
