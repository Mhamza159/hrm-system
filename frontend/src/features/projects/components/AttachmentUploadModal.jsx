/**
 * @file AttachmentUploadModal.jsx
 * @description Centered Modal for File Upload & New Version Revisions.
 */

import React, { useState, useRef } from 'react';
import { X, UploadCloud, File, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useUploadAttachmentMutation, useUploadNewVersionMutation } from '../attachmentsApi.js';

export default function AttachmentUploadModal({
  isOpen,
  onClose,
  entityType = 'Project',
  entityId,
  mode = 'new', // 'new' | 'version'
  existingAttachment = null
}) {
  const [file, setFile] = useState(null);
  const [description, setDescription] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const [uploadAttachment, { isLoading: isUploadingNew }] = useUploadAttachmentMutation();
  const [uploadNewVersion, { isLoading: isUploadingVersion }] = useUploadNewVersionMutation();

  const isSubmitting = isUploadingNew || isUploadingVersion;

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error('Please select a file to upload');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('file', file);

      if (mode === 'new') {
        formData.append('entityType', entityType);
        formData.append('entityId', entityId);
        if (description) formData.append('description', description);

        await uploadAttachment(formData).unwrap();
        toast.success(`File "${file.name}" uploaded successfully`);
      } else {
        if (description) formData.append('notes', description);

        await uploadNewVersion({
          id: existingAttachment._id,
          formData
        }).unwrap();
        toast.success(`New version for "${existingAttachment.fileName}" uploaded successfully`);
      }

      onClose();
      setFile(null);
      setDescription('');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to upload attachment');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-lg bg-white dark:bg-[#0D1512] border border-slate-200 dark:border-[#1E3329] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-[#1A2E24] bg-slate-50/50 dark:bg-[#111D17]/50">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-emerald-100">
                {mode === 'new' ? `Upload ${entityType} Attachment` : `Upload Revision (v${(existingAttachment?.version || 1) + 1})`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'new'
                  ? `Attach specs, diagrams, or evidence to this ${entityType}`
                  : `Replace "${existingAttachment?.fileName}" while keeping version history`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* File Dropzone */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                : file
                ? 'border-emerald-500/80 bg-slate-50 dark:bg-[#111D17]/60'
                : 'border-slate-300 dark:border-[#1E382B] hover:border-emerald-500/60 bg-slate-50/50 dark:bg-[#070D0B]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFileChange}
            />

            {file ? (
              <div className="flex items-center justify-center space-x-3 text-left">
                <div className="p-2.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                  <File className="w-6 h-6" />
                </div>
                <div className="truncate max-w-[260px]">
                  <p className="text-sm font-medium text-slate-900 dark:text-emerald-100 truncate">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {(file.size / 1024).toFixed(1)} KB • Click or drop to replace
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <UploadCloud className="w-8 h-8 mx-auto text-slate-400 dark:text-emerald-500/60" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Drag and drop your file here, or{' '}
                  <span className="text-emerald-600 dark:text-emerald-400 underline">browse</span>
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Supports Images, PDF, Word, Excel, PowerPoint, Text, ZIP (up to 25 MB)
                </p>
              </div>
            )}
          </div>

          {/* Description / Version Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              {mode === 'new' ? 'Description / Purpose (Optional)' : 'Revision Notes (Optional)'}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                mode === 'new'
                  ? 'e.g. Initial architectural diagram approved by leadership'
                  : 'e.g. Updated client feedback and wireframe adjustments'
              }
              className="w-full text-xs rounded-xl bg-slate-50 dark:bg-[#111D17] border border-slate-200 dark:border-[#1E382B] text-slate-900 dark:text-emerald-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 p-3"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-[#16271F] dark:hover:bg-[#1E382B] rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !file}
              className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{mode === 'new' ? 'Upload Attachment' : 'Save Revision'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
