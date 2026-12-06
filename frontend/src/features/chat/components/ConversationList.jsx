/**
 * @file ConversationList.jsx
 * @description Left rail: search, filter tabs, new chat / new group, and the conversation rows.
 * Rows animate into their new place when a message bumps a conversation to the top.
 */

import React, { memo, useMemo, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Archive, MessageSquarePlus, Search, Users, X } from 'lucide-react';
import { useTypingUsers } from '../hooks/useChatRealtime.js';
import { ConversationAvatar, formatListTime, springs } from './chatParts.jsx';

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50';
const TABS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'direct', label: 'Direct' },
  { id: 'group', label: 'Groups' },
  { id: 'department', label: 'Channels' }
];

const titleOf = (c) => (c.type === 'direct' ? c.otherParticipant?.name || c.name || 'Direct message' : c.name || 'Untitled');

const matchesTab = (c, tab) =>
  tab === 'all' ? true : tab === 'unread' ? c.unreadCount > 0 : c.type === tab;

function Preview({ conversation: c, me }) {
  const typing = useTypingUsers(c._id).some((u) => u !== me);
  if (typing) return <span className="text-[#049856] dark:text-[#3DDC97]">typing…</span>;
  const last = c.lastMessage;
  if (!last?.content && !last?.sentAt) return <span className="italic">No messages yet</span>;
  if (last.messageType === 'system') return <span>{last.content}</span>;
  const mine = String(last.senderId) === me;
  return (
    <span>
      {mine && <span className="text-slate-400 dark:text-[#7E9E8F]">You: </span>}
      {last.content || 'Sent an attachment'}
    </span>
  );
}

function UnreadBadge({ count }) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      key={count}
      initial={reduce ? false : { scale: 0.6 }}
      animate={{ scale: 1 }}
      transition={springs.snappy}
      className="grid h-5 min-w-5 place-items-center rounded-full bg-[#00C471] px-1.5 text-[11px] font-bold tabular-nums text-white"
      aria-label={`${count} unread`}
    >
      {count > 99 ? '99+' : count}
    </motion.span>
  );
}

const Row = memo(function Row({ conversation: c, active, me, onSelect }) {
  const unread = c.unreadCount > 0;
  return (
    <motion.li layout="position" transition={springs.gentle}>
      <button
        type="button"
        onClick={() => onSelect(c._id)}
        aria-current={active ? 'true' : undefined}
        className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer ${ring} ${
          active ? 'bg-[#00C471]/10 dark:bg-[#00C471]/10' : 'hover:bg-slate-50 dark:hover:bg-[#13221B]'
        }`}
      >
        <ConversationAvatar conversation={c} size="md" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={`flex-1 truncate text-sm ${unread ? 'font-bold text-slate-900 dark:text-white' : 'font-semibold text-slate-800 dark:text-[#F8FAFC]'}`}>
              {titleOf(c)}
            </span>
            <span className={`shrink-0 text-[11px] ${unread ? 'font-semibold text-[#049856] dark:text-[#3DDC97]' : 'text-slate-400 dark:text-[#7E9E8F]'}`}>
              {formatListTime(c.lastMessage?.sentAt || c.lastMessageAt)}
            </span>
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className={`flex-1 truncate text-[13px] ${unread ? 'text-slate-700 dark:text-[#CBD5E1]' : 'text-slate-500 dark:text-[#7E9E8F]'}`}>
              <Preview conversation={c} me={me} />
            </span>
            {c.isArchived && <Archive className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Archived" />}
            {unread && <UnreadBadge count={c.unreadCount} />}
          </span>
        </span>
      </button>
    </motion.li>
  );
});

function ListSkeleton() {
  return (
    <ul className="space-y-1 px-2" aria-hidden="true">
      {Array.from({ length: 7 }, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-2.5 py-2.5">
          <span className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-slate-200 dark:bg-[#13221B]" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-[#13221B]" />
            <span className="block h-2.5 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-[#13221B]/70" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ConversationList({ conversations, isLoading, activeId, me, canCreateGroup, onSelect, onNewChat, onNewGroup }) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('all');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((c) => matchesTab(c, tab) && (!q || titleOf(c).toLowerCase().includes(q)));
  }, [conversations, tab, query]);

  const unreadTotal = useMemo(() => conversations.filter((c) => c.unreadCount > 0).length, [conversations]);

  return (
    <div className="flex h-full w-full flex-col bg-white dark:bg-[#111D17]">
      <div className="shrink-0 space-y-3 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Messages</h1>
          <div className="flex items-center gap-1">
            {canCreateGroup && (
              <button type="button" onClick={onNewGroup} aria-label="New group" title="New group" className={`grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#7E9E8F] dark:hover:bg-[#13221B] dark:hover:text-white cursor-pointer ${ring}`}>
                <Users className="h-[18px] w-[18px]" />
              </button>
            )}
            <button type="button" onClick={onNewChat} className={`inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00C471] px-3 text-xs font-semibold text-white hover:bg-[#049856] cursor-pointer ${ring}`}>
              <MessageSquarePlus className="h-4 w-4" /> New chat
            </button>
          </div>
        </div>

        <label className="relative block">
          <span className="sr-only">Search conversations</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder="Search conversations"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00C471] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00C471]/25 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-[#F8FAFC] dark:placeholder:text-[#7E9E8F]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className={`absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer ${ring}`}>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>

        <div role="tablist" aria-label="Filter conversations" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer ${ring} ${
                tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-[#F8FAFC] dark:text-[#0A110D]'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-[#CBD5E1] dark:hover:bg-[#13221B]'
              }`}
            >
              {t.label}
              {t.id === 'unread' && unreadTotal > 0 && <span className="tabular-nums opacity-70">{unreadTotal}</span>}
            </button>
          ))}
        </div>
      </div>

      <nav aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto pb-3">
        {isLoading ? (
          <ListSkeleton />
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-[#F8FAFC]">
              {conversations.length === 0 ? 'No conversations yet' : query ? 'No matches' : 'Nothing here'}
            </p>
            <p className="text-xs text-slate-500 dark:text-[#7E9E8F]">
              {conversations.length === 0
                ? 'Start a chat with a colleague to get going.'
                : query
                  ? `No conversation matches "${query}".`
                  : 'Try another filter.'}
            </p>
            {conversations.length === 0 && (
              <button type="button" onClick={onNewChat} className={`mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#00C471] px-4 text-xs font-semibold text-white hover:bg-[#049856] cursor-pointer ${ring}`}>
                <MessageSquarePlus className="h-4 w-4" /> Start a chat
              </button>
            )}
          </div>
        ) : (
          <LayoutGroup>
            <ul className="space-y-0.5 px-2">
              {visible.map((c) => (
                <Row key={c._id} conversation={c} active={c._id === activeId} me={me} onSelect={onSelect} />
              ))}
            </ul>
          </LayoutGroup>
        )}
      </nav>
    </div>
  );
}
