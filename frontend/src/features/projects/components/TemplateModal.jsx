/**
 * @file TemplateModal.jsx
 * @description Create or edit a project template (milestones and tasks on a relative day plan)
 * or a task template (a checklist that becomes subtasks).
 */

import React, { useEffect, useState } from 'react';
import { CheckSquare, FolderKanban, Globe2, Layers, Loader2, Lock, Plus, Trash2, Users, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { Choice, Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn, extractArray } from '../../../lib/utils.js';
import { useCreateTemplateMutation, useUpdateTemplateMutation } from '../templatesApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetTeamsQuery } from '../teamsApi.js';
import { TASK_PRIORITY } from './projectParts.jsx';
import { useMyDepartment } from './templateParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const TEMPLATE_CATEGORIES = ['Software Development', 'Design Sprint', 'HR Onboarding', 'Marketing', 'Infrastructure', 'General'];
const idOf = (v) => (v && typeof v === 'object' ? v._id : v) || '';
const rowCls = 'h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-100';
const iconBtn = 'grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 cursor-pointer';
const sectionTitle = 'text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400';

const blankTask = (n, milestoneName = '') => ({ title: `Task ${n}`, priority: 'medium', dayOffset: 0, durationDays: 7, estimatedHours: 8, milestoneName, subtasks: [] });
const initialState = (t) => {
  const pd = t?.projectData || {};
  const td = t?.taskData || {};
  return {
    type: t?.type || 'project',
    name: t?.name || '',
    code: t?.code || '',
    category: t?.category || 'General',
    scope: t?.scope || 'global',
    departmentId: idOf(t?.departmentId),
    teamId: idOf(t?.teamId),
    description: t?.description || '',
    defaultDurationDays: pd.defaultDurationDays || 30,
    priority: (t?.type === 'task' ? td.priority : pd.priority) || 'medium',
    milestones: t ? (pd.milestones || []).map((m) => ({ ...m })) : [{ name: 'First delivery', dayOffset: 14, description: '' }],
    tasks: t ? (pd.tasks || []).map((x) => ({ ...x })) : [blankTask(1, 'First delivery')],
    taskEstimatedHours: td.estimatedHours ?? 4,
    checklist: td.checklist?.length ? [...td.checklist] : (td.subtasks || []).map((s) => s.title)
  };
};

export const TemplateModal = ({ isOpen, onClose, template = null }) => {
  const isEditing = !!template;
  const [createTemplate, { isLoading: isCreating }] = useCreateTemplateMutation();
  const [updateTemplate, { isLoading: isUpdating }] = useUpdateTemplateMutation();
  const isSubmitting = isCreating || isUpdating;
  const myDept = useMyDepartment();
  const [s, setS] = useState(() => initialState(template));
  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (isOpen) setS(initialState(template));
  }, [template, isOpen]);

  const needsDept = s.scope === 'department' || s.scope === 'team';
  const deptId = myDept.locked ? myDept.id : s.departmentId;
  const { data: departmentsRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !isOpen || !needsDept || myDept.locked });
  const { data: teamsRes } = useGetTeamsQuery({ departmentId: deptId || undefined, status: 'active', limit: 100 }, { skip: !isOpen || s.scope !== 'team' });
  const departments = extractArray(departmentsRes);
  const teams = extractArray(teamsRes);

  const editRow = (key, i, field, value) => setS((p) => ({ ...p, [key]: p[key].map((r, j) => (j === i ? { ...r, [field]: value } : r)) }));
  const removeRow = (key, i) => setS((p) => ({ ...p, [key]: p[key].filter((_, j) => j !== i) }));
  // Tasks point at milestones by name, so a rename carries the link along
  const renameMilestone = (i, name) =>
    setS((p) => {
      const old = p.milestones[i].name;
      return {
        ...p,
        milestones: p.milestones.map((m, j) => (j === i ? { ...m, name } : m)),
        tasks: p.tasks.map((t) => (t.milestoneName && t.milestoneName === old ? { ...t, milestoneName: name } : t))
      };
    });

  const validate = () => {
    if (s.name.trim().length < 2) return 'Give the template a name (2 characters or more)';
    if (needsDept && !deptId) return myDept.locked ? 'Your profile has no department, so choose the global scope' : 'Choose the department this template belongs to';
    if (s.scope === 'team' && !s.teamId) return 'Choose the team this template belongs to';
    if (s.type === 'project') {
      const names = s.milestones.map((m) => m.name.trim().toLowerCase());
      if (names.some((n) => n.length < 2)) return 'Every milestone needs a name of 2 characters or more';
      if (new Set(names).size !== names.length) return 'Two milestones have the same name; tasks link to milestones by name';
      if (s.tasks.some((t) => t.title.trim().length < 2)) return 'Every task needs a title of 2 characters or more';
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = validate();
    if (problem) return toast.error(problem);
    const payload = {
      name: s.name.trim(),
      code: s.code.trim().toUpperCase() || undefined,
      description: s.description.trim(),
      type: s.type,
      category: s.category.trim() || 'General',
      scope: s.scope,
      departmentId: needsDept ? deptId : null,
      teamId: s.scope === 'team' ? s.teamId : null
    };
    if (s.type === 'project') {
      payload.projectData = {
        defaultDurationDays: Number(s.defaultDurationDays) || 30,
        priority: s.priority,
        milestones: s.milestones.map((m) => ({ name: m.name.trim(), dayOffset: Number(m.dayOffset) || 0, description: m.description || '' })),
        tasks: s.tasks.map((t) => ({
          title: t.title.trim(),
          description: t.description || '',
          priority: t.priority || 'medium',
          dayOffset: Number(t.dayOffset) || 0,
          durationDays: Number(t.durationDays) || 7,
          estimatedHours: Number(t.estimatedHours) || 0,
          milestoneName: t.milestoneName || '',
          subtasks: (t.subtasks || []).map((st) => ({ title: typeof st === 'string' ? st : st.title, description: '' }))
        }))
      };
    } else {
      const checklist = s.checklist.map((c) => c.trim()).filter(Boolean);
      payload.taskData = { priority: s.priority, estimatedHours: Number(s.taskEstimatedHours) || 0, checklist, subtasks: checklist.map((title) => ({ title, description: '' })) };
    }
    try {
      if (isEditing) await updateTemplate({ id: template._id, ...payload }).unwrap();
      else await createTemplate(payload).unwrap();
      toast.success(isEditing ? 'Template saved' : 'Template created');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the template. Try again.');
    }
  };

  const msNames = s.milestones.map((m) => m.name.trim()).filter(Boolean);

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={isEditing ? 'Edit template' : 'New template'}
      subtitle={isEditing ? template.code : 'Reusable milestones, tasks and checklists'}
      icon={Layers}
     
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isSubmitting}>Cancel</button>
          <button type="submit" form="template-form" className={btn.primary} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {isEditing ? 'Save changes' : 'Create template'}
          </button>
        </>
      }
    >
      <form id="template-form" onSubmit={handleSubmit} className="space-y-6">
        {!isEditing && (
          <Choice
            name="tpl-type"
            value={s.type}
            onChange={(v) => set('type', v)}
            options={[
              { value: 'project', label: 'Project template', description: 'Milestones and tasks for a whole new project', icon: FolderKanban },
              { value: 'task', label: 'Task template', description: 'One task with a checklist, added to an existing project', icon: CheckSquare }
            ]}
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Name" htmlFor="tpl-name">
              <input id="tpl-name" className={inputCls} value={s.name} onChange={(e) => set('name', e.target.value)} maxLength={150} placeholder={s.type === 'project' ? 'Website launch' : 'Release checklist'} />
            </Field>
          </div>
          <Field label="Code" htmlFor="tpl-code" optional hint="Left blank, one is generated">
            <input id="tpl-code" className={cn(inputCls, 'font-mono uppercase')} value={s.code} onChange={(e) => set('code', e.target.value)} maxLength={40} />
          </Field>
          <Field label="Category" htmlFor="tpl-cat" hint="Pick one or type your own">
            <input id="tpl-cat" list="tpl-cat-list" className={inputCls} value={s.category} onChange={(e) => set('category', e.target.value)} />
            <datalist id="tpl-cat-list">{TEMPLATE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor="tpl-desc" optional>
              <textarea id="tpl-desc" rows={2} className={textareaCls} value={s.description} onChange={(e) => set('description', e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="space-y-3">
          <p className={sectionTitle}>Who can see it</p>
          <Choice
            name="tpl-scope"
            columns={3}
            value={s.scope}
            onChange={(v) => setS((p) => ({ ...p, scope: v, teamId: v === 'team' ? p.teamId : '' }))}
            options={[
              { value: 'global', label: 'Everyone', description: 'All project viewers', icon: Globe2 },
              { value: 'department', label: 'A department', description: 'Its members only', icon: Building2 },
              { value: 'team', label: 'A team', description: 'Its members only', icon: Users }
            ]}
          />
          {needsDept && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Department" htmlFor="tpl-dept" hint={myDept.locked ? 'Limited to your own department' : undefined}>
                {myDept.locked ? (
                  <div id="tpl-dept" className={cn(inputCls, 'flex items-center gap-2')}>
                    <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> {myDept.name || 'No department on your profile'}
                  </div>
                ) : (
                  <Select id="tpl-dept" className={inputCls} value={s.departmentId} onChange={(e) => setS((p) => ({ ...p, departmentId: e.target.value, teamId: '' }))}>
                    <option value="">Choose a department</option>
                    {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                  </Select>
                )}
              </Field>
              {s.scope === 'team' && (
                <Field label="Team" htmlFor="tpl-team">
                  <Select id="tpl-team" className={inputCls} value={s.teamId} onChange={(e) => set('teamId', e.target.value)} disabled={!deptId}>
                    <option value="">{deptId ? 'Choose a team' : 'Choose a department first'}</option>
                    {teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </Select>
                </Field>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {s.type === 'project' ? (
            <Field label="Project length (days)" htmlFor="tpl-days" hint="The end date is the start date plus this">
              <input id="tpl-days" type="number" min="1" className={inputCls} value={s.defaultDurationDays} onChange={(e) => set('defaultDurationDays', e.target.value)} />
            </Field>
          ) : (
            <Field label="Estimated hours" htmlFor="tpl-hours">
              <input id="tpl-hours" type="number" min="0" step="0.5" className={inputCls} value={s.taskEstimatedHours} onChange={(e) => set('taskEstimatedHours', e.target.value)} />
            </Field>
          )}
          <Field label="Default priority" htmlFor="tpl-prio">
            <Select id="tpl-prio" className={inputCls} value={s.priority} onChange={(e) => set('priority', e.target.value)}>
              {Object.entries(TASK_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
        </div>

        {s.type === 'project' ? (
          <>
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <p className={sectionTitle}>Milestones ({s.milestones.length})</p>
                <button type="button" className={btn.ghost} onClick={() => set('milestones', [...s.milestones, { name: `Milestone ${s.milestones.length + 1}`, dayOffset: (s.milestones.length + 1) * 14, description: '' }])}>
                  <Plus className="h-3.5 w-3.5" /> Add milestone
                </button>
              </div>
              {s.milestones.length === 0 && <p className="text-xs text-slate-400">No milestones. Tasks are created without one.</p>}
              {s.milestones.map((m, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input aria-label={`Milestone ${i + 1} name`} className={cn(rowCls, 'min-w-0 flex-1')} value={m.name} onChange={(e) => renameMilestone(i, e.target.value)} maxLength={120} />
                  <label className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    Due day <input type="number" min="0" className={cn(rowCls, 'w-16 text-center')} value={m.dayOffset} onChange={(e) => editRow('milestones', i, 'dayOffset', e.target.value)} />
                  </label>
                  <button type="button" className={iconBtn} aria-label={`Remove milestone ${m.name}`} onClick={() => removeRow('milestones', i)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <p className={sectionTitle}>Tasks ({s.tasks.length})</p>
                <button type="button" className={btn.ghost} onClick={() => set('tasks', [...s.tasks, blankTask(s.tasks.length + 1, msNames[0] || '')])}>
                  <Plus className="h-3.5 w-3.5" /> Add task
                </button>
              </div>
              {s.tasks.length === 0 && <p className="text-xs text-slate-400">No tasks yet. Add the work every project of this kind starts with.</p>}
              {s.tasks.map((t, i) => (
                <div key={i} className="space-y-2 rounded-lg border border-slate-200 p-2.5 dark:border-[#1A3125]">
                  <div className="flex items-center gap-2">
                    <input aria-label={`Task ${i + 1} title`} className={cn(rowCls, 'min-w-0 flex-1')} value={t.title} onChange={(e) => editRow('tasks', i, 'title', e.target.value)} maxLength={150} />
                    <Select aria-label="Priority" className={rowCls} value={t.priority || 'medium'} onChange={(e) => editRow('tasks', i, 'priority', e.target.value)}>
                      {Object.entries(TASK_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </Select>
                    <button type="button" className={iconBtn} aria-label={`Remove task ${t.title}`} onClick={() => removeRow('tasks', i)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                    <label className="flex items-center gap-1">
                      Milestone
                      <Select className={rowCls} value={t.milestoneName || ''} onChange={(e) => editRow('tasks', i, 'milestoneName', e.target.value)}>
                        <option value="">None</option>
                        {msNames.map((n) => <option key={n} value={n}>{n}</option>)}
                      </Select>
                    </label>
                    <label className="flex items-center gap-1">Starts day <input type="number" min="0" className={cn(rowCls, 'w-14 text-center')} value={t.dayOffset} onChange={(e) => editRow('tasks', i, 'dayOffset', e.target.value)} /></label>
                    <label className="flex items-center gap-1">Lasts <input type="number" min="1" className={cn(rowCls, 'w-14 text-center')} value={t.durationDays} onChange={(e) => editRow('tasks', i, 'durationDays', e.target.value)} /> days</label>
                    <label className="flex items-center gap-1"><input type="number" min="0" step="0.5" className={cn(rowCls, 'w-14 text-center')} value={t.estimatedHours} onChange={(e) => editRow('tasks', i, 'estimatedHours', e.target.value)} /> hours</label>
                    {t.subtasks?.length > 0 && <span>{t.subtasks.length} subtasks kept</span>}
                  </div>
                </div>
              ))}
            </section>
          </>
        ) : (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <p className={sectionTitle}>Checklist ({s.checklist.length})</p>
              <button type="button" className={btn.ghost} onClick={() => set('checklist', [...s.checklist, ''])}>
                <Plus className="h-3.5 w-3.5" /> Add item
              </button>
            </div>
            {s.checklist.length === 0 && <p className="text-xs text-slate-400">No items. Each item becomes a subtask of the created task.</p>}
            {s.checklist.map((item, i) => (
              <div key={i} className="flex items-center gap-2">
                <input aria-label={`Checklist item ${i + 1}`} className={cn(rowCls, 'min-w-0 flex-1')} value={item} placeholder={`Item ${i + 1}`} onChange={(e) => set('checklist', s.checklist.map((c, j) => (j === i ? e.target.value : c)))} />
                <button type="button" className={iconBtn} aria-label={`Remove item ${i + 1}`} onClick={() => set('checklist', s.checklist.filter((_, j) => j !== i))}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </section>
        )}
      </form>
    </Dialog>
  );
};

export default TemplateModal;
