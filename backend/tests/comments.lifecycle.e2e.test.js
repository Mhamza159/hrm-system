/**
 * @file comments.lifecycle.e2e.test.js
 * @description Vitest E2E Test Suite for Threaded Discussions, @Mentions, 24h Edit Rules, and Reactions.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-06)
 * - Threading: Root comments and child replies
 * - Security & Edit Window: 24h author-only edit policy, deletion authorization guards
 * - Collaboration: @mention extraction and emoji reactions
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
  Comment
} from '../src/models/index.js';

describe('Phase 42 Plan 42-06: Threaded Discussions, @Mentions & Collaboration E2E Suite', () => {
  let adminUser, adminToken;
  let employeeUser1, employeeToken1;
  let employeeUser2, employeeToken2;
  let testDepartment, testDesignation;
  let testClient, testTeam, testProject, testTask;
  let rootCommentId, replyCommentId;

  const testPassword = 'TestPassword123!';

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_p42_comments');
    await mongoose.connect(testDbUri);

    // Clean test models
    await Comment.deleteMany({});
    await Task.deleteMany({});
    await Project.deleteMany({});
    await Team.deleteMany({});
    await Employee.deleteMany({});
    await User.deleteMany({});
    await Role.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Client.deleteMany({});

    // 1. Roles
    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'Super Administrator',
      permissions: [{ action: 'manage', subject: 'all' }]
    });

    const staffRole = await Role.create({
      name: 'Employee',
      description: 'Standard Employee',
      permissions: [
        { action: 'comment.create', subject: 'all' },
        { action: 'comment.delete', subject: 'all' },
        { action: 'project.view', subject: 'all' },
        { action: 'task.view', subject: 'all' }
      ]
    });

    // 2. Department & Designation
    testDepartment = await Department.create({
      name: 'Security Engineering',
      code: 'SEC-ENG',
      description: 'Cybersecurity and Incident Response Squad'
    });

    testDesignation = await Designation.create({
      title: 'Security Lead',
      code: 'SEC-LEAD',
      departmentId: testDepartment._id,
      grade: 'Lead'
    });

    // 3. Client
    testClient = await Client.create({
      name: 'Spectre Holdings',
      companyName: 'Spectre Cyber Labs',
      email: 'ops@spectre.test',
      currency: 'USD'
    });

    // 4. Users
    const passwordHash = await bcrypt.hash(testPassword, 10);

    adminUser = await User.create({
      name: 'Lead PM Admin',
      email: 'pm.admin@spectre.test',
      passwordHash,
      roles: [superAdminRole._id],
      isActive: true
    });

    employeeUser1 = await User.create({
      name: 'SecOps Alice',
      email: 'alice.sec@spectre.test',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    employeeUser2 = await User.create({
      name: 'DevSecOps Bob',
      email: 'bob.sec@spectre.test',
      passwordHash,
      roles: [staffRole._id],
      isActive: true
    });

    // 5. Employees
    const empAdmin = await Employee.create({
      userId: adminUser._id,
      name: adminUser.name,
      email: adminUser.email,
      employeeCode: 'EMP-SEC-01',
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
      employeeCode: 'EMP-SEC-02',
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
      employeeCode: 'EMP-SEC-03',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    employeeUser2.employeeId = emp2._id;
    await employeeUser2.save();

    // 6. Team & Project
    testTeam = await Team.create({
      name: 'Red Team Ops',
      code: 'RED-OPS',
      departmentId: testDepartment._id,
      leaderId: empAdmin._id,
      members: [{ employeeId: emp1._id, role: 'Member' }]
    });

    testProject = await Project.create({
      name: 'Penetration Assessment 2026',
      code: 'PRJ-2026-RED',
      clientId: testClient._id,
      departmentId: testDepartment._id,
      teamId: testTeam._id,
      managerId: adminUser._id,
      priority: 'high',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31')
    });

    testTask = await Task.create({
      title: 'Audit Ingress Firewall Rule Sets',
      taskCode: 'PRJ-2026-RED-T01',
      description: 'Identify open port vulnerabilities',
      projectId: testProject._id,
      assigneeIds: [emp1._id],
      reporterId: adminUser._id,
      priority: 'urgent',
      status: 'in_progress',
      subtasks: [
        {
          title: 'Port scan public endpoints',
          isCompleted: false
        }
      ]
    });

    // 7. Tokens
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
    await Comment.deleteMany({});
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
  // 1. ROOT COMMENTS & THREADING
  // =========================================================================
  describe('Comment Posting & Threaded Discussions', () => {
    it('creates root comment on Task and returns author details', async () => {
      const res = await request(app)
        .post('/api/v1/comments')
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({
          entityType: 'Task',
          entityId: testTask._id.toString(),
          content: 'Started nmap port scanning across the DMZ CIDR blocks.'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('Task');
      expect(res.body.data.entityId.toString()).toBe(testTask._id.toString());
      expect(res.body.data.parentId).toBeNull();
      expect(res.body.data.replyCount).toBe(0);
      expect(res.body.data.authorId).toHaveProperty('name', 'SecOps Alice');

      rootCommentId = res.body.data._id;
    });

    it('creates threaded reply under root comment and increments parent replyCount', async () => {
      const res = await request(app)
        .post('/api/v1/comments')
        .set('Authorization', `Bearer ${employeeToken2}`)
        .send({
          entityType: 'Task',
          entityId: testTask._id.toString(),
          parentId: rootCommentId,
          content: 'Ensure rate-limiting is bypassed in staging so honeypots are not triggered.'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.parentId.toString()).toBe(rootCommentId);
      expect(res.body.data.authorId).toHaveProperty('name', 'DevSecOps Bob');

      replyCommentId = res.body.data._id;

      // Verify parent comment replyCount incremented in DB
      const parent = await Comment.findById(rootCommentId);
      expect(parent.replyCount).toBe(1);
    });

    it('queries comments for Task: root comments return first with populated count', async () => {
      const res = await request(app)
        .get(`/api/v1/comments?entityType=Task&entityId=${testTask._id.toString()}`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      const foundRoot = res.body.data.find((c) => c._id === rootCommentId);
      expect(foundRoot).toBeDefined();
      expect(foundRoot.replyCount).toBe(1);
    });

    it('queries child replies for root comment', async () => {
      const res = await request(app)
        .get(`/api/v1/comments?entityType=Task&entityId=${testTask._id.toString()}&parentId=${rootCommentId}`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]._id).toBe(replyCommentId);
    });
  });

  // =========================================================================
  // 2. @MENTIONS & AUTOMATIC PARSING
  // =========================================================================
  describe('@Mentions Extraction & Alerts', () => {
    it('automatically parses @[Name](userId) markdown mention and links mentioned user', async () => {
      const mentionMarkdown = `Security notice: @[DevSecOps Bob](${employeeUser2._id}) please review iptables output.`;
      const res = await request(app)
        .post('/api/v1/comments')
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({
          entityType: 'Task',
          entityId: testTask._id.toString(),
          content: mentionMarkdown
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.mentions).toHaveLength(1);
      expect(res.body.data.mentions[0]._id.toString()).toBe(employeeUser2._id.toString());
    });
  });

  // =========================================================================
  // 3. 24-HOUR EDIT WINDOW ENFORCEMENT
  // =========================================================================
  describe('24-Hour Edit Window Policy', () => {
    it('allows author to edit comment within 24 hours of posting', async () => {
      const res = await request(app)
        .put(`/api/v1/comments/${rootCommentId}`)
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({
          content: 'Started nmap port scanning across the DMZ CIDR blocks (Updated: Subnet A & B).'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.isEdited).toBe(true);
      expect(res.body.data.editedAt).not.toBeNull();
      expect(res.body.data.content).toContain('Subnet A & B');
    });

    it('rejects non-author from editing another user\'s comment (HTTP 403)', async () => {
      const res = await request(app)
        .put(`/api/v1/comments/${rootCommentId}`)
        .set('Authorization', `Bearer ${employeeToken2}`)
        .send({
          content: 'Unauthorized tampering attempt'
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Only the author can edit');
    });

    it('rejects editing if comment is older than 24 hours (HTTP 400)', async () => {
      // Artificially age the comment by 25 hours directly on the mongo collection
      const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
      await Comment.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(rootCommentId) },
        { $set: { createdAt: twentyFiveHoursAgo } }
      );

      const res = await request(app)
        .put(`/api/v1/comments/${rootCommentId}`)
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({
          content: 'Trying to edit after 24h expiration'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('within 24 hours');
    });
  });

  // =========================================================================
  // 4. EMOJI REACTIONS
  // =========================================================================
  describe('Emoji Reactions Toggling', () => {
    it('adds an emoji reaction (🚀) by authenticated user', async () => {
      const res = await request(app)
        .post(`/api/v1/comments/${replyCommentId}/reaction`)
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({ emoji: '🚀' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const rocketReaction = res.body.data.reactions.find((r) => r.emoji === '🚀');
      expect(rocketReaction).toBeDefined();
      expect(rocketReaction.users.some((u) => u._id === employeeUser1._id.toString())).toBe(true);
    });

    it('toggles reaction off when user reacts with the same emoji again', async () => {
      const res = await request(app)
        .post(`/api/v1/comments/${replyCommentId}/reaction`)
        .set('Authorization', `Bearer ${employeeToken1}`)
        .send({ emoji: '🚀' });

      expect(res.status).toBe(200);
      const rocketReaction = res.body.data.reactions.find((r) => r.emoji === '🚀');
      expect(rocketReaction).toBeUndefined();
    });
  });

  // =========================================================================
  // 5. RBAC & PBAC DELETION GUARDS
  // =========================================================================
  describe('Deletion Authorization & Thread Integrity', () => {
    it('rejects unauthorized employee from deleting someone else\'s comment (HTTP 403)', async () => {
      // Employee 1 attempts to delete Employee 2's reply
      const res = await request(app)
        .delete(`/api/v1/comments/${replyCommentId}`)
        .set('Authorization', `Bearer ${employeeToken1}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('not authorized to delete');
    });

    it('allows author to soft-delete own reply and decrements parent replyCount', async () => {
      const res = await request(app)
        .delete(`/api/v1/comments/${replyCommentId}`)
        .set('Authorization', `Bearer ${employeeToken2}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const dbComment = await Comment.findById(replyCommentId);
      expect(dbComment.isDeleted).toBe(true);
      expect(dbComment.deletedBy.toString()).toBe(employeeUser2._id.toString());

      // Parent replyCount decremented back to 0
      const parent = await Comment.findById(rootCommentId);
      expect(parent.replyCount).toBe(0);
    });

    it('allows Super Admin to soft-delete any comment', async () => {
      const res = await request(app)
        .delete(`/api/v1/comments/${rootCommentId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const dbComment = await Comment.findById(rootCommentId);
      expect(dbComment.isDeleted).toBe(true);
    });
  });
});
