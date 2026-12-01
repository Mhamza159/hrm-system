// E2E backend for the Leave Encashment Playwright run.
// Runs the real server against an ISOLATED database (hrm_e2e_encashment) on port 5055 and seeds one user per role.
// Usage: cd backend && npm run e2e:server   (then: cd frontend && npm run test:e2e)
import { pathToFileURL } from 'url';
import path from 'path';

process.env.NODE_ENV = 'test'; // env.js maps any production db name to hrm_development under test
const B = (p) => pathToFileURL(path.resolve(process.cwd(), p)).href;

const { env } = await import(B('src/config/env.js'));
const uri = env.MONGO_URI.replace('hrm_development', 'hrm_e2e_encashment');
if (!uri.includes('hrm_e2e_encashment')) {
  console.error('REFUSING TO START: database name is not the isolated e2e database');
  process.exit(1);
}
env.MONGO_URI = uri;
env.PORT = 5055;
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
await person('emp', 'Ehsan Employee', 'Employee', 90000);
const col = await person('colleague', 'Kamran Colleague', 'Employee', 60000);
await person('mgr', 'Maria Manager', 'Department Manager', 120000);
await person('noenc', 'Nadia NoEncash', 'E2E No Encash', 70000);
await person('narrow', 'Nabeel Narrowed', 'E2E Narrowed Approver', 80000);

// Pending claims for HR to act on, plus HR's own (which HR must not be able to approve)
const ask = (emp, days, remarks, userDoc) =>
  leaveSvc.requestLeaveEncashment(emp._id, { leaveTypeId: annual._id, days, year, remarks }, { _id: userDoc._id });
await ask(col.emp, 2, 'E2E claim to approve', col.user);
await ask(col.emp, 1, 'E2E claim to reject', col.user);
await ask(hr.emp, 1, 'HR own claim', hr.user);
console.log('Seeded encashments:', await LeaveEncashment.countDocuments(), '| balances:', await LeaveBalance.countDocuments());

await mongoose.disconnect();
await import(B('src/server.js'));
