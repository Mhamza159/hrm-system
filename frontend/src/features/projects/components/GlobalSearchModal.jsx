/**
 * @file GlobalSearchModal.jsx
 * @description Unified Command-K Cross-Entity Omnisearch Dialog.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, subtle backdrops.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  FolderKanban,
  CheckSquare,
  Users,
  User,
  ArrowRight,
  Loader2,
  FileQuestion
} from 'lucide-react';
import { useGlobalSearchQuery } from '../searchApi.js';

export const GlobalSearchModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(searchTerm.trim());
    }, 250);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setSearchTerm('');
      setDebouncedQuery('');
    }
  }, [isOpen]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const { data: searchRes, isFetching } = useGlobalSearchQuery(
    { q: debouncedQuery, type: selectedType, limit: 10 },
    { skip: !isOpen || debouncedQuery.length < 2 }
  );

  if (!isOpen) return null;

  const results = searchRes?.data?.results || {
    projects: [],
    tasks: [],
    teams: [],
    members: []
  };

  const totalMatches = searchRes?.data?.totalMatches || 0;

  const handleSelect = (url) => {
    onClose();
    if (url) navigate(url);
  };

  const domainTabs = [
    { id: 'all', label: 'All Results' },
    { id: 'projects', label: `Projects (${results.projects?.length || 0})` },
    { id: 'tasks', label: `Tasks (${results.tasks?.length || 0})` },
    { id: 'teams', label: `Teams (${results.teams?.length || 0})` },
    { id: 'members', label: `Members (${results.members?.length || 0})` }
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-start justify-center pt-16 md:pt-24 p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-card border border-border/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
      >
        {/* Search Header Bar */}
        <div className="relative flex items-center px-4 py-3.5 border-b border-border bg-card">
          <Search className="h-5 w-5 text-muted-foreground mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search projects, tasks, squads, members (min. 2 chars)..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="p-1 text-muted-foreground hover:text-foreground mr-2 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded">
            ESC
          </kbd>
        </div>

        {/* Filter Domain Tabs */}
        <div className="flex items-center gap-1 px-4 py-2 bg-muted/30 border-b border-border overflow-x-auto text-xs">
          {domainTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedType(tab.id)}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer whitespace-nowrap ${
                selectedType === tab.id
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Results List */}
        <div className="p-3 overflow-y-auto space-y-4 flex-1">
          {debouncedQuery.length < 2 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Type at least 2 characters to search across all operational records...
            </div>
          ) : isFetching ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Searching indexed entities...
            </div>
          ) : totalMatches === 0 ? (
            <div className="py-12 text-center rounded-xl border border-dashed border-border p-6">
              <FileQuestion className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">
                No matching records found for "{debouncedQuery}".
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 1. Projects Section */}
              {(selectedType === 'all' || selectedType === 'projects') &&
                results.projects?.length > 0 && (
                  <div>
                    <h4 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-1 flex items-center gap-1.5">
                      <FolderKanban className="h-3 w-3 text-emerald-500" />
                      Projects ({results.projects.length})
                    </h4>
                    <div className="space-y-1">
                      {results.projects.map((proj) => (
                        <div
                          key={proj._id}
                          onClick={() => handleSelect(`/projects`)}
                          className="flex items-center justify-between p-2.5 rounded-xl hover:bg-muted/50 border border-transparent hover:border-border transition cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 border border-blue-500/20">
                              {proj.code}
                            </span>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate block">
                                {proj.name}
                              </span>
                              <span className="text-[11px] text-muted-foreground truncate block">
                                {proj.clientId?.companyName || 'Internal'} · Manager:{' '}
                                {proj.managerId?.name || 'Unassigned'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-medium capitalize px-2 py-0.5 rounded-full bg-muted text-foreground">
                              {proj.status}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 2. Tasks Section */}
              {(selectedType === 'all' || selectedType === 'tasks') &&
                results.tasks?.length > 0 && (
                  <div>
                    <h4 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-1 flex items-center gap-1.5">
                      <CheckSquare className="h-3 w-3 text-emerald-500" />
                      Tasks ({results.tasks.length})
                    </h4>
                    <div className="space-y-1">
                      {results.tasks.map((task) => (
                        <div
                          key={task._id}
                          onClick={() => handleSelect(`/projects/tasks`)}
                          className="flex items-center justify-between p-2.5 rounded-xl hover:bg-muted/50 border border-transparent hover:border-border transition cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                              {task.taskCode}
                            </span>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate block">
                                {task.title}
                              </span>
                              <span className="text-[11px] text-muted-foreground truncate block">
                                Project: {task.projectId?.name || 'Charter'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-medium capitalize px-2 py-0.5 rounded-full bg-muted text-foreground">
                              {task.status?.replace('_', ' ')}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 3. Teams Section */}
              {(selectedType === 'all' || selectedType === 'teams') &&
                results.teams?.length > 0 && (
                  <div>
                    <h4 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-1 flex items-center gap-1.5">
                      <Users className="h-3 w-3 text-emerald-500" />
                      Teams / Squads ({results.teams.length})
                    </h4>
                    <div className="space-y-1">
                      {results.teams.map((team) => (
                        <div
                          key={team._id}
                          onClick={() => handleSelect(`/projects/teams/${team._id}`)}
                          className="flex items-center justify-between p-2.5 rounded-xl hover:bg-muted/50 border border-transparent hover:border-border transition cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 border border-amber-500/20">
                              {team.code}
                            </span>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate block">
                                {team.name}
                              </span>
                              <span className="text-[11px] text-muted-foreground truncate block">
                                Leader: {team.leaderId?.name || 'Unassigned'} · Members:{' '}
                                {team.members?.length || 0}
                              </span>
                            </div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* 4. Members Section */}
              {(selectedType === 'all' || selectedType === 'members') &&
                results.members?.length > 0 && (
                  <div>
                    <h4 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-1 flex items-center gap-1.5">
                      <User className="h-3 w-3 text-emerald-500" />
                      Members & Staff ({results.members.length})
                    </h4>
                    <div className="space-y-1">
                      {results.members.map((mem) => (
                        <div
                          key={mem._id}
                          onClick={() => handleSelect(`/employees`)}
                          className="flex items-center justify-between p-2.5 rounded-xl hover:bg-muted/50 border border-transparent hover:border-border transition cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-6 h-6 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-[10px] font-bold text-emerald-600 shrink-0">
                              {mem.name?.slice(0, 2).toUpperCase() || 'EM'}
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-foreground truncate block">
                                {mem.name}
                              </span>
                              <span className="text-[11px] text-muted-foreground truncate block">
                                {mem.employeeCode} · {mem.designationId?.title || 'Staff'} · {mem.email}
                              </span>
                            </div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Footer Navigation Hints */}
        <div className="flex items-center justify-between px-4 py-2 bg-muted/20 border-t border-border text-[11px] text-muted-foreground">
          <span>{totalMatches} matching items</span>
          <div className="flex items-center gap-3">
            <span>Click item to navigate</span>
            <span>·</span>
            <span>ESC to close</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GlobalSearchModal;
