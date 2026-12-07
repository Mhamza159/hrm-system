/**
 * @file AttritionOverviewPage.jsx
 * @description /attrition — company (or team, by scope) attrition risk at a glance: KPIs, level mix,
 * weekly trend, top drivers, biggest movers and upcoming retention follow-ups.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Gauge, Flame, DoorOpen, TrendingUp, ClipboardList, RefreshCw, Sparkles, Users } from 'lucide-react';
import { useGetAttritionSummaryQuery, useRecalculateAttritionScoresMutation, useGetAttritionModelQuery } from '../attritionApi.js';
import { AttritionHeader, AttritionTabs, ChangeDelta, RiskBadge, SIGNAL_LABELS, useAttritionAccess } from '../components/attritionParts.jsx';
import { KpiTile, KpiGrid, ChartCard, Explainer, StatusPill, timeAgo } from '../../projects/components/reportKit.jsx';
import { Avatar, btn, cardCls } from '../../../components/common/kit.jsx';
import { RiskDonut, RiskTrendChart, HighRiskCountChart, DriversChart } from '../components/overviewCharts.jsx';
import { EmptyState, ErrorState, Pulse, fmtDate } from '../components/employeeStates.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function RecalcButton({ onClick, busy }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className={btn.primary}>
      <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} aria-hidden="true" />
      {busy ? 'Recalculating…' : 'Recalculate scores'}
    </button>
  );
}

function MoverList({ title, rows, empty }) {
  return (
    <div className="min-w-0">
      <h3 className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
      {rows.length ? (
        <ul className="space-y-1">
          {rows.map((m) => (
            <li key={m.scoreId}>
              <Link
                to={`/attrition/employees/${m.scoreId}`}
                className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:bg-[#13221B]"
              >
                <Avatar name={m.name} src={m.avatar} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{m.name}</span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">{m.employeeCode} · now {m.riskScore}</span>
                </span>
                <RiskBadge level={m.riskLevel} />
                <ChangeDelta change={m.change} className="w-10 justify-end" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 py-6 text-center text-xs text-slate-500 dark:text-slate-400">{empty}</p>
      )}
    </div>
  );
}

function FollowUps({ rows }) {
  if (!rows.length) return <p className="px-2 py-8 text-center text-sm text-slate-500 dark:text-slate-400">No open actions with a due date</p>;
  return (
    <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
      {rows.map((a) => (
        <li key={a._id}>
          <Link
            to={a.scoreId ? `/attrition/employees/${a.scoreId}` : '/attrition/actions'}
            className="flex items-start gap-3 px-2 py-2.5 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:bg-[#13221B]"
          >
            <Avatar name={a.employee?.name} src={a.employee?.avatar} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{a.employee?.name || 'Employee'}</span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{a.type}</span>
            </span>
            {a.overdue ? (
              <StatusPill status="critical">Overdue · {fmtDate(a.dueDate)}</StatusPill>
            ) : (
              <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">Due {fmtDate(a.dueDate)}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading attrition overview">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Pulse key={i} className="h-32" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Pulse className="h-72" />
        <Pulse className="h-72 lg:col-span-2" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Pulse className="h-64 lg:col-span-2" />
        <Pulse className="h-64" />
      </div>
    </div>
  );
}

function HowItWorks({ weights, thresholds }) {
  const w = weights || {};
  return (
    <Explainer title="How the risk score is computed">
      <p>
        Every active employee gets a score from 0 to 100 built from eight HR signals. Each signal gives 0 to its weight in points,
        and the points add up to the score. The score itself is deterministic: the same data always gives the same number.
      </p>
      {weights ? (
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {Object.entries(SIGNAL_LABELS).map(([k, label]) => (
            <li key={k} className="flex justify-between gap-3">
              <span>{label}</span>
              <span className="font-semibold tabular-nums">{w[k] ?? 0} pts max</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>The signals are {Object.values(SIGNAL_LABELS).join(', ').toLowerCase()}. HR sets how much each one weighs.</p>
      )}
      <p>
        When a signal has no data for someone, it is left out and its weight is shared across the other signals, so missing data
        never pushes a score up or down.
      </p>
      {thresholds && (
        <p>
          A score of {thresholds.high} or more is High, {thresholds.medium} to {thresholds.high - 1} is Medium, and below {thresholds.medium} is Low.
        </p>
      )}
      <p>
        Anyone with a resignation in progress or on notice is marked Leaving with a score of 100, whatever the signals say.
        An AI model then writes the plain-language explanation and the retention plan; it never changes the score.
      </p>
    </Explainer>
  );
}

export function AttritionOverviewPage() {
  const { canManage, canModel } = useAttritionAccess();
  const { data, isLoading, isError, error, refetch } = useGetAttritionSummaryQuery();
  const { data: model } = useGetAttritionModelQuery(undefined, { skip: !canModel });
  const [recalc, { isLoading: running }] = useRecalculateAttritionScoresMutation();

  const onRecalc = async () => {
    try {
      const r = await recalc().unwrap();
      toast.success(`Scored ${plural(r.evaluatedCount ?? 0, 'employee')} · ${plural(r.newAlerts ?? 0, 'new alert')}`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not recalculate the scores');
    }
  };

  const totals = data?.totals || {};
  const provider = data?.ai?.provider || 'Rules';
  const header = (
    <AttritionHeader
      title="Attrition risk"
      subtitle="Who might leave, why, and what is being done about it."
      actions={
        <>
          {data && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Last calculated {data.lastCalculatedAt ? timeAgo(data.lastCalculatedAt) : 'never'}
            </span>
          )}
          {canManage && <RecalcButton onClick={onRecalc} busy={running} />}
        </>
      }
    />
  );

  let body;
  if (isLoading) body = <OverviewSkeleton />;
  else if (isError) body = <ErrorState message={error?.data?.message} onRetry={refetch} />;
  else if (!totals.employees)
    body = (
      <EmptyState
        icon={Users}
        title="No risk scores yet"
        action={canManage && <RecalcButton onClick={onRecalc} busy={running} />}
      >
        Scores are calculated weekly from attendance, pay, growth, performance and other HR signals.
        {canManage ? ' Run the first calculation now to see who might be at risk.' : ' Ask HR to run the first calculation.'}
      </EmptyState>
    );
  else
    body = (
      <div className="space-y-6">
        <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-5">
          <KpiTile icon={Gauge} label="Average risk" value={totals.avgRisk} format={(v) => `${Math.round(v)}/100`} hint={`Across ${plural(totals.employees, 'employee')}, excluding those leaving`} />
          <KpiTile icon={Flame} tone="amber" label="High risk" value={totals.high} hint={totals.newHigh ? `${totals.newHigh} newly high since the last run` : 'No one new since the last run'} />
          <KpiTile icon={DoorOpen} tone="rose" label="Leaving" value={totals.leaving} hint="Resignation in progress or serving notice" />
          <KpiTile icon={TrendingUp} tone="violet" label="Rising" value={totals.rising} hint="Up 5 or more points since the last run" />
          <KpiTile
            icon={ClipboardList}
            tone="blue"
            label="Open retention actions"
            value={totals.openActions}
            status={totals.overdueActions ? 'critical' : undefined}
            statusText={totals.overdueActions ? `${totals.overdueActions} overdue` : undefined}
            hint={`${totals.doneActions || 0} done so far`}
          />
        </KpiGrid>

        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard title="Risk levels" subtitle="How many people sit at each level right now">
            <div className="px-2 pt-2">
              <RiskDonut distribution={data.distribution} />
            </div>
          </ChartCard>
          <ChartCard className="lg:col-span-2" title="Average risk by week" subtitle="Mean score over the last 12 weeks; dashed lines are the level thresholds">
            <RiskTrendChart trend={data.trend} thresholds={data.model?.thresholds} />
          </ChartCard>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard className="lg:col-span-2" title="Top risk drivers" subtitle="Average points each signal adds to a score (people who are leaving are left out)">
            <DriversChart drivers={data.drivers} />
          </ChartCard>
          <ChartCard title="High-risk people by week" subtitle="Count at High in each weekly snapshot">
            <HighRiskCountChart trend={data.trend} />
          </ChartCard>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard className="lg:col-span-2" title="Biggest movers" subtitle="Largest score changes since the previous run">
            <div className="grid gap-4 px-2 pt-1 sm:grid-cols-2">
              <MoverList title="Rising" rows={data.moversUp || []} empty="No one's score went up" />
              <MoverList title="Falling" rows={data.moversDown || []} empty="No one's score went down" />
            </div>
          </ChartCard>
          <ChartCard
            title="Upcoming follow-ups"
            subtitle="Open retention actions by due date"
            actions={<Link to="/attrition/actions" className="shrink-0 text-xs font-semibold text-[#049856] hover:underline dark:text-[#00C471]">All actions</Link>}
          >
            <FollowUps rows={data.upcomingActions || []} />
          </ChartCard>
        </div>

        <div className={cn(cardCls, 'flex items-start gap-3 px-4 py-3 text-xs text-slate-600 dark:text-slate-300')}>
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
          <p>
            <span className="font-semibold text-slate-900 dark:text-white">Explanations written by: {provider === 'Rules' ? 'Rules (no AI provider configured)' : provider}.</span>{' '}
            {provider === 'Rules'
              ? 'Each employee gets a template explanation built from their top signals.'
              : 'The AI explains each score and suggests a retention plan; if it is unavailable, a rules template is used instead.'}
          </p>
        </div>

        <HowItWorks weights={model?.weights} thresholds={data.model?.thresholds} />
      </div>
    );

  return (
    <div className="space-y-6">
      {header}
      <AttritionTabs />
      {body}
    </div>
  );
}
