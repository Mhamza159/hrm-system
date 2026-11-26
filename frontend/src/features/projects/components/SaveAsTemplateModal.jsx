/**
 * @file SaveAsTemplateModal.jsx
 * @description Modal for capturing an active Project or Task into a reusable Template.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 */

import React, { useState } from 'react';
import { X, BookmarkPlus, Sparkles, Loader2 } from 'lucide-react';
import {
  useSaveProjectAsTemplateMutation,
  useSaveTaskAsTemplateMutation
} from '../templatesApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const SaveAsTemplateModal = ({
  isOpen,
  onClose,
  targetType = 'project', // 'project' | 'task'
  targetId,
  defaultName = ''
}) => {
  useModalDismiss(isOpen, onClose);
  const [saveProject, { isLoading: isSavingProject }] = useSaveProjectAsTemplateMutation();
  const [saveTask, { isLoading: isSavingTask }] = useSaveTaskAsTemplateMutation();
  const isSaving = isSavingProject || isSavingTask;

  const [name, setName] = useState(defaultName ? `${defaultName} (Template)` : '');
  const [category, setCategory] = useState('Software Development');
  const [scope, setScope] = useState('global');
  const [description, setDescription] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Template name is required');
      return;
    }

    try {
      const payload = {
        name: name.trim(),
        category,
        scope,
        description: description.trim()
      };

      if (targetType === 'project') {
        await saveProject({ projectId: targetId, ...payload }).unwrap();
        toast.success('Project and its milestones & tasks saved as a template!');
      } else {
        await saveTask({ taskId: targetId, ...payload }).unwrap();
        toast.success('Task and checklist saved as a template!');
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to save template');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-white dark:bg-[#0F111A] border border-slate-200 dark:border-[#1E2235] rounded-xl shadow-2xl text-slate-900 dark:text-slate-100 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#1E2235] bg-slate-50/70 dark:bg-[#161926]/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <BookmarkPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Save as {targetType === 'project' ? 'Project' : 'Task'} Template
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Turn current work into an organization-wide blueprint
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 transition-colors rounded-lg hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2235]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Template Name <span className="text-emerald-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Standard 2-Week Sprint"
              className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-xs text-slate-100 focus:outline-none focus:border-emerald-500/50"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#090A0F] border border-[#1E2235] rounded-lg text-xs text-slate-100 focus:outline-none"
              >
                <option value="Software Development">Software Development</option>
                <option value="Design Sprint">Design Sprint</option>
                <option value="HR Onboarding">HR Onboarding</option>
                <option value="Marketing">Marketing</option>
                <option value="Infrastructure">Infrastructure</option>
                <option value="General">General</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-[#090A0F] border border-[#1E2235] rounded-lg text-xs text-slate-100 focus:outline-none"
              >
                <option value="global">Global</option>
                <option value="department">Department</option>
                <option value="team">Team</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="When and how this template should be used..."
              rows={2}
              className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-xs text-slate-100 focus:outline-none focus:border-emerald-500/50 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#1E2235]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all shadow-md shadow-emerald-950/30 disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Template
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SaveAsTemplateModal;
