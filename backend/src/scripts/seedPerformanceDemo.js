/**
 * @file seedPerformanceDemo.js
 * @description Walk-through data for the Performance module, built only from employees that already
 * exist (no users or employees are created) and from their designations' existing active KPI templates.
 * Everything it writes hangs off review cycles whose title starts with "DEMO · ", so it can be
 * removed without touching real records:
 *   - a Draft cycle (ready to launch)
 *   - an Active cycle with reviews in every stage, goals and 360 peer feedback (pending + submitted)
 *
 * Usage (from backend/):
 *   node src/scripts/seedPerformanceDemo.js          remove any previous demo data, then seed
 *   node src/scripts/seedPerformanceDemo.js --clean  remove the demo data only
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Employee } from '../models/employee.model.js';
import { User } from '../models/user.model.js';
import KpiTemplate from '../models/kpiTemplate.model.js';
import ReviewCycle from '../models/reviewCycle.model.js';
import Review from '../models/review.model.js';

const PREFIX = 'DEMO · ';
const DAY = 86400000;
const at = (offset) => new Date(Date.now() + offset * DAY);
const ymd = (offset) => at(offset).toISOString().slice(0, 10);

const clean = async () => {
  const cycles = await ReviewCycle.find({ title: { $regex: `^${PREFIX}` } }).select('_id').lean();
  const ids = cycles.map((c) => c._id);
  return {
    reviews: (await Review.collection.deleteMany({ cycleId: { $in: ids } })).deletedCount,
    cycles: (await ReviewCycle.collection.deleteMany({ _id: { $in: ids } })).deletedCount
  };
};

const weighted = (kpis, field) => {
  const w = kpis.reduce((s, k) => s + k.weightage, 0);
  return w ? Number((kpis.reduce((s, k) => s + k[field] * k.weightage, 0) / w).toFixed(2)) : 0;
};

const seed = async () => {
  const byCode = async (code) => {
    const e = await Employee.findOne({ employeeCode: code, isDeleted: false }).lean();
    if (!e) throw new Error(`Employee ${code} not found`);
    return e;
  };
  const ceo = await byCode('EMP-000');
  const dm = await byCode('EMP-0014');
  const basit = await byCode('EMP-0015');
  const hr = await byCode('EMP-0016');
  const fahad = await byCode('EMP-0017');
  const husnain = await byCode('EMP-0018');
  const creator = await User.findById(hr.userId).lean() || await User.findById(ceo.userId).lean();

  const templateFor = async (emp) =>
    KpiTemplate.findOne({ designationId: emp.designationId, isActive: true, isDeleted: false }).sort({ updatedAt: -1 }).lean();

  // ------------------------------------------------------------ draft cycle
  await ReviewCycle.create({
    title: `${PREFIX}2027 H1 appraisal`,
    description: 'Half-year appraisal for all departments. Review the dates, then launch.',
    periodType: 'annual', periodQuarter: 'None', periodYear: 2027,
    startDate: ymd(27), endDate: ymd(208), selfReviewDeadline: ymd(190), managerReviewDeadline: ymd(200),
    status: 'Draft', createdBy: creator._id
  });

  // ------------------------------------------------------------ active cycle
  const cycle = await ReviewCycle.create({
    title: `${PREFIX}Q1 2027 pulse review`,
    description: 'Quarterly pulse review used to walk through every stage of the appraisal flow.',
    periodType: 'quarterly', periodQuarter: 'Q1', periodYear: 2027,
    startDate: ymd(-40), endDate: ymd(30), selfReviewDeadline: ymd(6), managerReviewDeadline: ymd(16),
    status: 'Active', launchedAt: at(-20), createdBy: creator._id
  });

  // rate(kpis, pattern) gives each KPI a rating from the pattern, cycling
  const rate = (kpis, field, pattern, comment) =>
    kpis.forEach((k, i) => { k[field] = pattern[i % pattern.length]; k[field.replace('Rating', 'Comments')] = comment(k, k[field]); });

  const build = async (emp, managerId) => {
    const t = await templateFor(emp);
    return {
      cycleId: cycle._id,
      employeeId: emp._id,
      departmentId: emp.departmentId || null,
      designationId: emp.designationId || null,
      managerId: managerId || null,
      templateId: t?._id || null,
      status: 'Active',
      kpis: (t?.kpis || []).map(({ title, description, weightage, targetCriteria }) => ({ title, description, weightage, targetCriteria })),
      goals: [],
      peerFeedbacks: []
    };
  };

  const selfDone = (r, pattern, summary, daysAgo) => {
    rate(r.kpis, 'selfRating', pattern, (k, v) => (v >= 4 ? `Delivered well on ${k.title.toLowerCase()}.` : `Room to improve on ${k.title.toLowerCase()}.`));
    r.goals.forEach((g, i) => { g.selfRating = pattern[i % pattern.length]; g.selfComments = 'On track.'; });
    r.selfReview = { submitted: true, submittedAt: at(-daysAgo), overallSummary: summary, calculatedScore: weighted(r.kpis, 'selfRating') };
    r.status = 'Manager_Review';
  };
  const managerDone = (r, pattern, rec, strengths, improvements, daysAgo) => {
    rate(r.kpis, 'managerRating', pattern, (k, v) => (v >= 4 ? 'Strong, consistent results.' : 'Needs more consistency next quarter.'));
    r.goals.forEach((g, i) => { g.managerRating = pattern[i % pattern.length]; g.managerComments = 'Agreed.'; });
    r.managerReview = {
      submitted: true, submittedAt: at(-daysAgo), strengths, improvements,
      recommendedIncrementPercent: rec, recommendationNotes: `Recommend ${rec}% based on this quarter.`,
      calculatedScore: weighted(r.kpis, 'managerRating')
    };
    r.status = 'Ready_For_Finalization';
  };
  const peer = (peerEmp, requestedBy, submitted, rating, comments, daysAgo) => ({
    peerEmployeeId: peerEmp._id, requestedBy, requestedAt: at(-daysAgo), submitted,
    ...(submitted ? { submittedAt: at(-daysAgo + 2), rating, comments } : {})
  });

  const goals = [
    { title: 'Ship the attendance mobile flow', description: 'Release check-in on mobile with offline support', targetValue: '1 release', metricUnit: 'release', weightage: 50 },
    { title: 'Raise unit test coverage', description: 'Cover the payroll and leave services', targetValue: '80', metricUnit: '%', weightage: 50 }
  ];

  // Basit — waiting for his self-review; has goals set
  const rBasit = await build(basit, basit.managerId);
  rBasit.goals = goals.map((g) => ({ ...g }));

  // Fahad — self-review in, waiting for the manager; peers: Husnain answered, Basit still pending
  const rFahad = await build(fahad, fahad.managerId);
  rFahad.goals = goals.map((g) => ({ ...g }));
  selfDone(rFahad, [4, 4, 5, 3], 'Took ownership of the projects module and mentored a new joiner.', 3);
  rFahad.status = 'Manager_Review';
  rFahad.peerFeedbacks = [
    peer(husnain, dm.userId, true, 4, 'Reliable teammate, reviews code quickly and explains clearly.', 6),
    peer(basit, dm.userId, false, null, null, 2)
  ];

  // Husnain — manager review done, ready for HR to finalize
  const rHusnain = await build(husnain, husnain.managerId);
  selfDone(rHusnain, [5, 4, 4, 4], 'Closed most sprint tickets on time and improved our test suite.', 8);
  managerDone(rHusnain, [4, 4, 3, 4], 8, 'Dependable delivery and good test discipline.', 'Speak up earlier when blocked.', 2);
  rHusnain.peerFeedbacks = [peer(fahad, dm.userId, true, 5, 'Always ready to help and pairs well on hard bugs.', 7)];

  // Huzaifa — finalized
  const rDm = await build(dm, dm.managerId);
  selfDone(rDm, [4, 5, 4, 4], 'Grew the team and kept delivery predictable.', 15);
  managerDone(rDm, [4, 4, 4, 5], 12, 'Strong leadership and planning.', 'Delegate more of the release work.', 9);
  rDm.status = 'Finalized';
  rDm.finalAppraisal = {
    finalRating: 4, finalScore: rDm.managerReview.calculatedScore,
    finalComments: 'Excellent quarter. Approved increment to be applied in the next payroll run.',
    approvedIncrementPercent: 10, finalizedBy: ceo.userId, finalizedAt: at(-4), salaryRevisionId: null
  };

  // Bilawal — self-review in, waiting for his manager (the CEO)
  const rHr = await build(hr, hr.managerId);
  selfDone(rHr, [4, 3, 4, 5], 'Ran two hiring drives and rolled out the new leave policy.', 1);

  // CEO — has no manager; waiting for self-review
  const rCeo = await build(ceo, null);

  const docs = [rBasit, rFahad, rHusnain, rDm, rHr, rCeo];
  await Review.create(docs);

  cycle.totalReviewsCount = docs.length;
  cycle.completedReviewsCount = docs.filter((d) => d.status === 'Finalized').length;
  await cycle.save();

  return {
    cycles: 2,
    reviews: docs.length,
    stages: docs.reduce((acc, d) => ({ ...acc, [d.status]: (acc[d.status] || 0) + 1 }), {}),
    withoutTemplate: docs.filter((d) => !d.templateId).length,
    people: [ceo, dm, basit, hr, fahad, husnain].map((e) => e.name).join(', ')
  };
};

const main = async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log('Removed previous demo data:', await clean());
  if (!process.argv.includes('--clean')) console.log('Seeded:', await seed());
  await mongoose.disconnect();
};

main().catch(async (err) => {
  console.error('Demo seed failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
