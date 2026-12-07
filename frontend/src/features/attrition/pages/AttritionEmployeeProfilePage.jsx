/**
 * @file AttritionEmployeeProfilePage.jsx
 * @description /attrition/employees/:id (score id or employee id) — one person's risk: gauge, factor
 * breakdown, 26-week history, AI explanation with a retention plan, and retention actions.
 */

import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DoorOpen, ExternalLink, Lock, SearchX } from 'lucide-react';
import { useGetAttritionScoreByIdQuery } from '../attritionApi.js';
import { AttritionHeader, ChangeDelta, RiskBadge, useAttritionAccess } from '../components/attritionParts.jsx';
import { ChartCard, Explainer, timeAgo } from '../../projects/components/reportKit.jsx';
import { Avatar, cardCls } from '../../../components/common/kit.jsx';
import { EmptyState, ErrorState, Pulse } from '../components/employeeStates.jsx';
import { RiskGauge, FactorBreakdown, RiskHistoryChart, AddActionDialog, CompleteActionDialog } from '../components/employeeProfileParts.jsx';
import { InsightCard, ActionsTimeline } from '../components/employeeInsight.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const BACK = { to: '/attrition/employees', label: '← Employees at risk' };

function tenure(joiningDate) {
  if (!joiningDate) return null;
  const months = Math.max(0, Math.floor((Date.now() - new Date(joiningDate).getTime()) / (30.44 * 86400000)));
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (!y) return `${m} month${m === 1 ? '' : 's'}`;
  return `${y} year${y === 1 ? '' : 's'}${m ? ` ${m} month${m === 1 ? '' : 's'}` : ''}`;
}

function Meta({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{children || '—'}</dd>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading risk profile">
      <Pulse className="h-48" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Pulse className="h-80" />
        <Pulse className="h-80" />
      </div>
      <Pulse className="h-64" />
    </div>
  );
}

export function AttritionEmployeeProfilePage() {
  const { id } = useParams();
  const { canManage } = useAttritionAccess();
  const { data, isLoading, isError, error, refetch } = useGetAttritionScoreByIdQuery(id);
  const [dialog, setDialog] = useState({ open: false, key: 0, prefill: {} });
  const [completing, setCompleting] = useState(null);

  const openAdd = (prefill = {}) => setDialog((d) => ({ open: true, key: d.key + 1, prefill }));

  if (isLoading)
    return (
      <div className="space-y-6">
        <AttritionHeader title="Risk profile" back={BACK} />
        <ProfileSkeleton />
      </div>
    );

  if (isError || !data) {
    const status = error?.status;
    return (
      <div className="space-y-6">
        <AttritionHeader title="Risk profile" back={BACK} />
        {status === 403 ? (
          <EmptyState icon={Lock} title="You can't view this employee's risk" action={<Link to="/attrition/employees" className="text-sm font-semibold text-[#049856] hover:underline dark:text-[#00C471]">Back to employees</Link>}>
            They are outside the people you have attrition access to.
          </EmptyState>
        ) : status === 404 ? (
          <EmptyState icon={SearchX} title="No risk score yet" action={<Link to="/attrition" className="text-sm font-semibold text-[#049856] hover:underline dark:text-[#00C471]">Go to overview</Link>}>
            This employee has not been scored. Scores are created for active employees at the next recalculation.
          </EmptyState>
        ) : (
          <ErrorState message={error?.data?.message} onRetry={refetch} />
        )}
      </div>
    );
  }

  const emp = typeof data.employeeId === 'object' && data.employeeId ? data.employeeId : {};
  const scoreId = data._id;
  const leaving = data.riskLevel === 'Leaving';
  const change = data.previousScore == null ? null : data.riskScore - data.previousScore;
  const leavingReason = leaving && (data.topFactors || []).find((f) => f.startsWith('Resignation'));

  return (
    <div className="space-y-6">
      <AttritionHeader title={emp.name || 'Risk profile'} subtitle={`Last calculated ${timeAgo(data.calculatedAt)}`} back={BACK} />

      {leaving && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200" role="status">
          <DoorOpen className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-semibold">Confirmed leaving.</span> A resignation is in progress or they are serving notice, so the score is set to 100.
            {leavingReason ? ` ${leavingReason}.` : ''} Focus on a respectful exit and a clean handover.
          </p>
        </div>
      )}

      <section className={cn(cardCls, 'grid gap-6 p-5 md:grid-cols-[1fr_auto] md:items-center')}>
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-4">
            <Avatar name={emp.name} src={emp.avatar} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-slate-900 dark:text-white">{emp.name || 'Employee'}</h2>
              <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                {[emp.employeeCode, emp.designationId?.title].filter(Boolean).join(' · ')}
              </p>
              {emp._id && (
                <Link to={`/employees/${emp._id}`} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#049856] hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:text-[#00C471]">
                  Full employee profile <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Meta label="Department">{data.departmentId?.name}</Meta>
            <Meta label="Manager">{emp.managerId?.name}</Meta>
            <Meta label="Tenure">{tenure(emp.joiningDate)}</Meta>
            <Meta label="Status">{emp.status}</Meta>
          </dl>
        </div>
        <div className="flex flex-col items-center gap-2">
          <RiskGauge score={data.riskScore} level={data.riskLevel} />
          <div className="flex items-center gap-2">
            <RiskBadge level={data.riskLevel} size="lg" />
            <ChangeDelta change={change} />
            {change != null && <span className="text-[11px] text-slate-500 dark:text-slate-400">vs previous run</span>}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="What makes up the score" subtitle="Points each signal adds, out of its weight" bodyClass="px-3 pb-4">
          <FactorBreakdown factors={data.factors || []} level={data.riskLevel} />
        </ChartCard>
        <ChartCard title="Risk over time" subtitle="Weekly score for the last 26 weeks; dashed lines are the level thresholds">
          <RiskHistoryChart history={data.history || []} thresholds={data.model?.thresholds} level={data.riskLevel} />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <InsightCard scoreId={scoreId} canManage={canManage} onAddFromPlan={openAdd} />
        <ActionsTimeline actions={data.actions || []} canManage={canManage} onAdd={() => openAdd()} onComplete={setCompleting} />
      </div>

      <Explainer title="How to read this profile">
        <p>
          The score is the sum of the points in "What makes up the score". Each signal can add up to its weight, and the weights add up to 100.
          A signal with no data is left out and its weight is shared across the others.
        </p>
        <p>
          The explanation and plan are written from these same signals. They never change the score. Regenerate them after the data changes.
        </p>
      </Explainer>

      {canManage && (
        <>
          <AddActionDialog key={dialog.key} open={dialog.open} onClose={() => setDialog((d) => ({ ...d, open: false }))} scoreId={scoreId} prefill={dialog.prefill} />
          <CompleteActionDialog key={completing?._id || 'none'} action={completing} onClose={() => setCompleting(null)} />
        </>
      )}
    </div>
  );
}
