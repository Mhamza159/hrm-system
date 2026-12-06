/**
 * @file assistantParts.jsx
 * @description Shared pieces of the HR assistant, used by both the full-screen page and the widget:
 * the conversation hook, message layout, action cards, composer, typing dots, suggestions and the
 * AI status pill.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'sonner';
import {
  ArrowUp, ArrowUpRight, Bot, CalendarCheck2, Check, Copy, Download, FileText, Loader2, MessageCircleQuestion,
  RefreshCw, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, TriangleAlert, Info
} from 'lucide-react';
import {
  chatbotApi, downloadPayslipPdf, useAskChatbotMutation, useConfirmLeaveCardMutation, useEscalateQuestionMutation,
  useGetThreadMessagesQuery, useSetMessageFeedbackMutation
} from '../chatbotApi.js';
import { getApiBaseUrl } from '../../../lib/baseApi.js';
import { useSafeMotion, motionTokens } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { tintBtn } from '../../projects/components/projectParts.jsx';
import { Markdown, SafeLink } from './Markdown.jsx';

export const MAX_CHARS = 2000;
const errText = (err, fallback = 'Something went wrong. Please try again.') => err?.data?.message || err?.message || fallback;
const iconBtn = 'grid h-7 w-7 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:bg-[#13221B] dark:hover:text-slate-200 cursor-pointer disabled:opacity-40';
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const PROVIDER_LABEL = { Gemini: 'Gemini', OpenAI: 'OpenAI', offline: 'Built-in', hr: 'HR' };

/* ------------------------------------------------------------ conversation hook */

/**
 * Holds one conversation: server messages for `threadId` plus optimistic local ones.
 * Local entries (`local: true`) are the pending question and error bubbles; they survive a refetch.
 */
export function useAssistantChat({ threadId, onThreadCreated }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const accessToken = useSelector((s) => s.auth.accessToken);
  const [messages, setMessages] = useState([]);
  const createdRef = useRef(null);
  const sendingRef = useRef(false);
  const { currentData, isFetching, isError, refetch } = useGetThreadMessagesQuery(threadId, { skip: !threadId });
  const [ask, { isLoading: sending }] = useAskChatbotMutation();
  const [confirmCard] = useConfirmLeaveCardMutation();
  const [escalateQ] = useEscalateQuestionMutation();

  // Switching to another thread clears the view; a thread we just created keeps what is on screen
  useEffect(() => {
    if (threadId && threadId === createdRef.current) {
      createdRef.current = null;
      return;
    }
    setMessages([]);
  }, [threadId]);

  useEffect(() => {
    const items = currentData?.data?.items;
    if (items) setMessages((prev) => [...items, ...prev.filter((m) => m.local)]);
  }, [currentData]);

  const refresh = useCallback(
    (id = threadId) => id && dispatch(chatbotApi.util.invalidateTags([{ type: 'ChatMessages', id }])),
    [dispatch, threadId]
  );

  const send = useCallback(
    async (raw) => {
      const text = String(raw || '').trim().slice(0, MAX_CHARS);
      if (!text || sendingRef.current) return;
      sendingRef.current = true;
      const tmpId = `tmp-${Date.now()}`;
      setMessages((prev) => [...prev, { _id: tmpId, role: 'user', content: text, createdAt: new Date().toISOString(), local: true }]);
      try {
        const res = await ask(threadId ? { message: text, threadId } : { message: text }).unwrap();
        const d = res.data || {};
        setMessages((prev) => [
          ...prev.map((m) => (m._id === tmpId ? { ...m, local: false } : m)),
          { _id: d.messageId, role: 'assistant', content: d.reply, actions: d.actions || [], sources: d.sources || [], language: d.language, provider: d.provider, feedback: null, createdAt: d.createdAt }
        ]);
        if (d.threadId && d.threadId !== threadId) {
          createdRef.current = d.threadId;
          onThreadCreated?.(d.threadId, d.threadTitle);
        } else refresh(d.threadId);
      } catch (err) {
        setMessages((prev) => [...prev, { _id: `err-${Date.now()}`, role: 'error', content: errText(err), retry: text, userTmpId: tmpId, local: true }]);
      } finally {
        sendingRef.current = false;
      }
    },
    [ask, threadId, onThreadCreated, refresh]
  );

  const retry = useCallback(
    (errMsg) => {
      setMessages((prev) => prev.filter((m) => m._id !== errMsg._id && m._id !== errMsg.userTmpId));
      send(errMsg.retry);
    },
    [send]
  );

  const regenerate = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) send(lastUser.content);
  }, [messages, send]);

  const setActionStatus = (messageId, actionId, status) =>
    setMessages((prev) => prev.map((m) => (m._id === messageId ? { ...m, actions: m.actions.map((a) => (a._id === actionId ? { ...a, status } : a)) } : m)));

  const confirmLeave = useCallback(
    async (message, action, cancel = false) => {
      try {
        const res = await confirmCard({ messageId: message._id, cancel }).unwrap();
        const d = res.data || {};
        setActionStatus(message._id, action._id, d.status || (cancel ? 'cancelled' : 'done'));
        if (d.message) setMessages((prev) => [...prev, d.message]);
        else refresh();
        if (!cancel) toast.success('Leave request submitted');
      } catch (err) {
        if (err?.status === 409) {
          toast.info(errText(err, 'This request was already handled.'));
          refresh();
        } else toast.error(errText(err));
      }
    },
    [confirmCard, refresh]
  );

  const runAction = useCallback(
    async (action) => {
      const p = action.payload || {};
      try {
        if (action.type === 'open_page' && p.path) navigate(p.path);
        else if (action.type === 'escalate_hr') {
          await escalateQ({ question: p.question, ...(threadId ? { threadId } : {}) }).unwrap();
          toast.success("Sent to HR. You'll get a notification when they answer.");
        } else if (action.type === 'download_payslip') {
          // downloadUrl is '/api/v1/...'; point it at the configured API origin in production
          await downloadPayslipPdf({ url: String(p.url).replace(/^\/api\/v1/, getApiBaseUrl()), accessToken, fileName: `payslip-${p.period || p.payslipId}.pdf` });
        }
      } catch (err) {
        toast.error(errText(err));
      }
    },
    [navigate, escalateQ, threadId, accessToken]
  );

  return { messages, send, sending, retry, regenerate, confirmLeave, runAction, loading: !!threadId && isFetching && !messages.length, isError, refetch };
}

/* ------------------------------------------------------------ small pieces */

export function AiStatusPill({ ai }) {
  const live = !!ai?.live;
  const title = live
    ? `Answers are written by ${ai.provider}${ai.model ? ` (${ai.model})` : ''}, using your HR data and company policies.`
    : 'AI is not connected, so the built-in engine answers from your HR data and policies. Replies are shorter but still accurate.';
  return (
    <span
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
        live
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300'
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', live ? 'bg-[#00C471]' : 'bg-slate-400')} aria-hidden="true" />
      {live ? `AI · ${ai.provider}` : 'Built-in mode'}
      <span className="sr-only">. {title}</span>
    </span>
  );
}

function BotAvatar({ tone = 'emerald' }) {
  const Icon = tone === 'amber' ? ShieldCheck : Bot;
  return (
    <span
      className={cn(
        'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full',
        tone === 'amber' ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300'
      )}
      aria-hidden="true"
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function TypingIndicator() {
  return (
    <div className="flex items-start gap-3" role="status" aria-label="Assistant is typing">
      <BotAvatar />
      <div className="flex h-7 items-center gap-1">
        {[0, 150, 300].map((d) => (
          <span key={d} style={{ animationDelay: `${d}ms` }} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none dark:bg-slate-500" />
        ))}
      </div>
    </div>
  );
}

export function SuggestionChips({ items = [], onPick, disabled }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {items.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 disabled:opacity-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 dark:hover:border-emerald-500/40 dark:hover:bg-[#13221B] cursor-pointer"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

export function EmptyChat({ capabilities, onPick, disabled, compact }) {
  const user = useSelector((s) => s.auth.user);
  const first = (user?.name || '').trim().split(/\s+/)[0] || 'there';
  return (
    <div className={cn('mx-auto flex max-w-xl flex-col items-center text-center', compact ? 'gap-3 py-6' : 'gap-4 py-16')}>
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300" aria-hidden="true">
        <Sparkles className="h-5 w-5" />
      </span>
      <div>
        <h2 className={cn('font-semibold text-slate-900 dark:text-white', compact ? 'text-base' : 'text-xl')}>Hi {first}, how can I help?</h2>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Ask about your leave, attendance, payslip, holidays, assets, tasks or company policies, in English or Roman Urdu. I can also apply for leave for you.
        </p>
      </div>
      <SuggestionChips items={(capabilities?.suggestions || []).slice(0, compact ? 4 : 6)} onPick={onPick} disabled={disabled} />
    </div>
  );
}

/* ------------------------------------------------------------ composer */

export function Composer({ onSend, disabled, sending, placeholder = 'Ask about leave, payslip, policies…', testIds = {}, autoFocus }) {
  const [text, setText] = useState('');
  const ref = useRef(null);
  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };
  useEffect(grow, [text]);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const submit = () => {
    if (!text.trim() || disabled || sending) return;
    onSend(text);
    setText('');
  };
  const near = text.length > MAX_CHARS - 300;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition-colors focus-within:border-[#00C471] focus-within:ring-2 focus-within:ring-[#00C471]/20 dark:border-[#1A3125] dark:bg-[#111D17]"
    >
      <label htmlFor="assistant-composer" className="sr-only">Message the HR assistant</label>
      <div className="flex items-end gap-2">
        <textarea
          id="assistant-composer"
          ref={ref}
          rows={1}
          value={text}
          maxLength={MAX_CHARS}
          disabled={disabled}
          placeholder={placeholder}
          data-testid={testIds.input}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-[200px] min-h-[36px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60 dark:text-slate-100"
        />
        <button
          type="submit"
          aria-label="Send message"
          data-testid={testIds.send}
          disabled={!text.trim() || disabled || sending}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#00C471] text-white shadow-sm transition-colors hover:bg-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:focus-visible:ring-offset-[#111D17] cursor-pointer"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </div>
      {near && (
        <p className={cn('px-2 pt-1 text-right text-[11px] tabular-nums', text.length >= MAX_CHARS ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400')} aria-live="polite">
          {text.length} / {MAX_CHARS}
        </p>
      )}
    </form>
  );
}

/* ------------------------------------------------------------ actions */

const STATUS_NOTE = { done: 'Submitted', cancelled: 'Cancelled' };

export function ConfirmLeaveCard({ message, action, onConfirm }) {
  const [busy, setBusy] = useState(null);
  const p = action.payload || {};
  const closed = action.status && action.status !== 'pending';
  const run = async (cancel) => {
    setBusy(cancel ? 'cancel' : 'confirm');
    await onConfirm(message, action, cancel);
    setBusy(null);
  };
  const dates = p.startDate === p.endDate || !p.endDate ? fmtDate(p.startDate) : `${fmtDate(p.startDate)} – ${fmtDate(p.endDate)}`;
  return (
    <div className={cn('max-w-md rounded-xl border bg-white p-4 dark:bg-[#111D17]', closed ? 'border-slate-200 dark:border-[#1A3125]' : 'border-emerald-200 dark:border-emerald-500/30')}>
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300" aria-hidden="true">
          <CalendarCheck2 className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{p.leaveType || 'Leave'} request</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Check the details, then confirm to submit.</p>
        </div>
        {closed && (
          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', action.status === 'done' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-[#0A110D] dark:text-slate-400')}>
            {STATUS_NOTE[action.status] || action.status}
          </span>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <dt className="text-slate-500 dark:text-slate-400">Dates</dt>
        <dd className="text-right font-medium text-slate-800 dark:text-slate-100">{dates}{p.halfDay ? ' (half day)' : ''}</dd>
        <dt className="text-slate-500 dark:text-slate-400">Days</dt>
        <dd className="text-right font-medium tabular-nums text-slate-800 dark:text-slate-100">{p.calendarDays ?? '—'}</dd>
        <dt className="text-slate-500 dark:text-slate-400">Available</dt>
        <dd className="text-right font-medium tabular-nums text-slate-800 dark:text-slate-100">{p.availableDays ?? '—'}</dd>
        {p.reason && (
          <>
            <dt className="text-slate-500 dark:text-slate-400">Reason</dt>
            <dd className="text-right text-slate-800 dark:text-slate-100">{p.reason}</dd>
          </>
        )}
      </dl>
      {p.exceedsBalance && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> This is more than your available balance. HR may reject it or treat the extra days as unpaid.
        </p>
      )}
      {p.attachmentRequired && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-500/10 dark:text-sky-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> This leave type needs a supporting document. Add it from the Leave page after submitting.
        </p>
      )}
      {!closed && (
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={tintBtn.slate} disabled={!!busy} onClick={() => run(true)}>
            {busy === 'cancel' && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Cancel
          </button>
          <button type="button" className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#00C471] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#049856] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 cursor-pointer" disabled={!!busy} onClick={() => run(false)}>
            {busy === 'confirm' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Confirm
          </button>
        </div>
      )}
    </div>
  );
}

const ACTION_ICON = { escalate_hr: MessageCircleQuestion, download_payslip: Download, open_page: ArrowUpRight };

export function ActionButton({ action, onRun }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const Icon = ACTION_ICON[action.type] || ArrowUpRight;
  const done = sent && action.type === 'escalate_hr';
  return (
    <button
      type="button"
      disabled={busy || done}
      className={cn(action.type === 'escalate_hr' ? tintBtn.amber : tintBtn.emerald, 'h-8')}
      onClick={async () => {
        setBusy(true);
        await onRun(action);
        setBusy(false);
        setSent(true);
      }}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : done ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
      {done ? 'Sent to HR' : action.label}
    </button>
  );
}

function Sources({ sources }) {
  const [open, setOpen] = useState(null);
  const s = open != null ? sources[open] : null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {sources.map((src, i) => (
          <button
            key={`${src.refId || src.title}-${i}`}
            type="button"
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
            className={cn(
              'inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 cursor-pointer',
              open === i
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300 dark:hover:bg-[#13221B]'
            )}
          >
            <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white text-[10px] font-semibold text-slate-500 dark:bg-[#111D17] dark:text-slate-400">{i + 1}</span>
            <span className="truncate">{src.title}</span>
          </button>
        ))}
      </div>
      {s && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#1A3125] dark:bg-[#0A110D]">
          <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> {s.title}
            {s.category && <span className="font-normal text-slate-500 dark:text-slate-400">· {s.category}</span>}
          </p>
          {s.snippet && <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-slate-300">{s.snippet}</p>}
          {s.link && (
            <p className="mt-2">
              <SafeLink href={s.link}>Open source</SafeLink>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ message */

export function MessageView({ message, chat, isLastAssistant, sending }) {
  const motionProps = useSafeMotion(motionTokens.distance.sm);
  const [feedback, setFeedback] = useState(message.feedback || null);
  const [copied, setCopied] = useState(false);
  const [setRating] = useSetMessageFeedbackMutation();
  const { role, provider } = message;

  if (role === 'user') {
    return (
      <motion.div {...motionProps} className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#00C471] px-4 py-2.5 text-sm text-white [overflow-wrap:anywhere]">
          {message.content}
        </div>
      </motion.div>
    );
  }

  if (role === 'error') {
    return (
      <motion.div {...motionProps} className="flex items-start gap-3" role="alert">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" aria-hidden="true">
          <TriangleAlert className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <p>{message.content}</p>
          <button type="button" onClick={() => chat.retry(message)} disabled={sending} className={cn(tintBtn.rose, 'mt-2 h-8 bg-white dark:bg-transparent')}>
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
        </div>
      </motion.div>
    );
  }

  if (provider === 'system') {
    return (
      <motion.div {...motionProps} className="flex justify-center">
        <div className="flex max-w-[90%] items-start gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-[#13221B] dark:text-slate-300">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <Markdown className="space-y-1 text-xs text-slate-600 dark:text-slate-300">{message.content}</Markdown>
        </div>
      </motion.div>
    );
  }

  const isHr = provider === 'hr';
  const real = message._id && !String(message._id).startsWith('tmp-');
  const rate = async (r) => {
    const next = feedback === r ? null : r;
    const prev = feedback;
    setFeedback(next);
    try {
      await setRating({ messageId: message._id, rating: next }).unwrap();
    } catch (err) {
      setFeedback(prev);
      toast.error(errText(err, 'Could not save your feedback.'));
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy');
    }
  };
  const actions = message.actions || [];
  const cards = actions.filter((a) => a.type === 'confirm_leave');
  const buttons = actions.filter((a) => a.type !== 'confirm_leave' && ACTION_ICON[a.type]);
  const badge = PROVIDER_LABEL[provider];

  return (
    <motion.div {...motionProps} className="group flex items-start gap-3">
      <BotAvatar tone={isHr ? 'amber' : 'emerald'} />
      <div className="min-w-0 flex-1 space-y-3">
        {isHr ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
            <p className="mb-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">Answer from HR</p>
            <Markdown>{message.content}</Markdown>
          </div>
        ) : (
          <Markdown>{message.content}</Markdown>
        )}
        {cards.map((a) => <ConfirmLeaveCard key={a._id || a.type} message={message} action={a} onConfirm={chat.confirmLeave} />)}
        {buttons.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {buttons.map((a, i) => <ActionButton key={a._id || i} action={a} onRun={chat.runAction} />)}
          </div>
        )}
        {message.sources?.length > 0 && <Sources sources={message.sources} />}
        <div className="flex flex-wrap items-center gap-0.5 text-[11px] text-slate-400">
          <button type="button" className={iconBtn} onClick={copy} aria-label={copied ? 'Copied' : 'Copy reply'} title="Copy">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          {real && !isHr && (
            <>
              <button type="button" className={cn(iconBtn, feedback === 'up' && 'text-emerald-600 dark:text-emerald-400')} aria-pressed={feedback === 'up'} aria-label="Helpful" title="Helpful" onClick={() => rate('up')}>
                <ThumbsUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" className={cn(iconBtn, feedback === 'down' && 'text-rose-600 dark:text-rose-400')} aria-pressed={feedback === 'down'} aria-label="Not helpful" title="Not helpful" onClick={() => rate('down')}>
                <ThumbsDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {isLastAssistant && !isHr && (
            <button type="button" className={cn(iconBtn, 'w-auto gap-1 px-1.5')} onClick={chat.regenerate} disabled={sending} aria-label="Regenerate reply">
              <RefreshCw className="h-3.5 w-3.5" /> <span>Regenerate</span>
            </button>
          )}
          <span className="ml-1.5">{fmtTime(message.createdAt)}</span>
          {badge && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-px font-medium text-slate-500 dark:bg-[#13221B] dark:text-slate-400">{badge}</span>}
        </div>
      </div>
    </motion.div>
  );
}

/** The scrolling message log, shared by page and widget. Auto-scrolls on new messages. */
export function MessageList({ chat, className, children }) {
  const end = useRef(null);
  const { messages, sending } = chat;
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant' && m.provider !== 'system' && m.provider !== 'hr')?._id;
  return (
    <div role="log" aria-live="polite" aria-label="Conversation" className={className}>
      {children}
      {messages.map((m) => (
        <MessageView key={m._id} message={m} chat={chat} sending={sending} isLastAssistant={m._id === lastAssistantId && messages[messages.length - 1]?._id === m._id} />
      ))}
      {sending && <TypingIndicator />}
      <div ref={end} />
    </div>
  );
}
