/**
 * @file ProjectMilestonesModal.jsx
 * @description Dialog modal displaying project milestones roadmap from the projects table.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-17)
 * - Design: ELVARA Emerald, max-w-5xl wide responsive canvas, max-h-[92vh].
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
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="milestones-roadmap-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EAECF0] dark:border-[#1A3125] px-6 py-4 bg-white dark:bg-[#111D17] shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00C471]/15 text-[#00C471]">
              <Flag className="h-5 w-5" />
            </div>
            <div>
              <h3 id="milestones-roadmap-title" className="text-base font-bold text-slate-900 dark:text-white">
                {project.name} <span className="font-mono text-emerald-600 dark:text-emerald-400">({project.code})</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Project Milestone Roadmap, Target Checkpoints & Delivery Metrics
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-50/30 dark:bg-[#0A110D]/30">
          <ProjectMilestonesTab projectId={project._id} />
        </div>
      </div>
    </div>
  );
};

export default ProjectMilestonesModal;
