/**
 * @file NewGroupModal.jsx
 * @description Two-step group creation: name and description, then members.
 */

import React, { useState } from 'react';
import { Users, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { useCreateConversationMutation } from '../chatApi.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { ChatAvatar, springs } from './chatParts.jsx';
import { PeoplePicker } from './PeoplePicker.jsx';

const nameError = (name) => {
  const n = name.trim();
  if (!n) return 'Give the group a name.';
  if (n.length < 2) return 'Use at least 2 characters.';
  if (n.length > 100) return 'Keep it under 100 characters.';
  return '';
};

export function NewGroupModal({ isOpen, onClose, onSelect }) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [members, setMembers] = useState([]);
  const [touched, setTouched] = useState(false);
  const [memberError, setMemberError] = useState('');
  const [createConversation, { isLoading }] = useCreateConversationMutation();
  const reduce = useReducedMotion();

  const close = () => {
    onClose();
    setStep(1);
    setName('');
    setDescription('');
    setMembers([]);
    setTouched(false);
    setMemberError('');
  };

  const error = touched ? nameError(name) : '';
  const selectedIds = new Set(members.map((m) => String(m._id)));

  const next = (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!nameError(name)) setStep(2);
  };

  const toggle = (p) => {
    setMemberError('');
    setMembers((list) => (list.some((m) => m._id === p._id) ? list.filter((m) => m._id !== p._id) : [...list, p]));
  };

  const create = async () => {
    if (!members.length) return setMemberError('Add at least one member.');
    try {
      const res = await createConversation({
        type: 'group',
        name: name.trim(),
        description: description.trim(),
        participants: members.map((m) => m._id)
      }).unwrap();
      toast.success(`Created "${name.trim()}"`);
      onSelect(res.data._id);
      close();
    } catch (err) {
      toast.error(err?.data?.message || "Couldn't create the group");
    }
  };

  const footer =
    step === 1 ? (
      <>
        <button type="button" className={btn.quiet} onClick={close}>Cancel</button>
        <button type="submit" form="new-group-form" className={btn.primary}>Next: add members</button>
      </>
    ) : (
      <>
        <button type="button" className={btn.quiet} onClick={() => setStep(1)} disabled={isLoading}>Back</button>
        <button type="button" className={btn.primary} onClick={create} disabled={isLoading}>
          {isLoading ? 'Creating…' : `Create group${members.length ? ` (${members.length + 1})` : ''}`}
        </button>
      </>
    );

  return (
    <Dialog
      open={isOpen}
      onClose={close}
      busy={isLoading}
      title="New group"
      subtitle={step === 1 ? 'Step 1 of 2 · Name your group' : `Step 2 of 2 · Add members to ${name.trim()}`}
      icon={Users}
      width="max-w-md"
      height="h-[min(85vh,36rem)]"
      footer={footer}
    >
      {step === 1 ? (
        <form id="new-group-form" onSubmit={next} className="space-y-4" noValidate>
          <Field label="Group name" htmlFor="group-name" error={error} hint={`${name.trim().length}/100`}>
            <input
              id="group-name"
              autoFocus
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder="e.g. Payroll team"
              aria-invalid={Boolean(error)}
              className={inputCls}
            />
          </Field>
          <Field label="Description" htmlFor="group-desc" optional>
            <textarea
              id="group-desc"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this group for?"
              className={textareaCls}
            />
          </Field>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-[#CBD5E1]">
              {members.length ? `${members.length} selected` : 'No one selected yet'}
            </span>
            {memberError && <span role="alert" className="text-rose-600 dark:text-rose-400">{memberError}</span>}
          </div>
          {members.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Selected members">
              <AnimatePresence initial={false}>
                {members.map((m) => (
                  <motion.li
                    key={m._id}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                    transition={springs.snappy}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-0.5 pl-0.5 pr-1.5 text-xs font-medium text-slate-700 dark:border-[#1A3125] dark:bg-[#13221B] dark:text-[#CBD5E1]"
                  >
                    <ChatAvatar user={m} size="xs" showPresence={false} />
                    {m.name}
                    <button
                      type="button"
                      onClick={() => toggle(m)}
                      aria-label={`Remove ${m.name}`}
                      className="grid h-4 w-4 place-items-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:bg-[#1A3125] dark:hover:text-white cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
          <PeoplePicker onPick={toggle} selectedIds={selectedIds} label="Search people to add" />
        </div>
      )}
    </Dialog>
  );
}

export default NewGroupModal;
