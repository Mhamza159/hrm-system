/**
 * @file ProjectTeamModal.jsx
 * @description Quick modal to assign, switch, or unassign a functional Squad/Team for a project.
 *
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Invariant: Squad reassignment never alters or deletes existing individual project members.
 */

import React, { useState, useEffect } from 'react';
import { Users, Shield, Loader2, Info } from 'lucide-react';
import { useAssignProjectTeamMutation } from '../projectsApi.js';
import { useGetTeamsQuery } from '../teamsApi.js';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const ProjectTeamModal = ({ isOpen, onClose, project }) => {
  const [assignTeam, { isLoading }] = useAssignProjectTeamMutation();
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [reason, setReason] = useState('');

  const departmentId = project?.departmentId?._id || project?.departmentId;
  const { data: teamsRes, isLoading: isTeamsLoading } = useGetTeamsQuery({ departmentId, limit: 100 }, { skip: !departmentId });

  const availableTeams = teamsRes?.data || [];
  const currentTeam = project?.teamId;

  useEffect(() => {
    if (project) {
      setSelectedTeamId(project.teamId?._id || project.teamId || '');
      setReason('');
    }
  }, [project, isOpen]);

  const newlySelectedTeam = availableTeams.find((t) => t._id === selectedTeamId);

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      await assignTeam({
        id: project._id,
        teamId: selectedTeamId || null,
        reason: reason.trim()
      }).unwrap();

      toast.success(selectedTeamId ? `Squad "${newlySelectedTeam?.name || 'Squad'}" assigned to ${project.name}` : `Squad unassigned from ${project.name}`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update squad assignment');
    }
  };

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen && !!project}
      onClose={onClose}
      busy={isLoading}
      icon={Users}
      title="Assign squad"
      subtitle={project ? `${project.name} (${project.code})` : ''}
     
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>
            Cancel
          </button>
          <button type="submit" form="project-team-form" disabled={isLoading} className={btn.primary}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </button>
        </>
      }
    >
      <form id="project-team-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-[#1A3125] dark:bg-[#0A110D]">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Current squad</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-slate-900 dark:text-white">
            {currentTeam ? (
              <>
                <span className="font-semibold">{currentTeam.name}</span>
                <span className="font-mono text-xs text-slate-600 dark:text-slate-300">({currentTeam.code})</span>
                {currentTeam.leaderId && <span className="text-slate-700 dark:text-slate-200">· Lead: {currentTeam.leaderId.name}</span>}
              </>
            ) : (
              <span className="text-slate-700 dark:text-slate-200">None. Only individually added members work on this project.</span>
            )}
          </div>
        </div>

        <Field label="Squad" htmlFor="project-team-select">
          <Select id="project-team-select" value={selectedTeamId} onChange={(e) => setSelectedTeamId(e.target.value)} disabled={isTeamsLoading} className={inputCls}>
            <option value="">No squad</option>
            {availableTeams.map((team) => (
              <option key={team._id} value={team._id}>
                {team.name} ({team.code}) {team.leaderId ? `· Lead: ${team.leaderId.name}` : ''}
              </option>
            ))}
          </Select>
        </Field>

        {newlySelectedTeam && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-[#00C471]/30 dark:bg-[#00C471]/10">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Squad lead: {newlySelectedTeam.leaderId?.name || 'Not set'}
            </div>
            <p className="mt-1 text-slate-700 dark:text-slate-200">{newlySelectedTeam.members?.length || 0} active members will be linked to this project.</p>
          </div>
        )}

        <Field label="Reason" htmlFor="project-team-reason" optional>
          <input id="project-team-reason" type="text" placeholder="e.g. Q4 sprint reallocation" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
        </Field>

        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-slate-700 dark:border-[#00C471]/30 dark:bg-[#00C471]/10 dark:text-slate-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p>Changing or removing the squad never removes individual members or any time they have logged.</p>
        </div>
      </form>
    </Dialog>
  );
};
