/**
 * @file m17.seed.js
 * @description Seed script for Module M17 Attrition Prediction.
 * 
 * SPECIFICATION:
 * - Module: M17 Attrition Prediction (BUILD-GUIDE Section 26 · Rows 17.1 to 17.5)
 * - Seeds: three demo employees scored by the live engine (high, medium, low), weekly history and a retention action.
 */

import mongoose from 'mongoose';
import { AttritionScore } from '../models/attritionScore.model.js';
import { Employee } from '../models/employee.model.js';
import { Department } from '../models/department.model.js';
import { Designation } from '../models/designation.model.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import { env } from '../config/env.js';
import { AttritionSnapshot } from '../models/attritionSnapshot.model.js';
import { RetentionAction } from '../models/retentionAction.model.js';
import { getModel, scoreSignals, levelFor } from '../modules/attrition/attrition.engine.js';

const DAY = 86400000;
const monthsAgo = (m) => new Date(Date.now() - m * 30.44 * DAY);
/** Neutral signals for an employee; each demo overrides a few to land in a different risk band */
const baseSignals = (emp) => ({
  joiningDate: emp.joiningDate, isProbation: false, absent90: 0, late90: 0, absentPrev90: 0, latePrev90: 0,
  leaveDays90: 0, leaveDaysPrev90: 0, bridgeLeaves90: 0, lastRaiseAt: emp.joiningDate, lastMoveAt: emp.joiningDate,
  lastRating: 4, prevRating: 4, lastReviewAt: monthsAgo(4), orgHasReviews: true, orgUsesRecognition: true, orgUsesSurveys: false,
  recognition180: 1, surveys180: 0, teamSize: 8, peerExits180: 0, managerLeaving: false, isLeaving: false, leavingDetail: ''
});

export async function seedAttritionData() {
  console.log('🌱 [SEED M17] Bootstrapping Attrition Prediction demo & test data...');

  // Ensure Departments exist
  let engDept = await Department.findOne({ code: 'ENG' });
  if (!engDept) {
    engDept = await Department.create({ name: 'Software Engineering', code: 'ENG' });
  }

  let salesDept = await Department.findOne({ code: 'SLS' });
  if (!salesDept) {
    salesDept = await Department.create({ name: 'Sales & Growth', code: 'SLS' });
  }

  let hrDept = await Department.findOne({ code: 'HRD' });
  if (!hrDept) {
    hrDept = await Department.create({ name: 'Human Resources', code: 'HRD' });
  }

  // Ensure Designation exists
  let devDesig = await Designation.findOne({ title: 'Senior Software Engineer' });
  if (!devDesig) {
    devDesig = await Designation.create({ title: 'Senior Software Engineer', code: 'SSE-01', grade: 'Senior', departmentId: engDept._id });
  }

  // Ensure HR User exists for authoring notes
  const hrUser = await User.findOne({ email: 'mhamzaofficial159@gmail.com' });

  // 1. Employee 1: High flight risk demo
  let empHigh = await Employee.findOne({ employeeCode: 'EMP-ATT-001' });
  if (!empHigh) {
    empHigh = await Employee.create({
      employeeCode: 'EMP-ATT-001',
      name: 'Usman Tariq',
      email: 'usman.tariq@hrm.enterprise.pk',
      departmentId: engDept._id,
      designationId: devDesig._id,
      joiningDate: new Date(Date.now() - 30 * 30 * 24 * 60 * 60 * 1000), // 30 months ago
      status: 'Active'
    });
  }

  // 2. Employee 2: Medium flight risk demo
  let empMed = await Employee.findOne({ employeeCode: 'EMP-ATT-002' });
  if (!empMed) {
    empMed = await Employee.create({
      employeeCode: 'EMP-ATT-002',
      name: 'Ayesha Siddiqua',
      email: 'ayesha.s@hrm.enterprise.pk',
      departmentId: salesDept._id,
      designationId: devDesig._id,
      joiningDate: new Date(Date.now() - 19 * 30 * 24 * 60 * 60 * 1000), // 19 months
      status: 'Active'
    });
  }

  // 3. Employee 3: Low flight risk demo
  let empLow = await Employee.findOne({ employeeCode: 'EMP-ATT-003' });
  if (!empLow) {
    empLow = await Employee.create({
      employeeCode: 'EMP-ATT-003',
      name: 'Bilal Farooq',
      email: 'bilal.farooq@hrm.enterprise.pk',
      departmentId: hrDept._id,
      designationId: devDesig._id,
      joiningDate: new Date(Date.now() - 8 * 30 * 24 * 60 * 60 * 1000), // 8 months
      status: 'Active'
    });
  }

  // Scores come from the real engine on demo signals, so the UI gets factors, history and an action
  const model = await getModel();
  const demo = [
    [empHigh, engDept, { absent90: 5, late90: 8, absentPrev90: 1, latePrev90: 2, lastRaiseAt: monthsAgo(22), lastMoveAt: monthsAgo(30), recognition180: 0, peerExits180: 2 }],
    [empMed, salesDept, { absent90: 3, late90: 7, latePrev90: 2, recognition180: 0, lastRaiseAt: monthsAgo(15), lastMoveAt: monthsAgo(19), lastRating: 3, prevRating: 4, lastReviewAt: monthsAgo(13) }],
    [empLow, hrDept, { lastRaiseAt: monthsAgo(4), lastMoveAt: monthsAgo(8), recognition180: 3 }]
  ];
  const today = new Date(new Date().setUTCHours(0, 0, 0, 0));
  for (const [emp, dept, over] of demo) {
    const r = scoreSignals({ ...baseSignals(emp), ...over }, model);
    // Six weekly readings drifting up to today, so trend charts have something to draw
    for (let w = 5; w >= 0; w--) {
      const s = Math.max(0, Math.min(100, r.riskScore - w * 3));
      await AttritionSnapshot.updateOne(
        { employeeId: emp._id, day: new Date(today.getTime() - w * 7 * DAY) },
        { $set: { departmentId: dept._id, riskScore: s, riskLevel: levelFor(s, model.thresholds), breakdown: r.breakdown, modelVersion: model.version } },
        { upsert: true }
      );
    }
    const prev = Math.max(0, r.riskScore - 3);
    await AttritionScore.findOneAndUpdate(
      { employeeId: emp._id },
      {
        employeeId: emp._id,
        departmentId: dept._id,
        riskScore: r.riskScore,
        riskLevel: r.riskLevel,
        breakdown: r.breakdown,
        factors: r.factors,
        topFactors: r.topFactors,
        previousScore: prev,
        previousLevel: levelFor(prev, model.thresholds),
        modelVersion: model.version,
        calculatedAt: new Date()
      },
      { upsert: true, new: true }
    );
  }

  const highScore = await AttritionScore.findOne({ employeeId: empHigh._id }).lean();
  await RetentionAction.updateOne(
    { employeeId: empHigh._id, type: 'Compensation Review', source: 'manual' },
    {
      $setOnInsert: {
        departmentId: engDept._id,
        scoreId: highScore._id,
        note: 'Informal catch-up done. Employee raised a pay gap with current market rates; benchmark the role.',
        ownerId: hrUser?._id || null,
        dueDate: new Date(Date.now() + 14 * DAY),
        status: 'open',
        riskAtCreation: highScore.riskScore,
        createdBy: hrUser?._id || null
      }
    },
    { upsert: true }
  );

  console.log('✅ [SEED M17] Scored 3 demo employees with the live engine, plus 6 weeks of history and one retention action.');
}

// Direct script execution support
if (process.argv[1]?.endsWith('m17.seed.js')) {
  try {
    await mongoose.connect(env.MONGO_URI);
    await seedAttritionData();
    await mongoose.disconnect();
    console.log('Exiting M17 seed process.');
    process.exit(0);
  } catch (err) {
    console.error('Seed error:', err);
    process.exit(1);
  }
}
