/**
 * @file resignationParts.jsx
 * @description Pieces of the resignation screens: the status stepper, the employee's own resignation
 * panel (submit, withdraw, exit interview, clearance and letters) and the 1–5 rating controls.
 */

import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { Check, CalendarClock, Download, FileSignature, Lock, MessageSquareText, Send, Star, Undo2, UserRoundCheck } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import {
  useSubmitResignationMutation,
  useWithdrawResignationMutation,
  useSubmitExitInterviewMutation,
  downloadServiceLetter
} from '../onboardingApi.js';
import { Dialog, btn, inputCls, textareaCls, cardCls, Field } from '../../../components/common/kit.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Meter } from '../../projects/components/reportKit.jsx';
import { Chip, tintBtn } from '../../projects/components/projectParts.jsx';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import {
  RESIGNATION_REASONS,
  EXIT_RATINGS,
  ResignationStatusChip,
  ChecklistStatusChip,
  PersonCell,
  fmtDate,
  daysUntil
} from './lifecycleKit.jsx';
import { Select } from '../../../components/common/Select.jsx';

/** Local calendar date as YYYY-MM-DD (toISOString would shift it near midnight) */
export const todayLocal = () => new Date().toLocaleDateString('en-CA');
const DAY = 86400000;
/** Whole days from a to b (dates only) */
export const daysBetween = (a, b) => (a && b ? Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / DAY) : null);

export const daysLeftLabel = (d) => {
  const n = daysUntil(d);
  if (n == null) return '—';
  if (n > 0) return `${n} day${n === 1 ? '' : 's'} left`;
  if (n === 0) return 'Today';
  return 'Passed';
};

/* ---------------------------------------------------------------- stepper */

const STEPS = ['Submitted', 'Accepted', 'Clearance', 'Cleared'];

/** Index of the last step reached: 0 submitted, 1 accepted, 2 clearance open, 3 cleared */
function reachedStep(r) {
  if (r.status !== 'accepted') return 0;
  if (!r.clearance) return 1;
  return r.clearance.status === 'completed' ? 3 : 2;
}

export function ResignationStepper({ resignation: r }) {
  const ended = r.status === 'rejected' || r.status === 'withdrawn';
  const reached = reachedStep(r);
  const steps = ended ? ['Submitted', r.status === 'rejected' ? 'Not accepted' : 'Withdrawn'] : STEPS;
  return (
    <ol className="flex items-center gap-2" aria-label="Resignation progress">
      {steps.map((label, i) => {
        const done = ended ? i === 0 : i <= reached;
        const next = !ended && i === reached + 1;
        const end = ended && i === 1;
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-2" aria-current={next ? 'step' : undefined}>
            <span
              className={cn(
                'grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold',
                done && 'bg-[#00C471] text-white',
                next && 'border-2 border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
                end && (r.status === 'rejected' ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' : 'bg-slate-200 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300'),
                !done && !next && !end && 'border border-slate-200 bg-white text-slate-400 dark:border-[#1A3125] dark:bg-[#0A110D]'
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
            </span>
            <span className={cn('truncate text-xs font-semibold', done || end ? 'text-slate-900 dark:text-white' : next ? 'text-amber-700 dark:text-amber-300' : 'text-slate-400')}>
              {label}
              {done && <span className="sr-only"> (done)</span>}
            </span>
            {i < steps.length - 1 && <span className={cn('h-px min-w-4 flex-1', done ? 'bg-[#00C471]' : 'bg-slate-200 dark:bg-[#1A3125]')} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------------------------------------------------------- ratings */

const SCALE = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };

/** 1–5 star picker (radio group) */
export function StarPicker({ value, onChange, label, disabled }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={label} className="inline-flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <motion.button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} – ${SCALE[n]}`}
            disabled={disabled}
            onClick={() => onChange(n)}
            whileTap={reduce || disabled ? undefined : { scale: 0.9 }}
            transition={springs.snappy}
            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white transition-colors hover:border-amber-300 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 cursor-pointer dark:border-[#1A3125] dark:bg-[#0A110D]"
          >
            <Star className={cn('h-4 w-4', value && n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} aria-hidden="true" />
          </motion.button>
        ))}
      </div>
      <span className={cn('text-xs', value ? 'font-semibold text-slate-700 dark:text-slate-200' : 'text-slate-400')}>{value ? `${value} · ${SCALE[value]}` : 'Not rated'}</span>
    </div>
  );
}

/** Read-only 1–5 bars, one per exit-interview rating */
export function RatingBars({ ratings = {} }) {
  return (
    <ul className="space-y-3">
      {Object.entries(EXIT_RATINGS).map(([key, label]) => {
        const v = Number(ratings[key]) || 0;
        return (
          <li key={key} className="grid grid-cols-[minmax(0,140px)_1fr_auto] items-center gap-3 text-xs">
            <span className="truncate font-medium text-slate-700 dark:text-slate-200">{label}</span>
            <Meter value={v} max={5} status={v >= 4 ? 'good' : v === 3 ? 'neutral' : 'warning'} label={`${label}: ${v} of 5`} />
            <span className="w-24 tabular-nums text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">{v || '—'}</span>/5 {SCALE[v] ? `· ${SCALE[v]}` : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Accessible on/off switch */
export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 disabled:cursor-not-allowed disabled:opacity-60',
        checked ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-[#1A3125]'
      )}
    >
      <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5' : 'translate-x-0.5')} />
    </button>
  );
}

/* ------------------------------------------------------- submit resignation */

export function SubmitResignationDialog({ open, onClose }) {
  const [form, setForm] = useState({ intendedLastWorkingDay: '', reason: 'better_opportunity', comments: '' });
  const [error, setError] = useState('');
  const [submit, { isLoading }] = useSubmitResignationMutation();
  const today = todayLocal();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.intendedLastWorkingDay || form.intendedLastWorkingDay < today) return setError('Pick a last working day from today onwards.');
    try {
      const res = await submit({ ...form, comments: form.comments.trim() || undefined }).unwrap();
      toast.success(res?.message || 'Resignation submitted');
      setForm({ intendedLastWorkingDay: '', reason: 'better_opportunity', comments: '' });
      onClose();
    } catch (err) {
      const msg = err?.data?.message || 'Could not submit your resignation';
      setError(msg);
      toast.error(msg);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={FileSignature}
      title="Submit resignation"
      subtitle="Your manager and HR are notified and review it."
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="submit" form="resignation-form" className={btn.primary} disabled={isLoading}>
            <Send className="h-4 w-4" aria-hidden="true" /> {isLoading ? 'Submitting…' : 'Submit resignation'}
          </button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <form id="resignation-form" onSubmit={onSubmit} className="space-y-4">
          <Field label="Intended last working day" htmlFor="rs-lwd" hint="HR confirms the official date when they accept.">
            <input id="rs-lwd" type="date" min={today} required className={inputCls} value={form.intendedLastWorkingDay} onChange={set('intendedLastWorkingDay')} />
          </Field>
          <Field label="Main reason" htmlFor="rs-reason">
            <Select id="rs-reason" className={inputCls} value={form.reason} onChange={set('reason')}>
              {Object.entries(RESIGNATION_REASONS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Comments" htmlFor="rs-comments" optional>
            <textarea id="rs-comments" rows={6} maxLength={1000} className={textareaCls} value={form.comments} onChange={set('comments')} placeholder="Anything you want your manager and HR to know" />
          </Field>
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </p>
          )}
        </form>
        <aside className="h-fit rounded-xl bg-slate-50 p-4 text-sm dark:bg-[#0A110D]">
          <p className="font-semibold text-slate-900 dark:text-white">What happens next</p>
          <ol className="mt-3 space-y-3 text-xs text-slate-600 dark:text-slate-300">
            {[
              'Your manager and HR review the request.',
              'If accepted, HR sets your official last working day and a handover person.',
              'Your exit clearance opens: return assets and finish handover tasks.',
              'Once clearance is complete you can download your experience and relieving letters.'
            ].map((t, i) => (
              <li key={t} className="flex gap-2">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">You can withdraw it while it is still under review.</p>
        </aside>
      </div>
    </Dialog>
  );
}

/* ----------------------------------------------------------- exit interview */

const EMPTY_RATINGS = Object.fromEntries(Object.keys(EXIT_RATINGS).map((k) => [k, null]));

export function ExitInterviewCard({ resignation: r }) {
  const [ratings, setRatings] = useState(EMPTY_RATINGS);
  const [primaryReason, setPrimaryReason] = useState(RESIGNATION_REASONS[r.reason] || '');
  const [feedbackManagement, setFeedbackManagement] = useState('');
  const [feedbackCompany, setFeedbackCompany] = useState('');
  const [wouldRecommend, setWouldRecommend] = useState(true);
  const [error, setError] = useState('');
  const [submit, { isLoading }] = useSubmitExitInterviewMutation();

  if (r.exitInterviewSubmitted) {
    return (
      <section className={cn(cardCls, 'flex items-center gap-3 p-5')}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Exit interview: submitted, thank you</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Your answers are confidential and only HR can read them. It can be submitted once.</p>
        </div>
      </section>
    );
  }

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (Object.values(ratings).some((v) => !v)) return setError('Rate all five areas from 1 to 5.');
    if (primaryReason.trim().length < 3) return setError('Give your main reason for leaving (at least 3 characters).');
    try {
      const res = await submit({
        resignationId: r._id,
        ratings,
        primaryReason: primaryReason.trim(),
        feedbackManagement: feedbackManagement.trim() || undefined,
        feedbackCompany: feedbackCompany.trim() || undefined,
        wouldRecommend
      }).unwrap();
      toast.success(res?.message || 'Exit interview submitted. Thank you.');
    } catch (err) {
      const msg = err?.data?.message || 'Could not submit the exit interview';
      setError(msg);
      toast.error(msg);
    }
  };

  return (
    <form onSubmit={onSubmit} className={cn(cardCls, 'space-y-5 p-5')}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
          <MessageSquareText className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Exit interview</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Confidential: only HR reads it. It takes about two minutes and can be sent once.</p>
        </div>
      </div>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {Object.entries(EXIT_RATINGS).map(([key, label]) => (
          <div key={key} className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</p>
            <StarPicker label={label} value={ratings[key]} onChange={(v) => setRatings((s) => ({ ...s, [key]: v }))} />
          </div>
        ))}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Would you recommend us as an employer?</p>
          <div className="flex items-center gap-3">
            <Toggle checked={wouldRecommend} onChange={setWouldRecommend} label="Would recommend us as an employer" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{wouldRecommend ? 'Yes' : 'No'}</span>
          </div>
        </div>
      </div>
      <Field label="Main reason for leaving" htmlFor="ei-reason">
        <input id="ei-reason" className={inputCls} maxLength={200} value={primaryReason} onChange={(e) => setPrimaryReason(e.target.value)} />
      </Field>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Feedback on management" htmlFor="ei-fm" optional>
          <textarea id="ei-fm" rows={4} maxLength={2000} className={textareaCls} value={feedbackManagement} onChange={(e) => setFeedbackManagement(e.target.value)} />
        </Field>
        <Field label="Feedback on the company" htmlFor="ei-fc" optional>
          <textarea id="ei-fc" rows={4} maxLength={2000} className={textareaCls} value={feedbackCompany} onChange={(e) => setFeedbackCompany(e.target.value)} />
        </Field>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <button type="submit" className={btn.primary} disabled={isLoading}>
          <Send className="h-4 w-4" aria-hidden="true" /> {isLoading ? 'Sending…' : 'Submit exit interview'}
        </button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------- letters */

/** Experience and relieving letter buttons; enabled once clearance is complete */
export function LetterButtons({ employeeId, cleared, name = 'employee' }) {
  const accessToken = useSelector((s) => s.auth.accessToken);
  const [busy, setBusy] = useState('');
  const download = async (type) => {
    setBusy(type);
    try {
      await downloadServiceLetter({ employeeId, type, accessToken, fileName: `${type}_letter_${name.replace(/\s+/g, '_')}.pdf` });
    } catch (err) {
      toast.error(err?.message || 'Could not download the letter');
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {['experience', 'relieving'].map((type) => (
        <button key={type} type="button" className={tintBtn.sky} disabled={!cleared || !employeeId || !!busy} onClick={() => download(type)} title={cleared ? undefined : 'Available once exit clearance is complete'}>
          <Download className="h-4 w-4" aria-hidden="true" /> {busy === type ? 'Preparing…' : `${type === 'experience' ? 'Experience' : 'Relieving'} letter`}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------ my resignation panel */

const Fact = ({ label, children }) => (
  <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
    <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</dt>
    <dd className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">{children}</dd>
  </div>
);

/** The signed-in employee's resignation: submit, follow, withdraw, exit interview, clearance, letters */
export function MyResignationPanel({ resignation: r, employeeId, name }) {
  const [formOpen, setFormOpen] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdraw, { isLoading: withdrawing }] = useWithdrawResignationMutation();
  const canSubmit = !r || r.status === 'withdrawn' || r.status === 'rejected';

  const onWithdraw = async () => {
    try {
      const res = await withdraw(r._id).unwrap();
      toast.success(res?.message || 'Resignation withdrawn');
      setConfirmWithdraw(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not withdraw the resignation');
    }
  };

  const submitBtn = (
    <button type="button" className={btn.primary} onClick={() => setFormOpen(true)}>
      <FileSignature className="h-4 w-4" aria-hidden="true" /> Submit resignation
    </button>
  );

  if (!r) {
    return (
      <section className={cn(cardCls, 'flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between')}>
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            <FileSignature className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">You have no resignation on file</h2>
            <p className="mt-0.5 max-w-xl text-xs text-slate-500 dark:text-slate-400">
              If you decide to leave, submit it here with your intended last working day. Your manager and HR review it, and you can withdraw it while it is under review.
            </p>
          </div>
        </div>
        {submitBtn}
        <SubmitResignationDialog open={formOpen} onClose={() => setFormOpen(false)} />
      </section>
    );
  }

  const lwd = r.officialLastWorkingDay || r.intendedLastWorkingDay;
  const cleared = r.clearance?.status === 'completed';
  const pct = r.clearance?.progressPercent || 0;

  return (
    <section className={cn(cardCls, 'space-y-5 p-5')}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">My resignation</h2>
            <ResignationStatusChip status={r.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {RESIGNATION_REASONS[r.reason] || r.reason} · submitted {fmtDate(r.submissionDate)}
            {r.withdrawnAt && ` · withdrawn ${fmtDate(r.withdrawnAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.status === 'submitted' && (
            <button type="button" className={tintBtn.rose} onClick={() => setConfirmWithdraw(true)}>
              <Undo2 className="h-4 w-4" aria-hidden="true" /> Withdraw
            </button>
          )}
          {canSubmit && submitBtn}
        </div>
      </header>

      <ResignationStepper resignation={r} />

      {canSubmit && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
          {r.status === 'withdrawn' ? 'You withdrew this resignation.' : 'This resignation was not accepted.'} You can submit a new one at any time.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Fact label="Submitted">{fmtDate(r.submissionDate)}</Fact>
            <Fact label="Intended last day">{fmtDate(r.intendedLastWorkingDay)}</Fact>
            <Fact label="Official last day">{r.officialLastWorkingDay ? fmtDate(r.officialLastWorkingDay) : 'Not set yet'}</Fact>
            <Fact label="Time left">{r.status === 'accepted' || r.status === 'submitted' ? daysLeftLabel(lwd) : '—'}</Fact>
            <Fact label="Notice period">{r.noticePeriodDays != null ? `${r.noticePeriodDays} days` : '—'}</Fact>
            <Fact label="Decided">{r.decidedAt ? `${fmtDate(r.decidedAt)}${r.decidedBy?.name ? `, ${r.decidedBy.name}` : ''}` : 'Pending'}</Fact>
          </dl>
          {r.comments && (
            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Your comments</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{r.comments}</p>
            </div>
          )}
          {r.rejectionReason && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">Reason it was not accepted</p>
              <p className="mt-0.5 whitespace-pre-wrap text-sm text-rose-800 dark:text-rose-200">{r.rejectionReason}</p>
            </div>
          )}
          {r.decisionComments && (
            <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1A3125]">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Decision remarks</p>
              <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{r.decisionComments}</p>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <UserRoundCheck className="h-3.5 w-3.5 text-[#00C471]" aria-hidden="true" /> Handover to
            </p>
            <div className="mt-2">{r.handoverEmployeeId ? <PersonCell employee={r.handoverEmployeeId} size="sm" /> : <p className="text-sm text-slate-500 dark:text-slate-400">Not assigned</p>}</div>
          </div>
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <CalendarClock className="h-3.5 w-3.5 text-[#00C471]" aria-hidden="true" /> Exit clearance
              </p>
              {r.clearance ? <ChecklistStatusChip status={r.clearance.status} /> : <Chip meta={{ label: 'Not open', tone: 'slate' }} />}
            </div>
            {r.clearance ? (
              <>
                <Meter value={pct} status={cleared ? 'good' : 'warning'} label="Clearance progress" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{pct}%</span> of clearance tasks done
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">Opens when HR accepts your resignation.</p>
            )}
            <LetterButtons employeeId={employeeId} cleared={cleared} name={name} />
            {!cleared && <p className="text-[11px] text-slate-500 dark:text-slate-400">Letters unlock once clearance is complete.</p>}
          </div>
        </aside>
      </div>

      {r.status === 'accepted' && <ExitInterviewCard key={r._id} resignation={r} />}

      <SubmitResignationDialog open={formOpen} onClose={() => setFormOpen(false)} />
      <ConfirmDialog
        isOpen={confirmWithdraw}
        title="Withdraw your resignation?"
        message="Your manager and HR will see it as withdrawn and nothing further happens. You can submit a new one later."
        confirmText="Withdraw"
        isDestructive
        isLoading={withdrawing}
        onConfirm={onWithdraw}
        onCancel={() => setConfirmWithdraw(false)}
      />
    </section>
  );
}
