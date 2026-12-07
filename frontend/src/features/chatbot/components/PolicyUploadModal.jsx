/**
 * @file PolicyUploadModal.jsx
 * @description Upload a file to the assistant's knowledge base: drag and drop or browse, client-side
 * type and size checks, title prefilled from the file name. When the server could not read any text
 * (scanned or image-only file) the modal stays open with an amber notice instead of a plain success.
 */

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, UploadCloud, X } from 'lucide-react';
import { toast } from 'sonner';
import { useUploadPolicyDocMutation } from '../chatbotApi.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const POLICY_CATEGORIES = ['General', 'Leave', 'Attendance', 'Conduct', 'Benefits', 'Travel', 'Security', 'Probation'];
const ACCEPTED = ['pdf', 'docx', 'doc', 'txt'];
const MAX_BYTES = 10 * 1024 * 1024;

export const fmtBytes = (b) => {
  const n = Number(b) || 0;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
};

const titleFromName = (name) => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();

export const PolicyUploadModal = ({ isOpen, onClose }) => {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [noText, setNoText] = useState(null); // title of an upload whose text could not be read
  const [upload, { isLoading }] = useUploadPolicyDocMutation();

  const close = () => {
    setFile(null);
    setTitle('');
    setCategory('General');
    setDescription('');
    setError('');
    setNoText(null);
    onClose();
  };

  const pick = (f) => {
    if (!f) return;
    const ext = f.name.split('.').pop().toLowerCase();
    if (!ACCEPTED.includes(ext)) return setError('Only PDF, DOCX, DOC or TXT files can be uploaded.');
    if (f.size > MAX_BYTES) return setError(`This file is ${fmtBytes(f.size)}. The limit is 10 MB.`);
    setError('');
    setFile(f);
    if (!title.trim()) setTitle(titleFromName(f.name));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!file) return setError('Choose a file to upload.');
    if (title.trim().length < 2) return setError('Give the document a title.');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', title.trim());
    fd.append('category', category);
    fd.append('description', description.trim());
    try {
      const res = await upload(fd).unwrap();
      if (res?.data?.textExtracted === false) {
        toast.warning('Uploaded, but no readable text was found.');
        setNoText(title.trim());
        return;
      }
      toast.success('Document added. The assistant can use it now.');
      close();
    } catch (err) {
      setError(err?.data?.message || err?.message || 'Upload failed. Try again.');
    }
  };

  const footer = noText ? (
    <button type="button" className={btn.primary} onClick={close}>Done</button>
  ) : (
    <>
      <button type="button" className={btn.quiet} onClick={close} disabled={isLoading}>Cancel</button>
      <button type="submit" form="policy-upload-form" className={btn.primary} disabled={isLoading}>
        <UploadCloud className="h-4 w-4" aria-hidden="true" />
        {isLoading ? 'Uploading…' : 'Upload'}
      </button>
    </>
  );

  return (
    <Dialog
      open={isOpen}
      onClose={close}
      busy={isLoading}
      title="Upload a document"
      subtitle="PDF, DOCX, DOC or TXT, up to 10 MB."
      icon={UploadCloud}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={footer}
    >
      {noText ? (
        <div className="mx-auto max-w-xl space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> “{noText}” was uploaded, but no readable text was found
          </p>
          <p>The file looks scanned or image-only. The assistant only knows its title and description, so it cannot answer questions from its contents.</p>
          <p>To fix this, upload a text-based PDF or a Word file of the same policy.</p>
        </div>
      ) : (
        <form id="policy-upload-form" onSubmit={submit} className="grid gap-6 md:grid-cols-2" noValidate>
          <div className="space-y-3">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pick(e.dataTransfer.files?.[0]);
              }}
              className={`flex min-h-56 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40 ${
                dragging
                  ? 'border-[#00C471] bg-emerald-50 dark:bg-[#00C471]/10'
                  : 'border-slate-200 bg-slate-50 hover:border-[#00C471]/60 dark:border-[#1A3125] dark:bg-[#0A110D] dark:hover:border-[#00C471]/50'
              }`}
            >
              <input
                type="file"
                accept=".pdf,.docx,.doc,.txt"
                className="sr-only"
                aria-label="Choose a document file"
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
                <UploadCloud className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">Drop a file here or click to browse</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">PDF, DOCX, DOC or TXT · up to 10 MB</span>
            </label>

            {file && (
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-[#1A3125] dark:bg-[#111D17]">
                <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{file.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{fmtBytes(file.size)}</p>
                </div>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className={btn.ghost}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}
          </div>

          <div className="space-y-4">
            <Field label="Title" htmlFor="pd-title">
              <input id="pd-title" className={inputCls} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Leave policy 2026" />
            </Field>
            <Field label="Category" htmlFor="pd-category">
              <Select id="pd-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                {POLICY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Description" htmlFor="pd-desc" optional hint="A line on what the document covers. The assistant reads this too.">
              <textarea id="pd-desc" rows={4} maxLength={1000} className={textareaCls} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </div>
        </form>
      )}
    </Dialog>
  );
};

export default PolicyUploadModal;
