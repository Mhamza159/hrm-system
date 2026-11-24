/**
 * @file ProjectMilestonesTab.jsx
 * @description Dedicated Milestones and Target Checkpoints tab in Project Details.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 */

import React, { useState } from 'react';
import { Flag, Plus, RefreshCw } from 'lucide-react';
import { useGetMilestonesQuery } from '../milestonesApi.js';
import { MilestoneList } from './MilestoneList.jsx';
import { MilestoneModal } from './MilestoneModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';

export const ProjectMilestonesTab = ({ projectId }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMilestone, setSelectedMilestone] = useState(null);

  const {
    data: milestonesRes,
    isLoading,
    isFetching,
    refetch
  } = useGetMilestonesQuery(projectId, { skip: !projectId });

  const milestones = milestonesRes?.data || [];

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

  const achievedCount = milestones.filter((m) => m.status === 'achieved').length;

  return (
    <div className="space-y-4">
      {/* Tab Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Flag className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">Project Milestones</h3>
            <p className="text-xs text-muted-foreground">
              {achievedCount} of {milestones.length} milestones achieved
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={refetch}
            title="Refresh Milestones"
            className="p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          </button>

          <Can I="project.manage">
            <button
              onClick={handleOpenCreate}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition"
            >
              <Plus className="h-4 w-4" />
              New Milestone
            </button>
          </Can>
        </div>
      </div>

      {/* Milestone List */}
      <MilestoneList
        milestones={milestones}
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

export default ProjectMilestonesTab;
