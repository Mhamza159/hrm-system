/**
 * @file GlobalSearchModal.jsx
 * @description Search across projects, tasks, teams and people. The backend only returns records the
 * user may view; each result opens the page that shows it.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, FolderKanban, CheckSquare, Users, User, ArrowRight, Loader2, FileQuestion } from 'lucide-react';
import { useGlobalSearchQuery } from '../searchApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { Dialog, StaggerList, StaggerItem, Avatar } from '../../../components/common/kit.jsx';
import { TASK_STATUS, PROJECT_STATUS, Chip, tabCls } from './projectParts.jsx';

const idOf = (v) => (v && typeof v === 'object' ? v._id : v);

function Section({ icon: Icon, title, items, render }) {
  if (!items?.length) return null;
  return (
    <section>
      <h3 className="mb-1 flex items-center gap-1.5 px-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <Icon className="h-3.5 w-3.5 text-[#00C471]" aria-hidden="true" /> {title} ({items.length})
      </h3>
      <StaggerList className="space-y-0.5">
        {items.map((it) => (
          <StaggerItem key={it._id}>{render(it)}</StaggerItem>
        ))}
      </StaggerList>
    </section>
  );
}

function ResultRow({ onClick, lead, title, sub, trail }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-[#13221B] dark:focus-visible:bg-[#13221B] cursor-pointer"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {lead}
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{title}</span>
          <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{sub}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {trail}
        <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </button>
  );
}

const Code = ({ children }) => (
  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{children}</span>
);

export const GlobalSearchModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { can } = usePermission();
  const inputRef = useRef(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedQuery(searchTerm.trim()), 250);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
    setSearchTerm('');
    setDebouncedQuery('');
    return undefined;
  }, [isOpen]);

  const { data: searchRes, isFetching } = useGlobalSearchQuery(
    { q: debouncedQuery, type: selectedType, limit: 10 },
    { skip: !isOpen || debouncedQuery.length < 2 }
  );

  const results = searchRes?.data?.results || { projects: [], tasks: [], teams: [], members: [] };
  const totalMatches = searchRes?.data?.totalMatches || 0;
  const show = (t) => selectedType === 'all' || selectedType === t;

  const go = (url) => {
    onClose();
    navigate(url);
  };
  // A project opens on its task board (TasksPage reads ?projectId); without task.view, the projects list
  const projectUrl = (pid) => (can('task.view') && pid ? `/projects/tasks?projectId=${pid}` : '/projects');

  const domainTabs = [
    { id: 'all', label: 'All' },
    { id: 'projects', label: 'Projects' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'teams', label: 'Teams' },
    { id: 'members', label: 'People' }
  ];

  return (
    // Kit Dialog: Escape closes only the top-most layer; fixed height so switching tabs never resizes it
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={onClose}
      icon={Search}
      title="Search"
      subtitle="Projects, tasks, teams and people you can see"
     
     
      footer={
        <div className="flex w-full items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">{totalMatches} results</span>
          <span>Select a result to open it · Esc to close</span>
        </div>
      }
    >
      {/* Search bar + tabs stay pinned while results scroll (offsets cancel the Dialog body padding) */}
      <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-3 border-b border-slate-100 bg-white dark:border-[#1A3125] dark:bg-[#111D17]">
        <div className="flex items-center px-5 py-3">
          <Search className="mr-3 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search projects, tasks, teams and people"
            aria-label="Search"
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden dark:text-white"
          />
          {searchTerm && (
            <button type="button" onClick={() => setSearchTerm('')} aria-label="Clear search" className="mr-2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 sm:inline-block dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-400">Esc</kbd>
        </div>

        <div role="tablist" aria-label="Result type" className="flex items-center gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-t border-slate-100 px-5 py-2 text-xs dark:border-[#1A3125]">
          {domainTabs.map((tab) => {
            const count = tab.id === 'all' ? null : results[tab.id]?.length || 0;
            const on = selectedType === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setSelectedType(tab.id)}
                className={tabCls(on)}
              >
                {tab.label}
                {count != null && debouncedQuery.length >= 2 && <span className="rounded-full bg-black/10 px-1.5 text-[10px] tabular-nums dark:bg-white/10">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

        <div className="space-y-4" aria-live="polite">
          {debouncedQuery.length < 2 ? (
            <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Type at least 2 characters to search.</p>
          ) : isFetching ? (
            <p className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#00C471]" aria-hidden="true" /> Searching…
            </p>
          ) : totalMatches === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 py-12 text-center dark:border-[#1A3125]">
              <FileQuestion className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="text-xs text-slate-500 dark:text-slate-400">Nothing matches “{debouncedQuery}”. Try a code, a name or fewer words.</p>
            </div>
          ) : (
            <>
              {show('projects') && (
                <Section
                  icon={FolderKanban}
                  title="Projects"
                  items={results.projects}
                  render={(p) => (
                    <ResultRow
                      onClick={() => go(projectUrl(p._id))}
                      lead={<Code>{p.code}</Code>}
                      title={p.name}
                      sub={`${p.clientId?.companyName || 'Internal'} · Manager: ${p.managerId?.name || 'Unassigned'}`}
                      trail={<Chip meta={PROJECT_STATUS[p.status] || { label: p.status, tone: 'slate' }} />}
                    />
                  )}
                />
              )}
              {show('tasks') && (
                <Section
                  icon={CheckSquare}
                  title="Tasks"
                  items={results.tasks}
                  render={(t) => (
                    <ResultRow
                      onClick={() => go(projectUrl(idOf(t.projectId)))}
                      lead={<Code>{t.taskCode}</Code>}
                      title={t.title}
                      sub={`Project: ${t.projectId?.name || '—'}`}
                      trail={<Chip meta={TASK_STATUS[t.status] || { label: t.status, tone: 'slate' }} />}
                    />
                  )}
                />
              )}
              {show('teams') && (
                <Section
                  icon={Users}
                  title="Teams"
                  items={results.teams}
                  render={(t) => (
                    <ResultRow
                      onClick={() => go(`/projects/teams/${t._id}`)}
                      lead={<Code>{t.code}</Code>}
                      title={t.name}
                      sub={`Leader: ${t.leaderId?.name || 'Unassigned'} · ${t.members?.length || 0} members`}
                    />
                  )}
                />
              )}
              {show('members') && (
                <Section
                  icon={User}
                  title="People"
                  items={results.members}
                  render={(p) => (
                    <ResultRow
                      onClick={() => go(`/employees/${p._id}`)}
                      lead={<Avatar name={p.name} src={p.avatar} size="sm" />}
                      title={p.name}
                      sub={[p.employeeCode, p.designationId?.title, p.departmentId?.name, p.email].filter(Boolean).join(' · ')}
                    />
                  )}
                />
              )}
            </>
          )}
        </div>
    </Dialog>
  );
};

export default GlobalSearchModal;
