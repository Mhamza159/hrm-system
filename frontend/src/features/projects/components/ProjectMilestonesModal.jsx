/**
 * @file ProjectMilestonesModal.jsx
 * @description Dialog modal displaying project milestones roadmap from the projects table.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 */

import React from 'react';
import { X, Flag } from 'lucide-react';
import { ProjectMilestonesTab } from './ProjectMilestonesTab.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const ProjectMilestonesModal = ({
  isOpen,
  onClose,
  project
}) => {
  useModalDismiss(isOpen && Boolean(project), onClose);
  if (!isOpen || !project) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Flag className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                {project.name} ({project.code})
              </h3>
              <p className="text-xs text-muted-foreground">
                Delivery milestones roadmap and checkpoint management
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          <ProjectMilestonesTab projectId={project._id} />
        </div>
      </div>
    </div>
  );
};

export default ProjectMilestonesModal;
