/**
 * @file NewChatModal.jsx
 * @description Pick a coworker and open (or create) the direct chat with them.
 */

import React, { useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateConversationMutation } from '../chatApi.js';
import { Dialog } from '../../../components/common/kit.jsx';
import { PeoplePicker } from './PeoplePicker.jsx';

export function NewChatModal({ isOpen, onClose, onSelect }) {
  const [createConversation] = useCreateConversationMutation();
  const [busyId, setBusyId] = useState(null);

  const pick = async (person) => {
    if (busyId) return;
    setBusyId(person._id);
    try {
      const res = await createConversation({ type: 'direct', participantId: person._id }).unwrap();
      onSelect(res.data._id);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || "Couldn't start the chat");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={isOpen} onClose={onClose} busy={Boolean(busyId)} title="New chat" subtitle="Message anyone in the company" icon={MessageSquarePlus} width="max-w-md">
      <PeoplePicker onPick={pick} busyId={busyId} />
    </Dialog>
  );
}

export default NewChatModal;
