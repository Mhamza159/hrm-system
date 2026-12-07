/**
 * @file ChecklistTemplateModal.jsx
 * @description Create or edit a checklist template: name, type, department scope, active flag and a
 * task builder (add, remove, reorder) with inline validation and a live timeline preview.
 *
 * SPECIFICATION:
 * - Module: M18 Onboarding & Offboarding (BUILD-GUIDE Section 21 · Row 18.1)
 */

import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Info, ListChecks, Plus, Trash2 } from 'lucide-react';
import { useCreateChecklistTemplateMutation, useUpdateChecklistTemplateMutation } from '../onboardingApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { tintBtn } from '../../projects/components/projectParts.jsx';
import { ASSIGNEES, CATEGORIES, CATEGORY_ORDER } from './lifecycleKit.jsx';
import { CategoryMixBar, OFFSET_MAX, OFFSET_MIN, TimelineByCategory, describeOffset, spanLabel } from './templateParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

let seq = 0;
const blankTask = (over = {}) => ({ key: `t${++seq}`, title: '', description: '', category: 'hr', roleAssignee: 'employee', dueDaysOffset: '0', isMandatory: true, ...over });

/** Starter tasks for a brand-new template */
const starterTasks = () => [
  blankTask({ title: 'Complete employee profile and emergency contacts', description: 'Fill in personal details, bank information and emergency contacts.', category: 'hr', roleAssignee: 'employee', dueDaysOffset: '1' }),
  blankTask({ title: 'Provision workstation and system access', description: 'Set up the laptop, company email, VPN and tools access.', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: '0' }),
  blankTask({ title: 'Team introduction and project orientation', description: 'Introduce the team and walk through current work.', category: 'department', roleAssignee: 'manager', dueDaysOffset: '2' })
];

const fromTemplate = (t) =>
  t
    ? {
        name: t.name || '',
        type: t.type || 'onboarding',
        departmentId: t.departmentId?._id || t.departmentId || '',
        isActive: t.isActive ?? true,
        tasks: (t.tasks || []).map((x) =>
          blankTask({
            title: x.title || '',
            description: x.description || '',
            category: x.category || 'hr',
            roleAssignee: x.roleAssignee || 'employee',
            dueDaysOffset: String(x.dueDaysOffset ?? 0),
            isMandatory: x.isMandatory ?? true
          })
        )
      }
    : { name: '', type: 'onboarding', departmentId: '', isActive: true, tasks: starterTasks() };

const offsetError = (v) => {
  const n = Number(v);
  if (v === '' || !Number.isInteger(n)) return 'Enter a whole number of days';
  if (n < OFFSET_MIN || n > OFFSET_MAX) return `Between ${OFFSET_MIN} and ${OFFSET_MAX}`;
  return null;
};

function validate(form) {
  const errors = { tasks: {} };
  if (form.name.trim().length < 3) errors.name = 'Use at least 3 characters';
  if (!form.tasks.length) errors.list = 'Add at least one task';
  form.tasks.forEach((t) => {
    const e = {};
    if (t.title.trim().length < 2) e.title = 'Use at least 2 characters';
    const off = offsetError(t.dueDaysOffset);
    if (off) e.dueDaysOffset = off;
    if (Object.keys(e).length) errors.tasks[t.key] = e;
  });
  const ok = !errors.name && !errors.list && !Object.keys(errors.tasks).length;
  return { errors, ok };
}

export const ChecklistTemplateModal = ({ isOpen, onClose, template }) => {
  const [createTemplate, { isLoading: isCreating }] = useCreateChecklistTemplateMutation();
  const [updateTemplate, { isLoading: isUpdating }] = useUpdateChecklistTemplateMutation();
  const { data: deptData } = useGetDepartmentsQuery();
  const departments = deptData?.data || [];

  const [form, setForm] = useState(() => fromTemplate(template));
  const [submitted, setSubmitted] = useState(false);
  const [serverNameError, setServerNameError] = useState('');
  const listEnd = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setForm(fromTemplate(template));
    setSubmitted(false);
    setServerNameError('');
  }, [template, isOpen]);

  const { errors, ok } = validate(form);
  const show = (e) => (submitted ? e : undefined);
  const isSaving = isCreating || isUpdating;
  const offLabel = form.type === 'offboarding' ? 'Days before/after last working day' : 'Days after joining';

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setTask = (key, patch) => setForm((f) => ({ ...f, tasks: f.tasks.map((t) => (t.key === key ? { ...t, ...patch } : t)) }));
  const removeTask = (key) => setForm((f) => ({ ...f, tasks: f.tasks.filter((t) => t.key !== key) }));
  const move = (i, dir) =>
    setForm((f) => {
      const tasks = [...f.tasks];
      const j = i + dir;
      if (j < 0 || j >= tasks.length) return f;
      [tasks[i], tasks[j]] = [tasks[j], tasks[i]];
      return { ...f, tasks };
    });
  const addTask = () => {
    setForm((f) => ({ ...f, tasks: [...f.tasks, blankTask()] }));
    requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerNameError('');
    if (!ok) {
      toast.error('Fix the highlighted fields first');
      return;
    }
    const payload = {
      name: form.name.trim(),
      type: form.type,
      departmentId: form.departmentId || null,
      isActive: form.isActive,
      tasks: form.tasks.map(({ key: _k, ...t }) => ({ ...t, title: t.title.trim(), description: t.description.trim(), dueDaysOffset: Number(t.dueDaysOffset) }))
    };
    try {
      const res = template ? await updateTemplate({ id: template._id, ...payload }).unwrap() : await createTemplate(payload).unwrap();
      toast.success(res?.message || (template ? 'Template updated' : 'Template created'));
      onClose();
    } catch (err) {
      const msg = err?.data?.message || 'Could not save the template';
      if (err?.status === 409) setServerNameError(msg);
      toast.error(msg);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isSaving}
      icon={ListChecks}
      title={template ? 'Edit checklist template' : 'New checklist template'}
      subtitle="Set the tasks, owners and due days that new checklists will copy."
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          <span className="me-auto text-xs text-slate-500 dark:text-slate-400">
            {form.tasks.length} task{form.tasks.length === 1 ? '' : 's'} · {spanLabel(form.tasks.filter((t) => !offsetError(t.dueDaysOffset)))}
          </span>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isSaving}>
            Cancel
          </button>
          <button type="submit" form="checklist-template-form" className={btn.primary} disabled={isSaving}>
            {isSaving ? 'Saving' : template ? 'Save changes' : 'Create template'}
          </button>
        </>
      }
    >
      <form id="checklist-template-form" onSubmit={handleSubmit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-6">
          <p className="flex items-start gap-2 rounded-lg border border-emerald-200/70 bg-emerald-50/60 p-3 text-xs leading-relaxed text-slate-700 dark:border-[#00C471]/20 dark:bg-[#00C471]/5 dark:text-slate-200">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
            Changes apply to checklists created from now on. Checklists that already exist keep their tasks.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Template name" htmlFor="tpl-name" error={show(errors.name) || serverNameError}>
              <input
                id="tpl-name"
                className={inputCls}
                value={form.name}
                maxLength={100}
                onChange={(e) => {
                  set({ name: e.target.value });
                  setServerNameError('');
                }}
                placeholder="e.g. Engineering onboarding"
                aria-invalid={!!(show(errors.name) || serverNameError)}
              />
            </Field>
            <Field label="Type" htmlFor="tpl-type" hint={form.type === 'offboarding' ? 'Due days count from the last working day.' : 'Due days count from the joining date.'}>
              <Select id="tpl-type" className={inputCls} value={form.type} onChange={(e) => set({ type: e.target.value })}>
                <option value="onboarding">Onboarding</option>
                <option value="offboarding">Offboarding (exit clearance)</option>
              </Select>
            </Field>
            <Field label="Department" htmlFor="tpl-dept" hint="Company-wide applies to departments without their own active template.">
              <Select id="tpl-dept" className={inputCls} value={form.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
                <option value="">Company-wide</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Status</span>
              <label className="flex h-10 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 dark:border-[#1A3125]">
                <input type="checkbox" className="peer sr-only" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
                <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-[#00C471] peer-focus-visible:ring-2 peer-focus-visible:ring-[#00C471]/50 dark:bg-slate-600 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" aria-hidden="true" />
                <span className="text-sm text-slate-700 dark:text-slate-200">{form.isActive ? 'Active, used for new checklists' : 'Inactive, kept as a draft'}</span>
              </label>
            </div>
          </div>

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tasks</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Order here is the order people see. Use the arrows to move a task.</p>
              </div>
              <button type="button" className={tintBtn.emerald} onClick={addTask}>
                <Plus className="h-3.5 w-3.5" /> Add task
              </button>
            </div>
            {show(errors.list) && (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {errors.list}
              </p>
            )}

            <ol className="space-y-3">
              {form.tasks.map((t, i) => {
                const e = (submitted && errors.tasks[t.key]) || {};
                const id = `task-${t.key}`;
                return (
                  <li key={t.key} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-[#1A3125] dark:bg-[#0A110D]">
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-[#111D17] dark:text-slate-300">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700 dark:text-slate-200">{t.title.trim() || 'New task'}</span>
                      <button type="button" className={btn.ghost} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move task ${i + 1} up`}>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" className={btn.ghost} onClick={() => move(i, 1)} disabled={i === form.tasks.length - 1} aria-label={`Move task ${i + 1} down`}>
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className={`${btn.ghost} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10`}
                        onClick={() => removeTask(t.key)}
                        aria-label={`Remove task ${i + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Title" htmlFor={`${id}-title`} error={e.title}>
                        <input id={`${id}-title`} className={inputCls} value={t.title} maxLength={150} onChange={(ev) => setTask(t.key, { title: ev.target.value })} placeholder="e.g. Set up company email" aria-invalid={!!e.title} />
                      </Field>
                      <Field label="Description" htmlFor={`${id}-desc`} optional>
                        <textarea id={`${id}-desc`} rows={1} className={`${textareaCls} min-h-10`} value={t.description} maxLength={1000} onChange={(ev) => setTask(t.key, { description: ev.target.value })} placeholder="What should the owner do?" />
                      </Field>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <Field label="Category" htmlFor={`${id}-cat`}>
                        <Select id={`${id}-cat`} className={inputCls} value={t.category} onChange={(ev) => setTask(t.key, { category: ev.target.value })}>
                          {CATEGORY_ORDER.map((c) => (
                            <option key={c} value={c}>
                              {CATEGORIES[c].long}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Owner" htmlFor={`${id}-role`}>
                        <Select id={`${id}-role`} className={inputCls} value={t.roleAssignee} onChange={(ev) => setTask(t.key, { roleAssignee: ev.target.value })}>
                          {Object.entries(ASSIGNEES).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label={offLabel} htmlFor={`${id}-off`} error={e.dueDaysOffset} hint={offsetError(t.dueDaysOffset) ? undefined : describeOffset(t.dueDaysOffset, form.type)}>
                        <input
                          id={`${id}-off`}
                          type="number"
                          min={OFFSET_MIN}
                          max={OFFSET_MAX}
                          step={1}
                          className={`${inputCls} tabular-nums`}
                          value={t.dueDaysOffset}
                          onChange={(ev) => setTask(t.key, { dueDaysOffset: ev.target.value })}
                          aria-invalid={!!e.dueDaysOffset}
                        />
                      </Field>
                      <div className="space-y-1.5">
                        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Required</span>
                        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                          <input type="checkbox" className="h-4 w-4 cursor-pointer accent-[#00C471]" checked={t.isMandatory} onChange={(ev) => setTask(t.key, { isMandatory: ev.target.checked })} />
                          Mandatory
                        </label>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div ref={listEnd} />
            {form.tasks.length > 0 && (
              <button type="button" className={`${tintBtn.slate} w-full`} onClick={addTask}>
                <Plus className="h-3.5 w-3.5" /> Add another task
              </button>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-0 lg:self-start">
          <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Live preview</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">When each task falls due, grouped by category.</p>
            </div>
            <CategoryMixBar tasks={form.tasks} legend={false} />
            <TimelineByCategory tasks={form.tasks.filter((t) => !offsetError(t.dueDaysOffset))} type={form.type} />
          </div>
        </aside>
      </form>
    </Dialog>
  );
};
