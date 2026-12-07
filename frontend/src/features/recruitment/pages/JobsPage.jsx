/**
 * @file JobsPage.jsx
 * @description Job openings: each opening with its live pipeline, headcount requests and the
 * archive. Creating, editing, publishing and archiving need recruitment.job.manage; deciding a
 * request needs recruitment.requisition.decide.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Briefcase, Plus, UserPlus, Workflow, ExternalLink, Search, MapPin, Building2, CalendarClock, AlertTriangle,
  Pencil, Send, Lock, Archive, FileCheck, Users, FilePen, CircleSlash
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetJobsQuery,
  useGetRequisitionsQuery,
  useDecideRequisitionMutation,
  useUpdateJobMutation,
  useDeleteJobMutation,
  useRestoreJobMutation,
  usePermanentDeleteJobMutation
} from '../recruitmentApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Dialog, btn, inputCls, CountUp, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { ScoreRing, Stat, Empty, Tabs, fmtDate, salaryRange, daysUntil, rupees, EMPLOYMENT_TYPES } from '../components/recruitmentParts.jsx';
import { JobEditorModal } from '../components/JobEditorModal.jsx';
import { RequisitionModal } from '../components/RequisitionModal.jsx';
import { RequisitionDetailModal, REQ_STATUS } from '../components/RequisitionDetailModal.jsx';
import { JobArchiveDetailModal } from '../components/JobArchiveDetailModal.jsx';
import { Select } from '../../../components/common/Select.jsx';

const JOB_STATUS = {
  Published: { label: 'Published', cls: 'bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200', dot: 'bg-[#00C471]' },
  Draft: { label: 'Draft', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200', dot: 'bg-amber-500' },
  Closed: { label: 'Closed', cls: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300', dot: 'bg-slate-400' }
};
const selectCls = 'h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#00C471] focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 cursor-pointer';

function Closing({ date, status }) {
  const d = daysUntil(date);
  if (d == null) return <span className="text-slate-400">No closing date</span>;
  if (d < 0) return <span className="font-semibold text-rose-600 dark:text-rose-300">Closed to applications {fmtDate(date)}</span>;
  if (status !== 'Published') return <span>Closes {fmtDate(date)}</span>;
  return <span className={cn(d <= 3 && 'font-semibold text-amber-700 dark:text-amber-300')}>{d === 0 ? 'Closes today' : `${d} day${d === 1 ? '' : 's'} left`}</span>;
}

function JobCard({ job, canManage, canSeePipeline, onEdit, onStatus, onArchive, onPipeline, busy }) {
  const s = JOB_STATUS[job.status] || JOB_STATUS.Draft;
  const p = job.pipeline || {};
  const noReqs = !job.requirements?.length;
  return (
    <StaggerItem as="li" className="flex flex-col rounded-2xl border border-slate-200 bg-white transition-[border-color,box-shadow] hover:border-[#00C471]/50 hover:shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
      <div className="flex-1 space-y-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold', s.cls)}>
            <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} aria-hidden="true" /> {s.label}
          </span>
          <span className="text-[11px] font-medium text-slate-400">{job.employmentType}</span>
        </div>
        <div>
          <h3 className="text-[15px] font-bold leading-snug text-slate-900 dark:text-white">{job.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{job.departmentId?.name || '—'}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{job.location || '—'}</span>
          </p>
        </div>
        <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{job.description}</p>
        {noReqs ? (
          <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> No requirements, so applicants cannot be scored.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1">
            {job.requirements.slice(0, 4).map((r) => (
              <li key={r} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-[#1A3125] dark:text-slate-300">{r}</li>
            ))}
            {job.requirements.length > 4 && <li className="px-1 text-[11px] text-slate-400">+{job.requirements.length - 4}</li>}
          </ul>
        )}
        <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /><Closing date={job.closingDate} status={job.status} /></span>
          {salaryRange(job) && <span className="tabular-nums">{salaryRange(job)}{job.isSalaryDisclosed ? '' : ' · hidden'}</span>}
        </div>
      </div>

      {canSeePipeline && (
        <button type="button" onClick={onPipeline} className="flex items-center gap-3 border-t border-slate-100 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:border-[#1A3125] dark:hover:bg-[#13221B] cursor-pointer" aria-label={`Open the pipeline for ${job.title}`}>
          <ScoreRing score={p.avgScore} size={36} stroke={3} />
          <dl className="grid flex-1 grid-cols-4 gap-1 text-center">
            {[['Applied', p.total], ['New', p.fresh], ['In process', p.active], ['Hired', p.hired]].map(([k, v]) => (
              <div key={k}>
                <dd className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{v ?? 0}</dd>
                <dt className="text-[10px] text-slate-400">{k}</dt>
              </div>
            ))}
          </dl>
        </button>
      )}

      {canManage && (
        <div className="flex items-center gap-1 border-t border-slate-100 px-3 py-2 dark:border-[#1A3125]">
          <button type="button" className={btn.ghost} onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> Edit</button>
          {job.status === 'Draft' && (
            <button type="button" className={cn(btn.ghost, 'text-[#00a87a]')} onClick={() => onStatus('Published')} disabled={busy}><Send className="h-3.5 w-3.5" /> Publish</button>
          )}
          {job.status === 'Published' && (
            <button type="button" className={btn.ghost} onClick={() => onStatus('Closed')} disabled={busy}><Lock className="h-3.5 w-3.5" /> Close</button>
          )}
          {job.status !== 'Published' && (
            <button type="button" className={cn(btn.ghost, 'ml-auto')} onClick={onArchive} aria-label={`Archive ${job.title}`}><Archive className="h-3.5 w-3.5" /></button>
          )}
        </div>
      )}
    </StaggerItem>
  );
}

export const JobsPage = () => {
  const navigate = useNavigate();
  const { can } = usePermission();
  const canManage = can('recruitment.job.manage');
  const canSeePipeline = can('recruitment.candidate.view');
  const canSeeReqs = can('recruitment.requisition.view');

  const [tab, setTab] = useState('openings');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [editing, setEditing] = useState(null); // job | {} for new
  const [requesting, setRequesting] = useState(false);
  const [reqOpen, setReqOpen] = useState(null);
  const [archived, setArchived] = useState(null);
  const [toArchive, setToArchive] = useState(null);

  const isArchive = tab === 'archive';
  const { data: jobsRes, isLoading, isFetching, refetch } = useGetJobsQuery({
    search: search.trim() || undefined,
    status: !isArchive && status !== 'all' ? status : undefined,
    employmentType: type !== 'all' ? type : undefined,
    archived: isArchive ? 'true' : 'false',
    limit: 60
  });
  const { data: reqRes, isFetching: reqFetching, refetch: refetchReqs } = useGetRequisitionsQuery({ limit: 100 }, { skip: !canSeeReqs });
  const [decide, { isLoading: deciding }] = useDecideRequisitionMutation();
  const [updateJob, { isLoading: updating }] = useUpdateJobMutation();
  const [archiveJob, { isLoading: archiving }] = useDeleteJobMutation();
  const [restoreJob, { isLoading: restoring }] = useRestoreJobMutation();
  const [destroyJob, { isLoading: destroying }] = usePermanentDeleteJobMutation();

  const jobs = jobsRes?.data?.items || [];
  const stats = jobsRes?.data?.stats || {};
  const reqs = reqRes?.data?.items || [];
  const pending = reqs.filter((r) => r.status === 'Pending_Approval').length;
  const applicants = jobs.reduce((a, j) => a + (j.pipeline?.total || 0), 0);

  const setJobStatus = async (job, next) => {
    try {
      await updateJob({ id: job._id, status: next }).unwrap();
      toast.success(next === 'Published' ? `${job.title} is live on the careers page.` : `${job.title} is closed to new applications.`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not change the opening.');
    }
  };
  const onDecision = async ({ id, decision, remarks }) => {
    try {
      await decide({ id, decision, remarks }).unwrap();
      toast.success(decision === 'approved' ? 'Approved. A draft opening was created: review it before publishing.' : 'Request declined. The requester has been told.');
      return true;
    } catch (err) {
      toast.error(err?.data?.message || 'Could not record the decision.');
      return false;
    }
  };

  const tabs = [
    { value: 'openings', label: 'Openings', icon: Briefcase, count: stats.active },
    ...(canSeeReqs ? [{ value: 'requests', label: 'Headcount requests', icon: FileCheck, count: reqs.length }] : []),
    ...(canManage ? [{ value: 'archive', label: 'Archive', icon: Archive, count: stats.archived }] : [])
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-xl font-bold text-slate-900 dark:text-white">
            <Briefcase className="h-6 w-6 text-[#00C471]" aria-hidden="true" /> Job openings
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Roles we are hiring for, the requests behind them and how each one is filling.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={() => { refetch(); if (canSeeReqs) refetchReqs(); }} isFetching={isFetching || reqFetching} />
          <a href="/careers" target="_blank" rel="noopener noreferrer" className={btn.quiet}><ExternalLink className="h-4 w-4" /> Careers page</a>
          {canSeePipeline && <button type="button" className={btn.quiet} onClick={() => navigate('/recruitment/pipeline')}><Workflow className="h-4 w-4" /> Pipeline</button>}
          {can('recruitment.requisition.create') && <button type="button" className={btn.quiet} onClick={() => setRequesting(true)}><UserPlus className="h-4 w-4" /> Request headcount</button>}
          {canManage && <button type="button" className={btn.primary} onClick={() => setEditing({})}><Plus className="h-4 w-4" /> New opening</button>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <Stat icon={Send} tone="emerald" label="Published" value={<CountUp value={stats.published ?? 0} />} hint="taking applications" />
        <Stat icon={FilePen} tone="amber" label="Drafts" value={<CountUp value={stats.draft ?? 0} />} />
        <Stat icon={CircleSlash} label="Closed" value={<CountUp value={stats.closed ?? 0} />} />
        {canSeeReqs && <Stat icon={FileCheck} tone="blue" label="Requests waiting" value={<CountUp value={pending} />} />}
        {canSeePipeline && <Stat icon={Users} label="Applicants on this page" value={<CountUp value={applicants} />} />}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="overflow-x-auto"><Tabs tabs={tabs} value={tab} onChange={setTab} label="jobs-tabs" /></div>
        {tab !== 'requests' && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'openings' && (
              <>
                <label className="sr-only" htmlFor="job-status-filter">Status</label>
                <Select id="job-status-filter" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="all">Any status</option>
                  <option value="Published">Published</option>
                  <option value="Draft">Draft</option>
                  <option value="Closed">Closed</option>
                </Select>
              </>
            )}
            <label className="sr-only" htmlFor="job-type-filter">Type</label>
            <Select id="job-type-filter" className={selectCls} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="all">Any type</option>
              {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" aria-label="Search openings" placeholder="Title, location or keyword" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputCls, 'h-9 w-60 pl-9 text-xs')} />
            </div>
          </div>
        )}
      </div>

      {tab === 'openings' &&
        (isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#1A3125]" />)}</div>
        ) : jobs.length === 0 ? (
          <Empty
            icon={Briefcase}
            title={search || status !== 'all' || type !== 'all' ? 'No openings match' : 'No openings yet'}
            action={canManage && !search ? <button type="button" className={btn.primary} onClick={() => setEditing({})}><Plus className="h-4 w-4" /> New opening</button> : null}
          >
            {search || status !== 'all' || type !== 'all' ? 'Clear a filter to see more.' : 'Create one, or approve a headcount request to get a draft.'}
          </Empty>
        ) : (
          <StaggerList className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {jobs.map((job) => (
              <JobCard
                key={job._id}
                job={job}
                canManage={canManage}
                canSeePipeline={canSeePipeline}
                busy={updating}
                onEdit={() => setEditing(job)}
                onStatus={(next) => setJobStatus(job, next)}
                onArchive={() => setToArchive(job)}
                onPipeline={() => navigate(`/recruitment/pipeline?jobId=${job._id}`)}
              />
            ))}
          </StaggerList>
        ))}

      {tab === 'requests' && (
        reqs.length === 0 ? (
          <Empty icon={FileCheck} title="No headcount requests">Managers ask for new roles here; approved requests become draft openings.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#1A3125] dark:bg-[#111D17]">
            <table className="w-full text-xs">
              <caption className="sr-only">Headcount requests</caption>
              <thead className="bg-slate-50 text-slate-500 dark:bg-[#0E1A14] dark:text-slate-400">
                <tr>
                  {['Role', 'Department', 'Asked by', 'People', 'Salary band', 'Status', ''].map((h, i) => (
                    <th key={i} scope="col" className={cn('whitespace-nowrap px-4 py-2.5 font-semibold', i === 3 ? 'text-right' : 'text-left')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {reqs.map((r) => {
                  const st = REQ_STATUS[r.status] || REQ_STATUS.Draft;
                  return (
                    <tr key={r._id} className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-[#13221B]" onClick={() => setReqOpen(r)}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{r.designationId?.title || 'Role'}</p>
                        <p className="line-clamp-1 max-w-xs text-[11px] text-slate-400">{r.justification}</p>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{r.departmentId?.name || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{r.requestedBy?.name || '—'}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900 dark:text-white">{r.openingsCount}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{rupees(r.minSalaryPaisa)} – {Math.round((r.maxSalaryPaisa || 0) / 100).toLocaleString('en-PK')}</td>
                      <td className="px-4 py-2.5"><span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', st.cls)}>{st.label}</span></td>
                      <td className="px-4 py-2.5 text-right">
                        <button type="button" className={btn.ghost} onClick={(e) => { e.stopPropagation(); setReqOpen(r); }}>
                          {r.status === 'Pending_Approval' && can('recruitment.requisition.decide') ? 'Review' : 'Open'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'archive' && (
        jobs.length === 0 ? (
          <Empty icon={Archive} title="The archive is empty">Openings you archive are kept here and can be restored.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#1A3125] dark:bg-[#111D17]">
            <table className="w-full text-xs">
              <caption className="sr-only">Archived openings</caption>
              <thead className="bg-slate-50 text-slate-500 dark:bg-[#0E1A14] dark:text-slate-400">
                <tr>{['Opening', 'Department', 'Type', 'Salary', 'Archived', ''].map((h, i) => <th key={i} scope="col" className="whitespace-nowrap px-4 py-2.5 text-left font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {jobs.map((j) => (
                  <tr key={j._id} className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-[#13221B]" onClick={() => setArchived(j)}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{j.title}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{j.departmentId?.name || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{j.employmentType}</td>
                    <td className="px-4 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{salaryRange(j) || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-500">{fmtDate(j.updatedAt)}</td>
                    <td className="px-4 py-2.5 text-right"><button type="button" className={btn.ghost} onClick={(e) => { e.stopPropagation(); setArchived(j); }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      <JobEditorModal open={Boolean(editing)} onClose={() => setEditing(null)} job={editing?._id ? editing : null} />
      <RequisitionModal isOpen={requesting} onClose={() => setRequesting(false)} />
      <RequisitionDetailModal
        isOpen={Boolean(reqOpen)}
        onClose={() => setReqOpen(null)}
        requisition={reqOpen && (reqs.find((r) => r._id === reqOpen._id) || reqOpen)}
        canDecide={can('recruitment.requisition.decide')}
        onDecision={onDecision}
        isDeciding={deciding}
        onOpenJob={() => { setReqOpen(null); setTab('openings'); }}
      />
      <JobArchiveDetailModal
        isOpen={Boolean(archived)}
        onClose={() => setArchived(null)}
        job={archived}
        canManage={canManage}
        isReverting={restoring}
        isDeleting={destroying}
        onRevert={async (j) => {
          try {
            await restoreJob(j._id).unwrap();
            toast.success(`${j.title} is back as a draft.`);
            setArchived(null);
          } catch (err) {
            toast.error(err?.data?.message || 'Could not restore the opening.');
          }
        }}
        onPermanentDelete={async (j) => {
          try {
            await destroyJob(j._id).unwrap();
            toast.success(`${j.title} was deleted.`);
            setArchived(null);
          } catch (err) {
            toast.error(err?.data?.message || 'Could not delete the opening.');
          }
        }}
      />
      <Dialog
        open={Boolean(toArchive)}
        onClose={() => setToArchive(null)}
        busy={archiving}
        icon={Archive}
        title={`Archive ${toArchive?.title}?`}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setToArchive(null)} disabled={archiving}>Keep it</button>
            <button
              type="button"
              className={btn.danger}
              disabled={archiving}
              onClick={async () => {
                try {
                  await archiveJob(toArchive._id).unwrap();
                  toast.success(`${toArchive.title} moved to the archive.`);
                  setToArchive(null);
                } catch (err) {
                  toast.error(err?.data?.message || 'Could not archive the opening.');
                }
              }}
            >
              {archiving ? 'Archiving…' : 'Archive'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">It leaves the openings list. Its candidates stay in the pipeline, and you can restore it later as a draft.</p>
      </Dialog>
    </div>
  );
};

export default JobsPage;
