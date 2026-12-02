/**
 * @file ScorecardModal.jsx
 * @description One interview round: every submitted scorecard (read only), and a form for the
 * signed-in panel member who has not scored yet. Submitted scorecards cannot be changed.
 */

import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Star, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { useSubmitScorecardMutation } from '../recruitmentApi.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { Dialog, Field, Avatar, btn, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { fmtDateTime } from './recruitmentParts.jsx';

const CRITERIA = [
  { key: 'technicalRating', label: 'Skills for the role' },
  { key: 'communicationRating', label: 'Communication' },
  { key: 'culturalRating', label: 'Team and culture fit' }
];
export const RECOMMENDATIONS = {
  Strong_Hire: { label: 'Strong hire', cls: 'bg-emerald-100 text-emerald-800 dark:bg-[#00C471]/20 dark:text-emerald-200' },
  Hire: { label: 'Hire', cls: 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300' },
  Hold: { label: 'Hold', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' },
  No_Hire: { label: 'No hire', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' }
};
const WORDS = ['', 'Poor', 'Below the bar', 'Meets the bar', 'Strong', 'Exceptional'];

function Stars({ label, value, onChange }) {
  const name = label.replace(/\s+/g, '-').toLowerCase();
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</legend>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="relative cursor-pointer rounded-md p-0.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/50">
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" aria-label={`${n} of 5, ${WORDS[n]}`} />
            <Star className={cn('h-6 w-6 transition-colors', n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} />
          </label>
        ))}
        <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{value ? WORDS[value] : 'Not rated'}</span>
      </div>
    </fieldset>
  );
}

const avg = (sc) => ((sc.technicalRating + sc.communicationRating + sc.culturalRating) / 3).toFixed(1);

export const ScorecardModal = ({ isOpen, onClose, interview, candidateId, candidateName, canEvaluate }) => {
  const { user } = useAuth();
  const myEmpId = String(user?.employeeId?._id || user?.employeeId || '');
  const cards = interview?.scorecards || [];
  const mine = cards.find((sc) => String(sc.interviewerId?._id || sc.interviewerId) === myEmpId);
  const onPanel = (interview?.interviewers || []).some((p) => String(p._id || p) === myEmpId);
  const canScore = canEvaluate && onPanel && !mine && interview?.status !== 'Cancelled';

  const [form, setForm] = useState({ technicalRating: 0, communicationRating: 0, culturalRating: 0, recommendation: '', notes: '' });
  const [error, setError] = useState('');
  const [submitScorecard, { isLoading }] = useSubmitScorecardMutation();

  useEffect(() => {
    if (isOpen) {
      setForm({ technicalRating: 0, communicationRating: 0, culturalRating: 0, recommendation: '', notes: '' });
      setError('');
    }
  }, [isOpen, interview?._id]);

  const submit = async (e) => {
    e.preventDefault();
    if (CRITERIA.some((c) => !form[c.key])) return setError('Rate all three areas.');
    if (!form.recommendation) return setError('Choose your recommendation.');
    try {
      await submitScorecard({ interviewId: interview._id, candidateId, ...form, notes: form.notes.trim() }).unwrap();
      toast.success('Scorecard submitted. It can no longer be changed.');
      onClose();
    } catch (err) {
      setError(err?.data?.message || 'Could not submit the scorecard.');
    }
  };

  return (
    <Dialog
      open={isOpen && Boolean(interview)}
      onClose={onClose}
      busy={isLoading}
      icon={ClipboardCheck}
      title={`Round ${interview?.roundNumber} · ${interview?.roundType}`}
      subtitle={`${candidateName} · ${fmtDateTime(interview?.scheduledDate)}`}
      width="max-w-xl"
      footer={
        canScore ? (
          <>
            <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
            <button type="submit" form="scorecard-form" className={btn.primary} disabled={isLoading}>
              {isLoading ? 'Submitting…' : 'Submit scorecard'}
            </button>
          </>
        ) : (
          <button type="button" className={btn.quiet} onClick={onClose}>Close</button>
        )
      }
    >
      <div className="space-y-5">
        {cards.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              Submitted ({cards.length} of {interview?.interviewers?.length || cards.length})
            </h3>
            <ul className="space-y-2">
              {cards.map((sc, i) => {
                const rec = RECOMMENDATIONS[sc.recommendation] || { label: sc.recommendation, cls: '' };
                return (
                  <li key={sc._id || i} className="rounded-lg border border-slate-200 p-3 dark:border-[#1A3125]">
                    <div className="flex items-center gap-2">
                      <Avatar name={sc.interviewerId?.name || 'Interviewer'} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-900 dark:text-white">{sc.interviewerId?.name || 'Interviewer'}</span>
                      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', rec.cls)}>{rec.label}</span>
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-300">
                        <Star className="h-3.5 w-3.5 fill-current" /> {avg(sc)}
                      </span>
                    </div>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                      {CRITERIA.map((c) => (
                        <div key={c.key}>
                          <dt className="text-slate-500 dark:text-slate-400">{c.label}</dt>
                          <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{sc[c.key]} / 5</dd>
                        </div>
                      ))}
                    </dl>
                    {sc.notes && <p className="mt-2 whitespace-pre-line text-xs text-slate-600 dark:text-slate-300">{sc.notes}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {canScore ? (
          <form id="scorecard-form" onSubmit={submit} className="space-y-4">
            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
            {CRITERIA.map((c) => (
              <Stars key={c.key} label={c.label} value={form[c.key]} onChange={(v) => setForm((f) => ({ ...f, [c.key]: v }))} />
            ))}
            <Field label="Your recommendation">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Recommendation">
                {Object.entries(RECOMMENDATIONS).map(([k, r]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={form.recommendation === k}
                    onClick={() => setForm((f) => ({ ...f, recommendation: k }))}
                    className={cn('h-9 rounded-lg border text-xs font-semibold cursor-pointer', form.recommendation === k ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/15 dark:text-emerald-200' : 'border-slate-200 text-slate-600 dark:border-[#1A3125] dark:text-slate-300')}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Notes" htmlFor="sc-notes" optional hint="What stood out, and what to probe in the next round.">
              <textarea id="sc-notes" rows={3} className={textareaCls} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </Field>
          </form>
        ) : (
          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {interview?.status === 'Cancelled'
              ? 'This round was cancelled.'
              : mine
                ? 'You have scored this round. Scorecards cannot be changed once submitted.'
                : onPanel
                  ? 'You do not have permission to submit scorecards.'
                  : 'Only the interviewers on this panel can score the round.'}
          </p>
        )}
      </div>
    </Dialog>
  );
};

export default ScorecardModal;
