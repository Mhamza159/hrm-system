/**
 * @file clearanceParts.jsx
 * @description Pieces shared by the exit clearance list and its detail modal: exit type and
 * settlement chips, the last-working-day helpers, the per-category clearance strip and the HR check.
 */

import { useSelector } from 'react-redux';
import { CheckCircle2 } from 'lucide-react';
import { Chip } from '../../projects/components/projectParts.jsx';
import { CATEGORIES, CATEGORY_ORDER, daysUntil } from './lifecycleKit.jsx';

export const EXIT_TYPE = {
  resignation: { label: 'Resignation', tone: 'violet' },
  termination: { label: 'Termination', tone: 'rose' }
};
export const ExitTypeChip = ({ type }) => <Chip meta={EXIT_TYPE[type] || EXIT_TYPE.resignation} />;

export const SETTLEMENT_STATUS = {
  draft: { label: 'Draft', tone: 'slate' },
  pending_approval: { label: 'Awaiting approval', tone: 'amber' },
  approved: { label: 'Approved', tone: 'blue' },
  paid: { label: 'Paid', tone: 'emerald' },
  on_hold: { label: 'On hold', tone: 'rose' },
  cancelled: { label: 'Cancelled', tone: 'zinc' }
};

/** Last working day: the checklist's own date, else the accepted resignation's */
export const lwdOf = (c) => c?.lastWorkingDay || c?.resignationId?.officialLastWorkingDay || c?.resignationId?.intendedLastWorkingDay || null;

/** "5 days left" / "Leaves today" / "Left 3 days ago" chip; open clearances only get a warning tone */
export function DaysLeftChip({ date, open = true }) {
  const n = daysUntil(date);
  if (n == null) return null;
  const label = n > 0 ? `${n} day${n === 1 ? '' : 's'} left` : n === 0 ? 'Leaves today' : `Left ${-n} day${n === -1 ? '' : 's'} ago`;
  const tone = !open ? 'slate' : n < 0 ? 'rose' : n <= 7 ? 'amber' : 'slate';
  return <Chip meta={{ label, tone }} />;
}

/** Categories that have tasks, in board order, with done / total counts */
export const categorySummary = (tasks = []) =>
  CATEGORY_ORDER.map((key) => {
    const list = tasks.filter((t) => t.category === key);
    return { key, total: list.length, done: list.filter((t) => t.completed).length };
  }).filter((c) => c.total > 0);

/** One pill per clearance category: green with a tick when signed off, neutral while pending */
export function ClearanceStrip({ tasks }) {
  const cats = categorySummary(tasks);
  if (!cats.length) return <p className="text-xs text-slate-500 dark:text-slate-400">No clearance tasks yet</p>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Clearance by category">
      {cats.map((c) => {
        const meta = CATEGORIES[c.key];
        const Icon = meta.icon;
        const done = c.done === c.total;
        return (
          <li
            key={c.key}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              done
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300'
            }`}
            title={`${meta.long}: ${c.done} of ${c.total} done`}
          >
            {done ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <Icon className="h-3 w-3" aria-hidden="true" />}
            {meta.label}
            <span className="sr-only">{done ? 'signed off' : `pending, ${c.done} of ${c.total} done`}</span>
            {!done && <span className="tabular-nums opacity-70">{c.done}/{c.total}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** HR Manager or Super Admin: the all-scope roles for offboarding */
export function useIsHR() {
  const user = useSelector((s) => s.auth.user);
  return Boolean(user?.roles?.some((r) => ['Super Admin', 'HR Manager'].includes(typeof r === 'string' ? r : r?.name)));
}
