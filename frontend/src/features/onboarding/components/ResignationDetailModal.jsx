/**
 * @file ResignationDetailModal.jsx
 * @description One resignation, for HR and managers: overview, the accept / reject decision,
 * the confidential exit interview (HR only) and the exit clearance link.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, ExternalLink, FileSignature, Gavel, MessageSquareText, Search, ThumbsDown, ThumbsUp, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useDecideResignationMutation, useGetExitInterviewQuery } from '../onboardingApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { Dialog, Avatar, Choice, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { Meter, timeAgo } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { RESIGNATION_REASONS, ResignationStatusChip, ChecklistStatusChip, PersonCell, empInfo, fmtDate, isoDate } from './lifecycleKit.jsx';
import { ResignationStepper, RatingBars, LetterButtons, daysBetween, daysLeftLabel } from './resignationParts.jsx';

const Fact = ({ label, children }) => (
  <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
    <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</dt>
    <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{children}</dd>
  </div>
);

const Note = ({ title, children, tone = 'slate' }) => (
  <div className={tone === 'rose' ? 'rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10' : 'rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1A3125]'}>
    <p className={tone === 'rose' ? 'text-xs font-semibold text-rose-700 dark:text-rose-300' : 'text-xs font-semibold text-slate-700 dark:text-slate-200'}>{title}</p>
    <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{children}</p>
  </div>
);

/* --------------------------------------------------------------- overview */

function OverviewTab({ r }) {
  const lwd = r.officialLastWorkingDay || r.intendedLastWorkingDay;
  return (
    <div className="space-y-5">
      <ResignationStepper resignation={r} />
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Fact label="Reason">{RESIGNATION_REASONS[r.reason] || r.reason}</Fact>
        <Fact label="Submitted">
          {fmtDate(r.submissionDate)} <span className="font-normal text-slate-500 dark:text-slate-400">({timeAgo(r.submissionDate)})</span>
        </Fact>
        <Fact label="Intended last day">{fmtDate(r.intendedLastWorkingDay)}</Fact>
        <Fact label="Official last day">{r.officialLastWorkingDay ? fmtDate(r.officialLastWorkingDay) : 'Not set yet'}</Fact>
        <Fact label="Time left">{r.status === 'accepted' || r.status === 'submitted' ? daysLeftLabel(lwd) : '—'}</Fact>
        <Fact label="Notice period">{r.noticePeriodDays != null ? `${r.noticePeriodDays} days` : '—'}</Fact>
      </dl>
      {r.comments && <Note title="Employee comments">{r.comments}</Note>}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Decision</p>
          {r.decidedAt ? (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {r.status === 'rejected' ? 'Not accepted' : 'Accepted'} on {fmtDate(r.decidedAt)}
              {r.decidedBy?.name && ` by ${r.decidedBy.name}`}
            </p>
          ) : (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{r.status === 'withdrawn' ? `Withdrawn by the employee${r.withdrawnAt ? ` on ${fmtDate(r.withdrawnAt)}` : ''}.` : 'Waiting for a decision.'}</p>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Handover to</p>
          <div className="mt-2">{r.handoverEmployeeId ? <PersonCell employee={r.handoverEmployeeId} size="sm" /> : <p className="text-sm text-slate-500 dark:text-slate-400">Not assigned</p>}</div>
        </div>
      </div>
      {r.rejectionReason && (
        <Note title="Reason it was not accepted" tone="rose">
          {r.rejectionReason}
        </Note>
      )}
      {r.decisionComments && <Note title="Decision remarks">{r.decisionComments}</Note>}
    </div>
  );
}

/* --------------------------------------------------------------- decision */

function HandoverPicker({ value, onChange, excludeId }) {
  const [search, setSearch] = useState('');
  const { data, isFetching } = useGetEmployeesQuery({ search, limit: 10, status: '(Active|Probation)' }, { skip: search.trim().length < 2 });
  const results = (data?.data?.items || []).filter((e) => String(e._id) !== String(excludeId));

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1A3125]">
        <PersonCell employee={value} size="sm" />
        <button type="button" className={btn.ghost} onClick={() => onChange(null)} aria-label="Remove handover person">
          <X className="h-4 w-4" aria-hidden="true" /> Change
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input id="rd-handover" className={`${inputCls} pl-9`} placeholder="Search by name or code (2+ letters)" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
      </div>
      {search.trim().length >= 2 && (
        <ul className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#1A3125]" aria-label="Matching employees">
          {isFetching && !results.length && <li className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">Searching…</li>}
          {!isFetching && !results.length && <li className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">No active employees match.</li>}
          {results.map((e) => {
            const p = empInfo(e);
            return (
              <li key={e._id}>
                <button type="button" onClick={() => onChange(e)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-[#13221B] dark:focus-visible:bg-[#13221B] cursor-pointer">
                  <Avatar name={p.name} src={p.avatar} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{p.name}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[p.code, p.designation, p.department].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function DecisionForm({ r, onDone }) {
  const submittedOn = isoDate(r.submissionDate);
  const intended = isoDate(r.intendedLastWorkingDay);
  const [mode, setMode] = useState('accepted');
  const [lwd, setLwd] = useState(intended);
  const [notice, setNotice] = useState(String(Math.min(180, Math.max(0, daysBetween(r.submissionDate, r.intendedLastWorkingDay) ?? 30))));
  const [handover, setHandover] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [comments, setComments] = useState('');
  const [error, setError] = useState('');
  const [decide, { isLoading }] = useDecideResignationMutation();

  const onLwd = (v) => {
    setLwd(v);
    const d = daysBetween(r.submissionDate, v);
    if (d != null) setNotice(String(Math.min(180, Math.max(0, d))));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const n = Number(notice);
    if (mode === 'accepted') {
      if (!lwd || lwd < submittedOn) return setError('The official last working day must be on or after the submission date.');
      if (notice !== '' && (!Number.isInteger(n) || n < 0 || n > 180)) return setError('Notice period must be a whole number from 0 to 180 days.');
    } else if (!rejectionReason.trim()) return setError('Give a reason for not accepting.');
    try {
      const res = await decide({
        id: r._id,
        status: mode,
        ...(mode === 'accepted'
          ? { officialLastWorkingDay: lwd, noticePeriodDays: notice === '' ? undefined : n, handoverEmployeeId: handover?._id }
          : { rejectionReason: rejectionReason.trim() }),
        comments: comments.trim() || undefined
      }).unwrap();
      toast.success(res?.message || (mode === 'accepted' ? 'Resignation accepted and exit clearance opened' : 'Resignation not accepted'));
      onDone?.();
    } catch (err) {
      const msg = err?.data?.message || 'Could not record the decision';
      setError(msg);
      toast.error(msg);
    }
  };

  return (
    <form id="resignation-decision" onSubmit={onSubmit} className="space-y-5">
      <Choice
        name="decision"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'accepted', label: 'Accept', description: 'Sets the employee to notice and opens their exit clearance.', icon: ThumbsUp },
          { value: 'rejected', label: 'Do not accept', description: 'The employee is told why and stays employed.', icon: ThumbsDown }
        ]}
      />
      {mode === 'accepted' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Official last working day" htmlFor="rd-lwd" hint={`Employee asked for ${fmtDate(r.intendedLastWorkingDay)}.`}>
            <input id="rd-lwd" type="date" required min={submittedOn} className={inputCls} value={lwd} onChange={(e) => onLwd(e.target.value)} />
          </Field>
          <Field label="Notice period (days)" htmlFor="rd-notice" hint="Filled from the submission and last day; 0 to 180.">
            <input id="rd-notice" type="number" min={0} max={180} step={1} className={inputCls} value={notice} onChange={(e) => setNotice(e.target.value)} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Handover person" htmlFor="rd-handover" optional hint="Who takes over this person's work.">
              <HandoverPicker value={handover} onChange={setHandover} excludeId={r.employeeId?._id} />
            </Field>
          </div>
        </div>
      ) : (
        <Field label="Reason for not accepting" htmlFor="rd-reject">
          <textarea id="rd-reject" rows={3} required maxLength={1000} className={textareaCls} value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} />
        </Field>
      )}
      <Field label="Remarks" htmlFor="rd-remarks" optional hint="The employee sees these with the decision.">
        <textarea id="rd-remarks" rows={3} maxLength={1000} className={textareaCls} value={comments} onChange={(e) => setComments(e.target.value)} />
      </Field>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <button type="submit" className={mode === 'accepted' ? btn.primary : btn.danger} disabled={isLoading}>
          {mode === 'accepted' ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
          {isLoading ? 'Saving…' : mode === 'accepted' ? 'Accept resignation' : 'Do not accept'}
        </button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------- exit interview */

function ExitInterviewTab({ r }) {
  const accepted = r.status === 'accepted';
  const { data, error, isLoading, isFetching, refetch } = useGetExitInterviewQuery(r._id, { skip: !accepted });
  if (!accepted) return <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">The exit interview opens once the resignation is accepted.</p>;
  if (isLoading) return <div className="h-48 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0A110D]" />;
  if (error?.status === 404) return <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">Not submitted yet. The employee can fill it in from their resignation page.</p>;
  if (error) return <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />;
  const ei = data?.data || {};
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">Submitted {fmtDate(ei.submittedAt)}. Confidential: HR only.</p>
        <Chip meta={{ label: ei.wouldRecommend ? 'Would recommend us' : 'Would not recommend us', tone: ei.wouldRecommend ? 'emerald' : 'rose' }} />
      </div>
      <div className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
        <p className="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-200">Ratings (1 to 5)</p>
        <RatingBars ratings={ei.ratings} />
      </div>
      <Note title="Main reason for leaving">{ei.primaryReason || '—'}</Note>
      <div className="grid gap-4 md:grid-cols-2">
        <Note title="Feedback on management">{ei.feedbackManagement || 'No comment'}</Note>
        <Note title="Feedback on the company">{ei.feedbackCompany || 'No comment'}</Note>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- clearance */

function ClearanceTab({ r }) {
  const c = r.clearance;
  if (!c) return <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{r.status === 'submitted' ? 'Exit clearance opens when the resignation is accepted.' : 'No exit clearance for this resignation.'}</p>;
  const done = c.status === 'completed';
  const p = empInfo(r.employeeId);
  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-xl border border-slate-200 p-5 dark:border-[#1A3125]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Exit clearance</p>
          <ChecklistStatusChip status={c.status} />
        </div>
        <Meter value={c.progressPercent || 0} status={done ? 'good' : 'warning'} label="Clearance progress" />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{c.progressPercent || 0}%</span> of tasks done. IT, department, finance, admin and HR each sign off their part there.
        </p>
        <Link to={`/offboarding?open=${c.checklistId}`} className={btn.primary}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open exit clearance
        </Link>
      </div>
      <div className="space-y-2 rounded-xl border border-slate-200 p-5 dark:border-[#1A3125]">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Service letters</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{done ? 'Clearance is complete, so the letters are ready.' : 'Available once clearance is complete.'}</p>
        <LetterButtons employeeId={p._id} cleared={done} name={p.name} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ modal */

export const ResignationDetailModal = ({ isOpen, onClose, resignation: r, onDecided }) => {
  const { can, canScope } = usePermission();
  const [tab, setTab] = useState('overview');
  if (!r) return null;
  const p = empInfo(r.employeeId);
  const canDecide = r.status === 'submitted' && can('offboard.manage');
  const canInterview = canScope('offboard.manage', 'all');
  const tabs = [
    ['overview', 'Overview', FileSignature],
    canDecide && ['decision', 'Decision', Gavel],
    canInterview && ['interview', 'Exit interview', MessageSquareText],
    ['clearance', 'Clearance', ClipboardCheck]
  ].filter(Boolean);
  const active = tabs.some(([k]) => k === tab) ? tab : 'overview';

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      width="max-w-4xl"
      height="h-[85vh]"
      icon={FileSignature}
      title={p.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <ResignationStatusChip status={r.status} />
          <span>{[p.code, p.designation, p.department].filter(Boolean).join(' · ')}</span>
        </span>
      }
    >
      <div className="space-y-5">
        <div className={tabBarCls} role="tablist" aria-label="Resignation sections">
          {tabs.map(([k, label, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={active === k} className={tabCls(active === k)} onClick={() => setTab(k)}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          {active === 'overview' && <OverviewTab r={r} />}
          {active === 'decision' && (
            <DecisionForm
              key={r._id}
              r={r}
              onDone={() => {
                onDecided?.();
                setTab('overview');
              }}
            />
          )}
          {active === 'interview' && <ExitInterviewTab r={r} />}
          {active === 'clearance' && <ClearanceTab r={r} />}
        </div>
      </div>
    </Dialog>
  );
};

export default ResignationDetailModal;
