/**
 * @file seedLifecycleDemo.js
 * @description Walk-through data for the Lifecycle module, built only from employees that already
 * exist. No users or employees are created and no employee status is changed, so the nightly
 * deactivation job (which only acts on people in Notice) never touches them.
 *
 * Everything is tagged so it can be removed without touching real records:
 *   - templates whose name starts with "DEMO · " (created inactive, so new hires never get them)
 *   - checklists created from those templates
 *   - resignations whose comments start with "DEMO · ", and their exit interviews
 *
 * Usage (from backend/):
 *   node src/scripts/seedLifecycleDemo.js          remove any previous demo data, then seed
 *   node src/scripts/seedLifecycleDemo.js --clean  remove the demo data only
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Employee } from '../models/employee.model.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';
import ChecklistTemplate from '../models/checklistTemplate.model.js';
import Checklist from '../models/checklist.model.js';
import Resignation from '../models/resignation.model.js';
import ExitInterview from '../models/exitInterview.model.js';

const PREFIX = 'DEMO · ';
const DAY = 86400000;
const at = (offset) => new Date(Date.now() + offset * DAY);

const clean = async () => {
  const templates = await ChecklistTemplate.find({ name: { $regex: `^${PREFIX}` } }).select('_id').lean();
  const resignations = await Resignation.find({ comments: { $regex: `^${PREFIX}` } }).select('_id').lean();
  const tIds = templates.map((t) => t._id);
  const rIds = resignations.map((r) => r._id);
  return {
    checklists: (await Checklist.collection.deleteMany({ templateId: { $in: tIds } })).deletedCount,
    exitInterviews: (await ExitInterview.collection.deleteMany({ resignationId: { $in: rIds } })).deletedCount,
    resignations: (await Resignation.collection.deleteMany({ _id: { $in: rIds } })).deletedCount,
    templates: (await ChecklistTemplate.collection.deleteMany({ _id: { $in: tIds } })).deletedCount
  };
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
  const husnain = await byCode('EMP-0018');
  const hrRole = await Role.findOne({ name: 'HR Manager' }).select('_id').lean();
  const hrUser = (hrRole && (await User.findOne({ roles: hrRole._id, isActive: true }).select('_id').lean())) || { _id: hr.userId };
  const owners = (emp) => ({ employee: emp.userId, manager: dm.userId, hr: hrUser._id, it_admin: ceo.userId });

  const onTpl = await ChecklistTemplate.create({
    name: `${PREFIX}Engineering onboarding`,
    type: 'onboarding',
    departmentId: dm.departmentId || null,
    isActive: false,
    createdBy: hrUser._id,
    tasks: [
      { title: 'Sign the offer and policy acknowledgements', category: 'hr', roleAssignee: 'employee', dueDaysOffset: 0 },
      { title: 'Laptop, email and repository access', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: 0 },
      { title: 'Payroll and bank details set up', category: 'finance', roleAssignee: 'hr', dueDaysOffset: 2 },
      { title: 'Team introduction and first sprint walkthrough', category: 'department', roleAssignee: 'manager', dueDaysOffset: 3 },
      { title: 'Security and data handling training', category: 'it', roleAssignee: 'employee', dueDaysOffset: 7 },
      { title: '30-day check-in with manager', category: 'department', roleAssignee: 'manager', dueDaysOffset: 30 }
    ]
  });
  const offTpl = await ChecklistTemplate.create({
    name: `${PREFIX}Engineering exit clearance`,
    type: 'offboarding',
    departmentId: dm.departmentId || null,
    isActive: false,
    createdBy: hrUser._id,
    tasks: [
      { title: 'Knowledge transfer and code handover', category: 'department', roleAssignee: 'manager', dueDaysOffset: -5 },
      { title: 'Return laptop, access card and tokens', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: 0 },
      { title: 'Revoke repository and cloud access', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: 0 },
      { title: 'Clear expense claims and advances', category: 'finance', roleAssignee: 'hr', dueDaysOffset: -2 },
      { title: 'Office keys and parking pass', category: 'admin', roleAssignee: 'hr', dueDaysOffset: 0 },
      { title: 'Exit interview and final HR sign-off', category: 'hr', roleAssignee: 'hr', dueDaysOffset: 0 }
    ]
  });

  const instantiate = (tpl, emp, anchor, doneTitles = [], doneDaysAgo = 1) => {
    const o = owners(emp);
    return tpl.tasks.map((t) => {
      const done = doneTitles.includes(t.title);
      return {
        title: t.title,
        description: t.description || '',
        category: t.category,
        roleAssignee: t.roleAssignee,
        ownerId: o[t.roleAssignee] || null,
        dueDate: new Date(anchor.getTime() + t.dueDaysOffset * DAY),
        completed: done,
        ...(done ? { completedAt: at(-doneDaysAgo), completedBy: o[t.roleAssignee] || hrUser._id, notes: 'Done.' } : {})
      };
    });
  };
  const progress = (tasks) => Math.round((tasks.filter((t) => t.completed).length / tasks.length) * 100);

  // Onboarding in progress for Basit, started 10 days ago: payroll set-up is overdue
  const joinAnchor = at(-10);
  const onTasks = instantiate(onTpl, basit, joinAnchor, ['Sign the offer and policy acknowledgements', 'Laptop, email and repository access', 'Team introduction and first sprint walkthrough'], 8);
  await Checklist.create({ employeeId: basit._id, templateId: onTpl._id, type: 'onboarding', status: 'in_progress', startDate: joinAnchor, progressPercent: progress(onTasks), tasks: onTasks });

  // Husnain: accepted resignation, leaving in 12 days, clearance part done, exit interview in
  const lwd = at(12);
  const accepted = await Resignation.create({
    employeeId: husnain._id,
    submissionDate: at(-18),
    intendedLastWorkingDay: at(10),
    officialLastWorkingDay: lwd,
    reason: 'better_opportunity',
    comments: `${PREFIX}Moving to a product role closer to home.`,
    status: 'accepted',
    decidedBy: hrUser._id,
    decidedAt: at(-15),
    decisionComments: 'Thanks for your work on the projects module. Please hand over the test suite to Fahad.',
    noticePeriodDays: 30,
    handoverEmployeeId: (await byCode('EMP-0017'))._id
  });
  const offTasks = instantiate(offTpl, husnain, lwd, ['Knowledge transfer and code handover', 'Clear expense claims and advances'], 2);
  await Checklist.create({
    employeeId: husnain._id, templateId: offTpl._id, type: 'offboarding', status: 'in_progress', startDate: at(-15),
    lastWorkingDay: lwd, exitType: 'resignation', resignationId: accepted._id, progressPercent: progress(offTasks), tasks: offTasks
  });
  await ExitInterview.create({
    employeeId: husnain._id,
    resignationId: accepted._id,
    submittedAt: at(-3),
    ratings: { cultureRating: 4, managementRating: 4, compensationRating: 2, workLifeBalanceRating: 3, careerGrowthRating: 3 },
    primaryReason: 'Better pay and a clearer growth path elsewhere',
    feedbackManagement: 'Supportive manager, but promotions felt slow.',
    feedbackCompany: 'Good team culture. Salary reviews should be more frequent.',
    wouldRecommend: true,
    isConfidential: true
  });

  // History for the reasons chart: one withdrawn and one not accepted
  await Resignation.create({
    employeeId: hr._id, submissionDate: at(-70), intendedLastWorkingDay: at(-40), reason: 'higher_education',
    comments: `${PREFIX}Considering a masters programme.`, status: 'withdrawn', withdrawnAt: at(-65)
  });
  await Resignation.create({
    employeeId: basit._id, submissionDate: at(-120), intendedLastWorkingDay: at(-90), reason: 'relocation',
    comments: `${PREFIX}Family moving to Lahore.`, status: 'rejected', decidedBy: hrUser._id, decidedAt: at(-115),
    rejectionReason: 'Remote work approved instead.', decisionComments: 'We agreed a remote arrangement.'
  });

  return {
    templates: 2,
    checklists: { onboarding: `${basit.name} ${progress(onTasks)}%`, offboarding: `${husnain.name} ${progress(offTasks)}%` },
    resignations: 3,
    exitInterviews: 1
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
