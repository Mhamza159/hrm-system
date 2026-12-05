/**
 * @file portfolioDetail.jsx
 * @description Project detail view for the portfolio page: overview, milestones, members, team,
 * files, comments and activity, with the manager actions (edit, assign, template, archive,
 * restore, delete). Every action is hidden unless the user has project.manage.
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FolderKanban, Pencil, UserPlus, Users, BookmarkPlus, Archive, RotateCcw, Trash2, Loader2, Shield, Crown, AlertTriangle
} from 'lucide-react';
import { toast } from 'sonner';
import { useGetProjectByIdQuery, useDeleteProjectMutation } from '../projectsApi.js';
import { Dialog, Avatar, btn, cardCls, compact } from '../../../components/common/kit.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import { Chip, PROJECT_STATUS, TASK_PRIORITY, useProjectAccess, tabBarCls, tabCls, tintBtn } from './projectParts.jsx';
import { projectHealth, fmtDate, hasFinancials, projectPeople } from './portfolioParts.jsx';
import { ProjectMilestonesTab } from './ProjectMilestonesTab.jsx';
import AttachmentList from './AttachmentList.jsx';
import CommentThread from './CommentThread.jsx';
import { ActivityTimeline } from './ActivityTimeline.jsx';

const TABS = [
  ['overview', 'Overview'],
  ['milestones', 'Milestones'],
  ['members', 'Members'],
  ['team', 'Team'],
  ['files', 'Files'],
  ['comments', 'Comments'],
  ['activity', 'Activity']
];

const BILLING = { hourly: 'Hourly', fixed: 'Fixed price', non_billable: 'Non-billable' };

function Fact({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{children}</dd>
    </div>
  );
}

function Empty({ children }) {
  return <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500 dark:border-[#1A3125] dark:text-slate-400">{children}</p>;
}

/**
 * @param {object} props
 * @param {string|null} props.projectId  project to show; null closes the view
 * @param {object} [props.fallback]      list row shown while the full record loads
 * @param {(action: string, project: object) => void} props.onAction  edit | members | team | template | archive | restore
 */
export function ProjectDetailDialog({ projectId, fallback, onClose, onAction }) {
  const [tab, setTab] = useState('overview');
  const { canManageProjects } = useProjectAccess();
  const { data, isLoading, isError, error } = useGetProjectByIdQuery(projectId, { skip: !projectId });
  const p = data?.data || fallback;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteProject, { isLoading: isDeleting }] = useDeleteProjectMutation();
  const pane = useSafeMotion();

  const close = () => {
    setTab('overview');
    onClose();
  };

  const handleDelete = async () => {
    setDeleteError('');
    try {
      await deleteProject(p._id).unwrap();
      toast.success(`${p.name} deleted`);
      setConfirmDelete(false);
      close();
    } catch (err) {
      // e.g. approved time logged: the backend says to archive instead
      const msg = err?.data?.message || 'Could not delete the project. Try again.';
      setDeleteError(msg);
      toast.error(msg);
    }
  };

  const health = projectHealth(p);
  const isArchived = p?.status === 'archived';
  const members = projectPeople(p);
  const team = p?.teamId && typeof p.teamId === 'object' ? p.teamId : null;

  return (
    <>
      <Dialog width="max-w-4xl" height="h-[85vh]"
        open={Boolean(projectId)}
        onClose={close}
        icon={FolderKanban}
       
       
        title={p?.name || 'Project'}
        subtitle={
          p ? (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-emerald-700 dark:text-emerald-400">{p.code}</span>
              <Chip meta={PROJECT_STATUS[p.status]} />
              {health && health.key !== 'on_hold' && <Chip meta={health} />}
            </span>
          ) : null
        }
      >
        {!p && isLoading && <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>}
        {!p && isError && <Empty>{error?.data?.message || 'This project could not be loaded. It may have been deleted or you no longer have access.'}</Empty>}
        {p && (
          <div className="space-y-5">
            {canManageProjects && (
              <div className="flex flex-wrap gap-2">
                {!isArchived && (
                  <>
                    <button type="button" className={tintBtn.emerald} onClick={() => onAction('edit', p)}><Pencil className="h-3.5 w-3.5" />Edit</button>
                    <button type="button" className={tintBtn.sky} onClick={() => onAction('members', p)}><UserPlus className="h-3.5 w-3.5" />Assign members</button>
                    <button type="button" className={tintBtn.violet} onClick={() => onAction('team', p)}><Users className="h-3.5 w-3.5" />Assign team</button>
                  </>
                )}
                <button type="button" className={tintBtn.amber} onClick={() => onAction('template', p)}><BookmarkPlus className="h-3.5 w-3.5" />Save as template</button>
                {isArchived ? (
                  <button type="button" className={tintBtn.emerald} onClick={() => onAction('restore', p)}><RotateCcw className="h-3.5 w-3.5" />Restore</button>
                ) : (
                  <button type="button" className={tintBtn.slate} onClick={() => onAction('archive', p)}><Archive className="h-3.5 w-3.5" />Archive</button>
                )}
                <button type="button" className={tintBtn.rose} onClick={() => { setDeleteError(''); setConfirmDelete(true); }}>
                  <Trash2 className="h-3.5 w-3.5" />Delete
                </button>
              </div>
            )}

            <div role="tablist" aria-label="Project sections" className={tabBarCls}>
              {TABS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={tabCls(tab === key)}
                >
                  {label}
                  {key === 'members' && <span className="rounded-full bg-black/10 px-1.5 text-[10px] tabular-nums dark:bg-white/10">{members.length}</span>}
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={tab} role="tabpanel" initial={pane.initial} animate={pane.animate} exit={{ opacity: 0 }} transition={pane.transition}>
                {tab === 'overview' && (
                  <div className="space-y-5">
                    {p.description && <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{p.description}</p>}
                    <div className={`${cardCls} p-4`}>
                      <div className="mb-2 flex items-baseline justify-between">
                        <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{Math.round(p.progress || 0)}%</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {p.progressMode === 'manual' ? 'Progress set manually by the project manager' : 'Progress calculated from completed tasks'}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]">
                        <div className="h-full origin-left rounded-full bg-[#00C471]" style={{ transform: `scaleX(${Math.min(100, Math.max(0, p.progress || 0)) / 100})` }} />
                      </div>
                      {health?.key === 'overdue' && (
                        <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"><AlertTriangle className="h-3.5 w-3.5" />The end date {fmtDate(p.endDate)} has passed and the project is still open.</p>
                      )}
                      {health?.key === 'at_risk' && (
                        <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />Progress is behind the time already spent on the schedule.</p>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                      <Fact label="Client">{p.clientId?.companyName || '—'}</Fact>
                      <Fact label="Department">{p.departmentId?.name || '—'}</Fact>
                      <Fact label="Project manager">{p.managerId?.name || '—'}</Fact>
                      <Fact label="Priority">{TASK_PRIORITY[p.priority]?.label || '—'}</Fact>
                      <Fact label="Start">{fmtDate(p.startDate)}</Fact>
                      <Fact label="Deadline">{fmtDate(p.endDate)}</Fact>
                      {isArchived && <Fact label="Restores to">{PROJECT_STATUS[p.statusBeforeArchive]?.label || 'Active'}</Fact>}
                      <Fact label="Billing">{BILLING[p.billingType] || '—'}</Fact>
                      {hasFinancials(p) && (
                        <>
                          <Fact label="Budget">{p.budgetPaisa > 0 ? `${p.currency || 'PKR'} ${compact(p.budgetPaisa)}` : 'Not set'}</Fact>
                          {p.billingType === 'hourly' && <Fact label="Hourly rate">{`${p.currency || 'PKR'} ${((p.hourlyBillingRatePaisa || 0) / 100).toLocaleString()}`}</Fact>}
                        </>
                      )}
                    </dl>
                  </div>
                )}

                {tab === 'milestones' && <ProjectMilestonesTab projectId={p._id} />}

                {tab === 'members' && (
                  members.length === 0 ? (
                    <Empty>{canManageProjects ? 'No members yet. Use "Assign members" or "Assign team" to add people.' : 'No members are assigned to this project yet.'}</Empty>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                      {members.map((m) => (
                        <li key={m.emp._id} className="flex items-center gap-3 py-2.5">
                          <Avatar name={m.emp.name} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{m.emp.name}</p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {[m.emp.employeeCode, m.emp.designationId?.title, m.source === 'team' ? `via ${team?.name || 'team'}` : null].filter(Boolean).join(' · ') || '—'}
                            </p>
                          </div>
                          <Chip meta={{ tone: m.source === 'team' ? 'blue' : 'emerald' }}>{m.role}</Chip>
                          {m.rate > 0 && (
                            <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{p.currency || 'PKR'} {(m.rate / 100).toLocaleString()}/h</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )
                )}

                {tab === 'team' && (
                  team ? (
                    <div className={`${cardCls} flex items-center gap-4 p-4`}>
                      <span className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300"><Shield className="h-5 w-5" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{team.name} <span className="font-mono text-xs text-slate-400">{team.code}</span></p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <Crown className="h-3 w-3" />Lead: {team.leaderId?.name || 'none'} · {(team.members || []).length} people
                        </p>
                      </div>
                    </div>
                  ) : (
                    <Empty>{canManageProjects ? 'No team assigned. Use "Assign team" to link one.' : 'No team is assigned to this project.'}</Empty>
                  )
                )}

                {tab === 'files' && <AttachmentList entityType="Project" entityId={p._id} title="Project files" />}
                {tab === 'comments' && <CommentThread entityType="Project" entityId={p._id} title="Project comments" />}
                {tab === 'activity' && <ActivityTimeline targetType="project" targetId={p._id} title="Activity" />}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </Dialog>

      <Dialog
        open={confirmDelete && Boolean(p)}
        onClose={() => setConfirmDelete(false)}
        busy={isDeleting}
        icon={Trash2}
        title="Delete project"
        subtitle={p ? `${p.name} · ${p.code}` : ''}
        width="max-w-md"
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setConfirmDelete(false)} disabled={isDeleting}>Cancel</button>
            <button type="button" className={btn.danger} onClick={handleDelete} disabled={isDeleting}>
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete project
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p>The project disappears from every list. Projects with approved time cannot be deleted; archive them instead.</p>
          {deleteError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{deleteError}</p>
          )}
          {deleteError && !isArchived && (
            <button type="button" className={btn.quiet} onClick={() => { setConfirmDelete(false); onAction('archive', p); }}>
              <Archive className="h-3.5 w-3.5" />Archive instead
            </button>
          )}
        </div>
      </Dialog>
    </>
  );
}
