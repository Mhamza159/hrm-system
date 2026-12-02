/**
 * @file asset.audit.test.js
 * @description Assets audit fixes: status cannot be edited directly, archived tags explain the clash,
 * no equipment for people who left, search and scope combine, counts follow scope, requests by grant
 * scope (self / department), one pending request per type, withdrawal, type-checked and race-safe
 * allocation, issue resolution, retire / lost / reinstate, register analytics, reviewer names and
 * licence keys hidden from holders.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Asset } from '../src/models/asset.model.js';
import { AssetRequest } from '../src/models/assetRequest.model.js';

const token = (u) => jwt.sign({ userId: u._id, email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const yearsAgo = (n) => new Date(Date.now() - n * 365.25 * 86400000);

describe('Assets audit', () => {
  let hr, mgr, ana, bob, cara, anaEmp, bobEmp, ritaEmp, hrUser, deptA, deptB;
  const as = (who) => ({ get: (u) => request(app).get(u).set('Authorization', `Bearer ${who}`), post: (u, b) => request(app).post(u).set('Authorization', `Bearer ${who}`).send(b || {}), put: (u, b) => request(app).put(u).set('Authorization', `Bearer ${who}`).send(b), patch: (u, b) => request(app).patch(u).set('Authorization', `Bearer ${who}`).send(b) });

  async function person(name, code, roleId, deptId, extra = {}) {
    const emp = await Employee.create({ employeeCode: code, name, email: `${code.toLowerCase()}@asset.test`, phone: '+923001112233', departmentId: deptId, status: 'Active', joiningDate: new Date('2022-01-01'), ...extra });
    const user = await User.create({ email: emp.email, passwordHash: 'x', roles: [roleId], employeeId: emp._id, isActive: true });
    emp.userId = user._id;
    await emp.save();
    return { emp, user, token: token(user) };
  }
  const asset = (o) => Asset.create({ name: 'ThinkPad T14', type: 'laptop', status: 'available', purchaseCostPaisa: 30000000, purchaseDate: yearsAgo(1), history: [{ action: 'created', performedBy: hrUser._id }], ...o });

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI);
    await Promise.all([User, Role, Employee, Department, Asset, AssetRequest].map((M) => M.deleteMany({})));
    const P = (action, scope, subject = 'Asset') => ({ action, subject, scope });
    const hrRole = await Role.create({ name: 'HR Manager', isSystem: true, permissions: ['asset.view', 'asset.create', 'asset.manage', 'asset.assign'].map((a) => P(a, 'all')).concat([P('asset.request', 'all', 'AssetRequest')]) });
    const mgrRole = await Role.create({ name: 'Department Manager', isSystem: true, permissions: [P('asset.view', 'department'), P('asset.request', 'department', 'AssetRequest'), P('asset.issue', 'own')] });
    const empRole = await Role.create({ name: 'Employee', isSystem: true, permissions: [P('asset.view', 'own'), P('asset.issue', 'own'), P('asset.request', 'own', 'AssetRequest')] });
    deptA = await Department.create({ name: 'Engineering', code: 'ENG', status: 'active' });
    deptB = await Department.create({ name: 'Sales', code: 'SAL', status: 'active' });

    const h = await person('Hira HR', 'A-HR', hrRole._id, deptA._id);
    hr = h.token;
    hrUser = h.user;
    const m = await person('Maria Manager', 'A-MGR', mgrRole._id, deptA._id);
    mgr = m.token;
    let x = await person('Ana Eng', 'A-01', empRole._id, deptA._id, { managerId: m.emp._id });
    ana = x.token;
    anaEmp = x.emp;
    x = await person('Bob Eng', 'A-02', empRole._id, deptA._id);
    bob = x.token;
    bobEmp = x.emp;
    cara = (await person('Cara Sales', 'B-01', empRole._id, deptB._id)).token;
    ritaEmp = (await person('Rita Left', 'A-03', empRole._id, deptA._id, { status: 'Resigned' })).emp;
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('will not change status by editing, explains archived tag clashes, and refuses people who left', async () => {
    const a = await asset({ assetTag: 'AU-001', serialNumber: 'SN-AU-001' });
    const edit = await as(hr).put(`/api/v1/assets/${a._id}`, { status: 'assigned' });
    expect(edit.status).toBe(422);
    expect((await as(hr).put(`/api/v1/assets/${a._id}`, { name: 'ThinkPad T14 Gen 4' })).status).toBe(200);

    await asset({ assetTag: 'AU-OLD', serialNumber: 'SN-AU-OLD', isDeleted: true });
    const clash = await as(hr).post('/api/v1/assets', { assetTag: 'AU-OLD', name: 'New laptop', type: 'laptop', serialNumber: 'SN-NEW-1' });
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/archived asset/);

    const toLeaver = await as(hr).post(`/api/v1/assets/${a._id}/assign`, { employeeId: String(ritaEmp._id) });
    expect(toLeaver.status).toBe(400);
    expect(toLeaver.body.message).toMatch(/resigned/);
  });

  it('combines search with the manager’s scope, and counts follow the scope', async () => {
    const mine = await asset({ assetTag: 'AU-ENG', serialNumber: 'SN-ENG', name: 'Dell Monitor', type: 'monitor', status: 'assigned', assignedTo: anaEmp._id });
    await asset({ assetTag: 'AU-SAL', serialNumber: 'SN-SAL', name: 'Dell Monitor', type: 'monitor', status: 'assigned', assignedTo: (await Employee.findOne({ employeeCode: 'B-01' }))._id });
    const res = await as(mgr).get('/api/v1/assets?search=Dell');
    expect(res.status).toBe(200);
    expect(res.body.data.map((a) => a.assetTag)).toEqual(['AU-ENG']); // the Sales monitor stays hidden
    // Searching by the holder's name works too
    expect((await as(hr).get('/api/v1/assets?search=Ana%20Eng')).body.data.map((a) => a.assetTag)).toContain('AU-ENG');

    const own = await as(ana).get('/api/v1/assets');
    expect(own.body.meta.stats.total).toBe(1);
    expect(own.body.data[0]._id).toBe(String(mine._id));
  });

  it('lets employees request for themselves only, managers for their department, once per type', async () => {
    const self = await as(ana).post('/api/v1/assets/requests', { employeeId: String(anaEmp._id), assetType: 'monitor', justification: 'Second screen for design reviews' });
    expect(self.status).toBe(201);
    expect((await as(ana).post('/api/v1/assets/requests', { employeeId: String(bobEmp._id), assetType: 'monitor', justification: 'For my colleague' })).status).toBe(403);
    expect((await as(mgr).post('/api/v1/assets/requests', { employeeId: String(anaEmp._id), assetType: 'monitor', justification: 'Duplicate of Ana own request' })).status).toBe(409);
    const forBob = await as(mgr).post('/api/v1/assets/requests', { employeeId: String(bobEmp._id), assetType: 'laptop', justification: 'New joiner needs a laptop' });
    expect(forBob.status).toBe(201);
    const cross = await as(mgr).post('/api/v1/assets/requests', { employeeId: String((await Employee.findOne({ employeeCode: 'B-01' }))._id), assetType: 'laptop', justification: 'Not my department' });
    expect(cross.status).toBe(403);

    // Each sees their own; the employee does not see Bob's request
    const anaList = await as(ana).get('/api/v1/assets/requests');
    expect(anaList.body.data.map((r) => r.employeeId.name)).toEqual(['Ana Eng']);
    expect((await as(cara).get('/api/v1/assets/requests')).body.data).toHaveLength(0);

    // Only the requester can withdraw
    expect((await as(bob).post(`/api/v1/assets/requests/${self.body.data._id}/cancel`)).status).toBe(403);
    const w = await as(ana).post(`/api/v1/assets/requests/${self.body.data._id}/cancel`, { reason: 'Got one from a colleague' });
    expect(w.body.data.status).toBe('cancelled');
    expect((await as(ana).post(`/api/v1/assets/requests/${self.body.data._id}/cancel`)).status).toBe(409);
  });

  it('allocates only the requested type, records the assignment, and never twice under a race', async () => {
    const req = await AssetRequest.findOne({ employeeId: bobEmp._id, status: 'pending' });
    const monitor = await asset({ assetTag: 'AU-MON', serialNumber: 'SN-MON', type: 'monitor', name: 'LG 27' });
    const wrong = await as(hr).post(`/api/v1/assets/requests/${req._id}/approve`, { allocatedAssetId: String(monitor._id) });
    expect(wrong.status).toBe(422);

    const l1 = await asset({ assetTag: 'AU-L1', serialNumber: 'SN-L1' });
    const l2 = await asset({ assetTag: 'AU-L2', serialNumber: 'SN-L2' });
    const [r1, r2] = await Promise.all([
      as(hr).post(`/api/v1/assets/requests/${req._id}/approve`, { allocatedAssetId: String(l1._id) }),
      as(hr).post(`/api/v1/assets/requests/${req._id}/approve`, { allocatedAssetId: String(l2._id) })
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 400]);
    const given = await Asset.find({ assignedTo: bobEmp._id });
    expect(given).toHaveLength(1);
    expect(String(given[0].currentAssignmentId)).toBe(String(given[0].history.at(-1)._id));
  });

  it('lets HR resolve a reported issue, and the holder sees no licence key', async () => {
    const a = await asset({ assetTag: 'AU-ISS', serialNumber: 'SN-ISS', status: 'assigned', assignedTo: anaEmp._id, specifications: { licenseKey: 'AAAA-BBBB' } });
    const rep = await as(ana).post(`/api/v1/assets/${a._id}/issue`, { issueType: 'battery_problem', description: 'Battery drains in an hour' });
    expect(rep.status).toBe(200);
    const issueId = rep.body.data.issues[0]._id;

    expect((await as(hr).patch(`/api/v1/assets/${a._id}/issues/${issueId}`, { status: 'resolved' })).status).toBe(422);
    expect((await as(ana).patch(`/api/v1/assets/${a._id}/issues/${issueId}`, { status: 'resolved', resolutionNotes: 'x' })).status).toBe(403);
    const done = await as(hr).patch(`/api/v1/assets/${a._id}/issues/${issueId}`, { status: 'resolved', resolutionNotes: 'Battery replaced under warranty' });
    expect(done.status).toBe(200);
    expect(done.body.data.hasOpenIssue).toBe(false);
    expect(done.body.data.issues[0].resolvedByName).toBe('Hira HR');
    expect(done.body.data.history.at(-1).performedByName).toBe('Hira HR');

    const view = await as(ana).get(`/api/v1/assets/${a._id}`);
    expect(view.body.data.specifications.licenseKey).toBe('on file');
    const mine = await as(ana).get('/api/v1/assets/my');
    expect(mine.body.data.find((x) => x._id === String(a._id)).specifications.licenseKey).toBe('on file');
  });

  it('retires only returned assets, records a lost one against its holder, and brings it back', async () => {
    const a = await asset({ assetTag: 'AU-LOST', serialNumber: 'SN-LOST', status: 'assigned', assignedTo: bobEmp._id });
    expect((await as(hr).post(`/api/v1/assets/${a._id}/dispose`, { status: 'retired', reason: 'End of life' })).status).toBe(400);
    const lost = await as(hr).post(`/api/v1/assets/${a._id}/dispose`, { status: 'lost', reason: 'Stolen from car, FIR filed' });
    expect(lost.body.data.status).toBe('lost');
    expect(lost.body.data.assignedTo).toBeNull();
    expect(String(lost.body.data.disposal.lastCustodian)).toBe(String(bobEmp._id));
    expect((await as(hr).post(`/api/v1/assets/${a._id}/dispose`, { status: 'retired', reason: 'again' })).status).toBe(409);
    const back = await as(hr).post(`/api/v1/assets/${a._id}/reinstate`, { notes: 'Recovered by police' });
    expect(back.body.data.status).toBe('available');
    expect(back.body.data.history.at(-1).action).toBe('reinstated');
  });

  it('summarises the register for managers of assets only', async () => {
    const res = await as(hr).get('/api/v1/assets/summary');
    expect(res.status).toBe(200);
    const t = res.body.data.totals;
    expect(t.inService).toBeGreaterThan(5);
    expect(t.bookValuePaisa).toBeGreaterThan(0);
    expect(t.bookValuePaisa).toBeLessThan(t.purchaseCostPaisa); // a year of a 3-year life is written off
    expect(res.body.data.byType.find((x) => x.type === 'laptop').count).toBeGreaterThan(0);
    expect(res.body.data.repairsByMonth).toHaveLength(12);
    expect((await as(ana).get('/api/v1/assets/summary')).status).toBe(403);
    expect((await as(mgr).get('/api/v1/assets/summary')).status).toBe(403);
  });
});
