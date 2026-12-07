/**
 * @file overviewCharts.jsx
 * @description Charts for the Attrition overview: risk level donut (icon + label legend), weekly
 * average risk line, weekly high-risk count bars and the top drivers bars.
 */

import React from 'react';
import {
  PieChart, Pie, Cell, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip
} from 'recharts';
import { useChartTheme, ChartEmpty } from '../../projects/components/reportKit.jsx';
import { ChartTooltip } from '../../projects/components/timesheetParts.jsx';
import { RISK_LEVELS, RiskBadge, useRiskColor } from './attritionParts.jsx';
import { axisProps, fmtShort } from './employeeStates.jsx';

function DonutTip({ active, payload, total }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
      <RiskBadge level={p.name} />
      <p className="mt-1 tabular-nums text-slate-600 dark:text-slate-300">
        {p.value} {p.value === 1 ? 'person' : 'people'} · {total ? Math.round((p.value / total) * 100) : 0}%
      </p>
    </div>
  );
}

/** distribution: { Low, Medium, High, Leaving } */
export function RiskDonut({ distribution = {} }) {
  const t = useChartTheme();
  const color = useRiskColor();
  const rows = RISK_LEVELS.map((l) => ({ name: l, value: distribution[l] || 0 }));
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!total) return <ChartEmpty>No scores yet</ChartEmpty>;
  const shown = rows.filter((r) => r.value > 0);
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,170px)_1fr]">
      <div className="relative mx-auto h-[180px] w-full max-w-[180px]">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={shown} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="96%" paddingAngle={shown.length > 1 ? 2 : 0} stroke={t.dark ? '#111D17' : '#ffffff'} strokeWidth={2}>
              {shown.map((r) => <Cell key={r.name} fill={color(r.name)} />)}
            </Pie>
            <Tooltip content={<DonutTip total={total} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{total}</span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">people scored</span>
        </div>
      </div>
      <ul className="space-y-2 text-xs">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-3">
            <RiskBadge level={r.name} />
            <span className="tabular-nums text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">{r.value}</span> · {Math.round((r.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** trend: [{ week, avgRisk, high, leaving, count }] */
export function RiskTrendChart({ trend = [], thresholds }) {
  const t = useChartTheme();
  const color = useRiskColor();
  if (trend.length < 2) return <ChartEmpty>The trend appears after two weekly runs</ChartEmpty>;
  const data = trend.map((w) => ({ ...w, name: fmtShort(w.week), fullLabel: `Week of ${fmtShort(w.week)}` }));
  return (
    <div className="h-56">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
          <XAxis dataKey="name" {...axisProps(t)} />
          <YAxis domain={[0, 100]} {...axisProps(t)} />
          {thresholds && <ReferenceLine y={thresholds.high} stroke={color('High')} strokeDasharray="4 4" label={{ value: `High ${thresholds.high}`, position: 'insideTopRight', fontSize: 10, fill: t.axis }} />}
          {thresholds && <ReferenceLine y={thresholds.medium} stroke={color('Medium')} strokeDasharray="4 4" label={{ value: `Medium ${thresholds.medium}`, position: 'insideTopRight', fontSize: 10, fill: t.axis }} />}
          <Tooltip cursor={{ stroke: t.grid }} content={<ChartTooltip format={(v) => `${v}/100`} />} />
          <Line type="monotone" dataKey="avgRisk" name="Average risk" stroke={t.series[0]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HighRiskCountChart({ trend = [] }) {
  const t = useChartTheme();
  const color = useRiskColor();
  if (trend.length < 2) return <ChartEmpty>Needs two weekly runs</ChartEmpty>;
  const data = trend.map((w) => ({ ...w, name: fmtShort(w.week), fullLabel: `Week of ${fmtShort(w.week)}` }));
  return (
    <div className="h-56">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
          <XAxis dataKey="name" {...axisProps(t)} />
          <YAxis allowDecimals={false} {...axisProps(t)} />
          <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v) => `${v} people`} />} />
          <Bar dataKey="high" name="High risk" fill={color('High')} radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** drivers: [{ key, label, avgPoints, affected }] */
export function DriversChart({ drivers = [] }) {
  const t = useChartTheme();
  const data = drivers.filter((d) => d.avgPoints > 0).slice(0, 8);
  if (!data.length) return <ChartEmpty>No warning signals across the team</ChartEmpty>;
  return (
    <div style={{ height: Math.max(160, data.length * 34) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke={t.grid} strokeDasharray="3 3" />
          <XAxis type="number" {...axisProps(t)} />
          <YAxis type="category" dataKey="label" width={104} {...axisProps(t)} />
          <Tooltip
            cursor={{ fill: t.cursor }}
            content={<ChartTooltip format={(v, p) => `${v} pts avg · ${p.payload.affected} with 3+ pts`} />}
          />
          <Bar dataKey="avgPoints" name="Average points" fill={t.series[0]} radius={[0, 4, 4, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
