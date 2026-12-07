/**
 * @file employeeInsight.jsx
 * @description AI insight card (summary, drivers, retention plan, talking points) and the retention
 * actions timeline for the attrition Employee profile page. AI text is rendered as plain text.
 */

import React from 'react';
import { toast } from 'sonner';
import { Sparkles, RefreshCw, Plus, MessageCircle, CheckCircle2, XCircle, User, CalendarClock } from 'lucide-react';
import { useGetAttritionInsightQuery, useRegenerateAttritionInsightMutation, useUpdateRetentionActionMutation } from '../attritionApi.js';
import { ACTION_STATUS } from './attritionParts.jsx';
import { ChartCard, StatusPill, fmtDateTime } from '../../projects/components/reportKit.jsx';
import { btn } from '../../../components/common/kit.jsx';
import { ErrorState, Pulse, fmtDate } from './employeeStates.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const OWNER = { manager: 'Manager', hr: 'HR' };

export function InsightCard({ scoreId, canManage, onAddFromPlan }) {
  const { data: insight, isLoading, isError, error, refetch } = useGetAttritionInsightQuery(scoreId, { skip: !scoreId });
  const [regenerate, { isLoading: regenerating }] = useRegenerateAttritionInsightMutation();

  const onRegenerate = async () => {
    try {
      await regenerate(scoreId).unwrap();
      toast.success('Explanation regenerated');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not regenerate the explanation');
    }
  };

  const isRules = insight?.provider === 'Rules';
  return (
    <ChartCard
      title="Why this score, and what to do"
      subtitle={insight ? `Written by ${insight.provider} · ${fmtDateTime(insight.generatedAt)}` : 'Plain-language explanation and a retention plan'}
      actions={
        canManage && insight ? (
          <button type="button" onClick={onRegenerate} disabled={regenerating} className={btn.quiet}>
            <RefreshCw className={cn('h-3.5 w-3.5', regenerating && 'animate-spin')} aria-hidden="true" />
            {regenerating ? 'Regenerating…' : 'Regenerate'}
          </button>
        ) : null
      }
      bodyClass="px-5 pb-5"
    >
      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Writing the explanation">
          <Pulse className="h-12" />
          <Pulse className="h-24" />
          <Pulse className="h-20" />
        </div>
      ) : isError ? (
        <ErrorState title="Could not load the explanation" message={error?.data?.message} onRetry={refetch} />
      ) : insight ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">{insight.summary}</p>
          </div>
          {isRules && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
              Written from rules because no AI provider is configured or available. The score is the same either way.
            </p>
          )}

          {insight.drivers?.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Main drivers</h3>
              <ul className="space-y-1.5">
                {insight.drivers.map((d, i) => (
                  <li key={i} className="text-sm text-slate-700 dark:text-slate-200">
                    <span className="font-semibold text-slate-900 dark:text-white">{d.factor}:</span> {d.explanation}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {insight.retentionPlan?.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Suggested retention plan</h3>
              <ol className="space-y-2">
                {insight.retentionPlan.map((p, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 p-3 dark:border-[#1A3125]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 text-sm font-medium text-slate-900 dark:text-white">{p.action}</p>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onAddFromPlan({ type: p.type, note: `${p.action}. ${p.why || ''}`.trim().slice(0, 1000), source: 'ai_plan' })}
                          className={btn.ghost}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add as action
                        </button>
                      )}
                    </div>
                    {p.why && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{p.why}</p>}
                    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{p.type}</span>
                      {p.owner && <span>Owner: {OWNER[p.owner] || p.owner}</span>}
                      {p.timeline && <span>{p.timeline}</span>}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {insight.talkingPoints?.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Talking points for a one-on-one</h3>
              <ul className="space-y-1.5">
                {insight.talkingPoints.map((q, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    {q}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : null}
    </ChartCard>
  );
}

/** actions: newest first, from getAttritionScoreById */
export function ActionsTimeline({ actions = [], canManage, onAdd, onComplete }) {
  const [update, { isLoading }] = useUpdateRetentionActionMutation();
  const cancel = async (a) => {
    try {
      await update({ id: a._id, status: 'cancelled' }).unwrap();
      toast.success('Action cancelled');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not cancel the action');
    }
  };
  const now = Date.now();

  return (
    <ChartCard
      title="Retention actions"
      subtitle="Steps planned or taken for this person"
      actions={canManage ? <button type="button" onClick={onAdd} className={btn.primary}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add action</button> : null}
      bodyClass="px-5 pb-5"
    >
      {!actions.length ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No actions yet.{canManage ? ' Add one, or use a step from the suggested plan.' : ''}
        </p>
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-[#1A3125]">
          {actions.map((a) => {
            const st = ACTION_STATUS[a.status] || ACTION_STATUS.open;
            const overdue = a.status === 'open' && a.dueDate && new Date(a.dueDate).getTime() < now;
            return (
              <li key={a._id} className="relative">
                <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-300 dark:border-[#111D17] dark:bg-slate-500" aria-hidden="true" />
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{a.type}</p>
                  <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', st.chip)}>{st.label}</span>
                  {overdue && <StatusPill status="critical">Overdue</StatusPill>}
                  {a.source === 'ai_plan' && <span className="text-[11px] text-slate-500 dark:text-slate-400">From suggested plan</span>}
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{a.note}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1"><User className="h-3 w-3" aria-hidden="true" />{a.ownerName || 'Unassigned'}</span>
                  {a.dueDate && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3 w-3" aria-hidden="true" />Due {fmtDate(a.dueDate)}</span>}
                  <span>Added {fmtDate(a.createdAt)}{a.riskAtCreation != null ? ` at risk ${a.riskAtCreation}` : ''}</span>
                </p>
                {a.outcome && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-[#0A110D] dark:text-slate-200">
                    <span className="font-semibold">Outcome:</span> {a.outcome}
                  </p>
                )}
                {canManage && a.status === 'open' && (
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => onComplete(a)} className={btn.ghost}>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Mark done
                    </button>
                    <button type="button" onClick={() => cancel(a)} disabled={isLoading} className={btn.ghost}>
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Cancel action
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </ChartCard>
  );
}
