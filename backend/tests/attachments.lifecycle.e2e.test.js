/**
 * @file attachments.lifecycle.e2e.test.js
 * @description Comprehensive Vitest E2E Suite for 4-Level Attachment Architecture & Versioning.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-05)
 * - 4-Level Association: Team, Project, Task, Subtask
 * - Revision Engine: Snapshot history retention on new version upload
 * - RBAC/PBAC: Deletion authorization guard (uploader or manager/admin only)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  User,
  Role,
  Department,
  Designation,
  Employee,
  Client,
  Team,
  Project,
  Task,
  Attachment
} from '../src/models/index.js';

describe('Phase 42 Plan 42-05: 4-Level Attachment Architecture & Versioning E2E Suite', () => {
  let adminUser, adminToken;
  let employeeUser1, employeeToken1;
  let employeeUser2, employeeToken2;
  let testDepartment, testDesignation;
  let testClient, testTeam, testProject, testTask, testSubtaskId;
  let createdProjectAttachmentId, createdTaskAttachmentId;

  const testPassword = 'TestPassword123!';

  beforeAll(async () => {
    // 1. Connect database if not connected
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_attachments');
    await mongoose.connect(testDbUri);

    // Clean test models
    await Attachment.deleteMany({});
    await Task.deleteMany({});
    await Project.deleteMany({});
    await Team.deleteMany({});
    await Employee.deleteMany({});
    await User.deleteMany({});
    await Role.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Client.deleteMany({});

    // 2. Roles & Permissions
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'Super Administrator',
      permissions: [{ action: 'manage', subject: 'all' }]
    });

    const staffRole = await Role.create({
      name: 'Employee',
      description: 'Standard Employee',
      permissions: [
        { action: 'attachment.upload', subject: 'all' },
        { action: 'project.view', subject: 'all' },
        { action: 'task.view', subject: 'all' },
        { action: 'team.view', subject: 'all' }
      ]
    });

    // 3. Department & Designation
    testDepartment = await Department.create({
      name: 'Platform Engineering',
      code: 'PLAT-ENG',
      description: 'Platform and Systems Division'
    });

    testDesignation = await Designation.create({
      title: 'Systems Architect',
      code: 'SYS-ARCH',
      departmentId: testDepartment._id,
      grade: 'Lead'
    });

    // 4. Client
    testClient = await Client.create({
      name: 'Acme Enterprises',
      companyName: 'Acme Cloud Global',
      email: 'contact@acme.test',
      currency: 'USD'
    });

    // 5. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Lead PM Admin',
      email: 'lead.pm@acme.test',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    employeeUser1 = await User.create({
      name: 'Engineer Alice',
      email: 'alice.eng@acme.test',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    employeeUser2 = await User.create({
      name: 'QA Bob',
      email: 'bob.qa@acme.test',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    // 6. Employees
    const empAdmin = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-ADM-01',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    adminUser.employeeId = empAdmin._id;
    await adminUser.save();

    const emp1 = await Employee.create({
      userId: employeeUser1._id,
      name: employeeUser1.name,
      email: employeeUser1.email,
      employeeCode: 'EMP-ENG-01',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    employeeUser1.employeeId = emp1._id;
    await employeeUser1.save();

    const emp2 = await Employee.create({
      userId: employeeUser2._id,
      name: employeeUser2.name,
      email: employeeUser2.email,
      employeeCode: 'EMP-ENG-02',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    employeeUser2.employeeId = emp2._id;
    await employeeUser2.save();

    // 7. Team
    testTeam = await Team.create({
      name: 'Core Platform Squad',
      code: 'PLAT-SQD',
      departmentId: testDepartment._id,
      leaderId: empAdmin._id,
      members: [{ employeeId: emp1._id, role: 'Member' }]
    });

    // 8. Project
    testProject = await Project.create({
      name: 'Distributed Cloud Cluster',
      code: 'PRJ-2026-099',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      teamId: testTeam._id,
      managerId: adminUser._id,
      priority: 'high',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31')
    });

    // 9. Task with embedded Subtasks
    testTask = await Task.create({
      title: 'Deploy Kubernetes Service Mesh',
      taskCode: 'PRJ-2026-099-T01',
      description: 'Configure Istio and Mutual TLS',
      projectId: testProject._id,
      assigneeIds: [emp1._id],
      reporterId: adminUser._id,
      priority: 'high',
      status: 'in_progress',
      subtasks: [
        {
          title: 'Generate cert-manager CA certificates',
          isCompleted: false
        },
        {
          title: 'Apply virtual services and gateway routing',
          isCompleted: false
        }
      ]
    });

    testSubtaskId = testTask.subtasks[0]._id.toString();

    // 10. JWT Tokens
    adminToken = jwt.sign(
      {
        userId: adminUser._id,
        _id: adminUser._id,
        id: adminUser._id,
        email: adminUser.email,
        roles: ['Super Admin']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    employeeToken1 = jwt.sign(
      {
        userId: employeeUser1._id,
        _id: employeeUser1._id,
        id: employeeUser1._id,
        email: employeeUser1.email,
        roles: ['Employee']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    employeeToken2 = jwt.sign(
      {
        userId: employeeUser2._id,
        _id: employeeUser2._id,
        id: employeeUser2._id,
        email: employeeUser2.email,
        roles: ['Employee']
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );
  }, 60000);

  afterAll(async () => {
    await Attachment.deleteMany({});
    await Task.deleteMany({});
    await Project.deleteMany({});
    await Team.deleteMany({});
    await Employee.deleteMany({});
    await User.deleteMany({});
    await Role.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Client.deleteMany({});
    await mongoose.disconnect();
  }, 60000);

  // =========================================================================
  // 1. 4-LEVEL ATTACHMENT UPLOAD CAPABILITY
  // =========================================================================
  describe('4-Level Polymorphic Attachment Uploads', () => {
    it('Level 1 (Team): uploads attachment linked to Team charter', async () => {
      const res = await request(app)
        .post('/api/v1/attachments/upload')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('entityType', 'Team')
        .field('entityId', testTeam._id.toString())
        .field('description', 'Platform Team Working Agreements')
        .attach('file', Buffer.from('PDF Content for team charter'), {
          filename: 'team-charter.pdf',
          contentType: 'application/pdf'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('Team');
      expect(res.body.data.entityId.toString()).toBe(testTeam._id.toString());
      expect(res.body.data.fileName).toBe('team-charter.pdf');
      expect(res.body.data.version).toBe(1);
      expect(res.body.data.versionHistory).toHaveLength(0);
    });

    it('Level 2 (Project): uploads architectural specification linked to Project', async () => {
      const res = await request(app)
        .post('/api/v1/attachments/upload')
        .set('Authorization', `Bearer ${employeeToken1}`)
        .field('entityType', 'Project')
        .field('entityId', testProject._id.toString())
        .field('description', 'Architecture Blueprint & Ingress Topology')
        .attach('file', Buffer.from('Image bytes for architecture blueprint'), {
          filename: 'architecture-diagram.png',
          contentType: 'image/png'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('Project');
      expect(res.body.data.entityId.toString()).toBe(testProject._id.toString());
      expect(res.body.data.fileName).toBe('architecture-diagram.png');
      expect(res.body.data.fileType).toBe('image/png');
      expect(res.body.data.version).toBe(1);

      createdProjectAttachmentId = res.body.data._id;
    });

    it('Level 3 (Task): uploads acceptance evidence linked to Task', async () => {
      const res = await request(app)
        .post('/api/v1/attachments/upload')
        .set('Authorization', `Bearer ${employeeToken1}`)
        .field('entityType', 'Task')
        .field('entityId', testTask._id.toString())
        .field('description', 'Service mesh proxy configuration dump')
        .attach('file', Buffer.from('Text config dump'), {
          filename: 'envoy-proxy-config.txt',
          contentType: 'text/plain'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('Task');
      expect(res.body.data.fileName).toBe('envoy-proxy-config.txt');
      expect(res.body.data.version).toBe(1);

      createdTaskAttachmentId = res.body.data._id;
    });

    it('Level 4 (Subtask): uploads verification snapshot linked to Subtask', async () => {
      const res = await request(app)
        .post('/api/v1/attachments/upload')
        .set('Authorization', `Bearer ${employeeToken1}`)
        .field('entityType', 'Subtask')
        .field('entityId', testSubtaskId)
        .field('description', 'CA cert validation output')
        .attach('file', Buffer.from('Cert log'), {
          filename: 'cert-manager-output.log',
          contentType: 'text/plain'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('Subtask');
      expect(res.body.data.entityId.toString()).toBe(testSubtaskId);
      expect(res.body.data.fileName).toBe('cert-manager-output.log');
    });

    it('rejects attachment upload to non-existent parent entity with HTTP 404', async () => {
      const fakeId = new mongoose.Types.ObjectId().toString();
      const res = await request(app)
        .post('/api/v1/attachments/upload')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('entityType', 'Project')
        .field('entityId', fakeId)
        .attach('file', Buffer.from('Fake file'), {
          filename: 'orphan.pdf',
          contentType: 'application/pdf'
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('not found');
    });
  });

  // =========================================================================
  // 2. VERSIONING & REVISION LIFECYCLE
  // =========================================================================
  describe('Attachment Versioning & Revision History', () => {
    it('uploads revision v2 of task attachment and retains snapshot history of v1', async () => {
      const res = await request(app)
        .post(`/api/v1/attachments/${createdTaskAttachmentId}/version`)
        .set('Authorization', `Bearer ${employeeToken1}`)
        .field('notes', 'Updated proxy configuration with rate-limiting filters')
        .attach('file', Buffer.from('Updated Envoy Proxy Config v2'), {
          filename: 'envoy-proxy-config-v2.txt',
          contentType: 'text/plain'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.version).toBe(2);
      expect(res.body.data.fileName).toBe('envoy-proxy-config-v2.txt');
      expect(res.body.data.versionHistory).toHaveLength(1);

      // Verify v1 snapshot preserved in history
      const v1Snapshot = res.body.data.versionHistory[0];
      expect(v1Snapshot.version).toBe(1);
      expect(v1Snapshot.fileName).toBe('envoy-proxy-config.txt');
    });

    it('uploads revision v3 and verifies history chain contains both v1 and v2', async () => {
      const res = await request(app)
        .post(`/api/v1/attachments/${createdTaskAttachmentId}/version`)
        .set('Authorization', `Bearer ${adminToken}`)
        .field('notes', 'Final production audited config')
        .attach('file', Buffer.from('Production Audited Config v3'), {
          filename: 'envoy-proxy-production.txt',
          contentType: 'text/plain'
        });

      expect(res.status).toBe(200);
      expect(res.body.data.version).toBe(3);
      expect(res.body.data.fileName).toBe('envoy-proxy-production.txt');
      expect(res.body.data.versionHistory).toHaveLength(2);
      expect(res.body.data.versionHistory[0].version).toBe(1);
      expect(res.body.data.versionHistory[1].version).toBe(2);
    });
  });

  // =========================================================================
  // 3. QUERYING & FILTERING
  // =========================================================================
  describe('Attachment Querying & Deep Inspection', () => {
    it('queries attachments scoped to specific Project entityId', async () => {
      const res = await request(app)
        .get(`/api/v1/attachments?entityType=Project&entityId=${testProject._id.toString()}`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.every((a) => a.entityType === 'Project')).toBe(true);
    });

    it('retrieves single attachment by ID with populated uploader details', async () => {
      const res = await request(app)
        .get(`/api/v1/attachments/${createdTaskAttachmentId}`)
        .set('Authorization', `Bearer ${employeeToken2}`);

      expect(res.status).toBe(200);
      expect(res.body.data._id).toBe(createdTaskAttachmentId);
      expect(res.body.data.uploadedBy).toHaveProperty('name');
      expect(res.body.data.version).toBe(3);
    });
  });

  // =========================================================================
  // 4. RBAC / PBAC DELETION GUARDS & SOFT-DELETION
  // =========================================================================
  describe('RBAC/PBAC Deletion Guards & Lifecycle', () => {
    it('rejects unauthorized employee from deleting another employee\'s attachment (HTTP 403)', async () => {
      // employeeUser2 attempts to delete createdProjectAttachmentId which was uploaded by employeeUser1
      const res = await request(app)
        .delete(`/api/v1/attachments/${createdProjectAttachmentId}`)
        .set('Authorization', `Bearer ${employeeToken2}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('not authorized to delete');
    });

    it('allows original uploader to soft-delete their own attachment', async () => {
      const res = await request(app)
        .delete(`/api/v1/attachments/${createdProjectAttachmentId}`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify soft deletion in database
      const attInDb = await Attachment.findById(createdProjectAttachmentId);
      expect(attInDb.isDeleted).toBe(true);
      expect(attInDb.deletedBy.toString()).toBe(employeeUser1._id.toString());
      expect(attInDb.deletedAt).not.toBeNull();
    });

    it('allows Super Admin / Project Manager to delete any attachment', async () => {
      const res = await request(app)
        .delete(`/api/v1/attachments/${createdTaskAttachmentId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const attInDb = await Attachment.findById(createdTaskAttachmentId);
      expect(attInDb.isDeleted).toBe(true);
    });
  });
});
