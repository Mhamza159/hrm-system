/**
 * @file lifecycleKit.jsx
 * @description Shared vocabulary for the lifecycle pages: status and category metadata, chips,
 * date helpers and the employee identity cell. Pages import from here so every screen names and
 * colours the same state the same way.
 */

import { Monitor, Users, Wallet, Building2, ShieldCheck } from 'lucide-react';
import { Chip } from '../../projects/components/projectParts.jsx';
import { Avatar } from '../../../components/common/kit.jsx';

/* --------------------------------------------------------------- statuses */

export const CHECKLIST_STATUS = {
  pending: { label: 'Not started', tone: 'slate' },
  in_progress: { label: 'In progress', tone: 'blue' },
  completed: { label: 'Completed', tone: 'emerald' },
  cancelled: { label: 'Cancelled', tone: 'zinc' }
};

export const RESIGNATION_STATUS = {
  submitted: { label: 'Under review', tone: 'amber' },
  accepted: { label: 'Accepted', tone: 'emerald' },
  rejected: { label: 'Not accepted', tone: 'rose' },
  withdrawn: { label: 'Withdrawn', tone: 'zinc' }
};

export const RESIGNATION_REASONS = {
  better_opportunity: 'Better opportunity',
  career_change: 'Career change',
  higher_education: 'Higher education',
  personal_reasons: 'Personal reasons',
  relocation: 'Relocation',
  health_reasons: 'Health reasons',
  other: 'Other'
};

export const EXIT_RATINGS = {
  cultureRating: 'Culture',
  managementRating: 'Management',
  compensationRating: 'Compensation',
  workLifeBalanceRating: 'Work-life balance',
  careerGrowthRating: 'Career growth'
};

/** Clearance and task categories, in the order the clearance board shows them */
export const CATEGORIES = {
  it: { label: 'IT', long: 'IT and assets', icon: Monitor, tone: 'blue' },
  department: { label: 'Department', long: 'Department handover', icon: Users, tone: 'violet' },
  finance: { label: 'Finance', long: 'Finance and claims', icon: Wallet, tone: 'amber' },
  admin: { label: 'Admin', long: 'Admin and facilities', icon: Building2, tone: 'slate' },
  hr: { label: 'HR', long: 'HR and payroll', icon: ShieldCheck, tone: 'emerald' }
};
export const CATEGORY_ORDER = ['it', 'department', 'finance', 'admin', 'hr'];

export const ASSIGNEES = {
  employee: 'Employee',
  manager: 'Manager',
  hr: 'HR',
  it_admin: 'IT admin'
};

export const ChecklistStatusChip = ({ status }) => <Chip meta={CHECKLIST_STATUS[status] || { label: status, tone: 'slate' }} />;
export const ResignationStatusChip = ({ status }) => <Chip meta={RESIGNATION_STATUS[status] || { label: status, tone: 'slate' }} />;

export function CategoryChip({ category }) {
  const c = CATEGORIES[category];
  if (!c) return <Chip>{category}</Chip>;
  const Icon = c.icon;
  return (
    <Chip meta={c} className="gap-1">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {c.label}
    </Chip>
  );
}

/* ------------------------------------------------------------------ dates */

const DAY = 86400000;
const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const daysUntil = (d) => (d ? Math.round((startOfDay(d) - startOfDay(new Date())) / DAY) : null);

/** "Due in 3 days" / "Due today" / "4 days overdue", with a tone for the chip */
export function dueInfo(date, done = false) {
  if (!date) return { label: 'No due date', tone: 'slate' };
  if (done) return { label: `Due ${fmtDate(date)}`, tone: 'slate' };
  const n = daysUntil(date);
  if (n < 0) return { label: `${-n} day${n === -1 ? '' : 's'} overdue`, tone: 'rose' };
  if (n === 0) return { label: 'Due today', tone: 'amber' };
  if (n <= 3) return { label: `Due in ${n} day${n === 1 ? '' : 's'}`, tone: 'amber' };
  return { label: `Due ${fmtDate(date)}`, tone: 'slate' };
}

/* --------------------------------------------------------------- identity */

/** Populated employee (employeeId) → name, code, avatar, department and designation */
export const empInfo = (emp) => ({
  _id: emp?._id,
  name: emp?.name || 'Unknown employee',
  code: emp?.employeeCode || '',
  avatar: emp?.avatar || '',
  email: emp?.email || '',
  department: emp?.departmentId?.name || '',
  designation: emp?.designationId?.title || '',
  manager: emp?.managerId?.name || ''
});

export function PersonCell({ employee, sub, size = 'md' }) {
  const p = empInfo(employee);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={p.name} src={p.avatar} size={size} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{p.name}</p>
        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
          {sub ?? ([p.designation, p.department].filter(Boolean).join(', ') || p.code)}
        </p>
      </div>
    </div>
  );
}
