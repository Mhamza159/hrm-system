/**
 * @file assets-and-recruitment.bugfixes.test.js
 * @description Integration Tests for Assets Module (Single Issue Reporting per Cycle, Custodian Assignment)
 *              and Recruitment Module (Dynamic Offer Salary, Joining Date, Preview PDF, & Idempotent Hiring Email).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Designation } from '../src/models/designation.model.js';
import { Asset } from '../src/models/asset.model.js';
import { Job } from '../src/models/job.model.js';
import { Candidate } from '../src/models/candidate.model.js';
import * as assetService from '../src/modules/assets/asset.service.js';
import * as recruitmentService from '../src/modules/recruitment/recruitment.service.js';
import { emailService } from '../src/services/email.service.js';
import { streamOfferLetterPdf } from '../src/services/offerPdf.service.js';

describe('Spec 35 — Assets & Recruitment (ATS) Bug Fixes & Verification Suite', () => {
  let hrUser, employeeUser;
  let hrEmp, employeeEmp;
  let testDepartment, testDesignation;
  let testJob;
  let sendMailSpy;

  beforeAll(async () => {
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_spec35_assets_recruitment');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await Department.deleteMany({});
    await Designation.deleteMany({});
    await Asset.deleteMany({});
    await Job.deleteMany({});
    await Candidate.deleteMany({});

    // Roles
    const hrRole = await Role.create({
      name: 'HR Manager',
      description: 'Human Resources',
      permissions: [
        { action: 'assets.manage', subject: 'Asset', scope: 'all' },
        { action: 'recruitment.manage', subject: 'Recruitment', scope: 'all' }
      ]
    });

    const empRole = await Role.create({
      name: 'Employee',
      description: 'Staff',
      permissions: [
        { action: 'assets.view', subject: 'Asset', scope: 'own' }
      ]
    });

    // Users
    hrUser = await User.create({
      email: 'hr.manager.spec35@example.com',
      passwordHash: 'HashedPassword123!',
      roles: [hrRole._id],
      isActive: true
    });

    employeeUser = await User.create({
      email: 'john.doe.spec35@example.com',
      passwordHash: 'HashedPassword123!',
      roles: [empRole._id],
      isActive: true
    });

    // Department & Designation
    testDepartment = await Department.create({
      name: 'Engineering',
      code: 'ENG',
      isActive: true
    });

    testDesignation = await Designation.create({
      title: 'Senior Software Engineer',
      code: 'SSE',
      departmentId: testDepartment._id,
      grade: 'Senior',
      isActive: true
    });

    // Employees
    hrEmp = await Employee.create({
      userId: hrUser._id,
      employeeCode: 'EMP-HR-001',
      name: 'HR Lead',
      firstName: 'HR',
      lastName: 'Lead',
      email: hrUser.email,
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    hrUser.employeeId = hrEmp._id;
    await hrUser.save();

    employeeEmp = await Employee.create({
      userId: employeeUser._id,
      employeeCode: 'EMP-DEV-001',
      name: 'John Doe',
      firstName: 'John',
      lastName: 'Doe',
      email: employeeUser.email,
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      status: 'Active'
    });
    employeeUser.employeeId = employeeEmp._id;
    await employeeUser.save();

    // Job Opening
    testJob = await Job.create({
      title: 'Full Stack Engineer',
      slug: 'full-stack-engineer-spec35',
      description: 'Comprehensive engineering role for Full Stack applications',
      departmentId: testDepartment._id,
      designationId: testDesignation._id,
      employmentType: 'Full-time',
      location: 'Islamabad HQ',
      status: 'Published'
    });

    sendMailSpy = vi.spyOn(emailService, 'sendMail').mockImplementation(async () => {
      return { success: true, messageId: 'test-mail-id' };
    });
  }, 30000);

  afterAll(async () => {
    sendMailSpy?.mockRestore();
    await mongoose.connection.close();
  });

  // -------------------------------------------------------------------------
  // PHASE 2 — ASSETS MODULE: SINGLE ISSUE REPORTING CYCLE & ASSIGNMENT
  // -------------------------------------------------------------------------
  describe('Assets Module — Assignment-Cycle Issue Reporting', () => {
    let testAsset;

    beforeAll(async () => {
      testAsset = await Asset.create({
        assetTag: 'AST-TEST-001',
        name: 'MacBook Pro M3',
        type: 'laptop',
        serialNumber: 'SN-M3-999888',
        status: 'available'
      });
    });

    it('assigns asset to employee and tracks currentAssignmentId', async () => {
      const assigned = await assetService.assignAsset({
        id: testAsset._id,
        employeeId: employeeEmp._id,
        assignedDate: '2026-11-24',
        condition: 'good',
        notes: 'Initial assignment',
        user: hrUser
      });

      expect(assigned.status).toBe('assigned');
      expect(String(assigned.assignedTo._id || assigned.assignedTo)).toBe(String(employeeEmp._id));

      const doc = await Asset.findById(testAsset._id);
      expect(doc.currentAssignmentId).toBeDefined();
      expect(doc.currentAssignmentId).not.toBeNull();
      expect(doc.history.length).toBe(1);
      expect(String(doc.history[0]._id)).toBe(String(doc.currentAssignmentId));
    });

    it('allows employee to report an issue for the active assignment cycle', async () => {
      const updated = await assetService.reportAssetIssue({
        id: testAsset._id,
        issueData: {
          issueType: 'hardware_failure',
          description: 'Keyboard spacebar sticking intermittently',
          severity: 'medium'
        },
        user: employeeUser
      });

      expect(updated.hasOpenIssue).toBe(true);
      expect(updated.issues.length).toBe(1);
      const reportedIssue = updated.issues[0];
      expect(String(reportedIssue.reportedBy)).toBe(String(employeeEmp._id));
      expect(String(reportedIssue.assignmentId)).toBe(String(updated.currentAssignmentId));
    });

    it('rejects duplicate issue report in the same assignment cycle with HTTP 400', async () => {
      await expect(
        assetService.reportAssetIssue({
          id: testAsset._id,
          issueData: {
            issueType: 'screen_damage',
            description: 'Trying to report a second issue for the same laptop',
            severity: 'high'
          },
          user: employeeUser
        })
      ).rejects.toThrow(/already been reported for your current asset assignment cycle/);
    });

    it('keeps duplicate report blocked even after the issue status is changed to resolved', async () => {
      // Mark existing issue as resolved
      await Asset.updateOne(
        { _id: testAsset._id, 'issues.status': 'open' },
        { $set: { 'issues.$.status': 'resolved', hasOpenIssue: false } }
      );

      // Attempt reporting again for same assignment
      await expect(
        assetService.reportAssetIssue({
          id: testAsset._id,
          issueData: {
            issueType: 'battery_problem',
            description: 'Battery drains quickly after resolution',
            severity: 'low'
          },
          user: employeeUser
        })
      ).rejects.toThrow(/already been reported for your current asset assignment cycle/);
    });

    it('resets reporting eligibility when the asset is returned and reassigned in a new cycle', async () => {
      // 1. Return asset back to inventory
      await assetService.returnAsset({
        id: testAsset._id,
        returnDate: '2026-11-25',
        condition: 'good',
        notes: 'Temporary check-in for servicing',
        user: hrUser
      });

      const returnedDoc = await Asset.findById(testAsset._id);
      expect(returnedDoc.status).toBe('available');
      expect(returnedDoc.currentAssignmentId).toBeNull();
      expect(returnedDoc.assignedTo).toBeNull();

      // 2. Reassign to the same employee -> Brand new cycle!
      await assetService.assignAsset({
        id: testAsset._id,
        employeeId: employeeEmp._id,
        assignedDate: '2026-11-26',
        condition: 'good',
        notes: 'Reassigned after servicing',
        user: hrUser
      });

      const reassignedDoc = await Asset.findById(testAsset._id);
      expect(reassignedDoc.status).toBe('assigned');
      expect(reassignedDoc.currentAssignmentId).toBeDefined();
      expect(reassignedDoc.currentAssignmentId).not.toBeNull();

      // 3. Employee should now be able to report an issue for this new cycle!
      const newIssueDoc = await assetService.reportAssetIssue({
        id: testAsset._id,
        issueData: {
          issueType: 'software_license',
          description: 'OS License expired on freshly reassigned laptop',
          severity: 'low'
        },
        user: employeeUser
      });

      expect(newIssueDoc.issues.length).toBe(2);
      const latestIssue = newIssueDoc.issues[1];
      expect(String(latestIssue.assignmentId)).toBe(String(reassignedDoc.currentAssignmentId));
    });
  });

  // -------------------------------------------------------------------------
  // PHASE 3 — RECRUITMENT & ATS MODULE: DYNAMIC OFFER, PREVIEW & HIRING EMAIL
  // -------------------------------------------------------------------------
  describe('Recruitment & ATS Module — Offer Management & Automated Hiring Email', () => {
    let candidate;

    beforeAll(async () => {
      candidate = await Candidate.create({
        jobId: testJob._id,
        name: 'Sarah Connor',
        email: 'sarah.connor.spec35@example.com',
        phone: '+92 300 1234567',
        cvUrl: 'https://cdn.example.com/cvs/sarah_cv.pdf',
        stage: 'Offer'
      });
    });

    it('persists customized base salary and joining date without hardcoding defaults', async () => {
      const customSalaryPkr = 320000;
      const customJoiningDate = '2026-12-15';

      const issued = await recruitmentService.issueOfferLetter(
        candidate._id,
        {
          baseSalaryPaisa: customSalaryPkr * 100,
          joiningDate: customJoiningDate,
          probationMonths: 4,
          allowances: [{ name: 'Transport Allowance', amountPaisa: 2500000 }]
        },
        hrUser
      );

      expect(issued.offerDetails.status).toBe('Issued');
      expect(issued.offerDetails.baseSalaryPaisa).toBe(32000000);
      expect(new Date(issued.offerDetails.joiningDate).toISOString().split('T')[0]).toBe(customJoiningDate);
    });

    it('generates offer letter PDF in draft preview mode before official status', async () => {
      // Mock Express response stream using PassThrough
      const mockRes = new PassThrough();
      mockRes.setHeader = vi.fn();

      // Call PDF streamer with draft parameters
      expect(() => {
        streamOfferLetterPdf(mockRes, {
          candidate: { _id: candidate._id, name: 'Sarah Connor', email: 'sarah.connor@test.com' },
          job: { title: 'Full Stack Engineer', location: 'Remote / HQ' },
          offerDetails: {
            baseSalaryPaisa: 28000000,
            joiningDate: new Date('2026-12-01'),
            probationMonths: 3
          },
          companyName: 'Starlight Software Ltd'
        });
      }).not.toThrow();

      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    });

    it('dispatches automated hiring confirmation email when candidate is moved to Hired', async () => {
      sendMailSpy.mockClear();

      const candidateToHire = await Candidate.create({
        jobId: testJob._id,
        name: 'Kyle Reese',
        email: 'kyle.reese.spec35@example.com',
        phone: '+92 301 9876543',
        cvUrl: 'https://cdn.example.com/cvs/kyle_cv.pdf',
        stage: 'Offer',
        offerDetails: {
          baseSalaryPaisa: 25000000,
          joiningDate: new Date('2026-12-10'),
          status: 'Issued'
        }
      });

      // Update stage to Hired
      await recruitmentService.updateCandidateStage(
        candidateToHire._id,
        { stage: 'Hired', notes: 'Candidate accepted offer terms' },
        hrUser
      );

      // Verify email dispatched
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
      const mailCall = sendMailSpy.mock.calls[0][0];
      expect(mailCall.to).toBe('kyle.reese.spec35@example.com');
      expect(mailCall.subject).toContain('Welcome to the Team! Employment Confirmation');
      expect(mailCall.html).toContain('Kyle Reese');
      expect(mailCall.html).toContain('Full Stack Engineer');

      // Verify candidate hiringEmailSentAt is saved
      const updatedCand = await Candidate.findById(candidateToHire._id);
      expect(updatedCand.hiringEmailSentAt).toBeDefined();
      expect(updatedCand.hiringEmailSentAt).not.toBeNull();
    });

    it('guards against duplicate hiring emails on subsequent candidate updates', async () => {
      sendMailSpy.mockClear();

      const hiredCand = await Candidate.findOne({ email: 'kyle.reese.spec35@example.com' });
      expect(hiredCand.stage).toBe('Hired');
      expect(hiredCand.hiringEmailSentAt).toBeDefined();

      // Subsequent update to notes/stage
      await recruitmentService.updateCandidateStage(
        hiredCand._id,
        { stage: 'Hired', notes: 'Adding onboarding reference notes' },
        hrUser
      );

      // Verify NO second email sent
      expect(sendMailSpy).not.toHaveBeenCalled();
    });
  });
});
