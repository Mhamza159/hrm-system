/**
 * @file SaveAsTemplateModal.jsx
 * @description Modal for capturing an active Project or Task into a reusable Template.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 */

import React, { useState } from 'react';
import { BookmarkPlus, Loader2 } from 'lucide-react';
import { useSaveProjectAsTemplateMutation, useSaveTaskAsTemplateMutation } from '../templatesApi.js';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const SaveAsTemplateModal = ({
  isOpen,
  onClose,
  targetType = 'project', // 'project' | 'task'
  targetId,
  defaultName = ''
}) => {
  const [saveProject, { isLoading: isSavingProject }] = useSaveProjectAsTemplateMutation();
  const [saveTask, { isLoading: isSavingTask }] = useSaveTaskAsTemplateMutation();
  const isSaving = isSavingProject || isSavingTask;

  const [name, setName] = useState(defaultName ? `${defaultName} (Template)` : '');
  const [category, setCategory] = useState('Software Development');
  const [scope, setScope] = useState('global');
  const [description, setDescription] = useState('');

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
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={onClose}
      busy={isSaving}
      icon={BookmarkPlus}
      title={`Save as ${targetType === 'project' ? 'project' : 'task'} template`}
      subtitle="Reuse this work as a starting point later."
     
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isSaving} className={btn.quiet}>
            Cancel
          </button>
          <button type="submit" form="save-template-form" disabled={isSaving} className={btn.primary}>
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save template
          </button>
        </>
      }
    >
      <form id="save-template-form" onSubmit={handleSubmit} className="space-y-4">
        <Field label="Template name" htmlFor="sat-name">
          <input id="sat-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Standard 2-week sprint" className={inputCls} required />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="sat-category">
            <Select id="sat-category" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              <option value="Software Development">Software Development</option>
              <option value="Design Sprint">Design Sprint</option>
              <option value="HR Onboarding">HR Onboarding</option>
              <option value="Marketing">Marketing</option>
              <option value="Infrastructure">Infrastructure</option>
              <option value="General">General</option>
            </Select>
          </Field>
          <Field label="Who can use it" htmlFor="sat-scope">
            <Select id="sat-scope" value={scope} onChange={(e) => setScope(e.target.value)} className={inputCls}>
              <option value="global">Everyone</option>
              <option value="department">My department</option>
              <option value="team">My team</option>
            </Select>
          </Field>
        </div>

        <Field label="Description" htmlFor="sat-description" optional>
          <textarea id="sat-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="When this template should be used" rows={3} className={textareaCls} />
        </Field>
      </form>
    </Dialog>
  );
};

export default SaveAsTemplateModal;
