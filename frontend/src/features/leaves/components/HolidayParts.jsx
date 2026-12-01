/**
 * @file HolidayParts.jsx
 * @description Shared pieces for the Public Holidays module: type colours, date stamp and
 * "in N days" helper, so the page, cards, dialogs and modal all read the same way.
 * Holiday dates are stored at UTC midnight, so every format uses timeZone 'UTC'.
 */

import React from 'react';
import { Flag, Sparkles, Lock, Moon } from 'lucide-react';
import { cn } from '../../../lib/utils.js';

export const HOLIDAY_TYPES = {
  gazetted: {
    label: 'Gazetted',
    hint: 'Official day off for everyone',
    icon: Flag,
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    pick: 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-2 ring-emerald-500/15'
  },
  optional: {
    label: 'Optional',
    hint: 'Cultural or religious observance',
    icon: Sparkles,
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    pick: 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-2 ring-amber-500/15'
  },
  restricted: {
    label: 'Restricted',
    hint: 'Only some teams or offices',
    icon: Lock,
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
    pick: 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-2 ring-sky-500/15'
  }
};

export const formatHolidayDate = (date, opts = { day: '2-digit', month: 'short', year: 'numeric' }) =>
  date ? new Date(date).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' }) : '—';

export const weekdayOf = (date, style = 'long') =>
  date ? new Date(date).toLocaleDateString('en-US', { weekday: style, timeZone: 'UTC' }) : '';

/** Whole days from today (local calendar day) to the holiday (UTC calendar day). */
export const daysUntil = (date) => {
  if (!date) return null;
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local
  const target = new Date(date).toISOString().slice(0, 10);
  return Math.round((Date.parse(target) - Date.parse(today)) / 86_400_000);
};

export const whenLabel = (date) => {
  const d = daysUntil(date);
  if (d === null) return '';
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d > 1) return `In ${d} days`;
  return 'Passed';
};

export function HolidayTypeBadge({ type, className }) {
  const meta = HOLIDAY_TYPES[type] || HOLIDAY_TYPES.gazetted;
  const Icon = meta.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap', meta.badge, className)}>
      <Icon className="w-3 h-3" />
      {meta.label}
    </span>
  );
}

export function LunarBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60"
      title="Date depends on moon sighting"
    >
      <Moon className="w-3 h-3" />
      Lunar
    </span>
  );
}

/** Tear-off calendar stamp: month, day number, weekday. */
export function DateStamp({ date, muted = false, size = 'md' }) {
  const big = size === 'lg';
  return (
    <div
      className={cn(
        'shrink-0 rounded-xl border overflow-hidden flex flex-col items-center bg-white dark:bg-slate-900',
        big ? 'w-16' : 'w-12',
        muted ? 'border-slate-200 dark:border-slate-700 opacity-70' : 'border-emerald-200 dark:border-emerald-800/60'
      )}
    >
      <span
        className={cn(
          'w-full text-center font-bold text-white leading-none',
          big ? 'text-[11px] py-1' : 'text-[9px] py-0.5',
          muted ? 'bg-slate-400 dark:bg-slate-600' : 'bg-[#00C471]'
        )}
      >
        {formatHolidayDate(date, { month: 'short' })}
      </span>
      <span className={cn('font-extrabold tabular-nums text-slate-900 dark:text-white leading-none', big ? 'text-2xl pt-1.5' : 'text-lg pt-1')}>
        {formatHolidayDate(date, { day: '2-digit' })}
      </span>
      <span className={cn('text-slate-500 dark:text-slate-400 leading-none', big ? 'text-[11px] pt-1 pb-1.5' : 'text-[10px] pt-0.5 pb-1')}>
        {weekdayOf(date, 'short')}
      </span>
    </div>
  );
}

/** Compact summary used inside archive / restore / delete dialogs. */
export function HolidaySummary({ holiday }) {
  if (!holiday) return null;
  return (
    <div className="flex items-center gap-3">
      <DateStamp date={holiday.date} muted={holiday.isActive === false} />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{holiday.name}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {weekdayOf(holiday.date)}, {formatHolidayDate(holiday.date)}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <HolidayTypeBadge type={holiday.type} />
          {holiday.isLunar && <LunarBadge />}
        </div>
      </div>
    </div>
  );
}
