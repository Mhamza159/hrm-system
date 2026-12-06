/**
 * @file AssistantPage.jsx
 * @description Full-screen HR assistant: a conversation rail on the left (search, rename, delete)
 * and the chat in the middle. `?thread=<id>` opens a conversation and stays in sync with it.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Check, Loader2, MessageSquarePlus, MessagesSquare, PanelLeft, Pencil, PowerOff, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  useDeleteChatThreadMutation, useGetAssistantCapabilitiesQuery, useGetChatThreadsQuery, useGetMyEscalationsQuery,
  useRenameChatThreadMutation
} from '../chatbotApi.js';
import { AiStatusPill, Composer, EmptyChat, MessageList, useAssistantChat } from '../components/assistantParts.jsx';
import { Markdown } from '../components/Markdown.jsx';
import { Dialog, inputCls } from '../../../components/common/kit.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { Chip, tintBtn } from '../../projects/components/projectParts.jsx';
import { timeAgo } from '../../projects/components/reportKit.jsx';
import { cn } from '../../../lib/utils.js';

const DAY = 86400000;
function groupThreads(items) {
  const startToday = new Date().setHours(0, 0, 0, 0);
  const groups = [['Today', []], ['Previous 7 days', []], ['Older', []]];
  for (const t of items) {
    const at = new Date(t.lastMessageAt || t.createdAt).getTime();
    groups[at >= startToday ? 0 : at >= startToday - 7 * DAY ? 1 : 2][1].push(t);
  }
  return groups.filter(([, list]) => list.length);
}

const ESC_TONE = { Pending: 'amber', Answered: 'emerald', Dismissed: 'slate' };

function ThreadRow({ thread, active, onOpen, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(thread.title || '');
  const save = () => {
    setEditing(false);
    const next = title.trim();
    if (next && next !== thread.title) onRename(thread._id, next);
    else setTitle(thread.title || '');
  };
  if (editing) {
    return (
      <li className="px-1">
        <label htmlFor={`rename-${thread._id}`} className="sr-only">Conversation title</label>
        <input
          id={`rename-${thread._id}`}
          autoFocus
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') {
              setTitle(thread.title || '');
              setEditing(false);
            }
          }}
          className={cn(inputCls, 'h-8 text-xs')}
        />
      </li>
    );
  }
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={() => onOpen(thread._id)}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'block w-full truncate rounded-lg py-2 pl-3 pr-16 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 cursor-pointer',
          active ? 'bg-emerald-50 font-medium text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#13221B]'
        )}
      >
        {thread.title || 'New chat'}
      </button>
      <span className="absolute right-1 top-1/2 flex -translate-y-1/2 gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
        <button type="button" aria-label={`Rename ${thread.title || 'conversation'}`} onClick={() => setEditing(true)} className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:bg-[#0A110D] dark:hover:text-slate-200 cursor-pointer">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button type="button" aria-label={`Delete ${thread.title || 'conversation'}`} onClick={() => onDelete(thread)} className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 dark:hover:bg-[#0A110D] dark:hover:text-rose-400 cursor-pointer">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </span>
    </li>
  );
}

function MyQuestionsDialog({ open, onClose }) {
  const { data, isLoading, isError, refetch, error } = useGetMyEscalationsQuery(undefined, { skip: !open });
  const items = data?.data?.items || [];
  return (
    <Dialog open={open} onClose={onClose} title="My questions to HR" subtitle="Questions the assistant passed to HR, and their answers." icon={ShieldCheck} width="max-w-4xl" height="h-[85vh]">
      {isLoading ? (
        <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label="Loading" /></div>
      ) : isError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !items.length ? (
        <EmptyState compact icon={MessagesSquare} title="No questions sent yet" description="When the assistant can't answer something, it offers to ask HR for you. Those questions show up here." />
      ) : (
        <ul className="space-y-3">
          {items.map((q) => (
            <li key={q._id} className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white">{q.question}</p>
                <Chip meta={{ label: q.status, tone: ESC_TONE[q.status] }} className="shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Asked {timeAgo(q.createdAt)}</p>
              {q.answer && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <p className="mb-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Answer from {q.answeredBy?.name || 'HR'}{q.answeredAt ? ` · ${timeAgo(q.answeredAt)}` : ''}
                  </p>
                  <Markdown>{q.answer}</Markdown>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export function AssistantPage() {
  const [params, setParams] = useSearchParams();
  const threadId = params.get('thread') || null;
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [railOpen, setRailOpen] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [questionsOpen, setQuestionsOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data: capsRes, isLoading: capsLoading } = useGetAssistantCapabilitiesQuery();
  const caps = capsRes?.data;
  const { data: threadsRes, isLoading: threadsLoading } = useGetChatThreadsQuery(q ? { search: q } : {});
  const threads = useMemo(() => threadsRes?.data?.items || [], [threadsRes]);
  const [renameThread] = useRenameChatThreadMutation();
  const [deleteThread, { isLoading: deleting }] = useDeleteChatThreadMutation();

  const openThread = useCallback(
    (id) => {
      setParams(id ? { thread: id } : {}, { replace: true });
      setRailOpen(false);
    },
    [setParams]
  );
  const chat = useAssistantChat({ threadId, onThreadCreated: openThread });
  const title = threads.find((t) => t._id === threadId)?.title || (threadId ? 'Conversation' : 'New chat');

  const rename = async (id, next) => {
    try {
      await renameThread({ id, title: next }).unwrap();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not rename the conversation');
    }
  };
  const confirmDelete = async () => {
    try {
      await deleteThread(toDelete._id).unwrap();
      if (toDelete._id === threadId) openThread(null);
      toast.success('Conversation deleted');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the conversation');
    } finally {
      setToDelete(null);
    }
  };

  if (!capsLoading && caps?.enabled === false) {
    return <EmptyState icon={PowerOff} title="The assistant is turned off by your administrator" description="Your HR team has switched the assistant off for now. You can still use every other part of the portal as usual." />;
  }

  const empty = !threadId && !chat.messages.length;

  return (
    <div className="-m-6 flex h-[calc(100vh-72px)] overflow-hidden bg-white lg:-m-8 dark:bg-[#0A110D]">
      {railOpen && <button type="button" aria-label="Close conversations" className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden" onClick={() => setRailOpen(false)} />}
      <aside
        aria-label="Conversations"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-slate-50 transition-transform motion-reduce:transition-none dark:border-[#1A3125] dark:bg-[#111D17] lg:static lg:z-auto lg:translate-x-0',
          railOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center gap-2 p-3">
          <button type="button" onClick={() => openThread(null)} className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-[#00C471] px-3 text-xs font-semibold text-white shadow-sm hover:bg-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#111D17] cursor-pointer">
            <MessageSquarePlus className="h-4 w-4" /> New chat
          </button>
          <button type="button" aria-label="Close conversations" onClick={() => setRailOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#13221B] lg:hidden cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="relative px-3 pb-2">
          <label htmlFor="thread-search" className="sr-only">Search conversations</label>
          <Search className="pointer-events-none absolute left-6 top-1/2 h-3.5 w-3.5 -translate-y-[70%] text-slate-400" aria-hidden="true" />
          <input id="thread-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations" className={cn(inputCls, 'h-9 pl-8 text-xs')} />
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          {threadsLoading ? (
            <div className="space-y-2 px-1 pt-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-8 animate-pulse rounded-lg bg-slate-200/70 dark:bg-[#13221B]" />)}</div>
          ) : !threads.length ? (
            <p className="px-3 pt-4 text-xs text-slate-500 dark:text-slate-400">{q ? 'No conversations match your search.' : 'Your conversations will appear here.'}</p>
          ) : (
            groupThreads(threads).map(([label, list]) => (
              <section key={label} className="pt-3">
                <h3 className="px-3 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">{label}</h3>
                <ul className="space-y-0.5">
                  {list.map((t) => <ThreadRow key={t._id} thread={t} active={t._id === threadId} onOpen={openThread} onRename={rename} onDelete={setToDelete} />)}
                </ul>
              </section>
            ))
          )}
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2.5 sm:px-5 dark:border-[#1A3125]">
          <button type="button" aria-label="Show conversations" onClick={() => setRailOpen(true)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#13221B] lg:hidden cursor-pointer">
            <PanelLeft className="h-4 w-4" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-white">{title}</h1>
          {caps && <AiStatusPill ai={caps.ai} />}
          {caps?.dailyLimit > 0 && (
            <span className="hidden text-xs tabular-nums text-slate-500 sm:inline dark:text-slate-400" title="Questions you can ask per day">
              {caps.usedToday ?? 0} / {caps.dailyLimit} today
            </span>
          )}
          <button type="button" className={cn(tintBtn.slate, 'h-8')} onClick={() => setQuestionsOpen(true)}>
            <ShieldCheck className="h-3.5 w-3.5" /> <span className="hidden sm:inline">My questions to HR</span><span className="sm:hidden">HR</span>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
            {chat.loading ? (
              <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label="Loading conversation" /></div>
            ) : chat.isError && !chat.messages.length ? (
              <ErrorState title="Couldn't open this conversation" description="It may have been deleted. Start a new chat or pick another one." onRetry={chat.refetch} />
            ) : (
              <MessageList chat={chat} className="space-y-6">
                {empty && <EmptyChat capabilities={caps} onPick={chat.send} disabled={chat.sending} />}
              </MessageList>
            )}
          </div>
        </div>

        <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <Composer onSend={chat.send} sending={chat.sending} autoFocus />
            <p className="mt-1.5 text-center text-[11px] text-slate-400 dark:text-slate-500">
              <Check className="mr-1 inline h-3 w-3" aria-hidden="true" />
              Answers use your own HR records and company policies. Check important details with HR.
            </p>
          </div>
        </div>
      </section>

      <MyQuestionsDialog open={questionsOpen} onClose={() => setQuestionsOpen(false)} />
      <ConfirmDialog
        isOpen={!!toDelete}
        title="Delete this conversation?"
        message={`"${toDelete?.title || 'New chat'}" and its messages will be removed. This can't be undone.`}
        confirmText="Delete"
        isDestructive
        isLoading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
