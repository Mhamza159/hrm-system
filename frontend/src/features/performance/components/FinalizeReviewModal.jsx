/**
 * @file FinalizeReviewModal.jsx
 * @description HR sign-off of a review: final rating, optional final score, approved raise and comments.
 * Finalizing only records the approved raise; salary changes happen in the payroll module.
 * Props: { isOpen, onClose, review }.
 */

import React, { useState, useEffect } from 'react';
import { Award, FileCheck, Loader2, Info } from 'lucide-react';
import { toast } from 'sonner';
import { useFinalizeReviewMutation } from '../performanceApi.js';
import { Dialog, Avatar, btn, inputCls, textareaCls, cardCls } from '../../../components/common/kit.jsx';
import { RatingInput, fmtScore } from './reviewKit.jsx';

function Fact({ label, value, hint }) {
  return (
    <div className={`${cardCls} p-3.5`}>
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

export const FinalizeReviewModal = ({ isOpen, onClose, review }) => {
  const [finalizeReview, { isLoading }] = useFinalizeReviewMutation();
  const [finalRating, setFinalRating] = useState(null);
  const [finalScore, setFinalScore] = useState('');
  const [approved, setApproved] = useState('');
  const [comments, setComments] = useState('');

  const mgrScore = review?.managerReview?.calculatedScore;
  const recommended = review?.managerReview?.recommendedIncrementPercent;

  useEffect(() => {
    if (!review || !isOpen) return;
    const fa = review.finalAppraisal || {};
    setFinalRating(fa.finalRating || (mgrScore != null ? Math.min(5, Math.max(1, Math.round(mgrScore))) : null));
    const s = fa.finalScore ?? mgrScore;
    setFinalScore(s != null ? String(s) : '');
    setApproved(String(fa.approvedIncrementPercent ?? recommended ?? 0));
    setComments(fa.finalComments || '');
  }, [review, isOpen, mgrScore, recommended]);

  if (!review) return null;
  const emp = review.employeeId;
  const selfScore = review.selfReview?.calculatedScore;
  const peers = (review.peerFeedbacks || []).filter((p) => p.submitted && p.rating != null);
  const peerAvg = peers.length ? peers.reduce((s, p) => s + p.rating, 0) / peers.length : null;

  const approvedNum = Number(approved);
  const approvedValid = approved !== '' && approvedNum >= 0 && approvedNum <= 100;
  const scoreNum = Number(finalScore);
  const scoreValid = finalScore === '' || (scoreNum >= 1 && scoreNum <= 5);
  const canSubmit = finalRating != null && approvedValid && scoreValid;
  const diff = recommended != null && approvedValid ? approvedNum - recommended : null;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    try {
      await finalizeReview({
        id: review._id,
        finalRating,
        ...(finalScore !== '' ? { finalScore: scoreNum } : {}),
        approvedIncrementPercent: approvedNum,
        finalComments: comments
      }).unwrap();
      toast.success(`Review finalized for ${emp?.name || 'employee'}. Approved raise of ${approvedNum}% recorded for payroll.`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not finalize the review');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Award}
      width="max-w-4xl"
      height="h-[85vh]"
      title={`Finalize review · ${emp?.name || 'Employee'}`}
      subtitle={`${emp?.employeeCode || ''} · ${review.designationId?.title || 'No designation'} · ${review.cycleId?.title || ''}`}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Cancel</button>
          <button type="button" onClick={handleSubmit} disabled={isLoading || !canSubmit} className={btn.primary}>
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileCheck className="h-4 w-4" aria-hidden="true" />}
            Finalize review
          </button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
            This records the approved raise. HR applies it in the payroll module — salary is not changed here.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Avatar name={emp?.name} src={emp?.avatar} />
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{emp?.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{review.departmentId?.name || 'No department'} · manager {review.managerId?.name || 'not set'}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Fact label="Self score" value={`${fmtScore(selfScore)} / 5`} hint="Employee's own weighted score" />
          <Fact label="Manager score" value={`${fmtScore(mgrScore)} / 5`} hint="Manager's weighted score" />
          <Fact label="Recommended raise" value={recommended != null ? `${recommended}%` : '—'} hint="From the manager" />
          <Fact label="Peer average" value={peerAvg != null ? `${peerAvg.toFixed(2)} / 5` : '—'} hint={`${peers.length} of ${review.peerFeedbacks?.length || 0} peers answered`} />
        </div>

        {review.managerReview?.recommendationNotes && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-[#0A110D] dark:text-slate-200">
            <span className="font-semibold">Manager's note: </span>{review.managerReview.recommendationNotes}
          </p>
        )}

        <section className="space-y-2">
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Final rating <span className="text-rose-600 dark:text-rose-400">*</span></span>
          <RatingInput label="Final rating" value={finalRating} onChange={setFinalRating} />
          <p className="text-xs text-slate-500 dark:text-slate-400">Suggested from the manager score, rounded. Change it if HR decides otherwise.</p>
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="fr-score" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Final score <span className="font-normal text-slate-400">(optional, 1–5)</span></label>
            <input id="fr-score" type="number" min="1" max="5" step="0.01" value={finalScore} onChange={(e) => setFinalScore(e.target.value)} className={inputCls} aria-invalid={!scoreValid} />
            {!scoreValid && <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">Use a number from 1 to 5, or leave it empty.</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor="fr-inc" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Approved increment (%)</label>
            <input id="fr-inc" type="number" min="0" max="100" step="0.5" value={approved} onChange={(e) => setApproved(e.target.value)} className={inputCls} aria-invalid={!approvedValid} />
            {!approvedValid ? (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">Enter a number from 0 to 100.</p>
            ) : (
              diff != null && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {diff === 0 ? 'Same as the manager recommended.' : `${Math.abs(diff)} point${Math.abs(diff) === 1 ? '' : 's'} ${diff > 0 ? 'above' : 'below'} the ${recommended}% recommended.`}
                </p>
              )
            )}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="fr-comments" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Comments <span className="font-normal text-slate-400">(optional)</span></label>
          <textarea id="fr-comments" rows={4} maxLength={2000} value={comments} onChange={(e) => setComments(e.target.value)} className={textareaCls} placeholder="Shown to the employee with the final rating" />
        </div>
      </div>
    </Dialog>
  );
};
