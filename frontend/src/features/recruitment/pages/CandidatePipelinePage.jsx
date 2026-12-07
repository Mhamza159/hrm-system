/**
 * @file CandidatePipelinePage.jsx
 * @description The candidate pipeline: a drag-and-drop board, a ranked list and the hiring
 * analytics, for the candidates the viewer may see (all, their department, or their referrals).
 */

import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  KanbanSquare, List, BarChart3, Search, Users, CalendarClock, UserCheck, Timer, Sparkles, ScanSearch,
  Workflow, Gift, Briefcase
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetCandidatesQuery,
  useGetJobsQuery,
  useUpdateCandidateStageMutation,
  useGetRecruitmentAnalyticsQuery,
  useGetAiStatusQuery
} from '../recruitmentApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Avatar, inputCls, CountUp } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { motionTokens, springs } from '../../../lib/motion.js';
import { STAGES, StagePill, ScoreRing, EngineBadge, engineInfo, daysAgo, Stat, Empty, Tabs } from '../components/recruitmentParts.jsx';
import { FunnelChart, ApplicationsTrend, ScoreBands, EngineSplit, SourceSplit, TopJobs } from '../components/recruitmentCharts.jsx';
import { CandidateDetailModal } from '../components/CandidateDetailModal.jsx';
import { RejectDialog } from '../components/candidateActions.jsx';
import { Select } from '../../../components/common/Select.jsx';

const selectCls = 'h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#00C471] focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 cursor-pointer';

function AiStatusChip() {
  const { data } = useGetAiStatusQuery();
  const s = data?.data;
  if (!s) return null;
  return s.configured ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:border-[#00C471]/30 dark:bg-[#00C471]/10 dark:text-emerald-300" title={`Models: ${s.providers.map((p) => p.model).join(', ')}`}>
      <Sparkles className="h-3.5 w-3.5" /> AI screening by {s.providers.map((p) => p.name).join(' / ')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300" title="Set GEMINI_API_KEY or OPENAI_API_KEY on the server to turn on AI screening">
      <ScanSearch className="h-3.5 w-3.5" /> AI off: keyword scores only
    </span>
  );
}

function CandidateCard({ c, draggable, onOpen, onDragStart }) {
  const reduce = useReducedMotion();
  const e = engineInfo(c);
  return (
    <motion.li
      layout={!reduce}
      layoutId={reduce ? undefined : `cand-${c._id}`}
      initial={{ opacity: 0, y: reduce ? 0 : motionTokens.distance.xs }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={reduce ? { duration: motionTokens.duration.fast } : springs.snappy}
    >
      <button
        type="button"
        draggable={draggable}
        onDragStart={(ev) => onDragStart(ev, c)}
        onClick={() => onOpen(c._id)}
        aria-label={`Open ${c.name}, ${c.aiScore == null ? 'not scored' : `fit ${c.aiScore}`}`}
        className={cn(
          'group w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xs transition-[border-color,box-shadow] hover:border-[#00C471]/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:border-[#1A3125] dark:bg-[#13221B]',
          draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        )}
      >
        <div className="flex items-start gap-2.5">
          <Avatar name={c.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-[#00a87a] dark:text-white">{c.name}</p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{c.jobId?.title || 'Opening removed'}</p>
          </div>
          <ScoreRing score={c.aiScore} size={34} stroke={3} />
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <span
              className={cn('h-1.5 w-1.5 rounded-full', { ai: 'bg-emerald-500', keyword: 'bg-amber-500', none: 'bg-slate-400', pending: 'bg-slate-300' }[e.kind])}
              title={e.label}
              aria-hidden="true"
            />
            {c.parsedProfile?.totalExperienceYears != null && c.cvTextReadable !== false ? `${c.parsedProfile.totalExperienceYears} yrs` : e.label}
          </span>
          <span className="flex items-center gap-1.5">
            {c.referredBy && <span className="rounded bg-[#257de0]/10 px-1.5 py-0.5 font-semibold text-[#257de0] dark:text-[#7cb6f5]">Referral</span>}
            {daysAgo(c.createdAt)}
          </span>
        </div>
      </button>
    </motion.li>
  );
}

function Board({ candidates, canMove, onOpen, onDrop }) {
  const [over, setOver] = useState(null);
  const onDragStart = (ev, c) => {
    ev.dataTransfer.setData('text/plain', c._id);
    ev.dataTransfer.effectAllowed = 'move';
  };
  return (
    <div className="-mx-1 overflow-x-auto pb-2">
      <div className="flex min-w-max gap-3 px-1">
        {STAGES.map((col) => {
          const items = candidates.filter((c) => c.stage === col.id || (col.id === 'Offer' && c.stage === 'Hiring_In_Progress'));
          const isOver = over === col.id;
          return (
            <section
              key={col.id}
              aria-label={`${col.label}, ${items.length} candidates`}
              onDragOver={(e) => {
                if (!canMove) return;
                e.preventDefault();
                setOver(col.id);
              }}
              onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                if (canMove) onDrop(e.dataTransfer.getData('text/plain'), col.id);
              }}
              className={cn(
                'flex w-64 shrink-0 flex-col rounded-2xl border bg-slate-50/80 transition-colors dark:bg-[#0E1A14]',
                isOver ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/5' : 'border-slate-200 dark:border-[#1A3125]',
                col.id === 'Rejected' && 'w-56 opacity-90'
              )}
            >
              <header className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
                <div className="flex items-center gap-2">
                  <span className={cn('h-2 w-2 rounded-full', col.dot)} aria-hidden="true" />
                  <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-100">{col.label}</h2>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 ring-1 ring-slate-200 dark:bg-[#13221B] dark:text-slate-300 dark:ring-[#1A3125]">{items.length}</span>
              </header>
              <ul className="flex min-h-[22rem] flex-1 flex-col gap-2 px-2 pb-3">
                <AnimatePresence initial={false}>
                  {items.map((c) => (
                    <CandidateCard key={c._id} c={c} draggable={canMove && !['Hired', 'Hiring_In_Progress'].includes(c.stage)} onOpen={onOpen} onDragStart={onDragStart} />
                  ))}
                </AnimatePresence>
                {items.length === 0 && (
                  <li className="grid flex-1 place-items-center rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center text-[11px] text-slate-400 dark:border-[#1A3125]">
                    {canMove ? 'Drop a candidate here' : col.hint}
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function RankedList({ candidates, onOpen }) {
  const rows = [...candidates].sort((a, b) => (b.aiScore ?? -1) - (a.aiScore ?? -1));
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#1A3125] dark:bg-[#111D17]">
      <table className="w-full text-xs">
        <caption className="sr-only">Candidates ranked by fit score</caption>
        <thead className="bg-slate-50 text-slate-500 dark:bg-[#0E1A14] dark:text-slate-400">
          <tr>
            {['Candidate', 'Opening', 'Stage', 'Fit', 'Scored by', 'Experience', 'Applied'].map((h, i) => (
              <th key={h} scope="col" className={cn('whitespace-nowrap px-4 py-2.5 font-semibold', i >= 3 && i !== 4 ? 'text-right' : 'text-left')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {rows.map((c) => (
            <tr key={c._id} className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-[#13221B]" onClick={() => onOpen(c._id)}>
              <td className="px-4 py-2.5">
                <button type="button" className="flex items-center gap-2.5 text-left cursor-pointer" onClick={(e) => { e.stopPropagation(); onOpen(c._id); }}>
                  <Avatar name={c.name} size="sm" />
                  <span>
                    <span className="block font-semibold text-slate-900 dark:text-white">{c.name}</span>
                    <span className="block text-[11px] text-slate-400">{c.email}</span>
                  </span>
                </button>
              </td>
              <td className="max-w-[12rem] truncate px-4 py-2.5 text-slate-600 dark:text-slate-300">{c.jobId?.title || '—'}</td>
              <td className="px-4 py-2.5"><StagePill stage={c.stage} /></td>
              <td className="px-4 py-2.5 text-right"><span className="inline-flex justify-end"><ScoreRing score={c.aiScore} size={32} stroke={3} /></span></td>
              <td className="px-4 py-2.5"><EngineBadge candidate={c} /></td>
              <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">{c.cvTextReadable === false ? '—' : `${c.parsedProfile?.totalExperienceYears ?? 0} yrs`}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-500">{daysAgo(c.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const CandidatePipelinePage = () => {
  const { can } = usePermission();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') || 'board';
  const jobId = params.get('jobId') || '';
  const [search, setSearch] = useState('');
  const [minScore, setMinScore] = useState('');
  const [source, setSource] = useState('');
  const [openId, setOpenId] = useState(null);
  const [openTab, setOpenTab] = useState('assessment');
  const [rejecting, setRejecting] = useState(null);

  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const listArgs = useMemo(
    () => ({ jobId: jobId || undefined, search: search.trim() || undefined, minScore: minScore || undefined, source: source || undefined, limit: 100 }),
    [jobId, search, minScore, source]
  );
  const { data: candRes, isLoading, isFetching, refetch } = useGetCandidatesQuery(listArgs);
  const { data: jobsRes } = useGetJobsQuery({ limit: 100 });
  const { data: anRes, refetch: refetchAnalytics } = useGetRecruitmentAnalyticsQuery(jobId ? { jobId } : {});
  const { data: aiRes } = useGetAiStatusQuery();
  const [move] = useUpdateCandidateStageMutation();

  const candidates = candRes?.data?.items || [];
  const total = candRes?.meta?.total ?? candidates.length;
  const jobs = jobsRes?.data?.items || [];
  const a = anRes?.data;
  const canMove = can('recruitment.candidate.stage');

  const open = (id, tab = 'assessment') => {
    setOpenTab(tab);
    setOpenId(id);
  };

  const onDrop = async (id, stage) => {
    const c = candidates.find((x) => x._id === id);
    if (!c || c.stage === stage) return;
    if (stage === 'Hired') {
      toast.info('Hire from the Test & offer tab: it creates the employee record and salary.');
      return open(id, 'offer');
    }
    if (stage === 'Rejected') return setRejecting(c);
    try {
      await move({ id, stage, notes: `Moved to ${STAGES.find((s) => s.id === stage)?.label} on the board`, listArgs }).unwrap();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not move the candidate.');
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-xl font-bold text-slate-900 dark:text-white">
            <Workflow className="h-6 w-6 text-[#00C471]" aria-hidden="true" /> Candidate pipeline
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Every application, where it stands and how well it fits the opening.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AiStatusChip />
          <RefreshButton onRefresh={() => { refetch(); refetchAnalytics(); }} isFetching={isFetching} />
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={Users} label="Candidates" value={<CountUp value={a?.totals.candidates ?? 0} />} hint={a ? `${a.totals.rejected} rejected` : undefined} />
        <Stat icon={Briefcase} tone="blue" label="In process" value={<CountUp value={a?.totals.inProcess ?? 0} />} hint={a ? `${a.totals.openJobs} open roles` : undefined} />
        <Stat icon={CalendarClock} tone="amber" label="Interviews this week" value={<CountUp value={a?.totals.upcomingInterviews ?? 0} />} />
        <Stat icon={Gift} tone="amber" label="Offers awaiting answer" value={<CountUp value={a?.totals.offersPending ?? 0} />} />
        <Stat icon={UserCheck} tone="emerald" label="Hired" value={<CountUp value={a?.totals.hired ?? 0} />} />
        <Stat icon={Timer} label="Days to hire" value={a?.totals.avgDaysToHire ?? '—'} hint="average, application to hire" />
      </div>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <Tabs
          label="pipeline-view"
          value={view}
          onChange={(v) => setParam('view', v === 'board' ? '' : v)}
          tabs={[
            { value: 'board', label: 'Board', icon: KanbanSquare },
            { value: 'list', label: 'Ranked list', icon: List },
            { value: 'insights', label: 'Insights', icon: BarChart3 }
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="pipe-job">Opening</label>
          <Select id="pipe-job" className={selectCls} value={jobId} onChange={(e) => setParam('jobId', e.target.value)}>
            <option value="">All openings</option>
            {jobs.map((j) => <option key={j._id} value={j._id}>{j.title}{j.departmentId?.name ? ` · ${j.departmentId.name}` : ''}</option>)}
          </Select>
          {view !== 'insights' && (
            <>
              <label className="sr-only" htmlFor="pipe-fit">Fit score</label>
              <Select id="pipe-fit" className={selectCls} value={minScore} onChange={(e) => setMinScore(e.target.value)}>
                <option value="">Any fit</option>
                <option value="70">Strong fit (70+)</option>
                <option value="40">Partial or better (40+)</option>
              </Select>
              <label className="sr-only" htmlFor="pipe-source">Source</label>
              <Select id="pipe-source" className={selectCls} value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="">Any source</option>
                <option value="portal">Careers page</option>
                <option value="referral">Referrals</option>
              </Select>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input type="search" aria-label="Search candidates" placeholder="Name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputCls, 'h-9 w-56 pl-9 text-xs')} />
              </div>
            </>
          )}
        </div>
      </div>

      {view === 'insights' ? (
        a ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <FunnelChart funnel={a.funnel} />
            <ApplicationsTrend weekly={a.weekly} />
            <ScoreBands scoreBands={a.scoreBands} />
            <EngineSplit engines={a.engines} aiStatus={aiRes?.data} />
            <SourceSplit sources={a.sources} />
            <TopJobs jobs={a.jobs} onOpen={(id) => setParams({ jobId: id })} />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1A3125]" />)}</div>
        )
      ) : isLoading ? (
        <div className="flex gap-3 overflow-hidden">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-96 w-64 shrink-0 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#1A3125]" />)}</div>
      ) : candidates.length === 0 ? (
        <Empty icon={Users} title={search || minScore || source || jobId ? 'No candidates match these filters' : 'No applications yet'}>
          {search || minScore || source || jobId ? 'Clear a filter to see more.' : 'Applications from the careers page and employee referrals appear here.'}
        </Empty>
      ) : (
        <>
          {total > candidates.length && (
            <p className="text-xs text-slate-500">Showing the {candidates.length} most recent of {total}. Pick an opening or search to narrow it down.</p>
          )}
          {view === 'list' ? <RankedList candidates={candidates} onOpen={open} /> : <Board candidates={candidates} canMove={canMove} onOpen={open} onDrop={onDrop} />}
        </>
      )}

      <CandidateDetailModal
        isOpen={Boolean(openId)}
        candidateId={openId}
        initialTab={openTab}
        onClose={() => setOpenId(null)}
        onCandidateDeleted={() => setOpenId(null)}
        onHiredSuccess={(emp) => emp?._id && navigate(`/employees/${emp._id}`)}
      />
      <RejectDialog open={Boolean(rejecting)} onClose={() => setRejecting(null)} candidate={rejecting} />
    </div>
  );
};

export default CandidatePipelinePage;
