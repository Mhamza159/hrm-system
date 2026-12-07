/**
 * @file UtilizationReportPage.jsx
 * @description Approved hours per person against the hours they were available (working days minus
 * holidays and approved leave), how much of that time was billable, which projects it went to and how
 * it moved week by week.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.5)
 */

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3, Table2, Gauge, Receipt, Clock, CalendarRange, Users, Percent, Coffee } from 'lucide-react';
import { useGetUtilizationReportQuery } from '../projectsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useProjectAccess } from '../components/projectParts.jsx';
import { ViewToggle } from '../components/timesheetParts.jsx';
import { KpiTile, KpiGrid, ChartCard, Section, Explainer, StatusLegend, RadialGauge, Donut, ChartEmpty, useChartTheme, fmtHours, fmtPct } from '../components/reportKit.jsx';
import { capacityBand, BAND_LEGEND, HoursLegend, PersonHoursChart, ProjectHoursChart, TrendChart, TrendTable, PeopleTable, ProjectsTable } from '../components/utilizationParts.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { inputCls } from '../../../components/common/kit.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import { Select } from '../../../components/common/Select.jsx';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const PRESETS = (() => {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  return [
    { key: 'month', label: 'This month', from: iso(new Date(y, m, 1)), to: iso(now) },
    { key: 'last', label: 'Last month', from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) },
    { key: 'q', label: 'Last 90 days', from: iso(new Date(y, m, now.getDate() - 89)), to: iso(now) }
  ];
})();
const PERSON_MAX = 15;
const PROJECT_MAX = 10;

export const UtilizationReportPage = () => {
  const { utilizationAcrossDepartments } = useProjectAccess();
  const enter = useSafeMotion();
  const t = useChartTheme();
  const [from, setFrom] = useState(PRESETS[0].from);
  const [to, setTo] = useState(PRESETS[0].to);
  const [deptId, setDeptId] = useState('');
  const [trendTable, setTrendTable] = useState(false);

  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !utilizationAcrossDepartments });
  const departments = deptRes?.data || [];
  const { data: res, isLoading, isFetching, isError, refetch } = useGetUtilizationReportQuery({
    startDate: from || undefined,
    endDate: to || undefined,
    departmentId: (utilizationAcrossDepartments && deptId) || undefined
  });

  const report = res?.data || {};
  const summary = report.summary || {};
  const rows = useMemo(() => [...(res?.data?.breakdown || [])].sort((a, b) => b.totalHours - a.totalHours), [res]);
  const projects = report.byProject || [];
  const trend = report.trend || [];
  const preset = PRESETS.find((p) => p.from === from && p.to === to)?.key;
  const logged = summary.totalLoggedHours || 0;
  const band = capacityBand(summary.overallCapacityRate);

  // Why there is no capacity figure, in plain words
  const gaugeNote = !rows.length
    ? 'No approved hours in this period, so there is nothing to compare yet.'
    : summary.totalCapacityHours == null
      ? 'Pick a start and end date (up to one year) to compare with the hours people had available.'
      : summary.totalCapacityHours === 0
        ? 'Everyone counted was on leave or holiday for the whole period, so no hours were available.'
        : `${fmtHours(logged)} worked out of ${fmtHours(summary.totalCapacityHours)} available after holidays and leave.`;

  if (isLoading && !res) return <ScreenSkeleton variant="table" />;

  return (
    <motion.div className="space-y-6" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Gauge className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Utilization
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">How full people were, and how much of their approved time was billable to clients.</p>
        </div>
        <RefreshButton onRefresh={refetch} isFetching={isFetching} />
      </header>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => {
                setFrom(p.from);
                setTo(p.to);
              }}
              className={`h-8 rounded-lg border px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471] ${preset === p.key ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:text-slate-300 dark:hover:bg-[#13221B]'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CalendarRange className="h-4 w-4" aria-hidden="true" />
            <input type="date" aria-label="From" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} sm:w-40`} />
          </label>
          <span className="hidden text-xs text-slate-400 sm:inline">to</span>
          <input type="date" aria-label="To" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={`${inputCls} sm:w-40`} />
          {utilizationAcrossDepartments && (
            <Select aria-label="Department" value={deptId} onChange={(e) => setDeptId(e.target.value)} className={`${inputCls} sm:w-48`}>
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      {isError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          The report could not be loaded. Check your connection and press Refresh.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr]">
        <ChartCard title="Capacity used" subtitle="Hours worked out of the hours people had available" bodyClass="px-5 pb-5">
          <RadialGauge value={summary.overallCapacityRate} label="Capacity used" caption={band?.label} statusOverride={band?.status || 'neutral'} />
          <p className="mt-1 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">{gaugeNote}</p>
          <div className="mt-4 flex justify-center">
            <StatusLegend items={BAND_LEGEND} />
          </div>
        </ChartCard>
        <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-3">
          <KpiTile icon={Clock} label="Approved hours" value={logged} format={(v) => fmtHours(v)} hint="All approved timesheet hours in this period. Drafts and pending hours are not counted." />
          <KpiTile icon={Receipt} label="Billable hours" value={summary.totalBillableHours || 0} format={(v) => fmtHours(v)} hint="Approved hours that can be charged to a client." />
          <KpiTile icon={Coffee} tone="slate" label="Non-billable hours" value={summary.totalNonBillableHours || 0} format={(v) => fmtHours(v)} hint="Internal work, training and non-billable projects." />
          <KpiTile icon={Percent} tone="blue" label="Billable share" value={logged ? summary.overallUtilizationRate : '—'} format={(v) => fmtPct(v)} hint="Of every approved hour, how much was billable." />
          <KpiTile icon={Users} tone="violet" label="People counted" value={rows.length} hint="People with approved hours in this period." />
          <KpiTile icon={CalendarRange} tone="amber" label="Capacity hours" value={summary.totalCapacityHours ?? '—'} format={(v) => fmtHours(v)} hint="Working hours available after weekends, holidays and approved leave (8h a day)." />
        </KpiGrid>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ChartCard title="Billable vs non-billable" subtitle="How the approved hours split" bodyClass="px-5 pb-5">
          {logged ? (
            <Donut
              data={[
                { name: 'Billable', value: summary.totalBillableHours || 0, color: t.series[0] },
                { name: 'Non-billable', value: summary.totalNonBillableHours || 0, color: t.series[1] }
              ]}
              format={fmtHours}
              centerLabel="approved"
            />
          ) : (
            <ChartEmpty>No approved hours yet. Hours appear once timesheets are approved.</ChartEmpty>
          )}
        </ChartCard>
        <ChartCard
          title="Hours week by week"
          subtitle="Approved billable and non-billable hours, stacked, per week"
          actions={<ViewToggle asTable={trendTable} onChange={setTrendTable} icons={[BarChart3, Table2]} />}
          footer={!trendTable && trend.length > 0 && <HoursLegend />}
        >
          {trendTable && trend.length ? <TrendTable trend={trend} /> : <TrendChart trend={trend} />}
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Hours by person"
          subtitle={rows.length > PERSON_MAX ? `Top ${PERSON_MAX} by approved hours; everyone is in the table below. Hover for available hours.` : 'Approved hours per person. Hover for available hours.'}
          footer={rows.length > 0 && <HoursLegend />}
        >
          <PersonHoursChart rows={rows} max={PERSON_MAX} />
        </ChartCard>
        <ChartCard
          title="Hours by project"
          subtitle={projects.length > PROJECT_MAX ? `Top ${PROJECT_MAX - 1} projects, the rest grouped as other. Every project is in the table below.` : 'Approved hours per project. Hover for the billing type.'}
          footer={projects.length > 0 && <HoursLegend />}
        >
          <ProjectHoursChart projects={projects} max={PROJECT_MAX} />
        </ChartCard>
      </div>

      <Section title="People" subtitle="Open a row to see which projects each person's hours went to.">
        <ChartCard title={`${rows.length} ${rows.length === 1 ? 'person' : 'people'}`} subtitle="Sorted by approved hours" bodyClass="pb-2">
          <PeopleTable rows={rows} />
        </ChartCard>
      </Section>

      <Section title="Projects" subtitle="Where the approved hours were spent.">
        <ChartCard title={`${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`} subtitle="Sorted by total hours" bodyClass="pb-2">
          <ProjectsTable projects={projects} totalHours={logged} />
        </ChartCard>
      </Section>

      <Explainer>
        <p>Only approved timesheet hours count. Drafts, submitted-but-not-approved and rejected entries are left out.</p>
        <p><strong>Billable share</strong> is the part of someone&apos;s approved hours that can be charged to a client. <strong>Capacity used</strong> is how full they were: approved hours divided by the hours they had available.</p>
        <p>Available hours are working days at 8 hours each, minus weekends, public holidays and approved leave (a half day counts as half). Capacity needs a start and end date of up to one year.</p>
        <p>Above 100% means someone logged more than their available hours (over-booked). 70–100% is healthy. Below 70% means there was room for more work.</p>
        <p>Hours on a non-billable project always count as non-billable, even if the entry was marked billable.</p>
        <p>This report is for planning only. It never changes anyone&apos;s salary or pay.</p>
      </Explainer>
    </motion.div>
  );
};
