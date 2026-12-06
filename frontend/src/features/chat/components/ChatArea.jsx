/**
 * @file ChatArea.jsx
 * @description The centre pane: header, message stream and composer for one conversation.
 * Mounted with key={conversationId}, so scroll state, reply/edit mode and the unread divider
 * reset per conversation.
 *
 * Scrolling: jumps to the bottom on open, sticks to the bottom only when the reader is within
 * 120px of it (otherwise counts new messages), anchors the position while older history is
 * prepended, and marks the chat read (debounced) while it is open and the tab is visible.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { Archive, ArrowDown, ArrowLeft, Info, Loader2, MessageSquare, RefreshCw, Search } from 'lucide-react';
import {
  useDeleteMessageMutation,
  useGetMessagesQuery,
  useLoadOlderMessagesMutation,
  useMarkConversationAsReadMutation,
  useSendMessageMutation,
  useToggleReactionMutation
} from '../chatApi.js';
import { ConversationAvatar, formatDay } from './chatParts.jsx';
import { MessageBubble } from './MessageBubble.jsx';
import { MessageInput } from './MessageInput.jsx';
import { DaySection, HeaderStatus, TypingBubble, UnreadDivider } from './StreamParts.jsx';
import { Dialog, btn } from '../../../components/common/kit.jsx';

const EMPTY = [];
const RUN_GAP = 5 * 60 * 1000;
const STICK_PX = 120;
const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50';
const headerBtn = `grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#7E9E8F] dark:hover:bg-[#13221B] dark:hover:text-[#F8FAFC] cursor-pointer ${ring}`;
const pressed = 'bg-[#00C471]/10 text-[#049856] dark:bg-[#00C471]/15 dark:text-[#3DDC97]';

const keyOf = (m) => m.clientId || m._id;
const errorText = (err, fallback) => err?.data?.message || fallback;

const sameRun = (a, b) =>
  Boolean(a && b) &&
  a.messageType !== 'system' &&
  b.messageType !== 'system' &&
  String(a.senderId) === String(b.senderId) &&
  new Date(a.createdAt).toDateString() === new Date(b.createdAt).toDateString() &&
  Math.abs(new Date(b.createdAt) - new Date(a.createdAt)) < RUN_GAP;

/** First message from someone else that I had not read when the chat opened. */
const findFirstUnread = (messages, me, unreadCount) => {
  if (!unreadCount) return null;
  const hit = messages.find(
    (m) => m.messageType !== 'system' && String(m.senderId) !== me && !m.readBy?.some((r) => String(r.userId) === me)
  );
  return hit?._id || messages[Math.max(messages.length - unreadCount, 0)]?._id || null;
};

function StreamSkeleton() {
  return (
    <div className="space-y-3 px-6 py-6" aria-hidden="true">
      {[56, 38, 64, 30, 48].map((w, i) => (
        <div key={i} className={`flex ${i % 2 ? 'justify-end' : ''}`}>
          <div className="h-10 animate-pulse rounded-[18px] bg-slate-200/70 dark:bg-[#13221B]" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  );
}

export function ChatArea({ conversation, me, canModerate, panel, onBack, onTogglePanel, onOpenProfile, jumpTo }) {
  const id = conversation._id;
  const isGroup = conversation.type !== 'direct';
  const reduce = useReducedMotion();

  const { data, isLoading, isError, refetch } = useGetMessagesQuery(id);
  const messages = data?.data || EMPTY;
  const meta = data?.meta;
  const [loadOlder, { isLoading: loadingOlder }] = useLoadOlderMessagesMutation();
  const [markRead] = useMarkConversationAsReadMutation();
  const [sendMessage] = useSendMessageMutation();
  const [toggleReaction] = useToggleReactionMutation();
  const [deleteMessage] = useDeleteMessageMutation();

  const [reply, setReply] = useState(null);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [newCount, setNewCount] = useState(0);

  // Frozen at first load: where the unread divider goes and which messages count as "new" (animate in)
  const [initialUnread] = useState(conversation.unreadCount || 0); // before mark-read zeroes it
  const [opened, setOpened] = useState(null);
  if (!opened && data) {
    const last = messages[messages.length - 1];
    setOpened({ firstUnreadId: findFirstUnread(messages, me.id, initialUnread), lastAt: last?.createdAt || '' });
  }

  // ── participants ──
  const participants = conversation.participants || EMPTY;
  const byId = useMemo(() => new Map(participants.map((p) => [String(p._id), p])), [participants]);
  const nameOf = useCallback(
    (uid) => (String(uid) === me.id ? 'You' : byId.get(String(uid))?.name || 'Someone'),
    [byId, me.id]
  );
  const othersCount = useMemo(() => participants.filter((p) => String(p._id) !== me.id).length, [participants, me.id]);

  // ── rows grouped by day, with run boundaries ──
  const firstUnreadId = opened?.firstUnreadId;
  const sections = useMemo(() => {
    const out = [];
    messages.forEach((m, i) => {
      const label = formatDay(m.createdAt);
      if (!out.length || out[out.length - 1].label !== label) out.push({ label, rows: [] });
      const prev = messages[i - 1];
      const next = messages[i + 1];
      out[out.length - 1].rows.push({
        m,
        unreadBefore: m._id === firstUnreadId,
        firstInRun: !sameRun(prev, m) || m._id === firstUnreadId,
        lastInRun: !sameRun(m, next) || next?._id === firstUnreadId
      });
    });
    return out;
  }, [messages, firstUnreadId]);

  // ── scrolling ──
  const scroller = useRef(null);
  const content = useRef(null);
  const sentinel = useRef(null);
  const stick = useRef(true);
  const anchor = useRef(null);
  const edges = useRef({ first: null, last: null });

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduce ? 'smooth' : 'auto' });
    setNewCount(0);
  }, [reduce]);

  const onScroll = () => {
    const el = scroller.current;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    stick.current = dist < STICK_PX;
    setAwayFromBottom(dist > STICK_PX * 2);
    if (stick.current) setNewCount(0);
  };

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !messages.length) return;
    const first = keyOf(messages[0]);
    const last = keyOf(messages[messages.length - 1]);
    const prev = edges.current;
    edges.current = { first, last };

    if (prev.last === null) {
      el.scrollTop = el.scrollHeight; // first paint: straight to the bottom, no animation
      return;
    }
    // Older page prepended: keep the reader where they were
    if (first !== prev.first && anchor.current) {
      el.scrollTop = el.scrollHeight - anchor.current.height + anchor.current.top;
      anchor.current = null;
    }
    if (last !== prev.last) {
      const newest = messages[messages.length - 1];
      if (stick.current || (String(newest.senderId) === me.id && newest._pending)) {
        el.scrollTop = el.scrollHeight;
        stick.current = true;
      } else {
        const from = messages.findIndex((m) => keyOf(m) === prev.last);
        const incoming = (from >= 0 ? messages.slice(from + 1) : [newest]).filter((m) => m.messageType !== 'system' && String(m.senderId) !== me.id);
        if (incoming.length) setNewCount((c) => c + incoming.length);
      }
    }
  }, [messages, me.id]);

  // Images loading, the typing bubble or a growing composer move the bottom: follow it if stuck there
  useEffect(() => {
    const el = scroller.current;
    if (!el || !content.current) return undefined;
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(content.current);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Older history: a sentinel at the top triggers the next page
  const loadMore = useRef(null);
  loadMore.current = async () => {
    if (!meta?.hasMore || loadingOlder) return;
    const el = scroller.current;
    anchor.current = { height: el.scrollHeight, top: el.scrollTop };
    try {
      await loadOlder({ conversationId: id, before: meta.nextBefore }).unwrap();
    } catch (err) {
      anchor.current = null;
      toast.error(errorText(err, "Couldn't load older messages"));
    }
  };
  const ready = Boolean(opened);
  useEffect(() => {
    if (!ready || !meta?.hasMore || !sentinel.current) return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore.current(), {
      root: scroller.current,
      rootMargin: '200px 0px 0px 0px'
    });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [ready, meta?.hasMore, meta?.nextBefore]);

  // ── mark read: chat open + tab visible + something unread (debounced) ──
  const newest = messages[messages.length - 1];
  const needsRead =
    conversation.unreadCount > 0 ||
    Boolean(
      newest &&
        !newest._pending &&
        newest.messageType !== 'system' &&
        String(newest.senderId) !== me.id &&
        !newest.readBy?.some((r) => String(r.userId) === me.id)
    );
  const newestId = newest?._id;
  useEffect(() => {
    if (!needsRead) return undefined;
    let t;
    const run = () => {
      clearTimeout(t);
      t = setTimeout(() => document.visibilityState === 'visible' && markRead(id), 400);
    };
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [needsRead, newestId, id, markRead]);

  // ── jump to a message (reply quote or search result) ──
  const highlightTimer = useRef(null);
  const jumpToMessage = useCallback((messageId, { quiet = false } = {}) => {
    const el = scroller.current?.querySelector(`#msg-${CSS.escape(String(messageId))}`);
    if (!el) {
      if (!quiet) toast.message("That message isn't loaded. Scroll up to find it.");
      return;
    }
    stick.current = false;
    el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    setHighlightId(String(messageId));
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightId(null), 1800);
  }, [reduce]);
  useEffect(() => () => clearTimeout(highlightTimer.current), []);

  useEffect(() => {
    if (ready && jumpTo?.messageId) jumpToMessage(jumpTo.messageId, { quiet: true });
  }, [ready, jumpTo, jumpToMessage]);

  // ── row actions: one stable object so memoised rows never re-render for a new closure ──
  const handlers = useRef(null);
  handlers.current = {
    react: (messageId, emoji) =>
      toggleReaction({ id: messageId, conversationId: id, emoji, userId: me.id })
        .unwrap()
        .catch((err) => toast.error(errorText(err, "Couldn't add the reaction"))),
    reply: (m) => {
      setEditing(null);
      setReply(m);
    },
    edit: (m) => {
      setReply(null);
      setEditing(m);
    },
    remove: (m) => setConfirmDelete(m),
    copy: (text) =>
      navigator.clipboard?.writeText(text).then(
        () => toast.success('Copied'),
        () => toast.error("Couldn't copy")
      ),
    // Same clientId: the failed bubble flips back to pending in place, and the server can dedupe
    retry: (m) =>
      sendMessage({
        conversationId: id,
        clientId: m.clientId,
        content: m.content,
        attachments: m.attachments,
        messageType: m.messageType,
        replyTo: m.replyTo?._id || null,
        optimistic: { senderId: me.id, senderName: me.name, senderAvatar: me.avatar, replyPreview: m.replyTo || null }
      }),
    jumpTo: (messageId) => jumpToMessage(messageId),
    openProfile: (userId) => onOpenProfile(userId)
  };
  const actions = useMemo(
    () => Object.fromEntries(Object.keys(handlers.current).map((k) => [k, (...a) => handlers.current[k](...a)])),
    []
  );

  const cancelCompose = useCallback(() => {
    setReply(null);
    setEditing(null);
  }, []);
  const onSent = useCallback(() => {
    stick.current = true;
  }, []);

  const confirmDeleteNow = () => {
    const m = confirmDelete;
    setConfirmDelete(null);
    if (editing?._id === m._id || reply?._id === m._id) cancelCompose();
    deleteMessage({ id: m._id, conversationId: id })
      .unwrap()
      .catch((err) => toast.error(errorText(err, "Couldn't delete the message")));
  };

  // ── header ──
  const other = conversation.otherParticipant;
  const title = conversation.type === 'direct' ? other?.name || conversation.name || 'Direct message' : conversation.name;
  const openHeaderProfile = conversation.type === 'direct' && other ? () => onOpenProfile(String(other._id)) : null;
  const detailsOpen = panel === 'details' || (panel && typeof panel === 'object');

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-slate-50 dark:bg-[#0A110D]">
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2 sm:px-4 dark:border-[#1A3125] dark:bg-[#111D17]">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className={`${headerBtn} md:hidden`}>
          <ArrowLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={openHeaderProfile || (() => onTogglePanel('details'))}
          className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-1 text-left hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer ${ring}`}
          aria-label={openHeaderProfile ? `View ${title}'s profile` : `Open details for ${title}`}
        >
          <ConversationAvatar conversation={conversation} size="md" />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold text-slate-900 dark:text-[#F8FAFC]">{title}</span>
              {conversation.isArchived && <Archive className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Archived" />}
            </span>
            <span className="block truncate text-xs">
              <HeaderStatus conversation={conversation} me={me.id} nameOf={nameOf} />
            </span>
          </span>
        </button>
        <button type="button" onClick={() => onTogglePanel('search')} aria-label="Search in conversation" aria-pressed={panel === 'search'} title="Search" className={`${headerBtn} ${panel === 'search' ? pressed : ''}`}>
          <Search className="h-[18px] w-[18px]" />
        </button>
        <button type="button" onClick={() => onTogglePanel('details')} aria-label="Conversation details" aria-pressed={Boolean(detailsOpen)} title="Details" className={`${headerBtn} ${detailsOpen ? pressed : ''}`}>
          <Info className="h-[18px] w-[18px]" />
        </button>
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-label={`Messages in ${title}`} className="h-full overflow-y-auto overscroll-contain">
          <div ref={content} className="flex min-h-full flex-col justify-end pb-4">
            {isLoading ? (
              <StreamSkeleton />
            ) : isError ? (
              <div className="m-auto flex flex-col items-center gap-3 p-8 text-center">
                <p className="text-sm text-slate-600 dark:text-[#CBD5E1]">Couldn't load messages.</p>
                <button type="button" onClick={refetch} className={btn.quiet}>
                  <RefreshCw className="h-3.5 w-3.5" /> Try again
                </button>
              </div>
            ) : (
              <>
                <div ref={sentinel} className="h-px" />
                {meta?.hasMore ? (
                  <div className="flex h-8 items-center justify-center" aria-hidden={!loadingOlder}>
                    {loadingOlder && <Loader2 className="h-4 w-4 animate-spin text-[#00C471]" aria-label="Loading older messages" />}
                  </div>
                ) : messages.length > 0 ? (
                  <p className="pb-2 pt-6 text-center text-[11px] text-slate-400 dark:text-[#7E9E8F]">This is the start of the conversation</p>
                ) : null}

                {messages.length === 0 && (
                  <div className="m-auto flex flex-col items-center gap-2 p-8 text-center">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#00C471]/10 text-[#049856] dark:text-[#3DDC97]">
                      <MessageSquare className="h-6 w-6" />
                    </span>
                    <p className="text-sm font-semibold text-slate-800 dark:text-[#F8FAFC]">No messages yet</p>
                    <p className="text-xs text-slate-500 dark:text-[#7E9E8F]">Send the first message to start the conversation.</p>
                  </div>
                )}

                {sections.map((s) => (
                  <DaySection key={s.label} label={s.label}>
                    {s.rows.map(({ m, unreadBefore, firstInRun, lastInRun }) => {
                      const mine = String(m.senderId) === me.id;
                      const seenBy = mine ? (m.readBy || []).filter((r) => String(r.userId) !== me.id).length : 0;
                      const status = !mine
                        ? null
                        : m._failed
                          ? 'failed'
                          : m._pending
                            ? 'pending'
                            : othersCount > 0 && seenBy >= othersCount
                              ? 'read'
                              : 'sent';
                      return (
                        <React.Fragment key={keyOf(m)}>
                          {unreadBefore && <UnreadDivider />}
                          <MessageBubble
                            message={m}
                            mine={mine}
                            firstInRun={firstInRun}
                            lastInRun={lastInRun}
                            isGroup={isGroup}
                            sender={byId.get(String(m.senderId)) || null}
                            status={status}
                            seenBy={seenBy}
                            highlighted={highlightId === String(m._id)}
                            animateIn={Boolean(opened) && m.createdAt > opened.lastAt}
                            canEdit={mine && !m.isDeleted && !m._pending && Boolean(m.content) && m.messageType !== 'system'}
                            canDelete={!m._pending && (mine || canModerate)}
                            me={me.id}
                            nameOf={nameOf}
                            actions={actions}
                          />
                        </React.Fragment>
                      );
                    })}
                  </DaySection>
                ))}
                <TypingBubble conversationId={id} me={me.id} nameOf={nameOf} isGroup={isGroup} />
              </>
            )}
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
        <AnimatePresence>
          {(newCount > 0 || awayFromBottom) && (
            <motion.button
              type="button"
              key={newCount > 0 ? 'new' : 'latest'}
              initial={{ opacity: 0, y: reduce ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : 8 }}
              transition={{ duration: 0.15 }}
              onClick={() => scrollToBottom(true)}
              className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-lg cursor-pointer ${ring} ${
                newCount > 0
                  ? 'bg-[#00C471] text-white hover:bg-[#049856]'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#13221B] dark:text-[#CBD5E1]'
              }`}
            >
              {newCount > 0 ? `${newCount} new ${newCount === 1 ? 'message' : 'messages'}` : 'Jump to latest'}
              <ArrowDown className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </AnimatePresence>
        </div>
      </div>

      {conversation.isArchived ? (
        <div className="flex shrink-0 items-center justify-center gap-2 border-t border-slate-200 bg-white px-4 py-4 text-sm text-slate-500 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-[#7E9E8F]">
          <Archive className="h-4 w-4" /> This conversation is archived. It's read-only.
        </div>
      ) : (
        <MessageInput conversationId={id} me={me} reply={reply} editing={editing} onCancel={cancelCompose} onSent={onSent} />
      )}

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete message?"
        width="max-w-sm"
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setConfirmDelete(null)}>Cancel</button>
            <button type="button" className={btn.danger} onClick={confirmDeleteNow}>Delete</button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-[#CBD5E1]">
          It will be removed for everyone in this conversation. This can't be undone.
        </p>
      </Dialog>
    </div>
  );
}
