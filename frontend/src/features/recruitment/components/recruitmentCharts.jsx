/**
 * @file recruitmentCharts.jsx
 * @description Pipeline analytics. Validated categorical slots (aqua / blue / orange, stepped for
 * dark mode) as in the finance and asset reports; bars grow with transforms only; every figure is
 * also printed as text or available as a table.
 */

import React, { useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { motion, useReducedMotion } from 'motion/react';
import { BarChart3, Table2, Sparkles, ScanSearch, FileWarning, Globe2, Handshake } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { motionTokens } from '../../../lib/motion.js';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { cardCls } from '../../../components/common/kit.jsx';
import { stageMeta, BANDS } from './recruitmentParts.jsx';

const AQUA = { light: '#00b894', dark: '#00a888', cls: 'bg-[#00b894] dark:bg-[#00a888]' };
const BLUE = { light: '#257de0', dark: '#338ced', cls: 'bg-[#257de0] dark:bg-[#338ced]' };
const ORANGE = { light: '#f47230', dark: '#e76624', cls: 'bg-[#f47230] dark:bg-[#e76624]' };

export function Panel({ title, subtitle, actions, children, className }) {
  return (
    <section className={cn(cardCls, 'flex flex-col', className)}>
      <header className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function Toggle({ asTable, onChange }) {
  return (
    <div className="flex shrink-0 rounded-lg border border-slate-200 p-0.5 dark:border-[#1A3125]" role="group" aria-label="Chart or table">
      {[
        [false, BarChart3, 'Chart'],
        [true, Table2, 'Table']
      ].map(([v, Icon, l]) => (
        <button
          key={l}
          type="button"
          aria-pressed={asTable === v}
          onClick={() => onChange(v)}
          className={cn('inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold cursor-pointer', asTable === v ? 'bg-slate-100 text-slate-900 dark:bg-[#1A3125] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}
        >
          <Icon className="h-3.5 w-3.5" /> {l}
        </button>
      ))}
    </div>
  );
}

/** A bar that grows from the left with scaleX; its share is printed beside it, so color is never the only cue. */
function GrowBar({ share, fill, delay = 0 }) {
  const reduce = useReducedMotion();
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]">
      <motion.div
        className={cn('h-full w-full origin-left rounded-full', fill)}
        initial={{ scaleX: reduce ? share : 0 }}
        animate={{ scaleX: share }}
        transition={reduce ? { duration: 0 } : { duration: motionTokens.duration.slow, ease: motionTokens.easing.smooth, delay }}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- funnel */

/** How many candidates got at least as far as each stage, and how many of the previous stage made it. */
export function FunnelChart({ funnel = [] }) {
  const top = funnel[0]?.reached || 0;
  return (
    <Panel title="Hiring funnel" subtitle="Candidates who reached each stage, and the share of the previous stage that got there.">
      {top === 0 ? (
        <p className="px-5 pb-6 pt-2 text-sm text-slate-400">No applications yet.</p>
      ) : (
        <ol className="space-y-3 px-5 pb-5 pt-1">
          {funnel.map((f, i) => {
            const prev = i === 0 ? null : funnel[i - 1].reached;
            const conv = prev ? Math.round((f.reached / prev) * 100) : null;
            return (
              <li key={f.stage}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                  <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <span className={cn('h-2 w-2 rounded-full', stageMeta(f.stage).dot)} aria-hidden="true" />
                    {stageMeta(f.stage).label}
                  </span>
                  <span className="tabular-nums text-slate-900 dark:text-white">
                    <span className="font-semibold">{f.reached}</span>
                    {conv != null && <span className="ml-2 text-slate-400">{conv}% of previous</span>}
                  </span>
                </div>
                <GrowBar share={f.reached / top} fill={AQUA.cls} delay={i * motionTokens.stagger} />
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------ applications */

function WeekTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-[#1A3125] dark:bg-[#0A110D]">
      <p className="font-semibold text-slate-900 dark:text-white">Week of {row.full}</p>
      <p className="mt-0.5 tabular-nums text-slate-600 dark:text-slate-300">{row.applications} application{row.applications === 1 ? '' : 's'}</p>
    </div>
  );
}

export function ApplicationsTrend({ weekly = [] }) {
  const [asTable, setAsTable] = useState(false);
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const data = weekly.map((w) => {
    const d = new Date(`${w.week}T00:00:00`);
    return {
      ...w,
      label: d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }),
      full: d.toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })
    };
  });
  const total = weekly.reduce((a, w) => a + w.applications, 0);
  const color = dark ? AQUA.dark : AQUA.light;
  return (
    <Panel title="Applications per week" subtitle={`${total} in the last 12 weeks`} actions={<Toggle asTable={asTable} onChange={setAsTable} />}>
      {asTable ? (
        <div className="max-h-64 overflow-y-auto px-5 pb-4">
          <table className="w-full text-xs">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                <th scope="col" className="py-2 text-left font-semibold">Week of</th>
                <th scope="col" className="py-2 text-right font-semibold">Applications</th>
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-700 dark:text-slate-200">
              {data.map((w) => (
                <tr key={w.week} className="border-b border-slate-50 dark:border-[#1A3125]/60">
                  <td className="py-1.5">{w.full}</td>
                  <td className="py-1.5 text-right">{w.applications}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-56 px-2 pb-3" role="img" aria-label={`Weekly applications over the last 12 weeks, ${total} in all. Switch to Table for each week.`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 14, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="appsFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={dark ? '#1A3125' : '#f1f5f9'} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: dark ? '#94a3b8' : '#64748b' }} interval="preserveStartEnd" minTickGap={18} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} tick={{ fontSize: 11, fill: dark ? '#94a3b8' : '#64748b' }} />
              <Tooltip content={<WeekTip />} cursor={{ stroke: dark ? '#24402F' : '#cbd5e1', strokeWidth: 1 }} />
              <Area
                type="monotone"
                dataKey="applications"
                stroke={color}
                strokeWidth={2}
                fill="url(#appsFill)"
                dot={false}
                activeDot={{ r: 4, stroke: dark ? '#111D17' : '#fff', strokeWidth: 2 }}
                isAnimationActive={!reduce}
                animationDuration={motionTokens.duration.slow * 1000}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/* --------------------------------------------------------------- scoring */

export function ScoreBands({ scoreBands = {} }) {
  const rows = [
    { key: 'strong', label: BANDS.strong.label, hint: BANDS.strong.range, fill: 'bg-emerald-500' },
    { key: 'partial', label: BANDS.partial.label, hint: BANDS.partial.range, fill: 'bg-amber-500' },
    { key: 'weak', label: BANDS.weak.label, hint: BANDS.weak.range, fill: 'bg-rose-500' },
    { key: 'unscored', label: 'Not scored', hint: 'unreadable CV or no requirements', fill: 'bg-slate-300 dark:bg-slate-600' }
  ];
  const total = rows.reduce((a, r) => a + (scoreBands[r.key] || 0), 0);
  return (
    <Panel title="Fit scores" subtitle="How applicants match their opening's requirements.">
      <ul className="space-y-3 px-5 pb-5 pt-1">
        {rows.map((r, i) => {
          const n = scoreBands[r.key] || 0;
          return (
            <li key={r.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                <span className="text-slate-700 dark:text-slate-200">
                  {r.label} <span className="text-slate-400">{r.hint}</span>
                </span>
                <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
                  {n} <span className="font-normal text-slate-400">{total ? Math.round((n / total) * 100) : 0}%</span>
                </span>
              </div>
              <GrowBar share={total ? n / total : 0} fill={r.fill} delay={i * motionTokens.stagger} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Who scored the CVs: the AI model, the keyword fallback, or nobody (unreadable file) */
export function EngineSplit({ engines = {}, aiStatus }) {
  const ai = Object.entries(engines).filter(([k]) => k !== 'Heuristic' && k !== 'Not scored').reduce((a, [, v]) => a + v, 0);
  const rows = [
    { key: 'ai', label: 'Scored by AI', icon: Sparkles, n: ai, fill: AQUA.cls },
    { key: 'kw', label: 'Keyword match (AI unavailable)', icon: ScanSearch, n: engines.Heuristic || 0, fill: ORANGE.cls },
    { key: 'none', label: 'Not scored (unreadable CV)', icon: FileWarning, n: engines['Not scored'] || 0, fill: 'bg-slate-300 dark:bg-slate-600' }
  ];
  const total = rows.reduce((a, r) => a + r.n, 0);
  const live = aiStatus?.configured;
  return (
    <Panel
      title="Who scored the CVs"
      subtitle={live ? `New CVs go to ${aiStatus.providers.map((p) => p.name).join(', then ')}.` : 'No AI provider is set up, so new CVs get a keyword match.'}
    >
      <ul className="space-y-3 px-5 pb-5 pt-1">
        {rows.map((r, i) => (
          <li key={r.key}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                <r.icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> {r.label}
              </span>
              <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
                {r.n} <span className="font-normal text-slate-400">{total ? Math.round((r.n / total) * 100) : 0}%</span>
              </span>
            </div>
            <GrowBar share={total ? r.n / total : 0} fill={r.fill} delay={i * motionTokens.stagger} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function SourceSplit({ sources = {} }) {
  const total = (sources.portal || 0) + (sources.referral || 0);
  const portalShare = total ? sources.portal / total : 0;
  const reduce = useReducedMotion();
  return (
    <Panel title="Where candidates came from">
      <div className="px-5 pb-5 pt-1">
        <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="img" aria-label={`${sources.portal || 0} from the careers page, ${sources.referral || 0} referred by employees`}>
          {total > 0 && (
            <>
              <motion.div className={cn('h-full origin-left', BLUE.cls)} style={{ width: `${portalShare * 100}%` }} initial={{ scaleX: reduce ? 1 : 0 }} animate={{ scaleX: 1 }} transition={{ duration: motionTokens.duration.slow, ease: motionTokens.easing.smooth }} />
              <motion.div className={cn('h-full origin-left', AQUA.cls)} style={{ width: `${(1 - portalShare) * 100}%` }} initial={{ scaleX: reduce ? 1 : 0 }} animate={{ scaleX: 1 }} transition={{ duration: motionTokens.duration.slow, ease: motionTokens.easing.smooth, delay: 0.1 }} />
            </>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
          {[
            [Globe2, 'Careers page', sources.portal || 0, BLUE.cls],
            [Handshake, 'Employee referrals', sources.referral || 0, AQUA.cls]
          ].map(([Icon, label, n, cls]) => (
            <div key={label} className="flex items-start gap-2">
              <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-sm', cls)} aria-hidden="true" />
              <div>
                <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Icon className="h-3 w-3" aria-hidden="true" /> {label}
                </dt>
                <dd className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {n} <span className="text-xs font-normal text-slate-400">{total ? Math.round((n / total) * 100) : 0}%</span>
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  );
}

export function TopJobs({ jobs = [], onOpen }) {
  return (
    <Panel title="Busiest openings" subtitle="Applicants, hires and the average fit score.">
      {jobs.length === 0 ? (
        <p className="px-5 pb-6 pt-2 text-sm text-slate-400">No applications yet.</p>
      ) : (
        <div className="overflow-x-auto px-5 pb-4">
          <table className="w-full text-xs">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                <th scope="col" className="py-2 text-left font-semibold">Opening</th>
                <th scope="col" className="py-2 text-right font-semibold">Applicants</th>
                <th scope="col" className="py-2 text-right font-semibold">Hired</th>
                <th scope="col" className="py-2 text-right font-semibold">Avg fit</th>
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-700 dark:text-slate-200">
              {jobs.map((j) => (
                <tr key={j.jobId} className="border-b border-slate-50 last:border-0 dark:border-[#1A3125]/60">
                  <td className="max-w-[14rem] truncate py-2">
                    {onOpen ? (
                      <button type="button" onClick={() => onOpen(j.jobId)} className="font-medium text-slate-800 hover:text-[#00C471] hover:underline dark:text-slate-100 cursor-pointer">
                        {j.title}
                      </button>
                    ) : (
                      j.title
                    )}
                  </td>
                  <td className="py-2 text-right">{j.total}</td>
                  <td className="py-2 text-right">{j.hired}</td>
                  <td className="py-2 text-right">{j.avgScore ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
