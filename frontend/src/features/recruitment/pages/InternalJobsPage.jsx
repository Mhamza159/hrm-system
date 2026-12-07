/**
 * @file InternalJobsPage.jsx
 * @description For every employee: the roles the company is hiring for, referring someone, and
 * following the people you referred. Referrers see progress only, never the assessment.
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Megaphone, Handshake, Search, Building2, MapPin, CalendarClock, Users, UserCheck, Loader, Briefcase } from 'lucide-react';
import { useGetInternalJobsQuery, useGetMyReferralsQuery } from '../recruitmentApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Dialog, Avatar, btn, inputCls, CountUp, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { motionTokens } from '../../../lib/motion.js';
import { Stat, Empty, Tabs, fmtDate, salaryRange, daysUntil, daysAgo } from '../components/recruitmentParts.jsx';
import { EmployeeReferralModal } from '../components/EmployeeReferralModal.jsx';
import { Select } from '../../../components/common/Select.jsx';

// What a referrer is told at each stage
const PROGRESS = [
  { id: 'Applied', label: 'Received' },
  { id: 'Shortlisted', label: 'Shortlisted' },
  { id: 'Interview', label: 'Interviewing' },
  { id: 'Offer', label: 'Offer' },
  { id: 'Hired', label: 'Hired' }
];
const stepOf = (stage) => {
  if (stage === 'Technical_Test') return 2;
  if (stage === 'Hiring_In_Progress') return 3;
  return Math.max(0, PROGRESS.findIndex((p) => p.id === stage));
};

function Progress({ stage }) {
  const reduce = useReducedMotion();
  const rejected = stage === 'Rejected';
  const step = rejected ? -1 : stepOf(stage);
  return (
    <div className="w-full max-w-sm">
      <div className="flex items-center gap-1" aria-hidden="true">
        {PROGRESS.map((p, i) => (
          <div key={p.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]">
            <motion.div
              className={cn('h-full w-full origin-left rounded-full', rejected ? 'bg-slate-300 dark:bg-slate-600' : i === PROGRESS.length - 1 ? 'bg-[#00C471]' : 'bg-[#00b894] dark:bg-[#00a888]')}
              initial={{ scaleX: reduce ? (i <= step ? 1 : 0) : 0 }}
              animate={{ scaleX: i <= step ? 1 : 0 }}
              transition={reduce ? { duration: 0 } : { duration: motionTokens.duration.normal, delay: i * 0.08, ease: motionTokens.easing.smooth }}
            />
          </div>
        ))}
      </div>
      <p className={cn('mt-1.5 text-xs font-semibold', rejected ? 'text-slate-500' : stage === 'Hired' ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-800 dark:text-slate-100')}>
        {rejected ? 'Not taken forward this time' : PROGRESS[step]?.label}
      </p>
    </div>
  );
}

function JobDetail({ job, onClose, onRefer, canRefer }) {
  return (
    <Dialog
      open={Boolean(job)}
      onClose={onClose}
      icon={Briefcase}
      title={job?.title}
      subtitle={[job?.departmentId?.name, job?.employmentType, job?.location].filter(Boolean).join(' · ')}
      width="max-w-2xl"
      footer={
        canRefer ? (
          <>
            <button type="button" className={btn.quiet} onClick={onClose}>Close</button>
            <button type="button" className={btn.primary} onClick={() => onRefer(job)}><Handshake className="h-4 w-4" /> Refer someone</button>
          </>
        ) : null
      }
    >
      {job && (
        <div className="space-y-5 text-sm">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Experience', `${job.minExperienceYears || 0}+ years`],
              ['Closes', job.closingDate ? fmtDate(job.closingDate) : 'Open until filled'],
              ...(salaryRange(job) ? [['Salary', salaryRange(job)]] : [])
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-slate-900 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-200">{job.description}</p>
          {job.responsibilities?.length > 0 && (
            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">What they will do</h3>
              <ul className="list-disc space-y-1 pl-5 text-slate-700 dark:text-slate-200">{job.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
            </section>
          )}
          {job.requirements?.length > 0 && (
            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">What they need</h3>
              <ul className="flex flex-wrap gap-1.5">
                {job.requirements.map((r) => <li key={r} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-[#1A3125] dark:text-slate-200">{r}</li>)}
              </ul>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}

export const InternalJobsPage = () => {
  const { can } = usePermission();
  const canRefer = can('recruitment.referral.submit');
  const [tab, setTab] = useState('roles');
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('');
  const [viewing, setViewing] = useState(null);
  const [referring, setReferring] = useState(null); // job | {} for any role

  const { data: jobsRes, isLoading, isFetching, refetch } = useGetInternalJobsQuery({ search: search.trim() || undefined, limit: 50 });
  const { data: refRes, isFetching: refFetching, refetch: refetchRefs } = useGetMyReferralsQuery(undefined, { skip: !canRefer });
  const jobs = jobsRes?.data?.items || [];
  const referrals = refRes?.data?.items || [];
  const departments = useMemo(() => [...new Map(jobs.filter((j) => j.departmentId).map((j) => [j.departmentId._id, j.departmentId.name])).entries()], [jobs]);
  const shown = dept ? jobs.filter((j) => j.departmentId?._id === dept) : jobs;
  const inProcess = referrals.filter((r) => !['Hired', 'Rejected'].includes(r.stage)).length;
  const hired = referrals.filter((r) => r.stage === 'Hired').length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-xl font-bold text-slate-900 dark:text-white">
            <Megaphone className="h-6 w-6 text-[#00C471]" aria-hidden="true" /> Internal jobs and referrals
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Know someone who would be good here? Refer them for an open role.</p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={() => { refetch(); if (canRefer) refetchRefs(); }} isFetching={isFetching || refFetching} />
          {canRefer && <button type="button" className={btn.primary} onClick={() => setReferring({})}><Handshake className="h-4 w-4" /> Refer someone</button>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={Briefcase} tone="emerald" label="Open roles" value={<CountUp value={jobs.length} />} />
        {canRefer && (
          <>
            <Stat icon={Users} tone="blue" label="People you referred" value={<CountUp value={referrals.length} />} />
            <Stat icon={Loader} tone="amber" label="Still in process" value={<CountUp value={inProcess} />} />
            <Stat icon={UserCheck} tone="emerald" label="Hired" value={<CountUp value={hired} />} />
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs
          label="internal-tabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'roles', label: 'Open roles', icon: Briefcase, count: jobs.length },
            ...(canRefer ? [{ value: 'mine', label: 'My referrals', icon: Handshake, count: referrals.length }] : [])
          ]}
        />
        {tab === 'roles' && (
          <div className="flex flex-wrap items-center gap-2">
            {departments.length > 1 && (
              <>
                <label className="sr-only" htmlFor="int-dept">Department</label>
                <Select id="int-dept" value={dept} onChange={(e) => setDept(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 cursor-pointer">
                  <option value="">Every department</option>
                  {departments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </Select>
              </>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" aria-label="Search roles" placeholder="Search roles" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputCls, 'h-9 w-56 pl-9 text-xs')} />
            </div>
          </div>
        )}
      </div>

      {tab === 'roles' &&
        (isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-52 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#1A3125]" />)}</div>
        ) : shown.length === 0 ? (
          <Empty icon={Briefcase} title={search || dept ? 'No roles match' : 'No open roles right now'}>{search || dept ? 'Try another search or department.' : 'New roles appear here as soon as HR publishes them.'}</Empty>
        ) : (
          <StaggerList className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((job) => {
              const left = daysUntil(job.closingDate);
              return (
                <StaggerItem key={job._id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-[border-color,box-shadow] hover:border-[#00C471]/50 hover:shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
                  <div className="flex-1 space-y-2.5">
                    <p className="text-[11px] font-medium text-slate-400">{job.employmentType}</p>
                    <h3 className="text-[15px] font-bold leading-snug text-slate-900 dark:text-white">{job.title}</h3>
                    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{job.departmentId?.name || '—'}</span>
                      <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{job.location || '—'}</span>
                    </p>
                    <p className="line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{job.description}</p>
                    <p className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{left == null ? 'Open until filled' : left === 0 ? 'Closes today' : `${left} days left`}</span>
                      {salaryRange(job) && <span className="tabular-nums">{salaryRange(job)}</span>}
                    </p>
                  </div>
                  <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 dark:border-[#1A3125]">
                    <button type="button" className={cn(btn.quiet, 'flex-1')} onClick={() => setViewing(job)}>Details</button>
                    {canRefer && <button type="button" className={cn(btn.primary, 'flex-1')} onClick={() => setReferring(job)}><Handshake className="h-4 w-4" /> Refer</button>}
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        ))}

      {tab === 'mine' &&
        (referrals.length === 0 ? (
          <Empty icon={Handshake} title="You have not referred anyone yet" action={<button type="button" className={btn.primary} onClick={() => setReferring({})}>Refer someone</button>}>
            People you refer show up here, with how far they have got.
          </Empty>
        ) : (
          <StaggerList className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-[#1A3125] dark:border-[#1A3125] dark:bg-[#111D17]">
            {referrals.map((r) => (
              <StaggerItem key={r._id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={r.name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{r.name}</p>
                    <p className="truncate text-xs text-slate-500">{r.jobId?.title || 'Role removed'} · referred {daysAgo(r.createdAt)}</p>
                  </div>
                </div>
                <Progress stage={r.stage} />
              </StaggerItem>
            ))}
          </StaggerList>
        ))}

      <JobDetail job={viewing} onClose={() => setViewing(null)} canRefer={canRefer} onRefer={(j) => { setViewing(null); setReferring(j); }} />
      <EmployeeReferralModal isOpen={Boolean(referring)} onClose={() => setReferring(null)} defaultJob={referring?._id ? referring : null} />
    </div>
  );
};

export default InternalJobsPage;
