// E2E backend for the Leave Encashment Playwright run.
// Runs the real server against an ISOLATED database (hrm_e2e_encashment) on port 5055 and seeds one user per role.
// Usage: cd backend && npm run e2e:server   (then: cd frontend && npm run test:e2e)
import { pathToFileURL } from 'url';
import path from 'path';

process.env.NODE_ENV = 'test'; // env.js maps any production db name to hrm_development under test
// No real email, WhatsApp or AI calls from e2e runs (backend/.env carries live keys). Set before
// env.js loads: dotenv never overrides a variable that already exists, even an empty one.
for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'BREVO_API_KEY', 'RESEND_API_KEY', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'GEMINI_API_KEY', 'OPENAI_API_KEY']) {
  process.env[key] = '';
}
const B = (p) => pathToFileURL(path.resolve(process.cwd(), p)).href;

const { env } = await import(B('src/config/env.js'));
const uri = env.MONGO_URI.replace('hrm_development', 'hrm_e2e_encashment');
if (!uri.includes('hrm_e2e_encashment')) {
  console.error('REFUSING TO START: database name is not the isolated e2e database');
  process.exit(1);
}
env.MONGO_URI = uri;
env.PORT = 5055;
// Receipts uploaded by e2e runs stay on local disk, never in the real Cloudinary account
env.CLOUDINARY_CLOUD_NAME = '';
env.CLIENT_URL = 'http://localhost:5180';

const { createRequire } = await import('module');
const backendRequire = createRequire(path.resolve(process.cwd(), 'package.json'));
const mongoose = (await import(pathToFileURL(backendRequire.resolve('mongoose')).href)).default;
const { seedRolesAndAdmin } = await import(B('src/seed/roles.seed.js'));
const { User } = await import(B('src/models/user.model.js'));
const { Role } = await import(B('src/models/role.model.js'));
const { Employee } = await import(B('src/models/employee.model.js'));
const { LeaveType } = await import(B('src/models/leaveType.model.js'));
const { LeaveBalance } = await import(B('src/models/leaveBalance.model.js'));
const { LeaveEncashment } = await import(B('src/models/leaveEncashment.model.js'));
const { SalaryStructure } = await import(B('src/models/salaryStructure.model.js'));
const leaveSvc = await import(B('src/modules/leaves/leave.service.js'));

await mongoose.connect(uri);
console.log('E2E DB:', mongoose.connection.name);
await mongoose.connection.dropDatabase();
await seedRolesAndAdmin();

const roleId = async (name) => (await Role.findOne({ name }))._id;
await Role.create({
  name: 'E2E No Encash',
  permissions: [
    { action: 'leave.apply', subject: 'Leave', scope: 'own' },
    { action: 'leave.view', subject: 'Leave', scope: 'own' },
    { action: 'dashboard.view', subject: 'Dashboard', scope: 'own' }
  ]
});
await Role.create({
  name: 'E2E Narrowed Approver',
  permissions: [
    { action: 'leave.view', subject: 'Leave', scope: 'all' },
    { action: 'leave.approve', subject: 'Leave', scope: 'all' },
    { action: 'leave.encash', subject: 'Leave', scope: 'own' },
    { action: 'dashboard.view', subject: 'Dashboard', scope: 'own' }
  ]
});

const year = new Date().getUTCFullYear();
const annual = await LeaveType.create({ name: 'Annual Leave', code: 'ANNUAL', daysPerYear: 14, isPaid: true, isActive: true });
const passwordHash = await User.hashPassword('E2e-Pass-2026!');

let n = 0;
const person = async (key, name, roleName, basicPkr) => {
  n += 1;
  const email = `${key}@e2e.test`;
  const user = await User.create({ email, passwordHash, roles: [await roleId(roleName)], isActive: true, mustChangePassword: false });
  const emp = await Employee.create({
    employeeCode: `E2E-${String(n).padStart(3, '0')}`, name, email, phone: '03001234567',
    joiningDate: new Date('2024-01-01'), status: 'Active', userId: user._id
  });
  user.employeeId = emp._id;
  await user.save();
  if (basicPkr) {
    await SalaryStructure.create({
      employeeId: emp._id, effectiveFrom: new Date('2024-01-01'), basicSalary: basicPkr * 100,
      grossSalary: basicPkr * 150, status: 'active'
    });
  }
  await leaveSvc.initializeEmployeeLeaveBalances(emp._id, year);
  return { user, emp };
};

await person('sa', 'Sana Admin', 'Super Admin', 300000);
const hr = await person('hr', 'Hira HR', 'HR Manager', 150000);
const empP = await person('emp', 'Ehsan Employee', 'Employee', 90000);
const col = await person('colleague', 'Kamran Colleague', 'Employee', 60000);
await person('mgr', 'Maria Manager', 'Department Manager', 120000);
await person('noenc', 'Nadia NoEncash', 'E2E No Encash', 70000);
await person('narrow', 'Nabeel Narrowed', 'E2E Narrowed Approver', 80000);
// Payroll e2e: someone with no salary yet, and two runs this year (one paid, one draft)
await person('newbie', 'Nida Newbie', 'Employee', null);
// Exit settlement e2e: on notice with an accepted resignation, last day in 10 days, 20 notice days short
const leaver = await person('leaver', 'Lina Leaver', 'Employee', 80000);
await Employee.updateOne({ _id: leaver.emp._id }, { status: 'Notice' });
const { default: Resignation } = await import(B('src/models/resignation.model.js'));
const lwd = new Date(Date.now() + 10 * 86400000);
await Resignation.create({ employeeId: leaver.emp._id, submissionDate: new Date(), intendedLastWorkingDay: lwd, officialLastWorkingDay: lwd, status: 'accepted', noticePeriodDays: 30, decidedAt: new Date(), decidedBy: hr.user._id });
const { PayrollRun } = await import(B('src/models/payrollRun.model.js'));
const runBase = (m) => ({
  month: m, year, isDeleted: false, createdAt: new Date(), generatedBy: hr.user._id,
  cycleStartDate: new Date(Date.UTC(year, m - 1, 1)), cycleEndDate: new Date(Date.UTC(year, m, 0)), payDate: new Date(Date.UTC(year, m, 1))
});
const { insertedIds: runIds } = await PayrollRun.collection.insertMany([
  { ...runBase(1), status: 'paid', totalEmployees: 6, totalGrossPay: 87000000, totalNetPay: 80000000, totalTaxWithheld: 4000000,
    paidAt: new Date(Date.UTC(year, 1, 1)), paidBy: hr.user._id, paymentMethod: 'bank_transfer', disbursementReference: 'IBFT-E2E-0001' },
  { ...runBase(2), status: 'draft', totalEmployees: 6, totalGrossPay: 87000000, totalNetPay: 79000000, totalTaxWithheld: 4100000 },
  { ...runBase(3), status: 'approved', totalEmployees: 1, totalGrossPay: 13500000, totalNetPay: 10000000, totalTaxWithheld: 600000,
    approvedAt: new Date(), approvedBy: hr.user._id }
]);
// Ehsan's slips in each run, with masked-on-read CNIC and bank account
const { Payslip } = await import(B('src/models/payslip.model.js'));
const { encrypt } = await import(B('src/utils/crypto.js'));
await Employee.updateOne(
  { _id: empP.emp._id },
  { cnic: encrypt('3520212345671'), bankDetails: { bankName: 'Meezan Bank', iban: encrypt('PK36MEZN0000001234567890') } }
);
const slip = (i, status) => ({
  payrollRunId: runIds[i], employeeId: empP.emp._id, month: i + 1, year, status,
  earnings: [
    { name: 'Basic Salary', category: 'basic', amount: 9000000 },
    { name: 'House Rent Allowance', category: 'house_rent', amount: 4050000 },
    { name: 'Medical Allowance', category: 'medical', amount: 450000 }
  ],
  deductions: [
    { name: 'Income Tax (FBR)', category: 'tax', amount: 600000 },
    { name: 'EOBI (Employee 1%)', category: 'eobi', amount: 37000 }
  ],
  grossPay: 13500000, totalDeductions: 637000, netPay: 12863000, taxWithheld: 600000, eobiEmployee: 37000, eobiEmployer: 185000,
  attendanceSummary: { workingDays: 22, presentDays: 21, unpaidLeaves: 0, overtimeHours: 0 }
});
await Payslip.create([slip(0, 'paid'), slip(1, 'draft'), slip(2, 'approved')]);

// Pending claims for HR to act on, plus HR's own (which HR must not be able to approve)
const ask = (emp, days, remarks, userDoc) =>
  leaveSvc.requestLeaveEncashment(emp._id, { leaveTypeId: annual._id, days, year, remarks }, { _id: userDoc._id });
await ask(col.emp, 2, 'E2E claim to approve', col.user);
await ask(col.emp, 1, 'E2E claim to reject', col.user);
await ask(hr.emp, 1, 'HR own claim', hr.user);
console.log('Seeded encashments:', await LeaveEncashment.countDocuments(), '| balances:', await LeaveBalance.countDocuments());

// Expenses e2e: a receipt-required category with limits, and one where a receipt is optional
const { ExpenseCategory } = await import(B('src/models/expenseCategory.model.js'));
await ExpenseCategory.create([
  { name: 'Travel', code: 'TRAVEL', description: 'Taxi and fuel for client visits', maxLimitPaisa: 2000000, monthlyLimitPaisa: 3000000, requiresReceipt: true },
  { name: 'Team meals', code: 'MEALS', description: 'Meals with clients or the team', maxLimitPaisa: 0, monthlyLimitPaisa: 0, requiresReceipt: false }
]);

// Assets e2e: an employee and their department manager in their own department, so other
// specs' people stay department-less
const { Department } = await import(B('src/models/department.model.js'));
const fieldOps = await Department.create({ name: 'Field Ops', code: 'FOPS', status: 'active' });
// No salary structures, so payroll specs' figures are unchanged
const aMgr = await person('amgr', 'Asma Manager', 'Department Manager', null);
const aEmp = await person('aemp', 'Adeel Field', 'Employee', null);
await Employee.updateMany({ _id: { $in: [aMgr.emp._id, aEmp.emp._id] } }, { departmentId: fieldOps._id });
await Employee.updateOne({ _id: aEmp.emp._id }, { managerId: aMgr.emp._id });

// Recruitment e2e: an Engineering opening (HR's) and a Field Ops opening (Asma's department),
// applicants created through the real apply flow so the keyword engine scores them
const { Designation } = await import(B('src/models/designation.model.js'));
const { Job } = await import(B('src/models/job.model.js'));
const recruitment = await import(B('src/modules/recruitment/recruitment.service.js'));
const engineering = await Department.create({ name: 'Engineering', code: 'ENGR', status: 'active' });
const backendDes = await Designation.create({ title: 'Backend Engineer', code: 'BE-E2E', grade: 'Mid', departmentId: engineering._id, status: 'active' });
const supervisorDes = await Designation.create({ title: 'Field Supervisor', code: 'FS-E2E', grade: 'Senior', departmentId: fieldOps._id, status: 'active' });
const jobBase = { employmentType: 'Full-time', status: 'Published', location: 'Lahore', createdBy: hr.user._id };
const backendJob = await Job.create({
  ...jobBase, title: 'Backend Engineer', slug: 'backend-engineer-e2e', departmentId: engineering._id, designationId: backendDes._id,
  description: 'Build and run the APIs behind our HR product.', requirements: ['Node.js', 'MongoDB', 'React'], minExperienceYears: 2,
  minSalaryPaisa: 20000000, maxSalaryPaisa: 30000000, isSalaryDisclosed: true
});
const fieldJob = await Job.create({
  ...jobBase, title: 'Field Supervisor', slug: 'field-supervisor-e2e', departmentId: fieldOps._id, designationId: supervisorDes._id,
  description: 'Lead the delivery crews across the city.', requirements: ['Team Leadership', 'Logistics'], minExperienceYears: 3
});
const cv = (text) => ({ buffer: Buffer.from(text), mimetype: 'text/plain', originalname: 'cv.txt' });
await recruitment.applyForJob(backendJob._id, { name: 'Zara Coder', email: 'zara@applicant.test', phone: '+923001110001' },
  cv('Zara Coder\nBackend developer\n4 years of experience with Node.js, MongoDB and React.\nSkills: Node.js, MongoDB, React, Docker\nBS Computer Science, FAST'));
await recruitment.applyForJob(fieldJob._id, { name: 'Bilal Field', email: 'bilal@applicant.test', phone: '+923001110002' },
  cv('Bilal Field\nShift supervisor\n5 years of experience in logistics and team leadership at a courier company.\nSkills: Team Leadership, Logistics, Excel\nIntermediate (FSc)'));
await recruitment.submitReferral(
  { jobId: String(backendJob._id), name: 'Rafay Referral', email: 'rafay@applicant.test', phone: '+923001110003', referralNotes: 'Worked with him for two years' },
  cv('Rafay Referral\nJunior developer\n1 year of experience with React and JavaScript.\nSkills: React, JavaScript'),
  { _id: empP.user._id, employeeId: empP.emp._id }
);

// Projects e2e: Asma leads the Field Squad on a Field Ops project, Adeel works on it; an
// Engineering project nobody in Field Ops may see
const { Client } = await import(B('src/models/client.model.js'));
const { Team } = await import(B('src/models/team.model.js'));
const { Project } = await import(B('src/models/project.model.js'));
const { Task } = await import(B('src/models/task.model.js'));
const acme = await Client.create({ name: 'Kashif', companyName: 'Acme PK', email: 'acme@e2e.test', currency: 'PKR' });
const squad = await Team.create({ name: 'Field Squad', code: 'FSQ', departmentId: fieldOps._id, leaderId: aMgr.emp._id,
  members: [{ employeeId: aMgr.emp._id, role: 'Lead' }, { employeeId: aEmp.emp._id }] });
const routePlanner = await Project.create({ name: 'Route Planner', code: 'PRJ-E2E-1', clientId: acme._id, departmentId: fieldOps._id,
  teamId: squad._id, managerId: aMgr.user._id, status: 'active', budgetPaisa: 50000000, hourlyBillingRatePaisa: 500000,
  members: [{ employeeId: aEmp.emp._id }] });
await Project.create({ name: 'HR Portal', code: 'PRJ-E2E-2', clientId: acme._id, departmentId: engineering._id,
  managerId: hr.user._id, status: 'active', budgetPaisa: 90000000 });
await Task.create({ title: 'Map delivery zones', taskCode: 'PRJ-E2E-1-T01', projectId: routePlanner._id, reporterId: aMgr.user._id,
  status: 'todo', priority: 'high', assigneeIds: [aEmp.emp._id], subtasks: [{ title: 'Collect zone list' }] });

await mongoose.disconnect();
await import(B('src/server.js'));
