/**
 * @file templateParts.jsx
 * @description Pieces shared by the template library: template facts (counts, hours, checklist),
 * the caller's locked department, the preview dialog and the "add to a project" flow for task templates.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckSquare, Clock, Flag, FolderKanban, ListChecks, ListPlus, Loader2, Milestone as MilestoneIcon, Pencil, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { extractArray } from '../../../lib/utils.js';
import { useGetMyProfileQuery } from '../../employees/employeesApi.js';
import { useGetProjectsQuery } from '../projectsApi.js';
import { useGetMilestonesQuery } from '../milestonesApi.js';
import { useInstantiateTaskMutation } from '../templatesApi.js';
import { Chip, TASK_PRIORITY, PROJECT_STATUS, hrs, useProjectAccess } from './projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const DAY = 86400000;
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso, days) => new Date(new Date(iso).getTime() + days * DAY);
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Projects that still take new work (the backend refuses tasks on the rest) */
export const OPEN_PROJECT = (p) => !['completed', 'archived', 'cancelled'].includes(p.status);

/** The facts a card, preview and review step show for one template */
export function templateFacts(tpl) {
  if (!tpl) return { milestones: [], tasks: [], checklist: [], hours: 0, days: 0 };
  if (tpl.type === 'project') {
    const milestones = tpl.projectData?.milestones || [];
    const tasks = tpl.projectData?.tasks || [];
    const taskHours = tasks.reduce((s, t) => s + (Number(t.estimatedHours) || 0), 0);
    return { milestones, tasks, checklist: [], hours: Number(tpl.projectData?.estimatedHours) || taskHours, days: tpl.projectData?.defaultDurationDays || 30 };
  }
  const checklist = tpl.taskData?.checklist?.length ? tpl.taskData.checklist : (tpl.taskData?.subtasks || []).map((s) => s.title);
  return { milestones: [], tasks: [], checklist, hours: Number(tpl.taskData?.estimatedHours) || 0, days: 7 };
}

/** The caller's department; `locked` when their grant is limited to it */
export function useMyDepartment() {
  const { projectsCompanyWide } = useProjectAccess();
  const { data } = useGetMyProfileQuery(undefined, { skip: projectsCompanyWide });
  const dept = data?.data?.departmentId;
  return { locked: !projectsCompanyWide, id: dept?._id || dept || '', name: dept?.name || '' };
}

/** Read-only look at what a template will create, with the actions this person may take */
export function TemplatePreview({ template, onClose, onUse, onAddToProject, onEdit }) {
  const { canManageProjects, canManageTasks } = useProjectAccess();
  const f = templateFacts(template);
  const isProject = template?.type === 'project';
  const byMilestone = useMemo(() => {
    const groups = new Map(f.milestones.map((m) => [m.name.toLowerCase().trim(), { ...m, tasks: [] }]));
    const loose = [];
    f.tasks.forEach((t) => {
      const g = groups.get((t.milestoneName || '').toLowerCase().trim());
      (g ? g.tasks : loose).push(t);
    });
    return { groups: [...groups.values()].sort((a, b) => (a.dayOffset || 0) - (b.dayOffset || 0)), loose };
  }, [f.milestones, f.tasks]);

  const footer = template && (
    <>
      {canManageProjects && (
        <button type="button" className={btn.quiet} onClick={() => onEdit(template)}>
          <Pencil className="h-3.5 w-3.5" /> Edit template
        </button>
      )}
      {isProject && canManageProjects && (
        <button type="button" className={btn.primary} onClick={() => onUse(template)}>
          <Play className="h-3.5 w-3.5" /> Use template
        </button>
      )}
      {!isProject && canManageTasks && (
        <button type="button" className={btn.primary} onClick={() => onAddToProject(template)}>
          <ListPlus className="h-3.5 w-3.5" /> Add to a project
        </button>
      )}
    </>
  );

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]" open={!!template} onClose={onClose} title={template?.name || ''} icon={isProject ? FolderKanban : CheckSquare} footer={footer}
      subtitle={template && <span className="font-mono">{template.code} · {template.category || 'General'}</span>}>
      {template && (
        <div className="space-y-5">
          {template.description && <p className="text-sm text-slate-600 dark:text-slate-300">{template.description}</p>}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              isProject ? ['Duration', `${f.days} days`] : ['Default due', '7 days after start'],
              isProject ? ['Milestones', f.milestones.length] : ['Checklist items', f.checklist.length],
              isProject ? ['Tasks', f.tasks.length] : ['Priority', TASK_PRIORITY[template.taskData?.priority]?.label || 'Medium'],
              ['Estimated', hrs(f.hours)]
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1A3125]">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>

          {isProject ? (
            f.milestones.length + f.tasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">This template has no milestones or tasks yet. Edit it to add the work it should create.</p>
            ) : (
              <ol className="space-y-3">
                {byMilestone.groups.map((m) => (
                  <li key={m.name} className="rounded-lg border border-slate-200 dark:border-[#1A3125]">
                    <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-[#1A3125]">
                      <MilestoneIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{m.name}</span>
                      <span className="ms-auto text-[11px] text-slate-500 dark:text-slate-400">Due day {m.dayOffset || 0}</span>
                    </div>
                    <TaskRows tasks={m.tasks} empty="No tasks linked to this milestone" />
                  </li>
                ))}
                {byMilestone.loose.length > 0 && (
                  <li className="rounded-lg border border-dashed border-slate-200 dark:border-[#1A3125]">
                    <p className="border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-500 dark:border-[#1A3125] dark:text-slate-400">Not linked to a milestone</p>
                    <TaskRows tasks={byMilestone.loose} />
                  </li>
                )}
              </ol>
            )
          ) : f.checklist.length ? (
            <ul className="space-y-1.5">
              {f.checklist.map((c, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <ListChecks className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /> {c}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">No checklist items. The task is created without subtasks.</p>
          )}
        </div>
      )}
    </Dialog>
  );
}

function TaskRows({ tasks, empty }) {
  if (!tasks.length) return <p className="px-3 py-2 text-xs text-slate-400">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
      {tasks.map((t, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs">
          <span className="min-w-0 flex-1 font-medium text-slate-800 dark:text-slate-100">{t.title}</span>
          <Chip meta={TASK_PRIORITY[t.priority] || TASK_PRIORITY.medium} />
          <span className="text-slate-500 dark:text-slate-400">Day {t.dayOffset || 0} · {t.durationDays || 7}d</span>
          <span className="tabular-nums text-slate-500 dark:text-slate-400">{hrs(Number(t.estimatedHours) || 0)}</span>
          {t.subtasks?.length > 0 && <span className="text-slate-400">{t.subtasks.length} subtasks</span>}
        </li>
      ))}
    </ul>
  );
}

/** Creates one task from a task template inside an open project the caller can manage */
export function AddTemplateToProjectModal({ template, onClose }) {
  const [instantiateTask, { isLoading }] = useInstantiateTaskMutation();
  const { data: projectsRes, isLoading: loadingProjects } = useGetProjectsQuery({ limit: 100 }, { skip: !template });
  const projects = useMemo(() => extractArray(projectsRes).filter(OPEN_PROJECT), [projectsRes]);
  const [form, setForm] = useState({});
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const { data: milestonesRes } = useGetMilestonesQuery(form.projectId, { skip: !form.projectId });
  const milestones = extractArray(milestonesRes);
  const f = templateFacts(template);

  useEffect(() => {
    if (template) {
      const start = today();
      setForm({ projectId: '', title: template.name, milestoneId: '', priority: template.taskData?.priority || 'medium', startDate: start, dueDate: addDays(start, 7).toISOString().slice(0, 10) });
    }
  }, [template]);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.projectId) return toast.error('Choose the project the task goes into');
    if (form.dueDate && form.startDate && form.dueDate < form.startDate) return toast.error('The due date must be on or after the start date');
    try {
      await instantiateTask({ id: template._id, ...form, milestoneId: form.milestoneId || null, title: form.title.trim() || undefined }).unwrap();
      toast.success(`Task added with ${f.checklist.length} checklist ${f.checklist.length === 1 ? 'item' : 'items'}`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not add the task. Try again.');
    }
  };

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]" open={!!template} onClose={onClose} busy={isLoading} title="Add to a project" icon={ListPlus} subtitle={template?.name}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="tpl-add-task" className={btn.primary} disabled={isLoading || !form.projectId}>
            {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Add task
          </button>
        </>
      }>
      <form id="tpl-add-task" onSubmit={submit} className="space-y-4">
        <Field label="Project" htmlFor="tpl-project" hint={!loadingProjects && !projects.length ? 'No open projects you can manage. Completed, cancelled and archived projects take no new tasks.' : 'Only open projects are listed'}>
          <Select id="tpl-project" className={inputCls} value={form.projectId || ''} onChange={(e) => setForm((s) => ({ ...s, projectId: e.target.value, milestoneId: '' }))} required>
            <option value="">{loadingProjects ? 'Loading projects…' : 'Choose a project'}</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>{p.name} ({p.code}) · {PROJECT_STATUS[p.status]?.label || p.status}</option>
            ))}
          </Select>
        </Field>
        <Field label="Task title" htmlFor="tpl-title" optional>
          <input id="tpl-title" className={inputCls} value={form.title || ''} onChange={set('title')} maxLength={150} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Milestone" htmlFor="tpl-ms" optional>
            <Select id="tpl-ms" className={inputCls} value={form.milestoneId || ''} onChange={set('milestoneId')} disabled={!form.projectId}>
              <option value="">None</option>
              {milestones.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="tpl-prio">
            <Select id="tpl-prio" className={inputCls} value={form.priority || 'medium'} onChange={set('priority')}>
              {Object.entries(TASK_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
          <Field label="Start" htmlFor="tpl-start">
            <input id="tpl-start" type="date" className={inputCls} value={form.startDate || ''} onChange={set('startDate')} />
          </Field>
          <Field label="Due" htmlFor="tpl-due">
            <input id="tpl-due" type="date" className={inputCls} value={form.dueDate || ''} min={form.startDate} onChange={set('dueDate')} />
          </Field>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
          <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100"><Flag className="h-3.5 w-3.5" aria-hidden="true" /> This creates</p>
          <p className="mt-1">
            1 task in “To do”, {f.checklist.length} subtasks, <Clock className="inline h-3 w-3" aria-hidden="true" /> {hrs(f.hours)} estimated,{' '}
            <Calendar className="inline h-3 w-3" aria-hidden="true" /> {fmtDate(form.startDate)} to {fmtDate(form.dueDate)}. Assign people from the task afterwards.
          </p>
        </div>
      </form>
    </Dialog>
  );
}
