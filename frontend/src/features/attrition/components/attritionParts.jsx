/**
 * @file attritionParts.jsx
 * @description Shared pieces for the Attrition pages: risk level meta (colour + icon + label, never colour
 * alone), RiskBadge, ScoreBar, Sparkline, ChangeDelta, signal labels, access hook and the page header.
 * Risk steps were checked for normal and simulated colour-blind separation (OKLab): adjacent levels stay apart in
 * light and dark; levels always carry an icon and label too, since Low/High sit close under protanopia.
 */

import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { motion, useReducedMotion } from 'motion/react';
import { ShieldCheck, AlertTriangle, Flame, DoorOpen, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';
import { usePermission } from '../../../hooks/usePermission.js';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { motionTokens } from '../../../lib/motion.js';

const cn = (...c) => c.filter(Boolean).join(' ');

export const RISK_LEVELS = ['Low', 'Medium', 'High', 'Leaving'];

export const RISK = {
  Low: { label: 'Low', icon: ShieldCheck, light: '#0a8f55', dark: '#00C471', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20' },
  Medium: { label: 'Medium', icon: AlertTriangle, light: '#e3a008', dark: '#f6d04d', chip: 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20' },
  High: { label: 'High', icon: Flame, light: '#e2531d', dark: '#f07a3a', chip: 'bg-orange-50 text-orange-700 ring-orange-600/15 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-400/20' },
  Leaving: { label: 'Leaving', icon: DoorOpen, light: '#8e2382', dark: '#c95bd6', chip: 'bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-600/15 dark:bg-fuchsia-500/10 dark:text-fuchsia-300 dark:ring-fuchsia-400/20' }
};

/** Hex colour of a risk level for the current theme (charts) */
export function useRiskColor() {
  const dark = useIsDark();
  return (level) => (RISK[level] || RISK.Low)[dark ? 'dark' : 'light'];
}

export const SIGNAL_LABELS = {
  attendance: 'Attendance',
  compensation: 'Compensation',
  growth: 'Career growth',
  performance: 'Performance',
  engagement: 'Engagement',
  leavePattern: 'Leave pattern',
  tenure: 'Tenure stage',
  teamTurnover: 'Team turnover'
};
export const SIGNAL_KEYS = Object.keys(SIGNAL_LABELS);

// Must match RETENTION_ACTION_TYPES in backend/src/models/retentionAction.model.js
export const ACTION_TYPES = [
  'Compensation Review',
  'One-on-One Wellness Check',
  'Career Pathing / Promotion',
  'Workload Rebalancing',
  'Performance Counseling',
  'Recognition',
  'Training / Upskilling',
  'Flexible Work',
  'Other'
];

export const ACTION_STATUS = {
  open: { label: 'Open', chip: 'bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/20' },
  done: { label: 'Done', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20' },
  cancelled: { label: 'Cancelled', chip: 'bg-slate-100 text-slate-600 ring-slate-500/15 dark:bg-slate-800/60 dark:text-slate-300 dark:ring-slate-500/20' }
};

/** What the signed-in user may do here. canModel mirrors the backend rule: attrition.manage with scope all. */
export function useAttritionAccess() {
  const { can, canScope } = usePermission();
  return {
    canView: can('attrition.view'),
    canManage: can('attrition.manage'),
    canModel: canScope('attrition.manage', 'all'),
    companyWide: canScope('attrition.view', 'all')
  };
}

export function RiskBadge({ level, size = 'sm', className }) {
  const meta = RISK[level] || RISK.Low;
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-semibold ring-1 ring-inset whitespace-nowrap',
        size === 'lg' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]',
        meta.chip,
        className
      )}
    >
      <Icon className={size === 'lg' ? 'h-3.5 w-3.5' : 'h-3 w-3'} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

/** Horizontal 0-100 bar with the number beside it; grows with scaleX (no layout animation). */
export function ScoreBar({ score = 0, level, showValue = true, className }) {
  const reduce = useReducedMotion();
  const color = useRiskColor()(level);
  const v = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label="Risk score">
        <motion.div
          className="h-full origin-left rounded-full"
          style={{ backgroundColor: color, width: `${v}%` }}
          initial={{ scaleX: reduce ? 1 : 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: reduce ? 0 : motionTokens.duration.slow, ease: motionTokens.easing.smooth }}
        />
      </div>
      {showValue && <span className="w-7 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{v}</span>}
    </div>
  );
}

/** Tiny SVG trend line for table rows. points: number[] oldest first. */
export function Sparkline({ points = [], level, width = 72, height = 22 }) {
  const color = useRiskColor()(level);
  if (points.length < 2) return <span className="text-[11px] text-slate-400 dark:text-slate-500">No history</span>;
  const min = Math.min(...points, 0);
  const max = Math.max(...points, 100);
  const x = (i) => (i / (points.length - 1)) * (width - 4) + 2;
  const y = (v) => height - 2 - ((v - min) / (max - min || 1)) * (height - 4);
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = points.length - 1;
  return (
    <svg width={width} height={height} role="img" aria-label={`Trend from ${points[0]} to ${points[last]}`}>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last)} cy={y(points[last])} r="2.5" fill={color} />
    </svg>
  );
}

/** Score change vs the previous run. Up is bad here, so it reads in the warning colour. */
export function ChangeDelta({ change, className }) {
  if (change == null || Number.isNaN(Number(change))) return <span className={cn('text-xs text-slate-400', className)}>—</span>;
  const n = Math.round(change);
  const Icon = n > 0 ? ArrowUpRight : n < 0 ? ArrowDownRight : Minus;
  const tone = n > 0 ? 'text-rose-600 dark:text-rose-300' : n < 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400';
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums', tone, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {n > 0 ? `+${n}` : n}
      <span className="sr-only">{n > 0 ? 'points up' : n < 0 ? 'points down' : 'no change'}</span>
    </span>
  );
}

/** Sub-navigation shared by every Attrition page */
export const ATTRITION_TABS = [
  { to: '/attrition', label: 'Overview', end: true },
  { to: '/attrition/employees', label: 'Employees' },
  { to: '/attrition/departments', label: 'Departments' },
  { to: '/attrition/actions', label: 'Retention actions' },
  { to: '/attrition/model', label: 'Model & accuracy', modelOnly: true }
];

export function AttritionTabs() {
  const { canModel } = useAttritionAccess();
  return (
    <nav aria-label="Attrition sections" className={tabBarCls}>
      {ATTRITION_TABS.filter((t) => !t.modelOnly || canModel).map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => tabCls(isActive)}>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function AttritionHeader({ title, subtitle, actions, back }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="mb-1 inline-flex text-xs font-medium text-slate-500 hover:text-[#049856] dark:text-slate-400 dark:hover:text-[#00C471]">
            {back.label}
          </Link>
        )}
        <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
