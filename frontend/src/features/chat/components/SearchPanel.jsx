/**
 * @file SearchPanel.jsx
 * @description Message search (one conversation or all), shown in the right panel.
 */

import React, { useEffect, useState } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import { useLazySearchMessagesQuery } from '../chatApi.js';
import { ChatAvatar, formatListTime } from './chatParts.jsx';
import { useDebounced } from './PeoplePicker.jsx';
import { inputCls } from '../../../components/common/kit.jsx';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50';
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Trims long text to a window around the first match, then wraps every match in <mark>. */
export function Highlight({ text = '', q }) {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  let snippet = text;
  if (text.length > 140 && at > 40) snippet = `…${text.slice(at - 40)}`;
  if (snippet.length > 160) snippet = `${snippet.slice(0, 160)}…`;
  const parts = snippet.split(new RegExp(`(${escapeRe(q)})`, 'ig'));
  return parts.map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded bg-[#00C471]/20 px-0.5 text-inherit">{part}</mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export function SearchPanel({ conversationId, onClose, onJump }) {
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 300);
  const [search, { data, isFetching, isError }] = useLazySearchMessagesQuery();
  const ready = q.length >= 2;

  useEffect(() => {
    if (ready) search({ q, conversationId }, true);
  }, [q, ready, conversationId, search]);

  const results = ready ? data?.data || [] : [];

  return (
    <aside aria-label="Search messages" className="flex h-full min-h-0 flex-col bg-white dark:bg-[#111D17]">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-[#1A3125]">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{conversationId ? 'Search in this chat' : 'Search messages'}</h2>
        <button type="button" onClick={onClose} aria-label="Close search" className={`grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-[#7E9E8F] dark:hover:bg-[#13221B] cursor-pointer ${focusRing}`}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="shrink-0 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
            placeholder="Search messages"
            aria-label="Search messages"
            className={`${inputCls} pl-9`}
          />
          {isFetching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4" aria-live="polite">
        {!ready && <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-[#7E9E8F]">Type at least 2 characters to search.</p>}
        {ready && isError && <p className="px-4 py-10 text-center text-sm text-rose-600 dark:text-rose-400">Search failed. Try again.</p>}
        {ready && !isError && !isFetching && results.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-[#7E9E8F]">No messages match "{q}".</p>
        )}
        {results.length > 0 && (
          <ul className="space-y-0.5">
            {results.map((m) => (
              <li key={m._id}>
                <button
                  type="button"
                  onClick={() => onJump(String(m.conversationId), m._id)}
                  className={`flex w-full gap-3 rounded-xl px-2.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer ${focusRing}`}
                >
                  <ChatAvatar user={{ _id: m.senderId, name: m.senderName, avatar: m.senderAvatar }} size="sm" showPresence={false} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{m.senderName}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-slate-500 dark:text-[#7E9E8F]">{formatListTime(m.createdAt)}</span>
                    </span>
                    {!conversationId && <span className="block truncate text-[11px] text-slate-500 dark:text-[#7E9E8F]">in {m.conversationName}</span>}
                    <span className="mt-0.5 block break-words text-sm text-slate-600 dark:text-[#CBD5E1]">
                      <Highlight text={m.content} q={q} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

export default SearchPanel;
