/**
 * @file AttachmentUploadModal.jsx
 * @description Upload a new file, or a new version of an existing one.
 */

import React, { useRef, useState } from 'react';
import { UploadCloud, File, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useUploadAttachmentMutation, useUploadNewVersionMutation } from '../attachmentsApi.js';
import { Dialog, Field, btn, textareaCls } from '../../../components/common/kit.jsx';

export default function AttachmentUploadModal({ isOpen, onClose, entityType = 'Project', entityId, mode = 'new', existingAttachment = null }) {
  const [file, setFile] = useState(null);
  const [description, setDescription] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const [uploadAttachment, { isLoading: isUploadingNew }] = useUploadAttachmentMutation();
  const [uploadNewVersion, { isLoading: isUploadingVersion }] = useUploadNewVersionMutation();
  const isSubmitting = isUploadingNew || isUploadingVersion;
  const isVersion = mode !== 'new';

  const close = () => {
    setFile(null);
    setDescription('');
    onClose();
  };

  const pick = (files) => files?.[0] && setFile(files[0]);

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!file) return toast.error('Choose a file to upload first.');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (!isVersion) {
        formData.append('entityType', entityType);
        formData.append('entityId', entityId);
        if (description) formData.append('description', description);
        await uploadAttachment(formData).unwrap();
        toast.success(`Uploaded ${file.name}`);
      } else {
        if (description) formData.append('notes', description);
        await uploadNewVersion({ id: existingAttachment._id, formData }).unwrap();
        toast.success(`Saved version ${(existingAttachment?.version || 1) + 1} of ${existingAttachment.fileName}`);
      }
      close();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Upload failed. Check the file size and type, then try again.');
    }
  };

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={close}
      busy={isSubmitting}
      icon={UploadCloud}
      title={isVersion ? `Upload version ${(existingAttachment?.version || 1) + 1}` : 'Upload a file'}
      subtitle={isVersion ? `Replaces ${existingAttachment?.fileName}; earlier versions stay in the history` : `Attach specs, designs or evidence to this ${entityType.toLowerCase()}`}
      footer={
        <>
          <button type="button" onClick={close} disabled={isSubmitting} className={btn.quiet}>
            Cancel
          </button>
          <button type="button" onClick={handleSubmit} disabled={isSubmitting || !file} className={btn.primary}>
            {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
            {isSubmitting ? 'Uploading…' : isVersion ? 'Save new version' : 'Upload file'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <button
          type="button"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            pick(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`w-full cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 ${
            isDragging
              ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10'
              : file
                ? 'border-[#00C471]/70 bg-slate-50 dark:bg-[#0A110D]'
                : 'border-slate-300 bg-slate-50/50 hover:border-[#00C471]/60 dark:border-[#1A3125] dark:bg-[#0A110D]'
          }`}
        >
          {file ? (
            <span className="flex items-center justify-center gap-3 text-left">
              <span className="rounded-lg bg-emerald-100 p-2.5 text-emerald-600 dark:bg-[#00C471]/15 dark:text-emerald-300">
                <File className="h-6 w-6" />
              </span>
              <span className="min-w-0 max-w-[260px]">
                <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{file.name}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">{(file.size / 1024).toFixed(1)} KB · click or drop to replace</span>
              </span>
            </span>
          ) : (
            <span className="block space-y-2">
              <UploadCloud className="mx-auto h-8 w-8 text-slate-400 dark:text-emerald-500/60" />
              <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Drop a file here, or <span className="text-emerald-600 underline dark:text-emerald-400">browse</span>
              </span>
              <span className="block text-xs text-slate-400">Images, PDF, Word, Excel, PowerPoint, text or ZIP, up to 25 MB</span>
            </span>
          )}
        </button>
        <input ref={fileInputRef} type="file" className="hidden" onChange={(e) => pick(e.target.files)} />

        <Field label={isVersion ? 'What changed' : 'Description'} optional htmlFor="att-desc">
          <textarea
            id="att-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={isVersion ? 'e.g. Updated after client feedback' : 'e.g. Architecture diagram approved by leadership'}
            className={textareaCls}
          />
        </Field>
      </form>
    </Dialog>
  );
}
