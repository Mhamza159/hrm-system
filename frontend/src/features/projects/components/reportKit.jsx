/**
 * @file reportKit.jsx
 * @description Shared building blocks for the timesheet and report pages (approvals, compliance,
 * utilization, profitability), so the four read as one system:
 *   KpiTile, ChartCard, Explainer, StatusLegend, RadialGauge, Donut, Meter, Section,
 *   useChartTheme (axis/grid/series colours for light and dark), foldOther, money/hours formatters.
 *
 * Colour rules (dataviz):
 *   - CATEGORICAL is assigned in fixed order to entities (projects, clients), never cycled;
 *     a 7th+ entity folds into "Other" (see foldOther).
 *   - STATUS colours (good / warning / critical) are reserved for state and always ship with a text label.
 *   - Text never wears a series colour; swatches carry identity.
 */

import React, { useId, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ChevronDown, Info } from 'lucide-react';
import { PieChart, Pie, Cell, RadialBarChart, RadialBar, PolarAngleAxis, ResponsiveContainer, Tooltip } from 'recharts';
import { cardCls, CountUp, compact } from '../../../components/common/kit.jsx';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { motionTokens, springs, staggerItem } from '../../../lib/motion.js';
import { SERIES } from './projectParts.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');

// ----------------------------------------------------------------- palette
/** Categorical order: the module's validated three, then violet, magenta, slate. Light / dark steps. */
export const CATEGORICAL = {
  light: [...SERIES.light, '#7c5cdb', '#c2418f', '#6b7a8f'],
  dark: [...SERIES.dark, '#a08bf0', '#e05aa8', '#94a3b8']
};
/** Reserved state colours; never reuse for a series */
export const STATUS = {
  good: { light: '#00a85a', dark: '#00C471', chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300', label: 'text-emerald-700 dark:text-emerald-300' },
  warning: { light: '#d98a00', dark: '#f5a524', chip: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300', label: 'text-amber-700 dark:text-amber-300' },
  critical: { light: '#d9344f', dark: '#f0607a', chip: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300', label: 'text-rose-700 dark:text-rose-300' },
  neutral: { light: '#94a3b8', dark: '#64748b', chip: 'bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300', label: 'text-slate-600 dark:text-slate-300' }
};

/** Axis, grid and series colours for the current theme */
export function useChartTheme() {
  const dark = useIsDark();
  const mode = dark ? 'dark' : 'light';
  return {
    dark,
    series: CATEGORICAL[mode],
    status: (k) => STATUS[k]?.[mode] || STATUS.neutral[mode],
    axis: dark ? '#7b8f85' : '#64748b',
    grid: dark ? '#1A3125' : '#e2e8f0',
    cursor: dark ? 'rgba(0,196,113,0.08)' : 'rgba(15,23,42,0.04)',
    tick: { fontSize: 11, fill: dark ? '#9fb3a8' : '#64748b' }
  };
}

/** Keep the top n-1 rows by `key` and fold the rest into one "Other" row */
export function foldOther(rows, key, n = 6, label = 'Other', sumKeys = [key]) {
  const sorted = [...rows].sort((a, b) => (b[key] || 0) - (a[key] || 0));
  if (sorted.length <= n) return sorted;
  const head = sorted.slice(0, n - 1);
  const rest = sorted.slice(n - 1);
  const other = { name: label, isOther: true };
  for (const k of sumKeys) other[k] = rest.reduce((s, r) => s + (r[k] || 0), 0);
  return [...head, other];
}

// ----------------------------------------------------------------- formatters
export const fmtHours = (v) => (v == null ? '—' : `${(Math.round(Number(v) * 10) / 10).toLocaleString()}h`);
export const fmtPct = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Math.round(Number(v))}%`);
/** Paisa → "PKR 4.4 Lac" via the kit's compact formatter; other currencies keep their code */
export const fmtMoney = (paisa, currency = 'PKR') => (paisa == null ? '—' : `${currency} ${compact(paisa)}`);
/** Full amount with separators, for tables and tooltips: "PKR 441,000" */
export const fmtMoneyFull = (paisa, currency = 'PKR') =>
  paisa == null ? '—' : `${currency} ${Math.round(Number(paisa) / 100).toLocaleString()}`;
export const timeAgo = (d) => {
  if (!d) return '—';
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  const days = Math.round(s / 86400);
  return days === 1 ? 'yesterday' : `${days} days ago`;
};
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short' }) : '—');

// ----------------------------------------------------------------- layout pieces
const TONE = {
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300',
  blue: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
};

/**
 * Headline number with a plain-language hint.
 * @param value  number (animated) or a ready string
 * @param format formatter for the animated number
 * @param tone   icon tint
 * @param status optional 'good' | 'warning' | 'critical' line under the value, with its own label text
 */
export function KpiTile({ icon: Icon, label, value, format = (v) => Math.round(v).toLocaleString(), hint, tone = 'emerald', status, statusText }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      variants={staggerItem(reduce)}
      whileHover={reduce ? undefined : { y: -2 }}
      transition={springs.snappy}
      className={cn(cardCls, 'flex flex-col gap-3 p-4 transition-shadow hover:shadow-md')}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        {Icon && (
          <span className={cn('grid h-8 w-8 place-items-center rounded-lg', TONE[tone])}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {typeof value === 'number' ? <CountUp value={value} format={format} /> : value ?? '—'}
      </p>
      {status && statusText && (
        <span className={cn('inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS[status]?.chip)}>{statusText}</span>
      )}
      {hint && <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{hint}</p>}
    </motion.div>
  );
}

/** A grid of KpiTiles that fills in once on load */
export function KpiGrid({ children, cols = 'sm:grid-cols-2 xl:grid-cols-4' }) {
  return (
    <motion.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: motionTokens.stagger } } }} className={cn('grid gap-4', cols)}>
      {children}
    </motion.div>
  );
}

/** Chart / content card: title, one-line "what this shows", optional actions and footer legend */
export function ChartCard({ title, subtitle, actions, children, footer, className, bodyClass = 'px-3 pb-3' }) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={{ opacity: 0, y: reduce ? 0 : motionTokens.distance.sm }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={reduce ? { duration: motionTokens.duration.fast } : springs.gentle}
      className={cn(cardCls, 'flex min-w-0 flex-col', className)}
    >
      <header className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div className={cn('min-w-0 flex-1', bodyClass)}>{children}</div>
      {footer}
    </motion.section>
  );
}

/** Collapsible plain-words explanation ("How is this calculated?") */
export function Explainer({ title = 'How these numbers work', children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <section className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 dark:border-[#00C471]/20 dark:bg-[#00C471]/5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-800 cursor-pointer dark:text-slate-100"
      >
        <span className="flex items-center gap-2"><Info className="h-4 w-4 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />{title}</span>
        <ChevronDown className={cn('h-4 w-4 text-slate-500 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: reduce ? motionTokens.duration.instant : motionTokens.duration.normal, ease: motionTokens.easing.smooth }}
            className="overflow-hidden"
          >
            <div className="space-y-2 px-4 pb-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Legend of states: [{ status: 'good'|'warning'|'critical'|'neutral', label, detail }] */
export function StatusLegend({ items }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((i) => (
        <li key={i.label} className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', STATUS[i.status]?.chip)}>
          <span className="font-semibold">{i.label}</span>
          {i.detail && <span className="opacity-80">{i.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Status pill with text (never colour alone) */
export function StatusPill({ status = 'neutral', children, icon: Icon }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS[status]?.chip)}>
      {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Thin horizontal bar; past 100% it shows the overflow in the warning colour */
export function Meter({ value, max = 100, status = 'good', label }) {
  const reduce = useReducedMotion();
  const ratio = max > 0 ? value / max : 0;
  const width = Math.max(0, Math.min(100, ratio * 100));
  const fill = { good: 'bg-[#00C471]', warning: 'bg-amber-500', critical: 'bg-rose-500', neutral: 'bg-slate-400' }[status];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="meter" aria-valuenow={Math.round(ratio * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <motion.div
        className={cn('h-full origin-left rounded-full', fill)}
        style={{ width: `${width}%` }}
        initial={{ scaleX: reduce ? 1 : 0 }}
        animate={{ scaleX: 1 }}
        transition={reduce ? { duration: 0 } : { ...springs.gentle, delay: 0.1 }}
      />
    </div>
  );
}

// ----------------------------------------------------------------- charts
/**
 * Half-ring gauge for one rate (compliance %, capacity used %).
 * @param bands thresholds deciding the state colour, e.g. { good: 90, warning: 70 } (>=good is good)
 * @param invert true when high is bad (e.g. over 100% capacity)
 */
export function RadialGauge({ value, label, caption, bands = { good: 90, warning: 70 }, max = 100, statusOverride }) {
  const t = useChartTheme();
  const v = value == null ? 0 : Math.max(0, Math.min(max, Number(value)));
  const state = statusOverride || (value == null ? 'neutral' : v >= bands.good ? 'good' : v >= bands.warning ? 'warning' : 'critical');
  const data = [{ name: label, value: v, fill: t.status(state) }];
  return (
    <div className="relative mx-auto h-44 w-full max-w-[260px]">
      <ResponsiveContainer>
        <RadialBarChart data={data} innerRadius="72%" outerRadius="100%" startAngle={200} endAngle={-20} barSize={14}>
          <PolarAngleAxis type="number" domain={[0, max]} tick={false} axisLine={false} />
          <RadialBar dataKey="value" cornerRadius={8} background={{ fill: t.grid }} isAnimationActive />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-4 text-center">
        <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{value == null ? '—' : <CountUp value={Number(value)} format={(x) => `${Math.round(x)}%`} />}</span>
        {caption && <span className={cn('mt-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS[state].chip)}>{caption}</span>}
      </div>
    </div>
  );
}

function DonutTooltip({ active, payload, format, total }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  const share = total ? Math.round((p.value / total) * 100) : 0;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
      <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
        <span className="h-2 w-2 rounded-sm" style={{ background: p.payload.fill }} />
        {p.name}
      </p>
      <p className="mt-0.5 tabular-nums text-slate-600 dark:text-slate-300">{format(p.value)} · {share}%</p>
    </div>
  );
}

/**
 * Donut with a centre total and a legend that lists value and share.
 * @param data   [{ name, value, color? }]  (fold to <= 6 first with foldOther)
 * @param colors optional fixed colours per row (status donuts); else categorical order
 */
export function Donut({ data, format = (v) => v, centerLabel, centerValue, colors, height = 200 }) {
  const t = useChartTheme();
  const rows = data.filter((d) => d.value > 0);
  const total = rows.reduce((s, d) => s + d.value, 0);
  const fills = rows.map((d, i) => d.color || colors?.[i] || (d.isOther ? (t.dark ? '#475569' : '#cbd5e1') : t.series[i % t.series.length]));
  if (!rows.length) return <p className="grid place-items-center py-12 text-sm text-slate-500 dark:text-slate-400">Nothing to show for this period</p>;
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,180px)_1fr]">
      <div className="relative mx-auto w-full max-w-[200px]" style={{ height }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows.map((r, i) => ({ ...r, fill: fills[i] }))} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="96%" paddingAngle={rows.length > 1 ? 2 : 0} stroke={t.dark ? '#111D17' : '#ffffff'} strokeWidth={2} isAnimationActive>
              {rows.map((r, i) => <Cell key={r.name} fill={fills[i]} />)}
            </Pie>
            <Tooltip content={<DonutTooltip format={format} total={total} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{centerValue ?? format(total)}</span>
          {centerLabel && <span className="text-[11px] text-slate-500 dark:text-slate-400">{centerLabel}</span>}
        </div>
      </div>
      <ul className="space-y-1.5 text-xs">
        {rows.map((r, i) => (
          <li key={r.name} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-slate-700 dark:text-slate-200">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: fills[i] }} aria-hidden="true" />
              <span className="truncate">{r.name}</span>
            </span>
            <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">{format(r.value)}</span> · {total ? Math.round((r.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small "empty" block for a chart with no data */
export function ChartEmpty({ children = 'No data for this period yet' }) {
  return <p className="grid h-40 place-items-center text-center text-sm text-slate-500 dark:text-slate-400">{children}</p>;
}

/** Page section heading (sentence case, no eyebrow) */
export function Section({ title, subtitle, actions, children }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
          {subtitle && <p className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
