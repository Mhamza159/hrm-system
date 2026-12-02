/**
 * @file assetParts.jsx
 * @description Shared pieces of the Assets screens: type icons and labels, the status pill, the
 * printed-label style asset tag, condition and issue labels, warranty / licence state and money.
 * Generic controls (dialog, fields, motion) come from components/common/kit.jsx.
 */

import React from 'react';
import { Cpu, KeyRound, Laptop, Monitor, Network, Package, Printer, Smartphone, Tablet } from 'lucide-react';
import { cn } from '../../../lib/utils.js';

export const pkr = (paisa) => `PKR ${Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK')}`;
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const personName = (emp) => emp?.name || [emp?.firstName, emp?.lastName].filter(Boolean).join(' ') || 'Employee';

export const TYPES = {
  laptop: { label: 'Laptop', icon: Laptop },
  desktop: { label: 'Desktop', icon: Cpu },
  monitor: { label: 'Monitor', icon: Monitor },
  smartphone: { label: 'Smartphone', icon: Smartphone },
  tablet: { label: 'Tablet', icon: Tablet },
  printer: { label: 'Printer', icon: Printer },
  network_device: { label: 'Network device', icon: Network },
  software_license: { label: 'Software licence', icon: KeyRound },
  other: { label: 'Other', icon: Package }
};
export const typeLabel = (t) => TYPES[t]?.label || t;

const TONE = {
  teal: 'bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:ring-teal-900/60',
  blue: 'bg-blue-50 text-blue-800 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/60',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900/60',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
  red: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900/60',
  violet: 'bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900/60',
  emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-[#00C471]/10 dark:text-emerald-300 dark:ring-[#00C471]/30'
};
const DOT = { teal: 'bg-teal-500', blue: 'bg-blue-500', amber: 'bg-amber-500', slate: 'bg-slate-400', red: 'bg-red-500', violet: 'bg-violet-500', emerald: 'bg-[#00C471]' };

export const STATUS = {
  available: { label: 'In store', tone: 'teal' },
  assigned: { label: 'With employee', tone: 'blue' },
  under_repair: { label: 'In repair', tone: 'amber' },
  retired: { label: 'Retired', tone: 'slate' },
  lost: { label: 'Lost', tone: 'red' }
};
export const REQUEST_STATUS = {
  pending: { label: 'Waiting for HR', tone: 'violet' },
  approved: { label: 'Allocated', tone: 'emerald' },
  allocated: { label: 'Allocated', tone: 'emerald' },
  rejected: { label: 'Declined', tone: 'red' },
  cancelled: { label: 'Withdrawn', tone: 'slate' }
};

export function Pill({ meta, className }) {
  const m = meta || { label: '—', tone: 'slate' };
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', TONE[m.tone], className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', DOT[m.tone])} aria-hidden="true" />
      {m.label}
    </span>
  );
}
export const AssetStatus = ({ status, className }) => <Pill meta={STATUS[status]} className={className} />;
export const RequestStatus = ({ status, className }) => <Pill meta={REQUEST_STATUS[status]} className={className} />;

/** The asset tag as it looks on the sticker: monospace, with a punched hole. */
export function AssetTag({ tag, className }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-slate-800 dark:border-slate-600 dark:bg-[#0A110D] dark:text-slate-200', className)}>
      <span className="h-1.5 w-1.5 rounded-full border border-slate-400 dark:border-slate-500" aria-hidden="true" />
      {tag}
    </span>
  );
}

export function TypeIcon({ type, size = 'md', className }) {
  const Icon = TYPES[type]?.icon || Package;
  const box = { sm: 'h-8 w-8', md: 'h-10 w-10', lg: 'h-12 w-12' }[size];
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300', box, className)} aria-hidden="true">
      <Icon className={size === 'lg' ? 'h-6 w-6' : 'h-4 w-4'} />
    </span>
  );
}

export const CONDITION = {
  new: 'Brand new',
  good: 'Good',
  fair: 'Fair, normal wear',
  damaged: 'Damaged',
  unusable: 'Unusable'
};

export const ISSUE_TYPES = {
  hardware_failure: 'Hardware failure',
  screen_damage: 'Screen damage',
  battery_problem: 'Battery problem',
  software_license: 'Software or licence',
  keyboard_trackpad: 'Keyboard or trackpad',
  network_wifi: 'Network or Wi-Fi',
  other: 'Something else'
};
export const SEVERITY = {
  low: { label: 'Low', hint: 'Cosmetic, a minor annoyance', tone: 'slate' },
  medium: { label: 'Medium', hint: 'I can work around it', tone: 'amber' },
  high: { label: 'High', hint: 'It badly slows my work', tone: 'red' },
  critical: { label: 'Critical', hint: 'It does not work at all', tone: 'red' }
};
export const ISSUE_STATUS = {
  open: { label: 'Reported', tone: 'violet' },
  in_review: { label: 'Being looked at', tone: 'amber' },
  resolved: { label: 'Resolved', tone: 'emerald' }
};
export const PRIORITY = {
  low: { label: 'Low', tone: 'slate' },
  medium: { label: 'Medium', tone: 'blue' },
  high: { label: 'High', tone: 'amber' },
  urgent: { label: 'Urgent', tone: 'red' }
};

export const HISTORY = {
  created: 'Added to the register',
  assigned: 'Handed over',
  returned: 'Returned to store',
  repair_sent: 'Sent for repair',
  repair_completed: 'Back from repair',
  retired: 'Retired',
  lost: 'Marked lost',
  reinstated: 'Back in service',
  restored: 'Restored from archive',
  issue_resolved: 'Issue resolved'
};

/** Days until a date (negative when past), or null. */
export const daysUntil = (d) => (d ? Math.ceil((new Date(d) - new Date()) / 86400000) : null);

/** Warranty or licence state as a short label and tone. */
export function coverState(date) {
  const d = daysUntil(date);
  if (d === null) return null;
  if (d < 0) return { label: `Expired ${day(date)}`, tone: 'red' };
  if (d <= 30) return { label: `Ends in ${d} day${d === 1 ? '' : 's'}`, tone: 'amber' };
  return { label: `Until ${day(date)}`, tone: 'slate' };
}
export const CoverPill = ({ date }) => {
  const s = coverState(date);
  return s ? <Pill meta={s} /> : <span className="text-xs text-slate-400">—</span>;
};

/** Spec line like "Core i7, 16 GB, 512 GB, Windows 11". */
export const specLine = (s = {}) => [s.processor, s.ramGb && `${s.ramGb} GB RAM`, s.storageGb && `${s.storageGb} GB`, s.os].filter(Boolean).join(', ');
