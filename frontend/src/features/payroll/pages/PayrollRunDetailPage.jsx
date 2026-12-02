/**
 * @file PayrollRunDetailPage.jsx
 * @description One month's payroll run as it moves through three gates: review (adjust slips),
 * approved & frozen (record disbursement), and disbursed (receipt, slips released to employees).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  CheckCircle2,
  FileCheck2,
  AlertTriangle,
  Search,
  SlidersHorizontal,
  Eye,
  Lock,
  Trash2,
  Download,
  Banknote,
  Landmark,
  ReceiptText,
  TrendingUp,
  TrendingDown,
  CircleDashed,
  FileText,
  Users
} from 'lucide-react';
import { toast } from 'sonner';
import { useGetPayrollRunByIdQuery, useApprovePayrollRunMutation, useMarkPayrollPaidMutation, useDeletePayrollRunMutation } from '../payrollApi.js';
import { PayslipAdjustmentDrawer } from '../components/PayslipAdjustmentDrawer.jsx';
import { PayslipPreviewModal } from '../components/PayslipPreviewModal.jsx';
import { BankAdviceExportModal } from '../components/BankAdviceExportModal.jsx';
import { MONTHS, formatPkr, RunStatusBadge, Pager } from '../components/PayrollParts.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { cn } from '../../../lib/utils.js';

const LIMIT = 20;
const METHODS = [
  { value: 'bank_transfer', label: 'Bank transfer', icon: Landmark },
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'cheque', label: 'Cheque', icon: ReceiptText }
];
const methodLabel = (m) => METHODS.find((x) => x.value === m)?.label || m || '—';
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const todayIso = () => new Date().toISOString().slice(0, 10);
const actorName = (a) => (a && typeof a === 'object' ? a.name || a.email : '') || '';

const btn = {
  primary:
    'h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
  quiet:
    'h-9 px-3 shrink-0 whitespace-nowrap inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer',
  danger:
    'h-9 px-3 inline-flex items-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer'
};

/** The three gates with who moved the run through each and when. */
function GateTimeline({ run }) {
  const stage = run.status === 'paid' ? 2 : run.status === 'approved' ? 1 : 0;
  const gates = [
    { title: 'Generated for review', who: actorName(run.generatedBy), when: run.createdAt, hint: 'Check slips and adjust where needed' },
    { title: 'Approved & frozen', who: actorName(run.approvedBy), when: run.approvedAt, hint: 'Figures locked, ready to pay' },
    { title: 'Disbursed', who: actorName(run.paidBy), when: run.paidAt, hint: 'Slips released to employees' }
  ];
  return (
    <ol className="grid sm:grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {gates.map((g, i) => {
        const done = i < stage || (i === stage && run.status === 'paid');
        const current = i === stage && !done;
        return (
          <li
            key={g.title}
            aria-current={current ? 'step' : undefined}
            className={cn(
              'relative px-4 py-3.5 flex gap-3 border-slate-100 dark:border-slate-800',
              i > 0 && 'border-t sm:border-t-0 sm:border-l',
              current && 'bg-emerald-50/60 dark:bg-emerald-950/20'
            )}
          >
            <span
              className={cn(
                'mt-0.5 w-7 h-7 shrink-0 rounded-full grid place-items-center text-xs font-bold',
                done && 'bg-[#00C471] text-white',
                current && 'bg-white dark:bg-slate-900 text-[#049856] ring-2 ring-[#00C471]',
                !done && !current && 'bg-slate-100 dark:bg-slate-800 text-slate-400'
              )}
            >
              {done ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cn('text-sm font-bold', done || current ? 'text-slate-900 dark:text-white' : 'text-slate-400')}>{g.title}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {done || (current && i === 0) ? [g.who, day(g.when)].filter(Boolean).join(', ') || 'Done' : current ? 'Waiting on you' : g.hint}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Run totals as one strip; net payable is the anchor. */
function TotalsStrip({ run }) {
  const items = [
    { label: 'Employees', value: run.totalEmployees ?? 0, plain: true },
    { label: 'Gross pay', value: run.totalGrossPay },
    { label: 'Deductions', value: run.totalDeductions },
    { label: 'Income tax', value: run.totalTaxWithheld },
    { label: 'EOBI (employee + employer)', value: (run.totalEobiEmployee || 0) + (run.totalEobiEmployer || 0) },
    { label: 'Overtime', value: run.totalOvertimePay }
  ];
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:flex-row">
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 flex-1">
        {items.map((it) => (
          <div key={it.label} className="px-4 py-3 border-b sm:border-b-0 border-slate-100 dark:border-slate-800 xl:border-r last:border-r-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{it.label}</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">{it.plain ? it.value : formatPkr(it.value)}</p>
          </div>
        ))}
      </div>
      <div className="px-5 py-3 bg-emerald-50 dark:bg-emerald-950/30 border-t lg:border-t-0 lg:border-l border-emerald-100 dark:border-emerald-900/50 lg:min-w-[15rem]">
        <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Net payable</p>
        <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">{formatPkr(run.totalNetPay)}</p>
      </div>
    </div>
  );
}

function Check({ ok, title, text }) {
  return (
    <li className="flex gap-2.5">
      {ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />}
      <div className="text-xs">
        <p className="font-semibold text-slate-800 dark:text-slate-100">{title}</p>
        <p className="text-slate-500 dark:text-slate-400">{text}</p>
      </div>
    </li>
  );
}

/** Review stage: what to look at before approving. */
function ReviewPanel({ run, checks, canApprove, onApprove }) {
  const prev = checks?.previous;
  const delta = prev?.totalNetPay ? ((run.totalNetPay - prev.totalNetPay) / prev.totalNetPay) * 100 : null;
  const bigSwing = delta !== null && Math.abs(delta) >= 15;
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 grid lg:grid-cols-[1fr_auto] gap-5">
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Before you approve</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Approving freezes every slip. Fix anything below with Adjust first.</p>
        <ul className="mt-3 grid sm:grid-cols-3 gap-4">
          <Check
            ok={!checks?.zeroOrNegativeNet}
            title={checks?.zeroOrNegativeNet ? `${checks.zeroOrNegativeNet} slip${checks.zeroOrNegativeNet === 1 ? '' : 's'} with no net pay` : 'Every slip has net pay'}
            text={checks?.zeroOrNegativeNet ? 'Deductions use up the whole salary. Check loans and unpaid leave.' : 'No slip is zero or negative.'}
          />
          <Check
            ok={!checks?.withoutBankAccount}
            title={checks?.withoutBankAccount ? `${checks.withoutBankAccount} without a bank account` : 'Bank accounts on file'}
            text={checks?.withoutBankAccount ? 'They will be left out of the bank advice and need cash or cheque.' : 'Everyone can be paid by bank transfer.'}
          />
          <Check
            ok={!bigSwing}
            title={
              delta === null
                ? 'No previous month to compare'
                : `${delta >= 0 ? 'Up' : 'Down'} ${Math.abs(delta).toFixed(1)}% on ${MONTHS[prev.month - 1]}`
            }
            text={
              delta === null
                ? 'This is the first run on record.'
                : `${formatPkr(prev.totalNetPay)} net for ${prev.totalEmployees ?? '—'} employees last month.${bigSwing ? ' Large change, worth a look.' : ''}`
            }
          />
        </ul>
      </div>
      {canApprove && (
        <div className="flex lg:flex-col lg:justify-center gap-2">
          <button type="button" className={btn.primary} onClick={onApprove}>
            <FileCheck2 className="w-4 h-4" /> Approve & freeze
          </button>
        </div>
      )}
    </section>
  );
}

/** Approved stage: record how and when salaries went out. */
function DisbursePanel({ run, checks, canPay, onSubmit, onBankAdvice }) {
  const [form, setForm] = useState({ paymentMethod: 'bank_transfer', paidAt: todayIso(), disbursementReference: '', notes: '' });
  const needsRef = form.paymentMethod !== 'cash';
  const valid = form.paidAt && form.paidAt <= todayIso() && (!needsRef || form.disbursementReference.trim());
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const input =
    'h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00C471]/40';

  return (
    <section className="rounded-xl border border-violet-200 dark:border-violet-900/60 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 sm:px-5 py-3 bg-violet-50/70 dark:bg-violet-950/30 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-violet-900 dark:text-violet-200 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5" />
          Frozen{run.approvedAt ? ` on ${day(run.approvedAt)}` : ''}{actorName(run.approvedBy) ? ` by ${actorName(run.approvedBy)}` : ''}. Employees can already see their slips.
        </p>
        <button type="button" className={btn.quiet} onClick={onBankAdvice}>
          <Download className="w-3.5 h-3.5" /> Bank advice file
        </button>
      </div>
      {canPay ? (
        <form
          className="p-4 sm:p-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) onSubmit(form);
          }}
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Record disbursement</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Once salaries have left the company account, record it here. Each slip will show the method, date and reference.
            </p>
          </div>
          <fieldset>
            <legend className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Paid by</legend>
            <div className="flex flex-wrap gap-2">
              {METHODS.map(({ value, label, icon: Icon }) => (
                <label
                  key={value}
                  className={cn(
                    'h-9 px-3 inline-flex items-center gap-2 rounded-lg border text-xs font-semibold cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40',
                    form.paymentMethod === value
                      ? 'border-[#00C471] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  )}
                >
                  <input type="radio" name="paymentMethod" value={value} checked={form.paymentMethod === value} onChange={set('paymentMethod')} className="sr-only" />
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </label>
              ))}
            </div>
            {form.paymentMethod === 'bank_transfer' && checks?.withoutBankAccount > 0 && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                {checks.withoutBankAccount} employee{checks.withoutBankAccount === 1 ? ' has' : 's have'} no bank account and must be paid separately.
              </p>
            )}
          </fieldset>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
              <span>Disbursement date</span>
              <input type="date" required max={todayIso()} value={form.paidAt} onChange={set('paidAt')} className={input} />
            </label>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
              <span>
                {form.paymentMethod === 'cheque' ? 'Cheque number' : 'Transaction reference'}
                {!needsRef && <span className="font-normal text-slate-400"> (optional)</span>}
              </span>
              <input
                type="text"
                required={needsRef}
                maxLength={100}
                value={form.disbursementReference}
                onChange={set('disbursementReference')}
                placeholder={form.paymentMethod === 'cheque' ? 'e.g. 00451278' : 'e.g. IBFT-2026-03-0012'}
                className={input}
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
              <span>
                Note <span className="font-normal text-slate-400">(optional)</span>
              </span>
              <input type="text" maxLength={500} value={form.notes} onChange={set('notes')} placeholder="Anything finance should know" className={input} />
            </label>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paying <b className="text-slate-900 dark:text-white tabular-nums">{formatPkr(run.totalNetPay)}</b> to {run.totalEmployees ?? 0} employees
            </p>
            <button type="submit" disabled={!valid} className={btn.primary}>
              <CheckCircle2 className="w-4 h-4" /> Mark as disbursed
            </button>
          </div>
        </form>
      ) : (
        <p className="p-4 sm:p-5 text-xs text-slate-500 dark:text-slate-400">Waiting for someone with payroll approval rights to record the disbursement.</p>
      )}
    </section>
  );
}

/** Paid stage: the receipt. */
function PaidReceipt({ run, onBankAdvice }) {
  // Cash runs usually have no reference; show only the facts that exist.
  const rows = [
    ['Paid on', day(run.paidAt)],
    ['Method', methodLabel(run.paymentMethod)],
    ['Reference', run.disbursementReference],
    ['Recorded by', actorName(run.paidBy)]
  ].filter(([, v]) => v);
  return (
    <section className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center gap-4 xl:gap-8">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span className="w-10 h-10 shrink-0 rounded-full bg-[#00C471] text-white grid place-items-center">
          <CheckCircle2 className="w-5 h-5" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {formatPkr(run.totalNetPay)} disbursed to {run.totalEmployees ?? 0} employees
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Every slip is marked paid and available in My Payslips. This run can no longer change.</p>
          {run.notes && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">Note: {run.notes}</p>}
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-3 text-xs xl:border-l xl:border-slate-100 xl:dark:border-slate-800 xl:pl-8">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">{v}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className={btn.quiet} onClick={onBankAdvice}>
        <Download className="w-3.5 h-3.5" /> Bank advice file
      </button>
    </section>
  );
}

export function PayrollRunDetailPage() {
  const { canScope } = usePermission();
  const { id } = useParams();
  const navigate = useNavigate();
  const accessToken = useSelector((state) => state.auth?.accessToken);

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const [bankAdviceOpen, setBankAdviceOpen] = useState(false);
  const [confirm, setConfirm] = useState(null); // 'approve' | 'archive' | { pay: form }

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, isFetching, isError, error, refetch } = useGetPayrollRunByIdQuery({ id, page, limit: LIMIT, ...(debounced ? { search: debounced } : {}) });
  const [approvePayrollRun, { isLoading: isApproving }] = useApprovePayrollRunMutation();
  const [markPayrollPaid, { isLoading: isPaying }] = useMarkPayrollPaidMutation();
  const [deletePayrollRun, { isLoading: isDeleting }] = useDeletePayrollRunMutation();

  const run = data?.data?.run || {};
  const payslips = data?.data?.payslips || [];
  const meta = data?.data?.meta || {};
  const checks = data?.data?.checks;
  const period = run.month ? `${MONTHS[run.month - 1]} ${run.year}` : '';

  const canApprove = canScope('payroll.approve', 'all');
  const canManage = canScope('payroll.manage', 'all');
  const inReview = run.status === 'draft' || run.status === 'review';
  const total = meta.totalDocs ?? meta.total ?? payslips.length;

  const subtitle = useMemo(() => {
    const parts = [];
    if (run.payDate && run.status !== 'paid') parts.push(`Pay date ${day(run.payDate)}`);
    return parts.join(', ');
  }, [run.payDate, run.status]);

  const runAction = async (fn, success) => {
    try {
      await fn();
      toast.success(success);
      setConfirm(null);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Something went wrong. Try again.');
    }
  };

  const handleDownloadPdf = async (slipId) => {
    try {
      const res = await fetch(`/api/v1/payslips/${slipId}/pdf`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        credentials: 'include'
      });
      if (!res.ok) throw new Error('The salary slip PDF could not be generated.');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = (res.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'Salary_Slip.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (isLoading) {
    return <ScreenSkeleton variant="table" title="Payroll run" message="Loading slips and totals…" rows={6} />;
  }
  if (isError) {
    return (
      <div className="space-y-4">
        <BackButton fallback="/payroll/runs" />
        <ErrorState error={error} onRetry={refetch} onBack={() => navigate('/payroll/runs')} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <BackButton fallback="/payroll/runs" />

      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{period} payroll</h1>
            <RunStatusBadge status={run.status} />
          </div>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {canManage && (
            <Link to="/payroll/payslip-template" className={btn.quiet}>
              <FileText className="w-3.5 h-3.5" /> Slip template
            </Link>
          )}
          {inReview && canManage && (
            <button type="button" className={btn.danger} onClick={() => setConfirm('archive')}>
              <Trash2 className="w-3.5 h-3.5" /> Archive run
            </button>
          )}
        </div>
      </header>

      <GateTimeline run={run} />

      {inReview && <ReviewPanel run={run} checks={checks} canApprove={canApprove} onApprove={() => setConfirm('approve')} />}
      {run.status === 'approved' && (
        <DisbursePanel run={run} checks={checks} canPay={canApprove} onSubmit={(form) => setConfirm({ pay: form })} onBankAdvice={() => setBankAdviceOpen(true)} />
      )}
      {run.status === 'paid' && <PaidReceipt run={run} onBankAdvice={() => setBankAdviceOpen(true)} />}

      <TotalsStrip run={run} />

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-400" /> Salary slips
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {inReview ? 'Highest net pay first. Adjust a slip to add a bonus or a deduction.' : 'Frozen. Open a slip to view, print or download it.'}
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search employees"
              placeholder="Search name or employee code"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/40"
            />
          </div>
        </div>

        <div className={cn('overflow-x-auto transition-opacity', isFetching && 'opacity-60')}>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th scope="col" className="py-2.5 px-4">Employee</th>
                <th scope="col" className="py-2.5 px-4">Paid into</th>
                <th scope="col" className="py-2.5 px-4 text-right">Gross</th>
                <th scope="col" className="py-2.5 px-4 text-right">Deductions</th>
                <th scope="col" className="py-2.5 px-4 text-right">Net pay</th>
                <th scope="col" className="py-2.5 px-4 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {payslips.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    {debounced ? `No employee matches “${debounced}”.` : 'This run has no slips.'}
                  </td>
                </tr>
              )}
              {payslips.map((slip) => {
                const emp = slip.employeeId && typeof slip.employeeId === 'object' ? slip.employeeId : {};
                const name = emp.name || 'Employee';
                const bank = emp.bankDetails;
                const noNet = (slip.netPay || 0) <= 0;
                return (
                  <tr key={slip._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-[12rem]">
                        <PersonAvatar name={name} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {[emp.employeeCode, emp.designationId?.title, emp.departmentId?.name].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {bank ? (
                        <span className="text-slate-700 dark:text-slate-300">
                          {bank.bankName || 'Bank'} <span className="text-slate-400 tabular-nums">{bank.account}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <CircleDashed className="w-3 h-3" /> No bank account
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatPkr(slip.grossPay)}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-rose-600 dark:text-rose-400 whitespace-nowrap">
                      {slip.totalDeductions ? `− ${formatPkr(slip.totalDeductions)}` : formatPkr(0)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span className={cn('text-sm font-bold tabular-nums', noNet ? 'text-amber-600' : 'text-slate-900 dark:text-white')}>{formatPkr(slip.netPay)}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {inReview && canManage && (
                          <button
                            type="button"
                            onClick={() => setAdjusting(slip)}
                            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" /> Adjust
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewing(slip)}
                          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> View slip
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-3">
          <Pager page={page} limit={LIMIT} total={total} onPage={setPage} />
        </div>
      </section>

      <PayslipAdjustmentDrawer
        isOpen={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        payslip={adjusting}
        runId={id}
        onSuccess={() => setAdjusting(null)}
      />
      <PayslipPreviewModal isOpen={Boolean(previewing)} onClose={() => setPreviewing(null)} payslip={previewing} onDownloadPdf={handleDownloadPdf} />
      <BankAdviceExportModal isOpen={bankAdviceOpen} onClose={() => setBankAdviceOpen(false)} runId={id} />

      <ConfirmDialog
        isOpen={confirm === 'approve'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => runAction(() => approvePayrollRun(id).unwrap(), `${period} payroll approved and frozen.`)}
        title={`Approve ${period} payroll?`}
        message="Every slip is frozen and released to employees. Adjustments are no longer possible after this."
        details={
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <dt className="text-slate-500">Employees</dt>
            <dd className="text-right font-semibold tabular-nums">{run.totalEmployees ?? 0}</dd>
            <dt className="text-slate-500">Net payable</dt>
            <dd className="text-right font-semibold tabular-nums">{formatPkr(run.totalNetPay)}</dd>
          </dl>
        }
        confirmText={isApproving ? 'Approving…' : 'Approve & freeze'}
        icon={FileCheck2}
        isLoading={isApproving}
      />

      <ConfirmDialog
        isOpen={Boolean(confirm?.pay)}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          runAction(
            () =>
              markPayrollPaid({
                runId: id,
                paymentMethod: confirm.pay.paymentMethod,
                paidAt: confirm.pay.paidAt,
                ...(confirm.pay.disbursementReference.trim() ? { disbursementReference: confirm.pay.disbursementReference.trim() } : {}),
                ...(confirm.pay.notes.trim() ? { notes: confirm.pay.notes.trim() } : {})
              }).unwrap(),
            `${period} payroll marked as disbursed.`
          )
        }
        title={`Mark ${period} payroll as disbursed?`}
        message="Loan installments and expense claims in this run are settled, and every slip is marked paid. This cannot be undone."
        details={
          confirm?.pay && (
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-slate-500">Amount</dt>
              <dd className="text-right font-semibold tabular-nums">{formatPkr(run.totalNetPay)}</dd>
              <dt className="text-slate-500">Method</dt>
              <dd className="text-right font-semibold">{methodLabel(confirm.pay.paymentMethod)}</dd>
              <dt className="text-slate-500">Date</dt>
              <dd className="text-right font-semibold">{day(confirm.pay.paidAt)}</dd>
              {confirm.pay.disbursementReference.trim() && (
                <>
                  <dt className="text-slate-500">Reference</dt>
                  <dd className="text-right font-semibold break-all">{confirm.pay.disbursementReference.trim()}</dd>
                </>
              )}
            </dl>
          )
        }
        confirmText={isPaying ? 'Recording…' : 'Mark as disbursed'}
        icon={CheckCircle2}
        isLoading={isPaying}
      />

      <ConfirmDialog
        isOpen={confirm === 'archive'}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          runAction(async () => {
            await deletePayrollRun(id).unwrap();
            navigate('/payroll/runs');
          }, `${period} payroll moved to the archive.`)
        }
        title={`Archive ${period} payroll?`}
        message="The run and its slips move to the archive, and the month can be generated again. You can restore it later from the archive."
        confirmText={isDeleting ? 'Archiving…' : 'Archive run'}
        isDestructive
        confirmVariant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
