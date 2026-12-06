/**
 * @file PeoplePicker.jsx
 * @description Directory search with keyboard navigation, shared by the new chat / new group
 * modals and the "Add members" picker in the details panel.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Search, Check, Loader2 } from 'lucide-react';
import { useGetDirectoryQuery } from '../chatApi.js';
import { ChatAvatar, LastSeen } from './chatParts.jsx';
import { inputCls } from '../../../components/common/kit.jsx';

export const useDebounced = (value, ms) => {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
};

export const personLine = (p) => [p?.designation, p?.department].filter(Boolean).join(' · ');

/** One person: avatar, name, role line, presence. */
export function PersonRow({ person, selected, active, trailing }) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
        active ? 'bg-slate-100 dark:bg-[#13221B]' : ''
      }`}
    >
      <ChatAvatar user={person} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{person.name}</p>
        {personLine(person) && <p className="truncate text-xs text-slate-500 dark:text-[#CBD5E1]">{personLine(person)}</p>}
        <LastSeen user={person} className="block truncate text-[11px]" />
      </div>
      {selected && (
        <span className="grid h-5 w-5 place-items-center rounded-full bg-[#00C471] text-white" aria-hidden="true">
          <Check className="h-3 w-3" />
        </span>
      )}
      {trailing}
    </div>
  );
}

/**
 * Search box + listbox. ↑ ↓ move, Enter picks.
 * `selectedIds` (Set of string ids) shows ticks; `excludeIds` hides people; `busyId` shows a spinner.
 */
export function PeoplePicker({ onPick, selectedIds, excludeIds, busyId, autoFocus = true, label = 'Search people' }) {
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 250);
  const { data, isFetching, isError } = useGetDirectoryQuery(q);
  const people = (data?.data || []).filter((p) => !excludeIds?.has(String(p._id)));
  const [active, setActive] = useState(0);
  const listRef = useRef(null);
  const listId = useId();

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e) => {
    if (!people.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, people.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const p = people[Math.min(active, people.length - 1)];
      if (p) onPick(p);
    }
  };

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search by name or email"
          aria-label={label}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={people[active] ? `${listId}-${active}` : undefined}
          className={`${inputCls} pl-9`}
        />
        {isFetching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />}
      </div>
      <ul ref={listRef} id={listId} role="listbox" aria-label="People" className="max-h-80 min-h-[8rem] overflow-y-auto -mx-1 px-1">
        {isError && <li className="py-8 text-center text-sm text-rose-600 dark:text-rose-400">Couldn't load the directory.</li>}
        {!isError && !isFetching && people.length === 0 && (
          <li className="py-8 text-center text-sm text-slate-500 dark:text-[#7E9E8F]">{q ? `No one matches "${q}".` : 'No people to show.'}</li>
        )}
        {people.map((p, i) => (
          <li
            key={p._id}
            id={`${listId}-${i}`}
            data-index={i}
            role="option"
            aria-selected={selectedIds ? selectedIds.has(String(p._id)) : i === active}
            onMouseEnter={() => setActive(i)}
            onClick={() => onPick(p)}
            className="cursor-pointer"
          >
            <PersonRow
              person={p}
              active={i === active}
              selected={selectedIds?.has(String(p._id))}
              trailing={busyId === p._id && <Loader2 className="h-4 w-4 animate-spin text-[#00C471]" aria-hidden="true" />}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
