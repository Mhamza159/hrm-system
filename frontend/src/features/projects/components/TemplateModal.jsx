/**
 * @file TemplateModal.jsx
 * @description Centered modal for creating and editing Project Charters and Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Design: Elvara Emerald / Linear Dark Craft (#0B0F17, #111827, #1E293B, #10B981)
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Layers,
  CheckSquare,
  Plus,
  Trash2,
  FolderKanban,
  Flag,
  Calendar,
  Clock,
  Sparkles,
  Loader2
} from 'lucide-react';
import {
  useCreateTemplateMutation,
  useUpdateTemplateMutation
} from '../templatesApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const TemplateModal = ({ isOpen, onClose, template = null }) => {
  useModalDismiss(isOpen, onClose);
  const isEditing = !!template;
  const [createTemplate, { isLoading: isCreating }] = useCreateTemplateMutation();
  const [updateTemplate, { isLoading: isUpdating }] = useUpdateTemplateMutation();
  const isSubmitting = isCreating || isUpdating;

  const [type, setType] = useState('project');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('Software Development');
  const [scope, setScope] = useState('global');
  const [description, setDescription] = useState('');

  // Project template fields
  const [defaultDurationDays, setDefaultDurationDays] = useState(30);
  const [priority, setPriority] = useState('medium');
  const [milestones, setMilestones] = useState([
    { name: 'Sprint 1 Delivery', dayOffset: 14, description: '' }
  ]);
  const [tasks, setTasks] = useState([
    {
      title: 'Initial Architecture & Setup',
      priority: 'high',
      dayOffset: 0,
      durationDays: 5,
      estimatedHours: 20,
      milestoneName: 'Sprint 1 Delivery',
      subtasks: [{ title: 'Setup repository & CI/CD', description: '' }]
    }
  ]);

  // Task template fields
  const [taskEstimatedHours, setTaskEstimatedHours] = useState(4);
  const [checklist, setChecklist] = useState([
    'Review PR against coding standards',
    'Verify unit test coverage',
    'Check security vulnerabilities'
  ]);

  useEffect(() => {
    if (template) {
      setType(template.type || 'project');
      setName(template.name || '');
      setCode(template.code || '');
      setCategory(template.category || 'Software Development');
      setScope(template.scope || 'global');
      setDescription(template.description || '');

      if (template.type === 'project' && template.projectData) {
        setDefaultDurationDays(template.projectData.defaultDurationDays || 30);
        setPriority(template.projectData.priority || 'medium');
        setMilestones(template.projectData.milestones || []);
        setTasks(template.projectData.tasks || []);
      } else if (template.taskData) {
        setPriority(template.taskData.priority || 'medium');
        setTaskEstimatedHours(template.taskData.estimatedHours || 4);
        setChecklist(
          template.taskData.checklist ||
            (template.taskData.subtasks || []).map((s) => s.title) ||
            []
        );
      }
    } else {
      setType('project');
      setName('');
      setCode('');
      setCategory('Software Development');
      setScope('global');
      setDescription('');
      setDefaultDurationDays(30);
      setPriority('medium');
      setMilestones([{ name: 'Sprint 1 Delivery', dayOffset: 14, description: '' }]);
      setTasks([
        {
          title: 'Initial Architecture & Setup',
          priority: 'high',
          dayOffset: 0,
          durationDays: 5,
          estimatedHours: 20,
          milestoneName: 'Sprint 1 Delivery',
          subtasks: [{ title: 'Setup repository & CI/CD', description: '' }]
        }
      ]);
      setChecklist([
        'Review PR against coding standards',
        'Verify unit test coverage',
        'Check security vulnerabilities'
      ]);
    }
  }, [template, isOpen]);

  if (!isOpen) return null;

  // Milestone handlers
  const handleAddMilestone = () => {
    setMilestones([
      ...milestones,
      { name: `Milestone ${milestones.length + 1}`, dayOffset: (milestones.length + 1) * 14, description: '' }
    ]);
  };

  const handleRemoveMilestone = (index) => {
    setMilestones(milestones.filter((_, i) => i !== index));
  };

  const handleMilestoneChange = (index, field, value) => {
    const updated = [...milestones];
    updated[index][field] = value;
    setMilestones(updated);
  };

  // Task handlers
  const handleAddTask = () => {
    setTasks([
      ...tasks,
      {
        title: `New Task ${tasks.length + 1}`,
        priority: 'medium',
        dayOffset: 0,
        durationDays: 7,
        estimatedHours: 8,
        milestoneName: milestones[0]?.name || '',
        subtasks: []
      }
    ]);
  };

  const handleRemoveTask = (index) => {
    setTasks(tasks.filter((_, i) => i !== index));
  };

  const handleTaskChange = (index, field, value) => {
    const updated = [...tasks];
    updated[index][field] = value;
    setTasks(updated);
  };

  // Checklist handlers
  const handleAddChecklistItem = () => {
    setChecklist([...checklist, '']);
  };

  const handleChecklistChange = (index, value) => {
    const updated = [...checklist];
    updated[index] = value;
    setChecklist(updated);
  };

  const handleRemoveChecklistItem = (index) => {
    setChecklist(checklist.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Template name is required');
      return;
    }

    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase() || undefined,
        description: description.trim(),
        type,
        category,
        scope
      };

      if (type === 'project') {
        payload.projectData = {
          defaultDurationDays: Number(defaultDurationDays) || 30,
          priority,
          milestones: milestones.map((m) => ({
            name: m.name.trim(),
            dayOffset: Number(m.dayOffset) || 0,
            description: m.description || ''
          })),
          tasks: tasks.map((t) => ({
            title: t.title.trim(),
            description: t.description || '',
            priority: t.priority || 'medium',
            dayOffset: Number(t.dayOffset) || 0,
            durationDays: Number(t.durationDays) || 7,
            estimatedHours: Number(t.estimatedHours) || 0,
            milestoneName: t.milestoneName || '',
            subtasks: (t.subtasks || []).map((st) => ({
              title: typeof st === 'string' ? st : st.title,
              description: ''
            }))
          }))
        };
      } else {
        const cleanChecklist = checklist.filter((item) => item.trim());
        payload.taskData = {
          priority,
          estimatedHours: Number(taskEstimatedHours) || 0,
          checklist: cleanChecklist,
          subtasks: cleanChecklist.map((title) => ({ title, description: '' }))
        };
      }

      if (isEditing) {
        await updateTemplate({ id: template._id, ...payload }).unwrap();
        toast.success('Template updated successfully');
      } else {
        await createTemplate(payload).unwrap();
        toast.success('Template created successfully');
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
        className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#0F111A] border border-[#1E2235] rounded-xl shadow-2xl text-slate-100 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E2235] bg-[#161926]/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {isEditing ? 'Edit Template' : 'Create Standard Template'}
              </h2>
              <p className="text-xs text-slate-400">
                Standardize charters, sprint setups, and task checklists
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 transition-colors rounded-lg hover:text-slate-100 hover:bg-[#1E2235]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Template Type Picker */}
          {!isEditing && (
            <div className="grid grid-cols-2 gap-3 p-1 bg-[#090A0F] border border-[#1E2235] rounded-lg">
              <button
                type="button"
                onClick={() => setType('project')}
                className={`flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-md transition-all ${
                  type === 'project'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FolderKanban className="w-4 h-4" />
                Project Charter Template
              </button>
              <button
                type="button"
                onClick={() => setType('task')}
                className={`flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-md transition-all ${
                  type === 'task'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CheckSquare className="w-4 h-4" />
                Task Checklist Template
              </button>
            </div>
          )}

          {/* Core Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Template Name <span className="text-emerald-400">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={type === 'project' ? 'e.g., Standard Agile Sprint' : 'e.g., Pull Request Quality Checklist'}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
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
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
              >
                <option value="global">Global (All Teams)</option>
                <option value="department">Department Scoped</option>
                <option value="team">Team Scoped</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of the template purpose..."
                rows={2}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/50 resize-none"
              />
            </div>
          </div>

          {/* Project Template Specific Sections */}
          {type === 'project' ? (
            <div className="space-y-6 pt-2 border-t border-[#1E2235]">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" /> Default Duration (Days)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={defaultDurationDays}
                    onChange={(e) => setDefaultDurationDays(e.target.value)}
                    className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5 text-emerald-400" /> Default Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              {/* Milestones Builder */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> Default Milestones ({milestones.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddMilestone}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Milestone
                  </button>
                </div>
                <div className="space-y-2">
                  {milestones.map((m, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-2.5 bg-[#090A0F] border border-[#1E2235] rounded-lg"
                    >
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) => handleMilestoneChange(idx, 'name', e.target.value)}
                        placeholder="Milestone Name"
                        className="flex-1 px-2.5 py-1.5 bg-[#161926] border border-[#1E2235] rounded text-xs text-slate-100 focus:outline-none"
                      />
                      <div className="flex items-center gap-1 text-xs text-slate-400">
                        <span>Day +</span>
                        <input
                          type="number"
                          value={m.dayOffset}
                          onChange={(e) => handleMilestoneChange(idx, 'dayOffset', e.target.value)}
                          className="w-16 px-2 py-1.5 bg-[#161926] border border-[#1E2235] rounded text-xs text-slate-100 text-center focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveMilestone(idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tasks Builder */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-400" /> Default Tasks ({tasks.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddTask}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Task
                  </button>
                </div>
                <div className="space-y-3">
                  {tasks.map((t, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-[#090A0F] border border-[#1E2235] rounded-lg space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={t.title}
                          onChange={(e) => handleTaskChange(idx, 'title', e.target.value)}
                          placeholder="Task Title"
                          className="flex-1 px-2.5 py-1.5 bg-[#161926] border border-[#1E2235] rounded text-xs text-slate-100 focus:outline-none"
                        />
                        <select
                          value={t.priority}
                          onChange={(e) => handleTaskChange(idx, 'priority', e.target.value)}
                          className="px-2 py-1.5 bg-[#161926] border border-[#1E2235] rounded text-xs text-slate-300 focus:outline-none"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="urgent">Urgent</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveTask(idx)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="flex items-center gap-1 text-slate-400">
                          <span>Offset:</span>
                          <input
                            type="number"
                            value={t.dayOffset}
                            onChange={(e) => handleTaskChange(idx, 'dayOffset', e.target.value)}
                            className="w-14 px-2 py-1 bg-[#161926] border border-[#1E2235] rounded text-slate-100 text-center"
                          />
                          <span>d</span>
                        </div>
                        <div className="flex items-center gap-1 text-slate-400">
                          <span>Duration:</span>
                          <input
                            type="number"
                            value={t.durationDays}
                            onChange={(e) => handleTaskChange(idx, 'durationDays', e.target.value)}
                            className="w-14 px-2 py-1 bg-[#161926] border border-[#1E2235] rounded text-slate-100 text-center"
                          />
                          <span>d</span>
                        </div>
                        <div className="flex items-center gap-1 text-slate-400">
                          <span>Est:</span>
                          <input
                            type="number"
                            value={t.estimatedHours}
                            onChange={(e) => handleTaskChange(idx, 'estimatedHours', e.target.value)}
                            className="w-14 px-2 py-1 bg-[#161926] border border-[#1E2235] rounded text-slate-100 text-center"
                          />
                          <span>hrs</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* Task Template Specific Section */
            <div className="space-y-4 pt-2 border-t border-[#1E2235]">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5 text-emerald-400" /> Default Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" /> Estimated Hours
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={taskEstimatedHours}
                    onChange={(e) => setTaskEstimatedHours(e.target.value)}
                    className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              </div>

              {/* Checklist Builder */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-400" /> Reusable Checklist Items ({checklist.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddChecklistItem}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Item
                  </button>
                </div>
                <div className="space-y-2">
                  {checklist.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-2 bg-[#090A0F] border border-[#1E2235] rounded-lg"
                    >
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => handleChecklistChange(idx, e.target.value)}
                        placeholder={`Checklist item ${idx + 1}`}
                        className="flex-1 px-2.5 py-1.5 bg-[#161926] border border-[#1E2235] rounded text-xs text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveChecklistItem(idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Footer Controls */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1E2235]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all shadow-lg shadow-emerald-950/40 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {isEditing ? 'Save Changes' : 'Create Template'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TemplateModal;
