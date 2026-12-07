/**
 * @file EmployeeReferralModal.jsx
 * @description Refer someone for an open role: their details, how you know them, why they fit,
 * and their CV. The referral is screened like any application and tagged with your name.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Handshake, UploadCloud, FileText, X } from 'lucide-react';
import { toast } from 'sonner';
import { useSubmitReferralMutation, useGetInternalJobsQuery } from '../recruitmentApi.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const RELATIONSHIPS = ['Former colleague', 'Friend or family', 'Worked with on a project', 'Met through work or events', 'Studied together', 'Other'];
const OK_EXT = ['pdf', 'doc', 'docx', 'txt'];
const MAX_MB = 5;

export const EmployeeReferralModal = ({ isOpen, onClose, defaultJob }) => {
  const [f, setF] = useState({});
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const { data: jobsRes } = useGetInternalJobsQuery({ limit: 50 }, { skip: !isOpen });
  const [submitReferral, { isLoading }] = useSubmitReferralMutation();
  const jobs = jobsRes?.data?.items || [];

  useEffect(() => {
    if (!isOpen) return;
    setF({ jobId: defaultJob?._id || '', name: '', email: '', phone: '', linkedinUrl: '', relationship: RELATIONSHIPS[0], notes: '' });
    setFile(null);
    setError('');
  }, [isOpen, defaultJob?._id]);

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? e.target.value : e }));
  const pick = (picked) => {
    if (!picked) return;
    const ext = picked.name.split('.').pop()?.toLowerCase();
    if (!OK_EXT.includes(ext)) return setError('Attach a PDF, Word or text file.');
    if (picked.size > MAX_MB * 1024 * 1024) return setError(`The CV is over ${MAX_MB} MB.`);
    setError('');
    setFile(picked);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!f.jobId) return setError('Choose the role you are referring them for.');
    if (f.name.trim().length < 2) return setError('Enter their full name.');
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Enter a valid email address.');
    if (f.phone.trim().length < 7) return setError('Enter a phone number.');
    if (f.notes.trim().length < 10) return setError('Say in a sentence or two why they would be good at this role.');
    if (!file) return setError('Attach their CV.');
    const fd = new FormData();
    fd.append('jobId', f.jobId);
    fd.append('name', f.name.trim());
    fd.append('email', f.email.trim().toLowerCase());
    fd.append('phone', f.phone.trim());
    if (f.linkedinUrl.trim()) fd.append('linkedinUrl', f.linkedinUrl.trim());
    fd.append('referralNotes', `How I know them: ${f.relationship}\n${f.notes.trim()}`);
    fd.append('cv', file);
    try {
      await submitReferral(fd).unwrap();
      toast.success(`Thanks. ${f.name.trim()} is in the pipeline and HR can see you referred them.`);
      onClose();
    } catch (err) {
      setError(err?.data?.errors?.[0]?.message || err?.data?.message || 'Could not send the referral.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Handshake}
      title="Refer someone"
      subtitle={defaultJob ? `For ${defaultJob.title}` : 'They are screened like any applicant, with your note attached.'}
      width="max-w-xl"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="referral-form" className={btn.primary} disabled={isLoading}>{isLoading ? 'Sending…' : 'Send referral'}</button>
        </>
      }
    >
      <form id="referral-form" onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
        {!defaultJob && (
          <Field label="Role" htmlFor="ref-job">
            <Select id="ref-job" className={inputCls} value={f.jobId || ''} onChange={set('jobId')}>
              <option value="">Choose an open role…</option>
              {jobs.map((j) => <option key={j._id} value={j._id}>{j.title}{j.departmentId?.name ? ` · ${j.departmentId.name}` : ''}</option>)}
            </Select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="ref-name"><input id="ref-name" className={inputCls} value={f.name || ''} onChange={set('name')} autoComplete="off" /></Field>
          <Field label="Email" htmlFor="ref-email"><input id="ref-email" type="email" className={inputCls} value={f.email || ''} onChange={set('email')} autoComplete="off" /></Field>
          <Field label="Phone" htmlFor="ref-phone"><input id="ref-phone" type="tel" className={inputCls} value={f.phone || ''} onChange={set('phone')} placeholder="+92 300 1234567" /></Field>
          <Field label="LinkedIn" htmlFor="ref-li" optional><input id="ref-li" type="url" className={inputCls} value={f.linkedinUrl || ''} onChange={set('linkedinUrl')} placeholder="https://linkedin.com/in/…" /></Field>
        </div>
        <Field label="How you know them">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How you know them">
            {RELATIONSHIPS.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={f.relationship === r} onClick={() => setF((s) => ({ ...s, relationship: r }))}
                className={cn('h-8 rounded-full border px-3 text-xs font-semibold cursor-pointer', f.relationship === r ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/15 dark:text-emerald-200' : 'border-slate-200 text-slate-600 dark:border-[#1A3125] dark:text-slate-300')}>
                {r}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Why they would be good at it" htmlFor="ref-notes">
          <textarea id="ref-notes" rows={3} className={textareaCls} value={f.notes || ''} onChange={set('notes')} placeholder="What you have seen them do that matters for this role" />
        </Field>
        <Field label="CV">
          {file ? (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-[#1A3125]">
              <FileText className="h-5 w-5 text-[#00a87a]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{file.name}</span>
                <span className="text-[11px] text-slate-400">{(file.size / 1024).toFixed(0)} KB</span>
              </span>
              <button type="button" aria-label="Remove the CV" onClick={() => setFile(null)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A3125] cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
              className={cn('flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors cursor-pointer', drag ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10' : 'border-slate-200 hover:border-slate-300 dark:border-[#1A3125]')}
            >
              <UploadCloud className="h-6 w-6 text-slate-400" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Drop the CV here or choose a file</span>
              <span className="text-[11px] text-slate-400">PDF, Word or text, up to {MAX_MB} MB. A scanned image cannot be scored.</span>
            </button>
          )}
          <input ref={input} type="file" accept=".pdf,.doc,.docx,.txt" className="sr-only" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
        </Field>
      </form>
    </Dialog>
  );
};

export default EmployeeReferralModal;
