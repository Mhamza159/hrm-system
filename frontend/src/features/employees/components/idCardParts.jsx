/**
 * @file idCardParts.jsx
 * @description Shared ID card bits: the validity state chip (icon + text, never colour alone) and date format.
 */

import React from 'react';
import { ShieldCheck, Clock, ShieldAlert, Ban } from 'lucide-react';

export const fmtCardDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const daysLeft = (d) => Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);

const STATES = {
  valid: {
    icon: ShieldCheck,
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-[#00C471] dark:border-emerald-800/60',
    text: (d) => `Valid until ${fmtCardDate(d)}`
  },
  expiring: {
    icon: Clock,
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    text: (d) => {
      const n = daysLeft(d);
      return n <= 0 ? 'Expires today' : `Expires in ${n} day${n === 1 ? '' : 's'}`;
    }
  },
  expired: {
    icon: ShieldAlert,
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    text: (d) => `Expired on ${fmtCardDate(d)}`
  },
  revoked: {
    icon: Ban,
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/5 dark:text-slate-300 dark:border-[#1A3125]',
    text: () => 'Not valid'
  }
};

export function IdCardStateChip({ state = 'valid', validUntil, className = '' }) {
  const s = STATES[state] || STATES.valid;
  const Icon = s.icon;
  return (
    <span
      className={`inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1 text-[11px] font-semibold ${s.cls} ${className}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {s.text(validUntil)}
    </span>
  );
}
