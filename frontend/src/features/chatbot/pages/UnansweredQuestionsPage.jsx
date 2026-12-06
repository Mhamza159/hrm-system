/**
 * @file UnansweredQuestionsPage.jsx
 * @description Employee questions: what employees sent to HR from the assistant. HR answers
 * (the answer goes into the employee's chat), edits an answer, or dismisses a pending question.
 */

import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Clock, Inbox, Languages, MessageSquareReply, Pencil, Percent, Search, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { useDismissUnansweredQuestionMutation, useGetUnansweredQuestionsQuery } from '../chatbotApi.js';
import { UnansweredAnswerModal } from '../components/UnansweredAnswerModal.jsx';
import { Avatar, StaggerItem, StaggerList, btn, cardCls, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { KpiGrid, KpiTile, StatusPill, fmtPct, timeAgo } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { usePermission } from '../../../hooks/usePermission.js';

const LIMIT = 10;
const TABS = ['Pending', 'Answered', 'Dismissed', 'All'];
const PILL = {
  Pending: { status: 'warning', icon: Clock },
  Answered: { status: 'good', icon: CheckCircle2 },
  Dismissed: { status: 'neutral', icon: Ban }
};
const EMPTY = {
  Pending: ['Nothing waiting', 'Every question sent to HR has been handled.'],
  Answered: ['No answers yet', 'Answered questions show up here.'],
  Dismissed: ['Nothing dismissed', 'Questions you dismiss show up here.'],
  All: ['No questions yet', 'When the assistant cannot answer, employees can send their question to HR. It lands here.']
};

export const UnansweredQuestionsPage = () => {
  const { can } = usePermission();
  const canManage = can('chatbot.unanswered.manage');
  const [status, setStatus] = useState('Pending');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [answering, setAnswering] = useState(null);
  const [dismissing, setDismissing] = useState(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data: res, isLoading, isFetching, error, refetch } = useGetUnansweredQuestionsQuery({
    page,
    limit: LIMIT,
    status: status === 'All' ? undefined : status,
    search: search || undefined
  });
  const [dismiss, { isLoading: dismissingBusy }] = useDismissUnansweredQuestionMutation();

  const items = res?.data?.items || [];
  const total = res?.data?.total || 0;
  const totalPages = res?.data?.totalPages || 1;
  const counts = res?.data?.counts || {};
  const pending = counts.Pending || 0;
  const answered = counts.Answered || 0;
  const dismissed = counts.Dismissed || 0;
  const all = pending + answered + dismissed;
  const answerRate = all ? (answered / all) * 100 : null;
  const tabCount = { Pending: pending, Answered: answered, Dismissed: dismissed, All: all };

  const confirmDismiss = async () => {
    try {
      await dismiss({ id: dismissing._id, reason: reason.trim() || undefined }).unwrap();
      toast.success('Question dismissed.');
      setDismissing(null);
      setReason('');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not dismiss the question.');
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="cards" title="Loading employee questions" />;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Employee questions</h1>
          <p className="mt-0.5 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Questions the assistant could not answer, sent to HR by employees. Your answer goes straight into their chat.
          </p>
        </div>
        <RefreshButton onRefresh={refetch} isFetching={isFetching} />
      </header>

      <KpiGrid cols="grid-cols-2 xl:grid-cols-4">
        <KpiTile
          icon={Clock}
          tone="amber"
          label="Pending"
          value={pending}
          status={pending ? 'warning' : 'good'}
          statusText={pending ? 'Waiting for HR' : 'All caught up'}
          hint="Sent by employees and not yet handled."
        />
        <KpiTile icon={CheckCircle2} label="Answered" value={answered} hint="Answers posted in the employee's chat." />
        <KpiTile icon={Ban} tone="slate" label="Dismissed" value={dismissed} hint="Closed without an answer." />
        <KpiTile icon={Percent} tone="blue" label="Answer rate" value={answerRate == null ? '—' : answerRate} format={fmtPct} hint="Answered out of every question received." />
      </KpiGrid>

      <div className={`${cardCls} flex flex-col gap-3 p-3 md:flex-row md:items-center`}>
        <div className={tabBarCls} role="tablist" aria-label="Status">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={status === t}
              className={tabCls(status === t)}
              onClick={() => {
                setStatus(t);
                setPage(1);
              }}
            >
              {t}
              <span className="tabular-nums opacity-80">{tabCount[t]}</span>
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search questions"
            placeholder="Search questions"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className={`${inputCls} pl-9`}
          />
        </div>
      </div>

      {error && !res ? (
        <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />
      ) : items.length === 0 ? (
        <EmptyState icon={search ? Search : Inbox} title={search ? 'No questions match' : EMPTY[status][0]} description={search ? 'Try a different search.' : EMPTY[status][1]} />
      ) : (
        <>
          <StaggerList className="space-y-3">
            {items.map((q) => {
              const who = q.employeeId?.name || q.userId?.name || 'Employee';
              const pill = PILL[q.status] || PILL.Pending;
              return (
                <StaggerItem key={q._id} className={`${cardCls} p-4`}>
                  <div className="flex flex-wrap items-start gap-3">
                    <Avatar name={who} src={q.employeeId?.avatar} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">{who}</span>
                        {q.employeeId?.employeeCode && <span className="text-xs text-slate-500 dark:text-slate-400">{q.employeeId.employeeCode}</span>}
                        <span className="text-xs text-slate-400 dark:text-slate-500">· {timeAgo(q.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-100">{q.question}</p>
                      {q.userLanguage === 'ur-roman' && (
                        <Chip meta={{ label: 'Roman Urdu', tone: 'violet' }} className="mt-2 gap-1">
                          <Languages className="h-3 w-3" aria-hidden="true" /> Roman Urdu
                        </Chip>
                      )}
                    </div>
                    <StatusPill status={pill.status} icon={pill.icon}>{q.status}</StatusPill>
                  </div>

                  {q.status === 'Answered' && q.answer && (
                    <div className="mt-3 rounded-lg border-l-2 border-[#00C471] bg-emerald-50/60 px-3 py-2 dark:bg-[#00C471]/5 sm:ml-11">
                      <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{q.answer}</p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {q.answeredBy?.name ? `Answered by ${q.answeredBy.name}` : 'Answered'}
                          {q.answeredAt && ` · ${timeAgo(q.answeredAt)}`}
                        </span>
                        {q.shareAsFaq && (
                          <Chip meta={{ tone: 'blue' }} className="gap-1">
                            <Share2 className="h-3 w-3" aria-hidden="true" /> Shared as FAQ
                          </Chip>
                        )}
                      </p>
                    </div>
                  )}

                  {canManage && q.status !== 'Dismissed' && (
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      {q.status === 'Pending' ? (
                        <>
                          <button type="button" className={tintBtn.slate} onClick={() => setDismissing(q)} aria-label={`Dismiss question from ${who}`}>
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Dismiss
                          </button>
                          <button type="button" className={btn.primary} onClick={() => setAnswering(q)} aria-label={`Answer question from ${who}`}>
                            <MessageSquareReply className="h-3.5 w-3.5" aria-hidden="true" /> Answer
                          </button>
                        </>
                      ) : (
                        <button type="button" className={tintBtn.emerald} onClick={() => setAnswering(q)} aria-label={`Edit answer to ${who}`}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit answer
                        </button>
                      )}
                    </div>
                  )}
                </StaggerItem>
              );
            })}
          </StaggerList>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {(page - 1) * LIMIT + 1}–{Math.min(page * LIMIT, total)} of {total}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" className={btn.quiet} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <span>Page {page} of {totalPages}</span>
                <button type="button" className={btn.quiet} disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          )}
        </>
      )}

      <UnansweredAnswerModal isOpen={Boolean(answering)} questionItem={answering} onClose={() => setAnswering(null)} />
      <ConfirmDialog
        isOpen={Boolean(dismissing)}
        title="Dismiss this question?"
        message="It moves out of the pending list without an answer. Use this for duplicates or questions that need no reply."
        confirmText="Dismiss"
        confirmVariant="warning"
        isLoading={dismissingBusy}
        details={
          dismissing && (
            <div className="space-y-2">
              <p className="line-clamp-3 text-sm text-slate-800 dark:text-slate-100">{dismissing.question}</p>
              <label htmlFor="uq-reason" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Reason <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <textarea id="uq-reason" rows={2} maxLength={500} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Already answered in another question" />
            </div>
          )
        }
        onConfirm={confirmDismiss}
        onCancel={() => {
          setDismissing(null);
          setReason('');
        }}
      />
    </div>
  );
};

export default UnansweredQuestionsPage;
