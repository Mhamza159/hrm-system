/**
 * @file FinalSettlementDetailPage.jsx
 * @description One exit settlement: the statement (every earning and deduction with how it was
 * worked out), the employee, exit and clearance, and the action for its stage: prepare
 * (recalculate, adjust, submit), review (approve, return, hold, reject), pay, and the history.
 */

import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { toast } from 'sonner';
import {
  FileDown,
  RefreshCw,
  Send,
  FileCheck2,
  Undo2,
  PauseCircle,
  XCircle,
  PlayCircle,
  Trash2,
  Plus,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Landmark,
  Banknote,
  ReceiptText,
  PackageX
} from 'lucide-react';
import { useGetSettlementQuery, useSettlementActionMutation, useRemoveSettlementAdjustmentMutation } from '../payrollApi.js';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import {
  SettlementStatus,
  ClearanceSummary,
  CommentDialog,
  Dialog,
  EXIT_TYPES,
  METHOD,
  CLEARANCE_AREAS,
  money,
  day,
  isoDay,
  inputCls,
  btn
} from '../settlement/settlementParts.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const ACTION_TEXT = {
  created: 'Prepared',
  recalculated: 'Recalculated',
  adjustment_added: 'Adjustment added',
  adjustment_removed: 'Adjustment removed',
  submit: 'Sent for approval',
  approve: 'Approved',
  return: 'Returned to draft',
  reject: 'Rejected',
  hold: 'Put on hold',
  resume: 'Resumed',
  cancel: 'Cancelled',
  paid: 'Paid',
  payment_failed: 'Payment could not be completed'
};

function Card({ title, children, className }) {
  return (
    <section className={cn('rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900', className)}>
      {title && <h2 className="px-4 pt-3.5 pb-2 text-sm font-bold text-slate-900 dark:text-white">{title}</h2>}
      {children}
    </section>
  );
}
const Row = ({ k, v }) => (
  <div className="flex justify-between gap-4 py-1.5 text-xs">
    <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
    <dd className="font-semibold text-slate-900 dark:text-white text-right">{v || '—'}</dd>
  </div>
);

/** Earnings or deductions, each with the basis the server recorded. */
function Lines({ title, items, total, tone, editable, onRemove }) {
  return (
    <div>
      <div className="flex items-baseline justify-between px-4 pb-1.5 border-b border-slate-100 dark:border-slate-800">
        <h3 className={cn('text-xs font-bold', tone)}>{title}</h3>
        <span className="text-[11px] text-slate-400">PKR</span>
      </div>
      <ul className="divide-y divide-slate-50 dark:divide-slate-800/60">
        {items.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">None</li>}
        {items.map((l) => (
          <li key={l._id} className="px-4 py-2.5 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-slate-800 dark:text-slate-100">
                {l.label}
                {l.source === 'manual' && (
                  <span className="ml-1.5 align-middle px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    Adjustment{l.addedBy?.name ? ` by ${l.addedBy.name}` : ''}
                  </span>
                )}
              </p>
              {l.basis && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{l.basis}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{Math.round(l.amount / 100).toLocaleString('en-PK')}</span>
              {editable && l.source === 'manual' && (
                <button type="button" onClick={() => onRemove(l)} aria-label={`Remove ${l.label}`} className="w-7 h-7 grid place-items-center rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="px-4 py-2 flex justify-between text-sm font-bold text-slate-900 dark:text-white border-t-2 border-slate-100 dark:border-slate-800">
        <span>Total {title.toLowerCase()}</span>
        <span className="tabular-nums">{Math.round(total / 100).toLocaleString('en-PK')}</span>
      </div>
    </div>
  );
}

function AdjustmentForm({ onAdd, busy }) {
  const [f, setF] = useState({ kind: 'deduction', label: '', amount: '', reason: '' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const valid = f.label.trim() && Number(f.amount) > 0 && f.reason.trim().length >= 5;
  return (
    <form
      className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        const ok = await onAdd({ kind: f.kind, label: f.label.trim(), amount: Math.round(Number(f.amount) * 100), reason: f.reason.trim() });
        if (ok) setF({ kind: f.kind, label: '', amount: '', reason: '' });
      }}
    >
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Add an adjustment</p>
      <div className="grid sm:grid-cols-[8rem_minmax(0,1fr)_9rem] gap-2">
        <Select aria-label="Type" className={inputCls} value={f.kind} onChange={set('kind')}>
          <option value="earning">Earning</option>
          <option value="deduction">Deduction</option>
        </Select>
        <input aria-label="Name" className={inputCls} placeholder="e.g. Income tax on gratuity" value={f.label} onChange={set('label')} maxLength={80} />
        <input aria-label="Amount in PKR" className={inputCls} type="number" min="1" step="1" placeholder="Amount (PKR)" value={f.amount} onChange={set('amount')} />
      </div>
      <div className="flex gap-2">
        <input aria-label="Reason" className={inputCls} placeholder="Why this is needed (shown to the approver and on the statement)" value={f.reason} onChange={set('reason')} maxLength={300} />
        <button type="submit" disabled={!valid || busy} className={btn.quiet}>
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>
    </form>
  );
}

function PayForm({ s, onPay, busy }) {
  const [f, setF] = useState({ method: 'bank_transfer', paidAt: today(), reference: '', remarks: '' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const needsRef = f.method !== 'cash';
  const valid = f.paidAt && f.paidAt <= today() && (!needsRef || f.reference.trim());
  return (
    <Card title="Record payment">
      <form
        className="px-4 pb-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onPay(f);
        }}
      >
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {s.netSettlement >= 0 ? `Pay ${money(s.netSettlement)} to ${s.employeeId?.name}.` : `${s.employeeId?.name} owes ${money(s.netSettlement)}. Record when it has been received.`} Loans, claims and
          leave days in this settlement are closed when you save.
        </p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Paid by">
          {[
            ['bank_transfer', Landmark],
            ['cash', Banknote],
            ['cheque', ReceiptText]
          ].map(([v, Icon]) => (
            <label
              key={v}
              className={cn(
                'h-9 px-3 inline-flex items-center gap-2 rounded-lg border text-xs font-semibold cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40',
                f.method === v ? 'border-[#00C471] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              )}
            >
              <input type="radio" name="method" value={v} checked={f.method === v} onChange={set('method')} className="sr-only" />
              <Icon className="w-3.5 h-3.5" /> {METHOD[v]}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
            <span>Date</span>
            <input type="date" className={inputCls} max={today()} value={f.paidAt} onChange={set('paidAt')} />
          </label>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
            <span>{f.method === 'cheque' ? 'Cheque number' : 'Reference'}{!needsRef && <span className="font-normal text-slate-400"> (optional)</span>}</span>
            <input className={inputCls} value={f.reference} onChange={set('reference')} maxLength={100} />
          </label>
        </div>
        <input aria-label="Remarks" className={inputCls} placeholder="Remarks (optional)" value={f.remarks} onChange={set('remarks')} maxLength={300} />
        <button type="submit" disabled={!valid || busy} className={cn(btn.primary, 'w-full')}>
          <CheckCircle2 className="w-4 h-4" /> {busy ? 'Recording…' : 'Mark as paid'}
        </button>
      </form>
    </Card>
  );
}

export function FinalSettlementDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermission();
  const accessToken = useSelector((state) => state.auth?.accessToken);
  const { data, isLoading, isError, error, refetch } = useGetSettlementQuery(id);
  const [act, { isLoading: acting }] = useSettlementActionMutation();
  const [removeLine] = useRemoveSettlementAdjustmentMutation();
  const [dialog, setDialog] = useState(null); // return | hold | reject | cancel | approve | recalc
  const [recalc, setRecalc] = useState(null);
  const [override, setOverride] = useState('');
  const s = data?.data;

  const run = async (action, body = {}, success) => {
    try {
      await act({ id, action, ...body }).unwrap();
      if (success) toast.success(success);
      setDialog(null);
      return true;
    } catch (err) {
      toast.error(err?.data?.message || 'Something went wrong. Try again.');
      return false;
    }
  };

  const downloadStatement = async () => {
    try {
      const res = await fetch(`/api/v1/final-settlements/${id}/statement`, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, credentials: 'include' });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error('The statement could not be generated.');
    }
  };

  const earnings = useMemo(() => (s?.lines || []).filter((l) => l.kind === 'earning'), [s]);
  const deductions = useMemo(() => (s?.lines || []).filter((l) => l.kind === 'deduction'), [s]);

  if (isLoading) return <ScreenSkeleton variant="profile" title="Exit settlement" message="Loading the settlement…" />;
  if (isError || !s) {
    return (
      <div className="space-y-4">
        <BackButton fallback="/payroll/settlement" />
        <ErrorState error={error} onRetry={refetch} onBack={() => navigate('/payroll/settlement')} />
      </div>
    );
  }

  const e = s.employeeId || {};
  const p = s.permissions || {};
  const draft = s.status === 'draft';
  const clearance = s.liveClearance || s.clearance;
  const cleared = clearance?.status === 'completed' && !clearance?.activeAssets?.length;
  const selfReview = p.preparedByYou && !isSuperAdmin;

  // The three gates with who/when
  const gates = [
    { label: 'Prepared', done: true, who: s.createdBy?.name, when: s.createdAt },
    { label: 'Approved', done: ['approved', 'paid'].includes(s.status), who: s.approvedBy?.name, when: s.approvedAt },
    { label: 'Paid', done: s.status === 'paid', who: s.payment?.paidBy?.name, when: s.payment?.paidAt }
  ];
  const stopped = ['on_hold', 'rejected', 'cancelled'].includes(s.status);
  const lastNote = [...(s.history || [])].reverse().find((h) => ['hold', 'reject', 'cancel', 'return'].includes(h.action));

  return (
    <div className="space-y-5">
      <BackButton fallback="/payroll/settlement" />

      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <PersonAvatar name={e.name} src={e.avatar} size="lg" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{e.name}</h1>
              <SettlementStatus status={s.status} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {s.reference} · {EXIT_TYPES[s.exitType]}, last day {day(s.lastWorkingDate)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn.quiet} onClick={downloadStatement}>
            <FileDown className="w-3.5 h-3.5" /> Statement
          </button>
          {draft && p.canManage && (
            <>
              <button type="button" className={btn.quiet} onClick={() => setRecalc({ lastWorkingDate: isoDay(s.lastWorkingDate), exitType: s.exitType, waiveNotice: s.notice?.waived, waiverReason: s.notice?.waiverReason || '' })}>
                <RefreshCw className="w-3.5 h-3.5" /> Recalculate
              </button>
              <button type="button" className={btn.danger} onClick={() => setDialog('cancel')}>
                <XCircle className="w-3.5 h-3.5" /> Cancel
              </button>
              <button type="button" className={btn.primary} disabled={acting} onClick={() => run('submit', {}, 'Sent for approval.')}>
                <Send className="w-3.5 h-3.5" /> Send for approval
              </button>
            </>
          )}
          {s.status === 'pending_approval' && p.canApprove && (
            <>
              <button type="button" className={btn.quiet} onClick={() => setDialog('return')}>
                <Undo2 className="w-3.5 h-3.5" /> Return
              </button>
              <button type="button" className={btn.quiet} onClick={() => setDialog('hold')}>
                <PauseCircle className="w-3.5 h-3.5" /> Hold
              </button>
              <button type="button" className={btn.danger} onClick={() => setDialog('reject')}>
                <XCircle className="w-3.5 h-3.5" /> Reject
              </button>
              <button type="button" className={btn.primary} disabled={selfReview} title={selfReview ? 'Someone else must approve a settlement you prepared' : undefined} onClick={() => { setOverride(''); setDialog('approve'); }}>
                <FileCheck2 className="w-3.5 h-3.5" /> Approve
              </button>
            </>
          )}
          {s.status === 'approved' && p.canApprove && (
            <button type="button" className={btn.quiet} onClick={() => setDialog('hold')}>
              <PauseCircle className="w-3.5 h-3.5" /> Hold
            </button>
          )}
          {s.status === 'on_hold' && p.canManage && (
            <>
              <button type="button" className={btn.danger} onClick={() => setDialog('cancel')}>
                <XCircle className="w-3.5 h-3.5" /> Cancel
              </button>
              <button type="button" className={btn.primary} onClick={() => run('resume', {}, 'Back in draft.')}>
                <PlayCircle className="w-3.5 h-3.5" /> Resume
              </button>
            </>
          )}
        </div>
      </header>

      {/* Gates */}
      <ol className="grid sm:grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {gates.map((g, i) => (
          <li key={g.label} className={cn('px-4 py-3 flex gap-3 border-slate-100 dark:border-slate-800', i > 0 && 'border-t sm:border-t-0 sm:border-l')}>
            <span className={cn('mt-0.5 w-7 h-7 shrink-0 rounded-full grid place-items-center text-xs font-bold', g.done ? 'bg-[#00C471] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400')}>
              {g.done ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cn('text-sm font-bold', g.done ? 'text-slate-900 dark:text-white' : 'text-slate-400')}>{g.label}</p>
              <p className="text-xs text-slate-500 truncate">{g.done ? [g.who, day(g.when)].filter(Boolean).join(', ') : 'Not yet'}</p>
            </div>
          </li>
        ))}
      </ol>
      {(stopped || s.status === 'draft') && lastNote && (
        <div className={cn('rounded-xl border px-4 py-3 text-sm flex gap-2', stopped ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300')}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p>
            <b>{ACTION_TEXT[lastNote.action]}</b> by {lastNote.by?.name || 'someone'} on {day(lastNote.at)}: {lastNote.comment}
          </p>
        </div>
      )}
      {!draft && s.status !== 'paid' && (
        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5" /> Figures are locked. Return the settlement to draft to change them.
        </p>
      )}

      <div className="grid xl:grid-cols-[minmax(0,1fr)_22rem] gap-5 items-start">
        {/* Statement */}
        <Card>
          <div className="px-4 pt-3.5 pb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Settlement statement</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calculated {day(s.calculation?.calculatedAt)} from payroll, leave, loan and expense records. Gross {money(s.calculation?.grossSalary)}, basic{' '}
                {money(s.calculation?.basicSalary)} a month.
              </p>
            </div>
          </div>
          <div className="space-y-4 pb-3">
            <Lines title="Earnings" items={earnings} total={s.totalEarnings} tone="text-emerald-700 dark:text-emerald-400" editable={draft && p.canManage} onRemove={(l) => removeLine({ id, lineId: l._id }).unwrap().then(() => toast.success('Adjustment removed.')).catch((err) => toast.error(err?.data?.message || 'Could not remove it.'))} />
            <Lines title="Deductions" items={deductions} total={s.totalDeductions} tone="text-rose-700 dark:text-rose-400" editable={draft && p.canManage} onRemove={(l) => removeLine({ id, lineId: l._id }).unwrap().then(() => toast.success('Adjustment removed.')).catch((err) => toast.error(err?.data?.message || 'Could not remove it.'))} />
          </div>
          <div className={cn('mx-3 mb-3 relative rounded-lg pl-5 pr-4 py-3.5 flex flex-wrap items-center justify-between gap-2', s.netSettlement >= 0 ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-rose-50 dark:bg-rose-950/30')}>
            <span className={cn('absolute left-0 inset-y-0 w-1.5 rounded-l-lg', s.netSettlement >= 0 ? 'bg-[#00C471]' : 'bg-rose-500')} aria-hidden="true" />
            <span className={cn('text-sm font-semibold', s.netSettlement >= 0 ? 'text-emerald-900 dark:text-emerald-200' : 'text-rose-900 dark:text-rose-200')}>
              {s.netSettlement >= 0 ? 'Net payable to employee' : 'Net recoverable from employee'}
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">{money(s.netSettlement)}</span>
          </div>
          {draft && p.canManage && <AdjustmentForm busy={acting} onAdd={(body) => run('adjustments', body, 'Adjustment added.')} />}
          {draft && (
            <p className="px-4 py-2.5 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800">
              Income tax on the settlement is not worked out automatically. Add it as a deduction if it applies.
            </p>
          )}
        </Card>

        {/* Side */}
        <div className="space-y-5">
          {s.status === 'approved' && p.canApprove && <PayForm s={s} busy={acting} onPay={(f) => run('pay', { method: f.method, paidAt: f.paidAt, reference: f.reference.trim(), remarks: f.remarks.trim() }, 'Settlement marked as paid.')} />}
          {s.status === 'paid' && (
            <Card title="Payment">
              <dl className="px-4 pb-3">
                <Row k="Paid on" v={day(s.payment?.paidAt)} />
                <Row k="Method" v={METHOD[s.payment?.method]} />
                <Row k="Reference" v={s.payment?.reference} />
                <Row k="Recorded by" v={s.payment?.paidBy?.name} />
                {s.payment?.remarks && <Row k="Remarks" v={s.payment.remarks} />}
              </dl>
            </Card>
          )}

          <Card title="Employee">
            <dl className="px-4 pb-3">
              <Row k="Employee code" v={e.employeeCode} />
              <Row k="Designation" v={e.designationId?.title} />
              <Row k="Department" v={e.departmentId?.name} />
              <Row k="Reports to" v={e.managerId?.name} />
              <Row k="Employment type" v={e.employmentType} />
              <Row k="Joined" v={day(e.joiningDate)} />
              <Row k="Service" v={`${s.calculation?.serviceYears ?? 0} years (${(s.calculation?.serviceDays ?? 0).toLocaleString('en-PK')} days)`} />
            </dl>
          </Card>

          <Card title="Exit and notice">
            <dl className="px-4 pb-3">
              <Row k="Exit type" v={EXIT_TYPES[s.exitType]} />
              <Row k="Last working date" v={day(s.lastWorkingDate)} />
              {s.notice?.requiredDays ? (
                <>
                  <Row k="Notice required" v={`${s.notice.requiredDays} days`} />
                  <Row k="Notice served" v={`${s.notice.servedDays} days`} />
                  <Row k="Not served" v={s.notice.waived ? `${s.notice.shortfallDays} days, waived` : `${s.notice.shortfallDays} days`} />
                  {s.notice.waived && <Row k="Waiver reason" v={s.notice.waiverReason} />}
                </>
              ) : (
                <Row k="Notice" v="No notice on record" />
              )}
            </dl>
          </Card>

          <Card title="Exit clearance">
            <div className="px-4 pb-3 space-y-2">
              <ClearanceSummary clearance={clearance} />
              {clearance?.activeAssets?.length > 0 && (
                <ul className="text-xs text-rose-700 dark:text-rose-400 space-y-0.5">
                  {clearance.activeAssets.map((a) => (
                    <li key={a} className="flex items-center gap-1.5">
                      <PackageX className="w-3 h-3" /> {a}
                    </li>
                  ))}
                </ul>
              )}
              {s.clearance?.overrideReason && (
                <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-2.5 py-2">
                  Approved without full clearance by {s.clearance.overriddenBy?.name || 'the approver'}: {s.clearance.overrideReason}
                </p>
              )}
              {clearance?.status === 'not_started' && <p className="text-xs text-slate-500">No offboarding checklist exists. It is created when a resignation is accepted.</p>}
            </div>
          </Card>

          {s.history && (
            <Card title="History">
              <ol className="px-4 pb-4 space-y-3">
                {[...s.history].reverse().map((h, i) => (
                  <li key={i} className="relative pl-4 text-xs">
                    <span className="absolute left-0 top-1.5 w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      {ACTION_TEXT[h.action] || h.action}
                      {h.net !== null && h.net !== undefined && <span className="font-normal text-slate-400 tabular-nums"> · net {money(h.net)}{h.net < 0 ? ' owed' : ''}</span>}
                    </p>
                    <p className="text-slate-500">
                      {h.by?.name || 'System'}, {new Date(h.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {h.comment && <p className="text-slate-600 dark:text-slate-300 mt-0.5">{h.comment}</p>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      </div>

      {/* Decisions with a reason */}
      {['return', 'hold', 'reject', 'cancel'].map((a) => (
        <CommentDialog
          key={a}
          open={dialog === a}
          loading={acting}
          danger={a === 'reject' || a === 'cancel'}
          title={{ return: 'Return to draft', hold: 'Put on hold', reject: 'Reject settlement', cancel: 'Cancel settlement' }[a]}
          subtitle={{
            return: 'The preparer can then correct it and send it again.',
            hold: 'Nothing moves until it is resumed.',
            reject: 'This settlement ends here; a new one can be prepared.',
            cancel: 'This settlement ends here; a new one can be prepared.'
          }[a]}
          label="Reason"
          confirmText={{ return: 'Return to draft', hold: 'Put on hold', reject: 'Reject', cancel: 'Cancel settlement' }[a]}
          onClose={() => setDialog(null)}
          onConfirm={(comment) => run(a, { comment }, `${{ return: 'Returned to draft', hold: 'On hold', reject: 'Rejected', cancel: 'Cancelled' }[a]}.`)}
        />
      ))}

      <Dialog
        open={dialog === 'approve'}
        title={`Approve ${money(s.netSettlement)} for ${e.name}?`}
        subtitle="The figures lock and the employee is told it has been approved. Payment is recorded separately."
        onClose={() => setDialog(null)}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="button" className={btn.primary} disabled={acting || (!cleared && override.trim().length < 5)} onClick={() => run('approve', cleared ? {} : { overrideReason: override.trim() }, 'Settlement approved.')}>
              <FileCheck2 className="w-4 h-4" /> Approve
            </button>
          </>
        }
      >
        {cleared ? (
          <p className="text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Exit clearance is complete and all assets are returned.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Clearance is not complete</p>
              <p className="text-xs mt-0.5">
                {clearance?.pendingCategories?.length ? `Pending: ${clearance.pendingCategories.map((c) => CLEARANCE_AREAS[c] || c).join(', ')}. ` : ''}
                {clearance?.activeAssets?.length ? `${clearance.activeAssets.length} asset(s) not returned. ` : ''}
                {clearance?.status === 'not_started' ? 'No offboarding checklist exists. ' : ''}
                You can still approve, but the reason is recorded.
              </p>
            </div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
              <span>Reason for approving without full clearance</span>
              <input className={inputCls} value={override} onChange={(ev) => setOverride(ev.target.value)} maxLength={300} autoFocus />
            </label>
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(recalc)}
        title="Recalculate"
        subtitle="Every system line is worked out again from current records. Adjustments you added are kept."
        onClose={() => setRecalc(null)}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setRecalc(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={acting || !recalc?.lastWorkingDate || (recalc?.waiveNotice && (recalc?.waiverReason || '').trim().length < 3)}
              onClick={async () => {
                if (await run('recalculate', recalc, 'Recalculated.')) setRecalc(null);
              }}
            >
              <RefreshCw className="w-4 h-4" /> Recalculate
            </button>
          </>
        }
      >
        {recalc && (
          <>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
                <span>Exit type</span>
                <Select className={inputCls} value={recalc.exitType} onChange={(ev) => setRecalc((r) => ({ ...r, exitType: ev.target.value }))}>
                  {Object.entries(EXIT_TYPES).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
                <span>Last working date</span>
                <input type="date" className={inputCls} value={recalc.lastWorkingDate} onChange={(ev) => setRecalc((r) => ({ ...r, lastWorkingDate: ev.target.value }))} />
              </label>
            </div>
            {s.notice?.requiredDays > 0 && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" className="accent-[#00C471]" checked={Boolean(recalc.waiveNotice)} onChange={(ev) => setRecalc((r) => ({ ...r, waiveNotice: ev.target.checked }))} />
                  Waive the {s.notice.requiredDays}-day notice period
                </label>
                {recalc.waiveNotice && <input className={inputCls} placeholder="Why the notice is waived" value={recalc.waiverReason} onChange={(ev) => setRecalc((r) => ({ ...r, waiverReason: ev.target.value }))} />}
              </div>
            )}
          </>
        )}
      </Dialog>
    </div>
  );
}

export default FinalSettlementDetailPage;
