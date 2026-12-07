/**
 * @file InstantiateProjectModal.jsx
 * @description "Use template": a three-step flow (details, dates and team, review) that creates a project
 * with the template's milestones and tasks, showing exactly what will be created before it is.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, FolderKanban, Loader2, Lock, Milestone as MilestoneIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import { cn, extractArray } from '../../../lib/utils.js';
import { useInstantiateProjectMutation } from '../templatesApi.js';
import { useGetClientsQuery } from '../projectsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetTeamsQuery } from '../teamsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { TASK_PRIORITY, hrs } from './projectParts.jsx';
import { addDays, fmtDate, templateFacts, today, useMyDepartment } from './templateParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const STEPS = ['Details', 'Dates and team', 'Review'];
const personName = (e) => e?.name || [e?.firstName, e?.lastName].filter(Boolean).join(' ') || e?.email || 'Unnamed';

export const InstantiateProjectModal = ({ isOpen, onClose, template }) => {
  const open = isOpen && !!template;
  const [instantiateProject, { isLoading: isSpawning }] = useInstantiateProjectMutation();
  const myDept = useMyDepartment();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({});
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const departmentId = myDept.locked ? myDept.id : form.departmentId;

  const { data: clientsRes } = useGetClientsQuery({}, { skip: !open });
  const { data: departmentsRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !open || myDept.locked });
  const { data: teamsRes } = useGetTeamsQuery({ departmentId: departmentId || undefined, status: 'active', limit: 100 }, { skip: !open });
  const { data: employeesRes } = useGetEmployeesQuery({ departmentId: myDept.locked ? myDept.id || undefined : undefined, status: 'Active', limit: 200 }, { skip: !open || (myDept.locked && !myDept.id) });

  const clients = extractArray(clientsRes);
  const departments = extractArray(departmentsRes);
  const teams = extractArray(teamsRes);
  // Only employees with a user account can manage a project (managerId is a user)
  const managers = useMemo(() => extractArray(employeesRes).filter((e) => e.userId?._id || e.userId), [employeesRes]);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setForm({
      name: template.name,
      code: '',
      clientId: '',
      departmentId: '',
      teamId: '',
      managerId: '',
      startDate: today(),
      priority: template.projectData?.priority || 'medium',
      description: template.description || ''
    });
  }, [open, template]);

  const f = templateFacts(template);
  const end = form.startDate ? addDays(form.startDate, f.days) : null;
  const client = clients.find((c) => c._id === form.clientId);
  const dept = myDept.locked ? { name: myDept.name } : departments.find((d) => d._id === form.departmentId);
  const team = teams.find((t) => t._id === form.teamId);
  const manager = managers.find((e) => String(e.userId?._id || e.userId) === form.managerId);

  const missing = [
    [!form.name?.trim() || form.name.trim().length < 2, 'Give the project a name (2 characters or more)', 0],
    [!form.clientId, 'Choose a client', 0],
    [!form.startDate, 'Pick a start date', 1],
    [!departmentId, myDept.locked ? 'Your employee profile has no department, so you cannot create projects' : 'Choose a department', 1],
    [!form.managerId, 'Choose a project manager', 1]
  ].filter(([bad]) => bad);
  const blockedHere = missing.find(([, , s]) => s <= step);

  const next = () => (blockedHere ? toast.error(blockedHere[1]) : setStep((s) => s + 1));
  const submit = async () => {
    if (missing.length) return toast.error(missing[0][1]);
    try {
      await instantiateProject({
        id: template._id,
        name: form.name.trim(),
        code: form.code.trim().toUpperCase() || undefined,
        clientId: form.clientId,
        departmentId,
        teamId: form.teamId || undefined,
        managerId: form.managerId,
        startDate: form.startDate,
        priority: form.priority,
        description: form.description.trim()
      }).unwrap();
      toast.success(`Project created with ${f.milestones.length} milestones and ${f.tasks.length} tasks`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not create the project. Try again.');
    }
  };

  const motionProps = useSafeMotion();

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={open}
      onClose={onClose}
      busy={isSpawning}
      title="Use template"
      subtitle={template && `${template.name} · ${template.code}`}
      icon={FolderKanban}
     
     
      footer={
        <>
          {step > 0 && (
            <button type="button" className={cn(btn.quiet, 'me-auto')} onClick={() => setStep((s) => s - 1)} disabled={isSpawning}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          )}
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isSpawning}>Cancel</button>
          {step < 2 ? (
            <button type="button" className={btn.primary} onClick={next}>
              Next <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button type="button" className={btn.primary} onClick={submit} disabled={isSpawning}>
              {isSpawning && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Create project
            </button>
          )}
        </>
      }
    >
      {open && (
        <div className="space-y-5">
          <ol className="flex items-center gap-2" aria-label="Steps">
            {STEPS.map((label, i) => (
              <li key={label} className="flex flex-1 items-center gap-2" aria-current={i === step ? 'step' : undefined}>
                <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                  i < step ? 'bg-[#00C471] text-white' : i === step ? 'border-2 border-[#00C471] text-emerald-700 dark:text-emerald-300' : 'border border-slate-200 text-slate-400 dark:border-[#1A3125]')}>
                  {i < step ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className={cn('text-xs font-semibold', i === step ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400')}>{label}</span>
                {i < STEPS.length - 1 && <span className="h-px flex-1 bg-slate-200 dark:bg-[#1A3125]" />}
              </li>
            ))}
          </ol>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={motionProps.initial} animate={motionProps.animate} exit={motionProps.exit} transition={motionProps.transition}>
              {step === 0 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label="Project name" htmlFor="ip-name">
                      <input id="ip-name" className={inputCls} value={form.name || ''} onChange={set('name')} maxLength={150} autoFocus />
                    </Field>
                  </div>
                  <Field label="Project code" htmlFor="ip-code" optional hint="Left blank, one is generated">
                    <input id="ip-code" className={cn(inputCls, 'font-mono uppercase')} value={form.code || ''} onChange={set('code')} maxLength={30} placeholder="PRJ-0042" />
                  </Field>
                  <Field label="Client" htmlFor="ip-client">
                    <Select id="ip-client" className={inputCls} value={form.clientId || ''} onChange={set('clientId')}>
                      <option value="">Choose a client</option>
                      {clients.map((c) => <option key={c._id} value={c._id}>{c.companyName || c.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Priority" htmlFor="ip-prio">
                    <Select id="ip-prio" className={inputCls} value={form.priority || 'medium'} onChange={set('priority')}>
                      {Object.entries(TASK_PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </Select>
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Description" htmlFor="ip-desc" optional>
                      <textarea id="ip-desc" rows={3} className={textareaCls} value={form.description || ''} onChange={set('description')} />
                    </Field>
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Start date" htmlFor="ip-start" hint={end && `Ends ${fmtDate(end)} (${f.days} days, set by the template)`}>
                    <input id="ip-start" type="date" className={inputCls} value={form.startDate || ''} onChange={set('startDate')} />
                  </Field>
                  <Field label="Department" htmlFor="ip-dept" hint={myDept.locked ? 'You can create projects in your own department only' : undefined}>
                    {myDept.locked ? (
                      <div id="ip-dept" className={cn(inputCls, 'flex items-center gap-2 bg-slate-50 dark:bg-[#0A110D]')}>
                        <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> {myDept.name || 'No department on your profile'}
                      </div>
                    ) : (
                      <Select id="ip-dept" className={inputCls} value={form.departmentId || ''} onChange={(e) => setForm((s) => ({ ...s, departmentId: e.target.value, teamId: '' }))}>
                        <option value="">Choose a department</option>
                        {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                      </Select>
                    )}
                  </Field>
                  <Field label="Team" htmlFor="ip-team" optional hint={departmentId ? 'Teams in this department' : 'Choose a department first'}>
                    <Select id="ip-team" className={inputCls} value={form.teamId || ''} onChange={set('teamId')} disabled={!departmentId}>
                      <option value="">No team yet</option>
                      {teams.map((t) => <option key={t._id} value={t._id}>{t.name}{t.code ? ` (${t.code})` : ''}</option>)}
                    </Select>
                  </Field>
                  <Field label="Project manager" htmlFor="ip-mgr" hint="People with a user account">
                    <Select id="ip-mgr" className={inputCls} value={form.managerId || ''} onChange={set('managerId')}>
                      <option value="">Choose a manager</option>
                      {managers.map((e) => {
                        const uid = String(e.userId?._id || e.userId);
                        return <option key={e._id} value={uid}>{personName(e)}{e.employeeCode ? ` (${e.employeeCode})` : ''}</option>;
                      })}
                    </Select>
                  </Field>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-slate-200 p-4 text-sm dark:border-[#1A3125] sm:grid-cols-2">
                    {[
                      ['Project', `${form.name}${form.code ? ` (${form.code.toUpperCase()})` : ''}`],
                      ['Client', client?.companyName || client?.name],
                      ['Department', dept?.name],
                      ['Team', team?.name || 'None'],
                      ['Manager', manager ? personName(manager) : '—'],
                      ['Priority', TASK_PRIORITY[form.priority]?.label],
                      ['Dates', `${fmtDate(form.startDate)} to ${fmtDate(end)}`],
                      ['Status', 'Planning']
                    ].map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3">
                        <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                        <dd className="truncate text-right font-medium text-slate-900 dark:text-white">{v || '—'}</dd>
                      </div>
                    ))}
                  </dl>
                  <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      This creates {f.milestones.length} milestones and {f.tasks.length} tasks ({hrs(f.hours)} estimated). Everyone is assigned later.
                    </p>
                    {f.milestones.length > 0 && (
                      <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                        {[...f.milestones].sort((a, b) => (a.dayOffset || 0) - (b.dayOffset || 0)).map((m) => {
                          const count = f.tasks.filter((t) => (t.milestoneName || '').toLowerCase().trim() === m.name.toLowerCase().trim()).length;
                          return (
                            <li key={m.name} className="flex items-center gap-2 px-3 py-2 text-xs">
                              <MilestoneIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              <span className="flex-1 font-medium text-slate-800 dark:text-slate-100">{m.name}</span>
                              <span className="text-slate-500 dark:text-slate-400">{count} tasks</span>
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">due {fmtDate(form.startDate && addDays(form.startDate, m.dayOffset || 0))}</span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </Dialog>
  );
};

export default InstantiateProjectModal;
