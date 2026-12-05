/**
 * @file TeamArchiveModal.jsx
 * @description Confirm archiving a team, with an optional reason kept on the team.
 */

import React, { useState } from 'react';
import { Archive } from 'lucide-react';
import { toast } from 'sonner';
import { useArchiveTeamMutation } from '../teamsApi.js';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';

export const TeamArchiveModal = ({ isOpen, onClose, team }) => {
  const [reason, setReason] = useState('');
  const [archiveTeam, { isLoading }] = useArchiveTeamMutation();

  const handleArchive = async (e) => {
    e.preventDefault();
    try {
      await archiveTeam({ id: team._id, reason: reason.trim() }).unwrap();
      toast.success(`${team.name} archived`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not archive the team. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen && Boolean(team)}
      onClose={onClose}
      busy={isLoading}
      icon={Archive}
      title={`Archive ${team?.name || 'team'}?`}
      subtitle="Members, history and project links are kept. You can restore it later."
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Cancel</button>
          <button type="submit" form="team-archive-form" disabled={isLoading} className={btn.danger}>
            {isLoading ? 'Archiving…' : 'Archive team'}
          </button>
        </>
      }
    >
      <form id="team-archive-form" onSubmit={handleArchive} className="space-y-3">
        <p className="text-xs text-slate-600 dark:text-slate-300">
          An archived team cannot take new members and no longer appears in project pickers.
        </p>
        <Field label="Reason" optional htmlFor="team-archive-reason" hint="Shown on the team page.">
          <input
            id="team-archive-reason"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Product shipped, squad dissolved"
            className={inputCls}
          />
        </Field>
      </form>
    </Dialog>
  );
};
