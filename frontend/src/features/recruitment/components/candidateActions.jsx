/**
 * @file candidateActions.jsx
 * @description The small decision dialogs on a candidate: send a test and record its result, record
 * the answer to an offer, hire, reject, delete and cancel a round. Each one says what will happen.
 */

import React, { useEffect, useState } from 'react';
import { Send, ClipboardList, Handshake, UserCheck, XCircle, Trash2, CalendarX } from 'lucide-react';
import { toast } from 'sonner';
import {
  useSendTechnicalTestMutation,
  useRecordTechnicalTestResultMutation,
  useRecordOfferResponseMutation,
  useHireCandidateMutation,
  useUpdateCandidateStageMutation,
  useDeleteCandidateMutation,
  useCancelInterviewMutation
} from '../recruitmentApi.js';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { rupees, fmtDate, emailToast } from './recruitmentParts.jsx';

const Err = ({ children }) =>
  children ? (
    <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
      {children}
    </p>
  ) : null;

/** Resets a dialog's fields each time it opens */
const useOpenReset = (open, reset) => {
  useEffect(() => {
    if (open) reset();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
};

export function SendTestDialog({ open, onClose, candidate }) {
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [send, { isLoading }] = useSendTechnicalTestMutation();
  useOpenReset(open, () => {
    setUrl(candidate?.technicalTest?.testUrl || '');
    setNotes('');
    setError('');
  });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await send({ candidateId: candidate._id, testUrl: url.trim(), instructions: notes.trim() }).unwrap();
      emailToast('Test sent.', res?.data?.emailStatus, candidate.name);
      onClose();
    } catch (err) {
      setError(err?.data?.errors?.[0]?.message || err?.data?.message || 'Could not send the test.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={Send}
      title="Send a technical test"
      subtitle={`${candidate?.name} gets the link by email and moves to Technical test.`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="test-form" className={btn.primary} disabled={isLoading}>{isLoading ? 'Sending…' : 'Send test'}</button>
        </>
      }
    >
      <form id="test-form" onSubmit={submit} className="space-y-4">
        <Err>{error}</Err>
        <Field label="Test link" htmlFor="test-url" hint="HackerRank, Codility, a Google Form or your own page.">
          <input id="test-url" type="url" required className={inputCls} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label="Instructions for the candidate" htmlFor="test-notes" optional hint="Leave empty to ask for it within 48 hours.">
          <textarea id="test-notes" rows={3} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

export function TestResultDialog({ open, onClose, candidate }) {
  const [status, setStatus] = useState('Completed');
  const [score, setScore] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [record, { isLoading }] = useRecordTechnicalTestResultMutation();
  useOpenReset(open, () => {
    setStatus('Completed');
    setScore('');
    setNotes('');
    setError('');
  });
  const submit = async (e) => {
    e.preventDefault();
    const n = Number(score);
    if (status === 'Completed' && (score === '' || n < 0 || n > 100)) return setError('Enter a score from 0 to 100.');
    try {
      await record({ candidateId: candidate._id, status, ...(status === 'Completed' ? { score: Math.round(n) } : {}), notes: notes.trim() }).unwrap();
      toast.success(status === 'Completed' ? `Test result saved: ${Math.round(n)}/100.` : 'Test waived.');
      onClose();
    } catch (err) {
      setError(err?.data?.errors?.[0]?.message || err?.data?.message || 'Could not save the result.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={ClipboardList}
      title="Record the test result"
      subtitle={candidate?.name}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="result-form" className={btn.primary} disabled={isLoading}>{isLoading ? 'Saving…' : 'Save result'}</button>
        </>
      }
    >
      <form id="result-form" onSubmit={submit} className="space-y-4">
        <Err>{error}</Err>
        <Choice
          name="test-status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'Completed', label: 'Completed', description: 'The candidate took the test.' },
            { value: 'Waived', label: 'Waived', description: 'Skip it, for example for a senior hire.' }
          ]}
        />
        {status === 'Completed' && (
          <Field label="Score out of 100" htmlFor="test-score">
            <input id="test-score" type="number" min="0" max="100" inputMode="numeric" className={inputCls} value={score} onChange={(e) => setScore(e.target.value)} />
          </Field>
        )}
        <Field label="Notes" htmlFor="result-notes" optional>
          <textarea id="result-notes" rows={2} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

export function OfferResponseDialog({ open, onClose, candidate }) {
  const [decision, setDecision] = useState('Accepted');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [record, { isLoading }] = useRecordOfferResponseMutation();
  useOpenReset(open, () => {
    setDecision('Accepted');
    setNotes('');
    setError('');
  });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await record({ candidateId: candidate._id, decision, notes: notes.trim() }).unwrap();
      toast.success(decision === 'Accepted' ? `${candidate.name} accepted. You can now hire them.` : `${candidate.name} declined. The application is closed.`);
      onClose();
    } catch (err) {
      setError(err?.data?.message || 'Could not record the answer.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={Handshake}
      title="Record the candidate's answer"
      subtitle={`Offer of ${rupees(candidate?.offerDetails?.baseSalaryPaisa)} a month, joining ${fmtDate(candidate?.offerDetails?.joiningDate)}`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="response-form" className={decision === 'Declined' ? btn.danger : btn.primary} disabled={isLoading}>
            {isLoading ? 'Saving…' : decision === 'Accepted' ? 'Record acceptance' : 'Record decline'}
          </button>
        </>
      }
    >
      <form id="response-form" onSubmit={submit} className="space-y-4">
        <Err>{error}</Err>
        <Choice
          name="offer-decision"
          value={decision}
          onChange={setDecision}
          options={[
            { value: 'Accepted', label: 'Accepted', description: 'Next: hire them as an employee.' },
            { value: 'Declined', label: 'Declined', description: 'Closes the application as rejected.' }
          ]}
        />
        <Field label="Notes" htmlFor="response-notes" optional hint={decision === 'Declined' ? 'For example: took another offer, salary too low.' : undefined}>
          <textarea id="response-notes" rows={2} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

export function HireDialog({ open, onClose, candidate, onHired }) {
  const [cnic, setCnic] = useState('');
  const [error, setError] = useState('');
  const [hire, { isLoading }] = useHireCandidateMutation();
  useOpenReset(open, () => {
    setCnic('');
    setError('');
  });
  const o = candidate?.offerDetails || {};
  const submit = async (e) => {
    e.preventDefault();
    if (cnic && !/^\d{5}-\d{7}-\d$/.test(cnic)) return setError('CNIC should look like 35202-1234567-1, or leave it empty.');
    try {
      const res = await hire({ candidateId: candidate._id, ...(cnic ? { cnic } : {}) }).unwrap();
      const emp = res?.data?.employee;
      if (res?.data?.salaryWarning) toast.warning(res.data.salaryWarning);
      emailToast(`${candidate.name} is now employee ${emp?.employeeCode}.`, res?.data?.emailStatus, candidate.name);
      onClose();
      onHired?.(emp);
    } catch (err) {
      setError(err?.data?.message || 'Could not hire the candidate.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={UserCheck}
      title={`Hire ${candidate?.name}`}
      subtitle="Creates their employee record, salary structure and onboarding checklist."
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="hire-form" className={btn.primary} disabled={isLoading}>{isLoading ? 'Hiring…' : 'Hire as employee'}</button>
        </>
      }
    >
      <form id="hire-form" onSubmit={submit} className="space-y-4">
        <Err>{error}</Err>
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-[#0A110D]">
          <div>
            <dt className="text-slate-500">Role</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">{candidate?.jobId?.title}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Department</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">{candidate?.jobId?.departmentId?.name || '—'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Basic salary</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">{o.baseSalaryPaisa ? rupees(o.baseSalaryPaisa) : 'From the opening'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Joins</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">{o.joiningDate ? fmtDate(o.joiningDate) : 'Today'}</dd>
          </div>
        </dl>
        {o.status === 'Issued' && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            The candidate's answer to the offer is not recorded yet. Hire only if they have accepted.
          </p>
        )}
        <Field label="CNIC" htmlFor="hire-cnic" optional hint="Can also be added later on the employee profile.">
          <input id="hire-cnic" className={inputCls} placeholder="35202-1234567-1" value={cnic} onChange={(e) => setCnic(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

export function RejectDialog({ open, onClose, candidate }) {
  const [reason, setReason] = useState('');
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState('');
  const [move, { isLoading }] = useUpdateCandidateStageMutation();
  useOpenReset(open, () => {
    setReason('');
    setNotify(true);
    setError('');
  });
  const submit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 5) return setError('Say briefly why, so the decision can be explained later.');
    try {
      const res = await move({ id: candidate._id, stage: 'Rejected', notes: reason.trim(), notifyCandidate: notify }).unwrap();
      emailToast(`${candidate.name} was rejected.`, notify ? res?.data?.emailStatus : null, candidate.name);
      onClose();
    } catch (err) {
      setError(err?.data?.message || 'Could not reject the candidate.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={XCircle}
      title={`Reject ${candidate?.name}`}
      subtitle="The reason stays in the candidate's history; it is never sent to them."
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="reject-form" className={btn.danger} disabled={isLoading}>{isLoading ? 'Rejecting…' : 'Reject'}</button>
        </>
      }
    >
      <form id="reject-form" onSubmit={submit} className="space-y-3">
        <Err>{error}</Err>
        <Field label="Reason" htmlFor="reject-reason">
          <textarea id="reject-reason" rows={3} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: needs more backend experience than the role allows" />
        </Field>
        <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#00C471]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          Email {candidate?.name} a polite note that we are not taking the application further
        </label>
      </form>
    </Dialog>
  );
}

export function DeleteCandidateDialog({ open, onClose, candidate, onDeleted }) {
  const [remove, { isLoading }] = useDeleteCandidateMutation();
  const confirm = async () => {
    try {
      await remove(candidate._id).unwrap();
      toast.success(`${candidate.name}'s application was removed.`);
      onClose();
      onDeleted?.(candidate._id);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not remove the application.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      icon={Trash2}
      title="Remove this application?"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Keep it</button>
          <button type="button" className={btn.danger} onClick={confirm} disabled={isLoading}>{isLoading ? 'Removing…' : 'Remove application'}</button>
        </>
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {candidate?.name}'s application for {candidate?.jobId?.title || 'this opening'} leaves the pipeline and its scheduled interviews are cancelled. To close it but keep it on record, reject it instead.
      </p>
    </Dialog>
  );
}

export function CancelRoundDialog({ open, onClose, interview, candidateId }) {
  const [reason, setReason] = useState('');
  const [cancel, { isLoading }] = useCancelInterviewMutation();
  useOpenReset(open, () => setReason(''));
  const confirm = async () => {
    try {
      const res = await cancel({ interviewId: interview._id, candidateId, reason: reason.trim() }).unwrap();
      emailToast(`Round ${interview.roundNumber} cancelled and the panel told.`, res?.data?.emailStatus);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not cancel the round.');
    }
  };
  return (
    <Dialog
      open={open && Boolean(interview)}
      onClose={onClose}
      busy={isLoading}
      icon={CalendarX}
      title={`Cancel round ${interview?.roundNumber}?`}
      subtitle="The interviewers and the candidate are told. Book a new round to reschedule."
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Keep the round</button>
          <button type="button" className={btn.danger} onClick={confirm} disabled={isLoading}>{isLoading ? 'Cancelling…' : 'Cancel round'}</button>
        </>
      }
    >
      <Field label="Reason" htmlFor="cancel-reason" optional>
        <input id="cancel-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: candidate asked to move it" />
      </Field>
    </Dialog>
  );
}
