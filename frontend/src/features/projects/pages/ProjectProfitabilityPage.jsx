/**
 * @file ProjectProfitabilityPage.jsx
 * @description Revenue against salary-based labour cost per project, for a period. Revenue follows the
 * contract: hourly projects bill approved billable hours, fixed-price projects earn the contract as
 * progress is made, non-billable projects earn nothing. Totals and margins are only shown in PKR.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.6)
 * - Access: report.profitability
 */

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { CircleDollarSign, Wallet, TrendingUp, Percent, Scale, Clock, ShieldAlert, CalendarRange, Search, LayoutGrid, Table2, FolderOpen, Globe } from 'lucide-react';
import { useGetProjectProfitabilityReportQuery } from '../projectsApi.js';
import { useProjectAccess, PROJECT_STATUS } from '../components/projectParts.jsx';
import { ViewToggle } from '../components/timesheetParts.jsx';
import { KpiGrid, KpiTile, ChartCard, Donut, Section, Explainer, StatusLegend, foldOther, fmtMoney, fmtMoneyFull, fmtPct, fmtHours } from '../components/reportKit.jsx';
import {
  BILLING, STATE, isPkr, profitState, byProfit, presetRange, PRESETS,
  RevenueCostChart, ProfitChart, MonthlyTrendChart, BurnProgressChart, ProjectCard, ProjectTable, ProjectDetailDialog
} from '../components/profitabilityParts.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { inputCls } from '../../../components/common/kit.jsx';
import { Empty } from '../../recruitment/components/recruitmentParts.jsx';
import { useSafeMotion, staggerList } from '../../../lib/motion.js';
import { Select } from '../../../components/common/Select.jsx';

const selectCls = `${inputCls} sm:w-44`;

export const ProjectProfitabilityPage = () => {
  const { canSeeProfitability } = useProjectAccess();
  const enter = useSafeMotion();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [billing, setBilling] = useState('');
  const [result, setResult] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [asTable, setAsTable] = useState(false);
  const [open, setOpen] = useState(null);

  const { data: res, isLoading, isFetching, refetch, error } = useGetProjectProfitabilityReportQuery({ from: from || undefined, to: to || undefined }, { skip: !canSeeProfitability });

  const all = useMemo(() => res?.data || [], [res]);
  const statuses = useMemo(() => [...new Set(all.map((p) => p.status).filter(Boolean))], [all]);
  const projects = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all
      .filter((p) => !billing || p.billingType === billing)
      .filter((p) => !result || profitState(p) === result)
      .filter((p) => !status || p.status === status)
      .filter((p) => !needle || [p.projectName, p.projectCode, p.client].some((v) => String(v || '').toLowerCase().includes(needle)))
      .sort(byProfit);
  }, [all, billing, result, status, q]);

  const k = useMemo(() => {
    const pkr = projects.filter(isPkr);
    const revenue = pkr.reduce((s, p) => s + (p.totalRevenuePaisa || 0), 0);
    const cost = pkr.reduce((s, p) => s + (p.totalLaborCostPaisa || 0), 0);
    const profit = revenue - cost;
    return {
      revenue,
      cost,
      profit,
      margin: revenue > 0 ? (profit / revenue) * 100 : null,
      inProfit: pkr.filter((p) => profitState(p) === 'profit').length,
      atLoss: pkr.filter((p) => profitState(p) === 'loss').length,
      billable: projects.reduce((s, p) => s + (p.totalBillableHours || 0), 0),
      hours: projects.reduce((s, p) => s + (p.totalLoggedHours || 0), 0),
      foreign: projects.filter((p) => !isPkr(p))
    };
  }, [projects]);

  const clients = useMemo(() => {
    const map = new Map();
    for (const p of projects.filter((x) => isPkr(x) && x.totalRevenuePaisa > 0)) map.set(p.client, (map.get(p.client) || 0) + p.totalRevenuePaisa);
    return foldOther([...map].map(([name, value]) => ({ name, value })), 'value');
  }, [projects]);

  const preset = PRESETS.find(([key]) => {
    const r = presetRange(key);
    return r.from === from && r.to === to;
  })?.[0];
  const applyPreset = (key) => {
    const r = presetRange(key);
    setFrom(r.from);
    setTo(r.to);
  };
  const filtered = billing || result || status || q.trim();

  if (!canSeeProfitability) {
    return (
      <Empty icon={ShieldAlert} title="You do not have access to profitability">
        This report uses salary data. Ask an administrator for the project profitability permission if you need it.
      </Empty>
    );
  }
  if (isLoading && !res) return <ScreenSkeleton variant="table" />;
  if (error && !res) {
    return (
      <Empty icon={ShieldAlert} title="Could not load profitability">
        {error?.data?.message || 'Something went wrong. Refresh to try again.'}
      </Empty>
    );
  }

  return (
    <motion.div className="space-y-6" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <CircleDollarSign className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Project profitability
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">What each project earned against what its team cost, from approved hours only.</p>
        </div>
        <RefreshButton onRefresh={refetch} isFetching={isFetching} />
      </header>

      {/* Period */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0A110D]" role="group" aria-label="Period">
          {PRESETS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={preset === key}
              onClick={() => applyPreset(key)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 ${
                preset === key ? 'bg-[#00C471] text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-[#049856] dark:text-slate-300 dark:hover:bg-[#111D17] dark:hover:text-emerald-300'
              }`}
            >
              {label}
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
        </div>
      </div>

      {/* KPIs: PKR projects only */}
      <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-3">
        <KpiTile icon={CircleDollarSign} label="Total revenue" value={k.revenue} format={(v) => fmtMoney(v)} hint="What PKR projects earned: billed hours, contract progress, or nothing for internal work." />
        <KpiTile icon={Wallet} tone="blue" label="Labour cost" value={k.cost} format={(v) => fmtMoney(v)} hint="The share of salaries spent on PKR projects, from approved hours." />
        <KpiTile
          icon={TrendingUp}
          tone={k.profit < 0 ? 'rose' : 'emerald'}
          label="Gross profit"
          value={k.profit}
          format={(v) => fmtMoney(v)}
          status={k.revenue || k.cost ? (k.profit < 0 ? 'critical' : 'good') : undefined}
          statusText={k.profit < 0 ? 'Losing money overall' : 'Making money overall'}
          hint="Revenue minus labour cost, PKR projects only."
        />
        <KpiTile icon={Percent} tone="amber" label="Overall margin" value={k.margin ?? '—'} format={fmtPct} hint={k.margin == null ? 'No PKR revenue in this view yet.' : 'Profit ÷ revenue: how much of each rupee earned is kept.'} />
        <KpiTile icon={Scale} tone="violet" label="Projects in profit vs at a loss" value={`${k.inProfit} in profit · ${k.atLoss} at a loss`} hint="PKR projects with activity. Break-even and idle projects are not counted." />
        <KpiTile icon={Clock} tone="slate" label="Approved hours" value={`${fmtHours(k.billable)} / ${fmtHours(k.hours)}`} hint="Billable out of total approved hours, all projects in this view." />
      </KpiGrid>

      {k.foreign.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Left out of the totals and charts, shown in their own currency below:{' '}
            {k.foreign.map((p) => `${p.projectCode} (${fmtMoneyFull(p.totalRevenuePaisa, p.currency)} revenue)`).join(', ')}. Margin not comparable: costs are in PKR.
          </span>
        </p>
      )}

      {/* Charts */}
      <div className="grid gap-4 xl:grid-cols-2">
        <RevenueCostChart projects={projects} />
        <ProfitChart projects={projects} />
      </div>
      <MonthlyTrendChart projects={projects} />
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Revenue by client" subtitle="Who the PKR revenue in this view came from.">
          <div className="px-2 pb-2">
            <Donut data={clients} format={(v) => fmtMoney(v)} centerLabel="revenue" />
          </div>
        </ChartCard>
        <BurnProgressChart projects={projects} />
      </div>

      {/* Projects */}
      <Section
        title="Projects"
        subtitle={`${projects.length} of ${all.length} projects${filtered ? ' match the filters' : ''}, most profitable first`}
        actions={<ViewToggle asTable={asTable} onChange={setAsTable} icons={[LayoutGrid, Table2]} />}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <label className="relative sm:w-64">
            <span className="sr-only">Search projects</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code or client" className={`${inputCls} pl-9`} />
          </label>
          <Select aria-label="Billing type" value={billing} onChange={(e) => setBilling(e.target.value)} className={selectCls}>
            <option value="">All billing types</option>
            {Object.entries(BILLING).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
          </Select>
          <Select aria-label="Result" value={result} onChange={(e) => setResult(e.target.value)} className={selectCls}>
            <option value="">All results</option>
            {Object.entries(STATE).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
          </Select>
          <Select aria-label="Project status" value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
            <option value="">All project statuses</option>
            {statuses.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s]?.label || s}</option>)}
          </Select>
        </div>
        <StatusLegend
          items={[
            { status: 'good', label: 'Profit', detail: 'earned more than it cost' },
            { status: 'critical', label: 'Loss', detail: 'cost more than it earned' },
            { status: 'warning', label: 'Break-even', detail: 'earned exactly its cost' },
            { status: 'neutral', label: 'No activity', detail: 'no approved hours or revenue' }
          ]}
        />
        {projects.length === 0 ? (
          <Empty icon={FolderOpen} title={all.length ? 'No projects match these filters' : 'No projects yet'}>
            {all.length ? 'Clear the search or pick another filter.' : 'Profitability appears once projects exist and their timesheets are approved.'}
          </Empty>
        ) : asTable ? (
          <ProjectTable projects={projects} onOpen={setOpen} />
        ) : (
          <motion.ul variants={staggerList} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {projects.map((p) => <ProjectCard key={p.projectId} p={p} onOpen={setOpen} />)}
          </motion.ul>
        )}
      </Section>

      <Explainer>
        <p><strong>Revenue</strong> depends on how the project is billed. Hourly projects earn approved billable hours × the hourly rate (a person's own rate wins over the project rate). Fixed-price projects earn the contract value × progress, so 40% done on a 9 Lac contract is 3.6 Lac. Non-billable projects are internal work and earn nothing.</p>
        <p><strong>Labour cost</strong> is approved hours × each person's basic salary ÷ 176 hours (22 working days of 8 hours). It is a share of salary that is already paid; this report never changes payroll.</p>
        <p><strong>Margin</strong> is profit ÷ revenue: how much of each rupee earned is kept after labour cost.</p>
        <p>Only <strong>approved</strong> timesheet hours count. Draft, submitted and rejected hours are left out until a manager approves them.</p>
        <p>Projects billed in another currency show revenue in that currency. Their margin is not comparable because costs are in PKR, so they are left out of the totals and charts.</p>
      </Explainer>

      <ProjectDetailDialog key={open?.projectId || 'closed'} project={open} onClose={() => setOpen(null)} />
    </motion.div>
  );
};
