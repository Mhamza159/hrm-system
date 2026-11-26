/**
 * @file ProjectMilestonesTab.jsx
 * @description Dedicated Milestones and Target Checkpoints tab in Project Details / Roadmap Modal.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-17)
 * - Features: KPI metric chips, search/status filters, roadmap timeline renderer, and create trigger.
 */

import React, { useState, useMemo } from 'react';
import { Flag, Plus, RefreshCw, Search, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { useGetMilestonesQuery } from '../milestonesApi.js';
import { MilestoneList } from './MilestoneList.jsx';
import { MilestoneModal } from './MilestoneModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';

export const ProjectMilestonesTab = ({ projectId }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMilestone, setSelectedMilestone] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const {
    data: milestonesRes,
    isLoading,
    isFetching,
    refetch
  } = useGetMilestonesQuery(projectId, { skip: !projectId });

  const allMilestones = useMemo(() => milestonesRes?.data || [], [milestonesRes]);

  const stats = useMemo(() => {
    const total = allMilestones.length;
    const achieved = allMilestones.filter((m) => m.status === 'achieved').length;
    const inProgress = allMilestones.filter((m) => m.status === 'in_progress').length;
    const missed = allMilestones.filter((m) => m.status === 'missed').length;
    const pending = allMilestones.filter((m) => m.status === 'pending').length;
    const avgProgress = total > 0 ? Math.round(allMilestones.reduce((s, m) => s + (m.progress || 0), 0) / total) : 0;
    return { total, achieved, inProgress, missed, pending, avgProgress };
  }, [allMilestones]);

  const filteredMilestones = useMemo(() => {
    return allMilestones.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return [m.name, m.code, m.description, m.ownerId?.name].some((f) =>
        String(f || '').toLowerCase().includes(q)
      );
    });
  }, [allMilestones, statusFilter, searchQuery]);

  const handleOpenCreate = () => {
    setSelectedMilestone(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (m) => {
    setSelectedMilestone(m);
    setIsModalOpen(true);
  };

  if (isLoading && !milestonesRes) {
    return (
      <div className="py-6">
        <ScreenSkeleton variant="cards" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Stats Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17]">
          <p className="text-[11px] font-semibold text-slate-500">Total Milestones</p>
          <p className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">{stats.total}</p>
        </div>
        <div className="p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20">
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Achieved</p>
          <p className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">{stats.achieved}</p>
        </div>
        <div className="p-3 rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/20">
          <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">In Progress</p>
          <p className="text-xl font-bold font-mono text-blue-600 dark:text-blue-400 mt-0.5">{stats.inProgress}</p>
        </div>
        <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Pending</p>
          <p className="text-xl font-bold font-mono text-slate-700 dark:text-slate-300 mt-0.5">{stats.pending}</p>
        </div>
        <div className="p-3 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/50 dark:bg-rose-950/20">
          <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Missed / Overdue</p>
          <p className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5">{stats.missed}</p>
        </div>
        <div className="p-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17]">
          <p className="text-[11px] font-semibold text-slate-500">Overall Delivery</p>
          <p className="text-xl font-bold font-mono text-[#00C471] mt-0.5">{stats.avgProgress}%</p>
        </div>
      </div>

      {/* Controls Bar: Search, Filters, and New Milestone CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17]">
        <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Filter milestones..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-[#1A3125] bg-slate-50/50 dark:bg-[#0A110D] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500 transition"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {['all', 'pending', 'in_progress', 'achieved', 'missed'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition ${
                  statusFilter === st
                    ? 'bg-[#00C471] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={refetch}
            title="Refresh Milestones"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          </button>

          <Can I="project.manage">
            <button
              onClick={handleOpenCreate}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#00C471] hover:bg-[#049856] text-white shadow-sm transition"
            >
              <Plus className="h-4 w-4" />
              New Milestone
            </button>
          </Can>
        </div>
      </div>

      {/* Milestone List */}
      <MilestoneList
        milestones={filteredMilestones}
        onEditMilestone={handleOpenEdit}
        onCreateMilestone={handleOpenCreate}
      />

      {/* Milestone Create/Edit Modal */}
      <MilestoneModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        projectId={projectId}
        milestone={selectedMilestone}
      />
    </div>
  );
};
