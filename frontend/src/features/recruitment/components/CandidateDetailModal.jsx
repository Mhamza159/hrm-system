/**
 * @file CandidateDetailModal.jsx
 * @description One candidate: the AI assessment (with who produced it), interview rounds, the
 * technical test and offer, and the full history. Each action appears only when the viewer holds
 * the permission and the candidate's stage allows it.
 */

import React, { useEffect, useState } from 'react';
import {
  UserRound, Mail, Phone, Linkedin, Globe, FileText, Sparkles, RefreshCw, CheckCircle2, CircleDashed,
  GraduationCap, BriefcaseBusiness, CalendarPlus, Star, Video, Users, Send, ClipboardList, FileSignature,
  Handshake, UserCheck, XCircle, Trash2, Download, ArrowRightLeft, History, Gift, Info
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetCandidateByIdQuery,
  useScreenCandidateMutation,
  useUpdateCandidateStageMutation,
  useLazyGetCandidateCvUrlQuery,
  useLazyGetOfferPdfUrlQuery
} from '../recruitmentApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { Dialog, Avatar, btn, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import {
  STAGES, StagePill, ScoreRing, EngineBadge, engineInfo, BANDS, bandOf, rupees, fmtDate, fmtDateTime, daysAgo, useFileOpener, Tabs, EmailLog
} from './recruitmentParts.jsx';
import { InterviewScheduleModal } from './InterviewScheduleModal.jsx';
import { ScorecardModal, RECOMMENDATIONS } from './ScorecardModal.jsx';
import { OfferLetterModal } from './OfferLetterModal.jsx';
import {
  SendTestDialog, TestResultDialog, OfferResponseDialog, HireDialog, RejectDialog, DeleteCandidateDialog, CancelRoundDialog
} from './candidateActions.jsx';
import { Select } from '../../../components/common/Select.jsx';

const CLOSED = ['Hired', 'Rejected', 'Hiring_In_Progress'];
// Hand-moves: Hired goes through "Hire as employee", which creates the employee record
const MOVABLE = STAGES.filter((s) => !['Hired', 'Rejected'].includes(s.id));

function Section({ title, icon: Icon, action, children }) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          {Icon && <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />} {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Chips({ items, tone, empty }) {
  if (!items?.length) return <p className="text-xs text-slate-400">{empty}</p>;
  const cls = {
    good: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00C471]/25 dark:bg-[#00C471]/10 dark:text-emerald-200',
    gap: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200',
    plain: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200'
  }[tone];
  const Icon = tone === 'good' ? CheckCircle2 : tone === 'gap' ? CircleDashed : null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <li key={`${s}-${i}`} className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium', cls)}>
          {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
          {s}
        </li>
      ))}
    </ul>
  );
}

function Assessment({ candidate, canScreen, onScreen, screening, onOpenCv, openingCv }) {
  const p = candidate.parsedProfile || {};
  const band = bandOf(candidate.aiScore);
  const engine = engineInfo(candidate);
  const unreadable = engine.kind === 'none';
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center dark:border-[#1A3125]">
        <ScoreRing score={candidate.aiScore} size={84} stroke={7} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className={cn('text-sm font-bold', band ? BANDS[band].text : 'text-slate-500')}>{band ? BANDS[band].label : 'No fit score'}</p>
            <EngineBadge candidate={candidate} />
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{candidate.aiScreeningReason || engine.detail}</p>
          {engine.kind === 'keyword' && <p className="text-[11px] text-amber-700 dark:text-amber-300">{engine.detail} Run the screening again once the AI is back for a full assessment.</p>}
          {candidate.screenedAt && <p className="text-[11px] text-slate-400">Scored {daysAgo(candidate.screenedAt)}</p>}
        </div>
        {canScreen && (
          <button type="button" className={btn.quiet} onClick={onScreen} disabled={screening || unreadable} title={unreadable ? 'No text could be read from this CV' : undefined}>
            <RefreshCw className={cn('h-4 w-4', screening && 'animate-spin')} /> {screening ? 'Screening…' : candidate.aiScore == null && !candidate.screenedAt ? 'Run screening' : 'Screen again'}
          </button>
        )}
      </div>

      {unreadable ? (
        <p className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> The CV looks like a scanned image or an empty file, so nothing was read from it.
          <button type="button" className="font-semibold text-[#00a87a] hover:underline cursor-pointer" onClick={onOpenCv} disabled={openingCv}>Open the CV</button> and review it yourself.
        </p>
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <Section title={`Requirements met (${p.matchingStrengths?.length || 0})`} icon={CheckCircle2}>
              <Chips items={p.matchingStrengths} tone="good" empty="None of the listed requirements were found." />
            </Section>
            <Section title={`Not found in the CV (${p.missingSkills?.length || 0})`} icon={CircleDashed}>
              <Chips items={p.missingSkills} tone="gap" empty="Every listed requirement was found." />
            </Section>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              [BriefcaseBusiness, 'Experience', p.totalExperienceYears != null ? `${p.totalExperienceYears} year${p.totalExperienceYears === 1 ? '' : 's'}` : '—'],
              [GraduationCap, 'Education', p.highestEducation || '—'],
              [Sparkles, 'Skills listed', p.parsedSkills?.length ?? 0]
            ].map(([Icon, label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
                <dt className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Icon className="h-3 w-3" aria-hidden="true" /> {label}
                </dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-slate-900 dark:text-white">{value}</dd>
              </div>
            ))}
          </dl>

          {p.executiveSummary && (
            <Section title="Summary from the CV" icon={FileText}>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{p.executiveSummary}</p>
            </Section>
          )}
          {p.parsedSkills?.length > 0 && (
            <Section title="Skills on the CV" icon={Sparkles}>
              <Chips items={p.parsedSkills} tone="plain" />
            </Section>
          )}
        </>
      )}
    </div>
  );
}

function Interviews({ candidate, interviews, can, onBook, onOpen, onCancel }) {
  const closed = CLOSED.includes(candidate.stage);
  return (
    <Section
      title={`Interview rounds (${interviews.length})`}
      icon={Users}
      action={
        can('recruitment.interview.manage') && !closed ? (
          <button type="button" className={btn.quiet} onClick={onBook}>
            <CalendarPlus className="h-4 w-4" /> Book a round
          </button>
        ) : null
      }
    >
      {interviews.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-400 dark:border-[#1A3125]">No rounds booked yet.</p>
      ) : (
        <StaggerList className="space-y-2">
          {interviews.map((iv) => {
            const cards = iv.scorecards || [];
            const avg = cards.length ? (cards.reduce((a, s) => a + (s.technicalRating + s.communicationRating + s.culturalRating) / 3, 0) / cards.length).toFixed(1) : null;
            const recs = cards.map((s) => RECOMMENDATIONS[s.recommendation]?.label).filter(Boolean);
            const tone = { Completed: 'text-emerald-700 dark:text-emerald-300', Cancelled: 'text-rose-600 dark:text-rose-300', Scheduled: 'text-amber-700 dark:text-amber-300' }[iv.status] || 'text-slate-500';
            return (
              <StaggerItem key={iv._id} className="rounded-xl border border-slate-200 p-3 dark:border-[#1A3125]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                      Round {iv.roundNumber} · {iv.roundType} <span className={cn('ml-1 text-[11px] font-semibold', tone)}>{iv.status}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {fmtDateTime(iv.scheduledDate)} · {iv.durationMinutes || 45} min · {iv.interviewers?.map((p) => p.name).join(', ') || 'Panel'}
                    </p>
                    {iv.cancelReason && <p className="mt-0.5 text-[11px] text-slate-400">Cancelled: {iv.cancelReason}</p>}
                    {iv.meetingLink && iv.status === 'Scheduled' && (
                      <a href={iv.meetingLink} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#00a87a] hover:underline">
                        <Video className="h-3.5 w-3.5" /> Join meeting
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {avg && (
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold tabular-nums text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" title={recs.join(', ')}>
                        <Star className="h-3.5 w-3.5 fill-current" /> {avg} · {cards.length}/{iv.interviewers?.length || cards.length}
                      </span>
                    )}
                    {iv.status !== 'Cancelled' && (can('recruitment.interview.evaluate') || cards.length > 0) && (
                      <button type="button" className={btn.ghost} onClick={() => onOpen(iv)}>
                        {cards.length ? 'Scorecards' : 'Score'}
                      </button>
                    )}
                    {iv.status === 'Scheduled' && cards.length === 0 && can('recruitment.interview.manage') && (
                      <button type="button" className={cn(btn.ghost, 'text-rose-600 dark:text-rose-300')} onClick={() => onCancel(iv)}>Cancel</button>
                    )}
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerList>
      )}
    </Section>
  );
}

function TestAndOffer({ candidate, can, open, onDownload, downloading }) {
  const t = candidate.technicalTest || {};
  const o = candidate.offerDetails || {};
  const closed = CLOSED.includes(candidate.stage);
  const offerTone = { Issued: 'text-amber-700 dark:text-amber-300', Accepted: 'text-emerald-700 dark:text-emerald-300', Declined: 'text-rose-600 dark:text-rose-300' }[o.status];
  return (
    <div className="space-y-6">
      <Section
        title="Technical test"
        icon={ClipboardList}
        action={
          can('recruitment.candidate.stage') && !closed ? (
            <div className="flex gap-1.5">
              {t.status === 'Pending_Submission' && (
                <button type="button" className={btn.quiet} onClick={() => open('result')}>Record result</button>
              )}
              <button type="button" className={btn.quiet} onClick={() => open('test')}>
                <Send className="h-4 w-4" /> {t.testUrl ? 'Send again' : 'Send a test'}
              </button>
            </div>
          ) : null
        }
      >
        {!t.testUrl || t.status === 'Not_Sent' ? (
          <p className="text-xs text-slate-400">No test sent.</p>
        ) : (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs dark:bg-[#0A110D]">
            <p className="font-semibold text-slate-900 dark:text-white">
              {t.status === 'Completed' ? `Completed · ${t.score}/100` : t.status === 'Waived' ? 'Waived' : 'Waiting for the candidate'}
            </p>
            <p className="mt-0.5 text-slate-500">
              Sent {fmtDate(t.assignedDate)}
              {t.completedAt ? ` · recorded ${fmtDate(t.completedAt)}` : ''} ·{' '}
              <a href={t.testUrl} target="_blank" rel="noopener noreferrer" className="text-[#00a87a] hover:underline">open test link</a>
            </p>
            {t.notes && <p className="mt-1 whitespace-pre-line text-slate-600 dark:text-slate-300">{t.notes}</p>}
          </div>
        )}
      </Section>

      <Section
        title="Offer"
        icon={FileSignature}
        action={
          <div className="flex flex-wrap gap-1.5">
            {['Issued', 'Accepted'].includes(o.status) && can('recruitment.offer.view') && (
              <button type="button" className={btn.quiet} onClick={onDownload} disabled={downloading}>
                <Download className="h-4 w-4" /> {downloading ? 'Opening…' : 'Letter'}
              </button>
            )}
            {o.status === 'Issued' && candidate.stage === 'Offer' && can('recruitment.offer.manage') && (
              <button type="button" className={btn.quiet} onClick={() => open('response')}>
                <Handshake className="h-4 w-4" /> Record answer
              </button>
            )}
            {!closed && o.status !== 'Accepted' && can('recruitment.offer.manage') && (
              <button type="button" className={btn.quiet} onClick={() => open('offer')}>
                <Gift className="h-4 w-4" /> {o.status === 'Issued' ? 'Revise' : 'Make an offer'}
              </button>
            )}
          </div>
        }
      >
        {!o.status || o.status === 'Draft' ? (
          <p className="text-xs text-slate-400">No offer made.</p>
        ) : (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs dark:bg-[#0A110D]">
            <p className={cn('font-semibold', offerTone)}>{o.status === 'Issued' ? 'Waiting for an answer' : o.status}</p>
            <p className="mt-0.5 tabular-nums text-slate-600 dark:text-slate-300">
              {rupees(o.baseSalaryPaisa)} a month
              {o.allowances?.length ? ` + ${o.allowances.length} allowance${o.allowances.length > 1 ? 's' : ''}` : ''} · joins {fmtDate(o.joiningDate)} · {o.probationMonths ?? 3} months probation
            </p>
            <p className="mt-0.5 text-slate-400">Issued {fmtDate(o.issuedAt)}{o.respondedAt ? ` · answered ${fmtDate(o.respondedAt)}` : ''}</p>
            {o.responseNotes && <p className="mt-1 text-slate-600 dark:text-slate-300">{o.responseNotes}</p>}
          </div>
        )}
      </Section>

      {candidate.stage === 'Offer' && o.status !== 'Declined' && can('recruitment.hire') && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#00C471]/40 bg-emerald-50/60 p-4 sm:flex-row sm:items-center dark:bg-[#00C471]/10">
          <UserCheck className="h-6 w-6 shrink-0 text-[#00a87a]" aria-hidden="true" />
          <div className="flex-1 text-xs text-emerald-900 dark:text-emerald-100">
            <p className="font-semibold">Ready to hire</p>
            <p className="mt-0.5 opacity-80">Creates the employee record, the salary structure from the offer and the onboarding checklist.</p>
          </div>
          <button type="button" className={btn.primary} onClick={() => open('hire')}>Hire as employee</button>
        </div>
      )}
      {candidate.stage === 'Hired' && candidate.hiredEmployeeId && (
        <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200">
          <UserCheck className="h-4 w-4" /> Hired as {candidate.hiredEmployeeId.name || 'employee'} ({candidate.hiredEmployeeId.employeeCode})
        </p>
      )}
    </div>
  );
}

function Timeline({ history = [] }) {
  const items = [...history].reverse();
  if (!items.length) return <p className="text-xs text-slate-400">No history yet.</p>;
  return (
    <StaggerList as="ol" className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-[#1A3125]">
      {items.map((h, i) => (
        <StaggerItem key={h._id || i} as="li" className="relative">
          <span className={cn('absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-[#111D17]', STAGES.find((s) => s.id === h.stage)?.dot || 'bg-slate-400')} aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-2">
            <StagePill stage={h.stage} />
            <span className="text-[11px] tabular-nums text-slate-400">{fmtDateTime(h.timestamp)}</span>
          </div>
          {h.notes && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{h.notes}</p>}
        </StaggerItem>
      ))}
    </StaggerList>
  );
}

export const CandidateDetailModal = ({ isOpen, onClose, candidateId, onHiredSuccess, onCandidateDeleted, initialTab = 'assessment' }) => {
  const { can } = usePermission();
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, candidateId, initialTab]);
  const [dialog, setDialog] = useState(null); // test | result | offer | response | hire | reject | delete | book
  const [scoreRound, setScoreRound] = useState(null);
  const [cancelRound, setCancelRound] = useState(null);

  const { data, isLoading, isError, error } = useGetCandidateByIdQuery(candidateId, { skip: !isOpen || !candidateId });
  const [screen, { isLoading: screening }] = useScreenCandidateMutation();
  const [move, { isLoading: moving }] = useUpdateCandidateStageMutation();
  const [triggerCv] = useLazyGetCandidateCvUrlQuery();
  const [triggerPdf] = useLazyGetOfferPdfUrlQuery();
  const [openCv, openingCv] = useFileOpener(triggerCv);
  const [openPdf, downloading] = useFileOpener(triggerPdf);

  const candidate = data?.data?.candidate;
  const interviews = data?.data?.interviews || [];
  const closed = candidate && CLOSED.includes(candidate.stage);
  const close = () => {
    setTab('assessment');
    onClose();
  };

  const runScreen = async () => {
    try {
      const res = await screen(candidate._id).unwrap();
      const kind = engineInfo(res.data).kind;
      if (kind === 'keyword') toast.warning(res.message || 'The AI did not answer, so this score is a keyword match.');
      else toast.success(res.message || 'Screened.');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not run the screening.');
    }
  };
  const moveTo = async (stage) => {
    try {
      await move({ id: candidate._id, stage, notes: `Moved to ${STAGES.find((s) => s.id === stage)?.label}` }).unwrap();
      toast.success(`${candidate.name} moved to ${STAGES.find((s) => s.id === stage)?.label}.`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not move the candidate.');
    }
  };

  const tabs = [
    { value: 'assessment', label: 'Assessment', icon: Sparkles },
    { value: 'interviews', label: 'Interviews', icon: Users, count: interviews.length },
    { value: 'offer', label: 'Test & offer', icon: FileSignature },
    { value: 'history', label: 'History', icon: History }
  ];

  return (
    <>
      <Dialog
        open={isOpen && Boolean(candidateId)}
        onClose={close}
        icon={UserRound}
        title={candidate?.name || 'Candidate'}
        subtitle={
          candidate ? (
            <span className="flex flex-wrap items-center gap-2">
              <span>{candidate.jobId?.title}{candidate.jobId?.departmentId?.name ? ` · ${candidate.jobId.departmentId.name}` : ''}</span>
              <StagePill stage={candidate.stage} />
              <span className="text-slate-400">Applied {fmtDate(candidate.createdAt)}</span>
            </span>
          ) : null
        }
        width="max-w-4xl"
        footer={
          candidate && can('recruitment.candidate.stage') && !closed ? (
            <>
              <button type="button" className={cn(btn.ghost, 'mr-auto text-rose-600 dark:text-rose-300')} onClick={() => setDialog('delete')}>
                <Trash2 className="h-4 w-4" /> Remove
              </button>
              <label className="sr-only" htmlFor="move-stage">Move to stage</label>
              <div className="relative">
                <ArrowRightLeft className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Select
                  id="move-stage"
                  value=""
                  disabled={moving}
                  onChange={(e) => e.target.value && moveTo(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-xs font-semibold text-slate-700 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 cursor-pointer"
                >
                  <option value="">{moving ? 'Moving…' : 'Move to…'}</option>
                  {MOVABLE.filter((s) => s.id !== candidate.stage).map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </Select>
              </div>
              <button type="button" className={cn(btn.quiet, 'text-rose-600 dark:text-rose-300')} onClick={() => setDialog('reject')}>
                <XCircle className="h-4 w-4" /> Reject
              </button>
            </>
          ) : null
        }
      >
        {isLoading ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1A3125]" />)}
          </div>
        ) : isError ? (
          <p className="text-sm text-rose-600">{error?.data?.message || 'Could not load this candidate.'}</p>
        ) : candidate ? (
          <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
            <aside className="space-y-4">
              <div className="flex items-center gap-3">
                <Avatar name={candidate.name} size="lg" />
                <ScoreRing score={candidate.aiScore} size={48} />
              </div>
              <ul className="space-y-2 text-xs">
                <li className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <a href={`mailto:${candidate.email}`} className="truncate hover:text-[#00a87a] hover:underline">{candidate.email}</a>
                </li>
                <li className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <a href={`tel:${candidate.phone}`} className="hover:text-[#00a87a] hover:underline">{candidate.phone}</a>
                </li>
                {candidate.linkedinUrl && (
                  <li className="flex items-center gap-2">
                    <Linkedin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <a href={candidate.linkedinUrl} target="_blank" rel="noopener noreferrer" className="truncate text-[#00a87a] hover:underline">LinkedIn</a>
                  </li>
                )}
                {candidate.portfolioUrl && (
                  <li className="flex items-center gap-2">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <a href={candidate.portfolioUrl} target="_blank" rel="noopener noreferrer" className="truncate text-[#00a87a] hover:underline">Portfolio</a>
                  </li>
                )}
              </ul>
              <button type="button" className={cn(btn.quiet, 'w-full')} onClick={() => openCv(candidate._id)} disabled={openingCv}>
                <FileText className="h-4 w-4" /> {openingCv ? 'Opening…' : 'Open CV'}
              </button>
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
                {candidate.referredBy ? (
                  <>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">Referred by {candidate.referredBy.name}</p>
                    {candidate.referralNotes && <p className="mt-0.5 italic">“{candidate.referralNotes}”</p>}
                  </>
                ) : (
                  <p>Applied through the careers page</p>
                )}
              </div>
            </aside>

            <div className="min-w-0 space-y-5">
              <div className="overflow-x-auto">
                <Tabs tabs={tabs} value={tab} onChange={setTab} label="candidate-sections" />
              </div>
              {tab === 'assessment' && (
                <Assessment
                  candidate={candidate}
                  canScreen={can('recruitment.candidate.screen')}
                  onScreen={runScreen}
                  screening={screening}
                  onOpenCv={() => openCv(candidate._id)}
                  openingCv={openingCv}
                />
              )}
              {tab === 'interviews' && (
                <Interviews candidate={candidate} interviews={interviews} can={can} onBook={() => setDialog('book')} onOpen={setScoreRound} onCancel={setCancelRound} />
              )}
              {tab === 'offer' && (
                <TestAndOffer
                  candidate={candidate}
                  can={can}
                  open={setDialog}
                  onDownload={() => openPdf({ candidateId: candidate._id }, { download: `Offer_${candidate.name.replace(/[^a-z0-9]+/gi, '_')}.pdf` })}
                  downloading={downloading}
                />
              )}
              {tab === 'history' && (
                <div className="space-y-6">
                  <Section title="Emails to the candidate" icon={Mail}>
                    <EmailLog entries={candidate.emailLog} />
                  </Section>
                  <Section title="Stage history" icon={History}>
                    <Timeline history={candidate.stageHistory} />
                  </Section>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Dialog>

      {candidate && (
        <>
          <InterviewScheduleModal isOpen={dialog === 'book'} onClose={() => setDialog(null)} candidate={candidate} interviews={interviews} />
          <ScorecardModal
            isOpen={Boolean(scoreRound)}
            onClose={() => setScoreRound(null)}
            interview={scoreRound && interviews.find((iv) => iv._id === scoreRound._id)}
            candidateId={candidate._id}
            candidateName={candidate.name}
            canEvaluate={can('recruitment.interview.evaluate')}
          />
          <CancelRoundDialog open={Boolean(cancelRound)} onClose={() => setCancelRound(null)} interview={cancelRound} candidateId={candidate._id} />
          <OfferLetterModal isOpen={dialog === 'offer'} onClose={() => setDialog(null)} candidate={candidate} />
          <SendTestDialog open={dialog === 'test'} onClose={() => setDialog(null)} candidate={candidate} />
          <TestResultDialog open={dialog === 'result'} onClose={() => setDialog(null)} candidate={candidate} />
          <OfferResponseDialog open={dialog === 'response'} onClose={() => setDialog(null)} candidate={candidate} />
          <HireDialog
            open={dialog === 'hire'}
            onClose={() => setDialog(null)}
            candidate={candidate}
            onHired={(emp) => {
              close();
              onHiredSuccess?.(emp);
            }}
          />
          <RejectDialog open={dialog === 'reject'} onClose={() => setDialog(null)} candidate={candidate} />
          <DeleteCandidateDialog
            open={dialog === 'delete'}
            onClose={() => setDialog(null)}
            candidate={candidate}
            onDeleted={(id) => {
              close();
              onCandidateDeleted?.(id);
            }}
          />
        </>
      )}
    </>
  );
};

export default CandidateDetailModal;
