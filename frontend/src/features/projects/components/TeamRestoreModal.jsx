/**
 * @file TeamRestoreModal.jsx
 * @description Confirm restoring an archived team.
 */

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useRestoreTeamMutation } from '../teamsApi.js';
import { Dialog, btn } from '../../../components/common/kit.jsx';

export const TeamRestoreModal = ({ isOpen, onClose, team }) => {
  const [restoreTeam, { isLoading }] = useRestoreTeamMutation();

  const handleRestore = async () => {
    try {
      await restoreTeam({ id: team._id }).unwrap();
      toast.success(`${team.name} is active again`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not restore the team. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen && Boolean(team)}
      onClose={onClose}
      busy={isLoading}
      icon={RotateCcw}
      title={`Restore ${team?.name || 'team'}?`}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Cancel</button>
          <button type="button" onClick={handleRestore} disabled={isLoading} className={btn.primary}>
            {isLoading ? 'Restoring…' : 'Restore team'}
          </button>
        </>
      }
    >
      <p className="text-xs text-slate-600 dark:text-slate-300">
        The team becomes active again: it shows in project pickers and members can be added or changed.
      </p>
    </Dialog>
  );
};
