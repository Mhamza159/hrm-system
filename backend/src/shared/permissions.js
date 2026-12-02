/**
 * @file permissions.js
 * @description Master System Permission Catalogue for HRM RBAC & CASL Authorization.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M26 Roles & Permissions (BUILD-GUIDE Section 5 · Row 26.1)
 * - Layer: Shared Constants / Authorization Domain Taxonomy
 * - Architecture: Every system operation maps to an action-subject tuple with allowed data scopes.
 * 
 * SCOPE HIERARCHY:
 * - 'own'        : Actor's own records only (e.g. self-service attendance, leave requests).
 * - 'team'       : Direct subordinates reporting to actor (department manager / team lead).
 * - 'department' : All employees belonging to actor's department.
 * - 'all'        : Company-wide access across all departments and staff members.
 */

export const PERMISSIONS_CATALOGUE = [
  {
    module: 'auth',
    label: 'Authentication & Account Management',
    subject: 'User',
    description: 'System login, credential management, security audits, and user activation.',
    actions: [
      {
        action: 'user.view',
        label: 'View User Access Directory',
        description: 'Inspect system users, account statuses, and access metadata.',
        allowedScopes: ['all', 'department', 'own'],
        defaultScope: 'department'
      },
      {
        action: 'login.history',
        label: 'View Login History',
        description: 'Inspect device, IP, and timestamp logs for sessions.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'user.manage',
        label: 'Manage User Status & Credentials',
        description: 'Activate, deactivate accounts and trigger emergency password resets.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'roles',
    label: 'Roles & Permissions (RBAC)',
    subject: 'Role',
    description: 'Custom role authoring, permission matrix assignments, and delegation.',
    actions: [
      {
        action: 'role.view',
        label: 'View Roles & Matrix',
        description: 'View custom/system roles and effective permissions catalogue.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'role.manage',
        label: 'Create, Edit & Delete Roles',
        description: 'Author custom roles, modify matrix rules, and clone role templates.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'role.assign',
        label: 'Assign Roles to Users',
        description: 'Assign one or more roles to employee accounts with escalation protection.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'delegation.create',
        label: 'Create Approval Delegation',
        description: 'Delegate managerial approvals to peer for scheduled date ranges.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'delegation.view',
        label: 'View Delegations',
        description: 'Inspect active and historical approval delegation records.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'delegation.cancel',
        label: 'Cancel Delegation',
        description: 'Revoke active approval delegations prior to expiry.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'employees',
    label: 'Employee Management',
    subject: 'Employee',
    description: 'Workforce lifecycle, employee profiles, job history, and document vault.',
    actions: [
      {
        action: 'employee.view',
        label: 'View Employee Profiles',
        description: 'Access employee directory, contact details, and reporting lines.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'employee.create',
        label: 'Onboard New Employee',
        description: 'Register new employee profiles, accounts, and initial employment contracts.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'employee.edit',
        label: 'Edit Employee Details',
        description: 'Update profile information, designations, shifts, and manager assignments.',
        allowedScopes: ['own', 'team', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'employee.delete',
        label: 'Archive / Deactivate Employee',
        description: 'Soft-delete employee records and trigger offboarding clearance.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'employee.salary.view',
        label: 'View Sensitive Financials (Salary/Bank/CNIC)',
        description: 'Unmask basic salary, bank accounts, and complete CNIC identification.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own',
        sensitive: true
      },
      {
        action: 'change_request.view',
        label: 'View Change Requests',
        description: 'Inspect profile and organizational change requests.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'change_request.create',
        label: 'Submit Change Requests',
        description: 'Request updates to personal, contact, address, bank, and organizational data.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'change_request.edit',
        label: 'Edit Change Requests',
        description: 'Modify or resubmit returned/pending change requests.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'change_request.approve',
        label: 'Approve / Reject Change Requests',
        description: 'Review and approve or reject employee profile and organizational changes.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'change_request.delete',
        label: 'Cancel / Archive Change Requests',
        description: 'Cancel own pending change requests or archive completed requests.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'attendance',
    label: 'Attendance & Shifts',
    subject: 'Attendance',
    description: 'Daily clock-in/out, shift templates, late penalties, and missed-punch corrections.',
    actions: [
      {
        action: 'attendance.mark',
        label: 'Clock In / Clock Out',
        description: 'Punch daily attendance via web, GPS, QR, or biometric methods.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'attendance.view',
        label: 'View Attendance Records',
        description: 'Inspect daily check-ins, monthly calendars, and tardiness summaries.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'attendance.edit',
        label: 'Manual Attendance Override',
        description: 'Edit punch times and daily status with mandatory audit reason.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'attendance.approve',
        label: 'Approve Punch Corrections & WFH',
        description: 'Review and decide missed-punch correction requests and remote work requests.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'attendance.lock',
        label: 'Lock Monthly Attendance',
        description: 'Lock monthly attendance records prior to payroll generation.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'attendance.wfh',
        label: 'Apply for Work From Home',
        description: 'Submit remote work requests for scheduled dates.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'attendance.correction',
        label: 'Request Missed Punch Correction',
        description: 'Submit correction requests for forgotten clock-in/out.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'attendance.export',
        label: 'Export Attendance Reports',
        description: 'Download attendance spreadsheets and monthly timesheets.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'attendance.fieldCheckIn',
        label: 'Client-Site Field Visit Check-In',
        description: 'Permit outdoor or client-site check-in without office geofence penalty.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'attendance.face.manage',
        label: 'Manage Face Recognition Attendance',
        description: 'Review pending face enrollments, approve/reject photo embeddings, and inspect flagged face punch snapshots.',
        allowedScopes: ['all', 'department'],
        defaultScope: 'all'
      },
      {
        action: 'attendance.kiosk.manage',
        label: 'Manage Attendance Kiosks',
        description: 'Register, configure, and manage dynamic QR code kiosk devices and secret keys.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'attendance.geo.view',
        label: 'View Spatial Punch Map',
        description: 'View check-in locations and spatial punch map on Leaflet.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      }
    ]
  },
  {
    module: 'leaves',
    label: 'Leave & Holidays',
    subject: 'Leave',
    description: 'Leave quota allocation, time-off requests, balances, and public holidays.',
    actions: [
      {
        action: 'leave.apply',
        label: 'Apply for Leave',
        description: 'Submit time-off requests against annual, casual, or medical quotas.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'leave.view',
        label: 'View Leave Balances & History',
        description: 'Inspect leave balance summaries, upcoming leaves, and conflict calendar.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'leave.approve',
        label: 'Approve Leave Applications',
        description: 'Approve or reject employee leave applications within approval limits.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team',
        hasLimit: true
      },
      {
        action: 'leave.settings',
        label: 'Manage Leave Types & Policies',
        description: 'Configure yearly quotas, carry-forward rules, and gazetted holiday calendars.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'leave.encash',
        label: 'Encash Unutilized Leaves',
        description: 'Submit and approve encashment requests for unutilized annual leave quotas.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'payroll',
    label: 'Payroll & Statutory Compliance',
    subject: 'Payroll',
    description: 'Monthly payroll run, Pakistan FBR tax slabs, EOBI, and bank advice sheets.',
    actions: [
      {
        action: 'payroll.view',
        label: 'View Payslips',
        description: 'View and download branded monthly PDF salary slips and tax certificates.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'payroll.manage',
        label: 'Configure Salary Structures',
        description: 'Maintain basic pay, allowances, deductions, and statutory tax parameters.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'payroll.run',
        label: 'Generate Monthly Payroll Runs',
        description: 'Trigger asynchronous BullMQ payroll engine with live progress tracking.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'payroll.approve',
        label: 'Approve & Release Payroll',
        description: 'Transition payroll runs from Review to Approved and Paid status.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'payroll.export',
        label: 'Export Bank Transfer Sheet',
        description: 'Download standard Pakistani corporate bank transfer advice in Excel format.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'settings',
    label: 'Company Settings',
    subject: 'Setting',
    description: 'Company profile, working hours, late rules, geo-fences, and notification templates.',
    actions: [
      {
        action: 'settings.view',
        label: 'View Company Policies',
        description: 'Read public company policies, working days, and office schedules.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'settings.manage',
        label: 'Modify Global Settings',
        description: 'Update company address, NTN, geo-fences, late penalty rules, and backups.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'organization',
    label: 'Department, Designation & Org Chart',
    subject: 'Organization',
    description: 'Organizational hierarchy, departments, job titles, shift rosters, and reporting lines.',
    actions: [
      {
        action: 'org.view',
        label: 'View Organization & Team Structure',
        description: 'Access company departments, designations, shifts, org chart, and team views.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'all'
      },
      {
        action: 'org.manage',
        label: 'Manage Organization Structures',
        description: 'Create, modify, and delete departments, designations, shifts, and assign heads.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'reports',
    label: 'Executive Reports & Analytics',
    subject: 'Report',
    description: 'Headcount metrics, turnover analytics, payroll cost summaries, and audits.',
    actions: [
      {
        action: 'report.view',
        label: 'View Dashboard Analytics',
        description: 'Inspect executive widgets, KPI cards, and departmental charts.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'report.export',
        label: 'Export Reports (Excel / PDF)',
        description: 'Export attendance, payroll, and workforce reports to spreadsheets or PDFs.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      }
    ]
  },
  {
    module: 'notifications',
    label: 'Notifications & Announcements',
    subject: 'Notification',
    description: 'Real-time alert delivery, user channel preferences, and company/department announcements.',
    actions: [
      {
        action: 'notification.view',
        label: 'View Notifications & Preferences',
        description: 'View in-app notification alerts and update channel preferences.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'notification.manage',
        label: 'Manage Notification Broadcasts',
        description: 'Dispatch organization-wide alerts and operational bulletins.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'announcement.view',
        label: 'View Announcements',
        description: 'Read company and department announcements.',
        allowedScopes: ['own', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'announcement.create',
        label: 'Create Announcements',
        description: 'Publish announcements targeted to department or company.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'announcement.edit',
        label: 'Edit Announcements',
        description: 'Modify existing announcement content and target audience.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'announcement.delete',
        label: 'Delete Announcements',
        description: 'Delete or archive announcements from notice boards.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'announcement.pin',
        label: 'Pin Announcements',
        description: 'Pin high-priority announcements to the top of notice boards.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      }
    ]
  },
  {
    module: 'dashboard',
    label: 'Dashboards & Analytics',
    subject: 'Dashboard',
    description: 'Role-based organizational and personal analytical workspaces.',
    actions: [
      {
        action: 'dashboard.view',
        label: 'View Dashboard',
        description: 'Access role-specific dashboard (Admin, HR, Manager, or Employee).',
        allowedScopes: ['own', 'team', 'all'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'audit',
    label: 'Audit & Compliance Logging',
    subject: 'AuditLog',
    description: 'Forensic inspection of immutable system audit trails and data diffs.',
    actions: [
      {
        action: 'audit.view',
        label: 'View Audit Logs',
        description: 'Access the system audit log screen and inspect state changes.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'audit.analytics',
        label: 'View Audit Analytics',
        description: 'Inspect real-time audit statistics, throughput trends, and security metrics.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'audit.export',
        label: 'Export Audit Records',
        description: 'Download CSV and Excel compliance audit trails.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'loans',
    label: 'Loans & Salary Advances',
    subject: 'Loan',
    description: 'Employee borrowing policies, multi-tier approvals, amortization schedules, and early prepayments.',
    actions: [
      {
        action: 'loan.view',
        label: 'View Loans & Schedules',
        description: 'View loan records and installment schedules within assigned scope.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'loan.create',
        label: 'Apply for Loan / Advance',
        description: 'Submit an emergency advance or monthly installment loan request.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'loan.recommend',
        label: 'Recommend Loan Applications',
        description: 'Department Manager review and recommend team member requests.',
        allowedScopes: ['team', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'loan.approve',
        label: 'Approve & Disburse Loans',
        description: 'HR Manager and Super Admin final authorization and disbursement trigger.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'loan.prepay',
        label: 'Record Early Repayment & Settle',
        description: 'Record lump-sum cash/bank early prepayment to amortize loan early.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'loan.settings',
        label: 'Configure Loan Limits & Policies',
        description: 'Configure borrowing salary multipliers, interest, and maximum tenure.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'expenses',
    label: 'Expense Claims',
    subject: 'Expense',
    description: 'Corporate out-of-pocket expense reimbursement, receipt audit, multi-tier approvals, and payroll settlements.',
    actions: [
      {
        action: 'expense.view',
        label: 'View Expense Claims',
        description: 'View personal, team, or organization-wide expense claims and receipts.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'expense.create',
        label: 'Submit Expense Claim',
        description: 'Submit legitimate business expenses with mandatory receipts.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'expense.approve',
        label: 'Approve & Review Expenses',
        description: 'Review, recommend, or approve expense claims within authorized monetary limits.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'expense.reimburse',
        label: 'Execute Expense Reimbursement',
        description: 'Process and disburse verified expense reimbursements via direct transfer or payroll.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'expense.settings',
        label: 'Manage Expense Categories & Limits',
        description: 'Create and configure corporate expense categories, policy limits, and receipt mandates.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  }
,
  {
    module: 'assets',
    label: 'Asset Management',
    subject: 'Asset',
    description: 'Hardware inventory, custodian lifecycle, software licenses, maintenance and repair tracking.',
    actions: [
      {
        action: 'asset.view',
        label: 'View Assets',
        description: 'View corporate asset registry, specs, and custody history.',
        allowedScopes: ['own', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'asset.create',
        label: 'Register New Asset',
        description: 'Add physical hardware or software licenses to the company asset register.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'asset.manage',
        label: 'Manage Assets & Repairs',
        description: 'Update specs, manage repairs, retire equipment, and approve requisitions.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'asset.assign',
        label: 'Assign & Recover Custody',
        description: 'Assign company assets to employees and process returns with condition logging.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'asset.request',
        label: 'Requisition Equipment',
        description: 'Request hardware or software: for yourself (own), your department (department) or anyone (all).',
        allowedScopes: ['own', 'department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'asset.issue',
        label: 'Report Defect / Damage',
        description: 'Log malfunctions and maintenance requests for assigned equipment.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'onboarding',
    label: 'Onboarding & Offboarding Lifecycle',
    subject: 'Checklist',
    description: 'Employee onboarding checklists, task assignments, resignations, exit clearances, and service letters.',
    actions: [
      {
        action: 'onboard.view',
        label: 'View Onboarding Checklists',
        description: 'View active onboarding workflows, checklist items, and assigned tasks.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'onboard.manage',
        label: 'Manage Onboarding Templates & Orchestration',
        description: 'Create checklist templates, assign tasks, and trigger welcome emails.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'resignation.submit',
        label: 'Submit Resignation',
        description: 'Submit formal resignation with proposed last working day and transition notes.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'offboard.view',
        label: 'View Offboarding & Resignations',
        description: 'Inspect employee resignations, exit checklists, and clearance status.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'offboard.manage',
        label: 'Manage Offboarding, Decisions & Letters',
        description: 'Accept resignations, approve exit clearances, and generate relieving letters.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      }
    ]
  },
  {
    module: 'performance',
    label: 'Performance & Appraisal',
    subject: 'Performance',
    description: 'KPI templates, review cycles, goals/OKRs, self/manager appraisals, 360 peer feedback, and salary revision linkage.',
    actions: [
      {
        action: 'performance.template.view',
        label: 'View KPI Templates',
        description: 'View designation-wise KPI master templates.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'performance.template.manage',
        label: 'Manage KPI Templates',
        description: 'Author, modify, and delete KPI master templates.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'performance.cycle.view',
        label: 'View Review Cycles',
        description: 'View appraisal review cycles and deadlines.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'performance.cycle.manage',
        label: 'Manage Review Cycles',
        description: 'Create, launch, track, and close appraisal review cycles.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'performance.review.view',
        label: 'View Performance Reviews',
        description: 'Inspect appraisal review instances and historical scores.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'performance.review.submit',
        label: 'Submit Self / Manager Appraisal',
        description: 'Submit self-reviews, goals/OKRs, and manager evaluation ratings.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'performance.review.finalize',
        label: 'Finalize Appraisal & Increment',
        description: 'Approve final performance ratings and dispatch salary revision draft to M9 Payroll.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'performance.peer.manage',
        label: 'Manage & Submit 360 Peer Feedback',
        description: 'Request 360 degree peer feedback and submit confidential peer evaluations.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'projects',
    label: 'Projects & Timesheets',
    subject: 'Project',
    description: 'Client portfolio, project charters, member assignments, weekly timesheets, utilization, and profitability.',
    actions: [
      {
        action: 'team.view',
        label: 'View Teams & Rosters',
        description: 'View functional team charters, leaders, and member rosters according to scope.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'team.manage',
        label: 'Manage Teams, Leaders & Members',
        description: 'Create, edit, archive teams, assign team leaders, and manage member rosters.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'project.view',
        label: 'View Projects & Clients',
        description: 'View corporate clients and project charters according to scope.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'project.manage',
        label: 'Manage Projects, Clients & Team Members',
        description: 'Create, edit, archive projects, manage client profiles, and assign project members.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'task.view',
        label: 'View Tasks & Subtasks',
        description: 'View project tasks, checklists, and assignees according to scope.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'task.manage',
        label: 'Manage Tasks, Subtasks & Assignments',
        description: 'Create, edit, reassign, approve, and delete tasks and subtask checklists.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'attachment.upload',
        label: 'Upload Attachments',
        description: 'Upload files and documents to teams, projects, tasks, and subtasks.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'attachment.manage',
        label: 'Manage & Delete Attachments',
        description: 'Manage, version, and delete uploaded attachments across teams, projects, and tasks.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'comment.create',
        label: 'Create Comments & Discussions',
        description: 'Post comments, reply in threads, and mention teammates in project and task discussions.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'comment.delete',
        label: 'Delete Comments',
        description: 'Delete discussion comments and replies.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'timesheet.log',
        label: 'Log & Submit Timesheets',
        description: 'Log daily hours, draft weekly entries, and submit timesheets for approval.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'timesheet.approve',
        label: 'Approve or Reject Subordinate Timesheets',
        description: 'Review submitted weekly timesheets and approve or reject with comments.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'timesheet.compliance',
        label: 'Manage Timesheet Compliance & Reminders',
        description: 'Track missing weekly timesheets and trigger compliance reminders.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'all'
      },
      {
        action: 'report.utilization',
        label: 'View Billable Utilization Telemetry',
        description: 'Inspect billable versus non-billable utilization rates.',
        allowedScopes: ['own', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'report.profitability',
        label: 'View Project Cost & Profitability',
        description: 'Executive project financial analytics, gross margins, and salary-derived labor costs.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'recruitment',
    label: 'Recruitment & AI Screening',
    subject: 'Recruitment',
    description: 'Job requisitions, public openings, candidate applications, AI resume screening, Kanban stages, interviews, offer letters, and hiring.',
    actions: [
      {
        action: 'recruitment.requisition.create',
        label: 'Create Job Requisitions',
        description: 'Raise headcount requests for approval with salary bands and criteria.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'recruitment.requisition.view',
        label: 'View Job Requisitions',
        description: 'Inspect pending and decided job requisitions.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'recruitment.requisition.decide',
        label: 'Approve or Reject Requisitions',
        description: 'Executive decision-making on headcount requests and salary authorizations.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'recruitment.job.view',
        label: 'View Job Openings',
        description: 'Browse internal and published job positions.',
        allowedScopes: ['own', 'department', 'all'],
        defaultScope: 'all'
      },
      {
        action: 'recruitment.job.manage',
        label: 'Manage Job Openings',
        description: 'Create, edit, publish, close, or archive job postings.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'recruitment.candidate.view',
        label: 'View Candidates & Resumes',
        description: 'Inspect candidate profiles, CV attachments, and stage timelines.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'recruitment.candidate.screen',
        label: 'Run AI Candidate Screening',
        description: 'Trigger AI resume parsing, score calculation, and fit reasoning.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'recruitment.candidate.stage',
        label: 'Update Candidate Stage',
        description: 'Transition candidates across Kanban stages or reject applications.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'recruitment.interview.manage',
        label: 'Schedule & Manage Interviews',
        description: 'Book interview rounds, assign panel members, and manage meeting links.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'department'
      },
      {
        action: 'recruitment.interview.evaluate',
        label: 'Submit Interview Scorecards',
        description: 'Submit technical, communication, cultural ratings and hiring recommendations.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'recruitment.offer.manage',
        label: 'Generate & Issue Offer Letters',
        description: 'Configure compensation packages and issue formal PDF offer letters.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'recruitment.offer.view',
        label: 'View & Download Offer Letters',
        description: 'Inspect issued employment offers and download signed PDFs.',
        allowedScopes: ['team', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'recruitment.hire',
        label: 'Execute One-Click Candidate Hire',
        description: 'Convert candidate into active Employee (M3) and initiate onboarding (M18).',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'recruitment.referral.submit',
        label: 'Submit Employee Referrals',
        description: 'Submit peer candidate applications and track internal referral status.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      }
    ]
  },
  {
    module: 'chatbot',
    label: 'HR Chatbot & Virtual Assistant',
    subject: 'Chatbot',
    description: 'AI-assisted conversational HR portal, policy handbook Q&A, and personal HR queries.',
    actions: [
      {
        action: 'chatbot.use',
        label: 'Access HR Chatbot Widget',
        description: 'Send conversational queries regarding policies and personal HR records.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'chatbot.manage',
        label: 'Configure Chatbot System & Limits',
        description: 'Global on/off toggle, rate limits, and LLM configuration.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'chatbot.policy.manage',
        label: 'Manage Policy Documents & Handbooks',
        description: 'Upload, update, and remove company policy files for chatbot grounding.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'chatbot.unanswered.manage',
        label: 'Manage Unanswered Chatbot Questions',
        description: 'Inspect escalated employee queries, provide answers, and resolve escalation tickets.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'attrition',
    label: 'Attrition Prediction',
    subject: 'Attrition',
    description: 'Weekly flight risk scoring, department retention trends, and HR intervention action notes.',
    actions: [
      {
        action: 'attrition.view',
        label: 'View Attrition Risk Scores & Analytics',
        description: 'Inspect employee flight risk scores, contributing factors, and department trends.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'attrition.manage',
        label: 'Manage Attrition Scoring & Action Notes',
        description: 'Trigger on-demand risk recalculation and record employee retention intervention notes.',
        allowedScopes: ['team', 'department', 'all'],
        defaultScope: 'team'
      }
    ]
  },
  {
    module: 'rewards',
    label: 'Rewards, Celebrations & Surveys',
    subject: 'Rewards',
    description: 'Employee recognition, Employee of the Month cycles, peer kudos, milestones, and pulse surveys.',
    actions: [
      {
        action: 'rewards.view',
        label: 'View Rewards, Kudos & Celebrations',
        description: 'Access award cycles, peer recognition wall, celebration milestones, and available surveys.',
        allowedScopes: ['own', 'team', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'rewards.nominate',
        label: 'Nominate Employee of the Month',
        description: 'Nominate team members for monthly award cycles with citations.',
        allowedScopes: ['team', 'all'],
        defaultScope: 'team'
      },
      {
        action: 'rewards.vote',
        label: 'Vote in Award Cycles',
        description: 'Cast single ballot vote for shortlisted monthly award candidates.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'rewards.kudos',
        label: 'Give Kudos & React',
        description: 'Send peer appreciation posts with recognition badges and like colleagues posts.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'rewards.respond',
        label: 'Respond to Surveys',
        description: 'Complete and submit company pulse surveys and polls.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'rewards.manage',
        label: 'Manage Rewards & Surveys',
        description: 'Create award cycles, announce winners, design pulse surveys, and view detailed response analytics.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'feedback',
    label: 'Anonymous Feedback & Grievance',
    subject: 'Feedback',
    description: 'Anonymous suggestions, formal grievance investigation, harassment committee channel, and case tracking.',
    actions: [
      {
        action: 'feedback.submit',
        label: 'Submit Feedback & Grievances',
        description: 'Submit open suggestions or grievances anonymously or by name.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'feedback.manage',
        label: 'Manage General Grievances',
        description: 'Investigate, add notes, and resolve general grievances and suggestions.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'grievance.committee',
        label: 'Inquiry Committee Access (Harassment)',
        description: 'Exclusive quarantined access to review, investigate, and resolve harassment complaints.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'feedback.escalate',
        label: 'Escalate Grievance to Executive',
        description: 'Escalate complex or blocked grievances to the Super Admin.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'chat',
    label: 'Internal Chat & Team Messaging',
    subject: 'Chat',
    description: 'Peer-to-peer 1-on-1 chats, group channels, automated department channels, and communication moderation.',
    actions: [
      {
        action: 'chat.access',
        label: 'Access Internal Chat & Send Messages',
        description: 'Participate in direct 1-on-1 chats, group conversations, and department channels.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'chat.create_group',
        label: 'Create & Manage Custom Groups',
        description: 'Create multi-user groups and manage group participants.',
        allowedScopes: ['own', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'chat.archive',
        label: 'Archive & Moderate Channels',
        description: 'Lock or archive channels into read-only mode (Super Admin).',
        allowedScopes: ['all'],
        defaultScope: 'all'
      }
    ]
  },
  {
    module: 'policies',
    label: 'Company Policies & Compliance',
    subject: 'Policy',
    description: 'Corporate handbooks, SOPs, semantic version control, review approval workflows, and employee legal acknowledgements.',
    actions: [
      {
        action: 'policy.view',
        label: 'View Applicable Company Policies',
        description: 'Read published corporate policies applicable to user department and role.',
        allowedScopes: ['own', 'department', 'all'],
        defaultScope: 'own'
      },
      {
        action: 'policy.create',
        label: 'Draft & Propose Policies',
        description: 'Create new draft policies and author proposed revisions.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'policy.edit',
        label: 'Edit Draft Policies',
        description: 'Modify policy drafts and revision metadata.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'policy.delete',
        label: 'Delete & Archive Policies',
        description: 'Soft-delete drafts or archive obsolete published policies.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'policy.manage',
        label: 'Manage Policy Categories & Classifications',
        description: 'Create, update, and manage dynamic policy category taxonomies.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'policy.approve',
        label: 'Review & Approve Policy Proposals',
        description: 'Approve or reject submitted policy proposals with review feedback.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'policy.publish',
        label: 'Publish Policies & Dispatch Alerts',
        description: 'Publish approved policies and trigger workforce acknowledgement mandates.',
        allowedScopes: ['all'],
        defaultScope: 'all'
      },
      {
        action: 'policy.acknowledge',
        label: 'Sign & Acknowledge Policies',
        description: 'Legally sign and submit digital employee policy acknowledgement receipts.',
        allowedScopes: ['own'],
        defaultScope: 'own'
      },
      {
        action: 'policy.track',
        label: 'Track Compliance & View Acknowledgement Rosters',
        description: 'View compliance rates, employee sign-off records, and export audit sheets.',
        allowedScopes: ['department', 'all'],
        defaultScope: 'all'
      }
    ]
  }
];

/**
 * Module Categories taxonomy for high-level organization
 */
export const MODULE_CATEGORIES = [
  {
    id: 'core_hr',
    label: 'Core HR & Organization',
    modules: ['auth', 'roles', 'employees', 'organization', 'settings']
  },
  {
    id: 'time_attendance',
    label: 'Time & Attendance',
    modules: ['attendance', 'leaves']
  },
  {
    id: 'payroll_finance',
    label: 'Payroll & Finance',
    modules: ['payroll', 'loans', 'expenses']
  },
  {
    id: 'talent_ops',
    label: 'Talent & Operations',
    modules: [
      'assets',
      'onboarding',
      'performance',
      'projects',
      'recruitment',
      'rewards',
      'feedback',
      'attrition',
      'chatbot'
    ]
  },
  {
    id: 'governance_comms',
    label: 'Governance & Communications',
    modules: ['chat', 'notifications', 'policies', 'reports', 'dashboard', 'audit']
  }
];

/**
 * Helper to retrieve flattened list of all valid action identifiers
 */
export const ALL_ACTION_IDS = PERMISSIONS_CATALOGUE.flatMap((mod) =>
  mod.actions.map((act) => act.action)
);

/**
 * Complete flattened array of all action objects enriched with parent module and subject
 */
export const ALL_ACTIONS_LIST = PERMISSIONS_CATALOGUE.flatMap((mod) =>
  mod.actions.map((act) => ({
    ...act,
    module: mod.module,
    moduleLabel: mod.label,
    subject: mod.subject
  }))
);

/**
 * Map of module names to their respective action identifiers
 */
export const ACTIONS_BY_MODULE_MAP = Object.fromEntries(
  PERMISSIONS_CATALOGUE.map((mod) => [
    mod.module,
    mod.actions.map((act) => act.action)
  ])
);

/**
 * Fast O(1) lookup dictionary of action identifier to its complete metadata
 */
export const ACTION_METADATA_MAP = Object.fromEntries(
  ALL_ACTIONS_LIST.map((act) => [act.action, act])
);

/**
 * Fast O(1) lookup dictionary of action identifier to its default data scope
 */
export const GET_DEFAULT_SCOPES_MAP = Object.fromEntries(
  ALL_ACTIONS_LIST.map((act) => [act.action, act.defaultScope || act.allowedScopes?.[0] || 'all'])
);
