/**
 * @file DetailsPanel.jsx
 * @description Right-panel content: a person's profile, or the details of the open conversation
 * (members, admin actions, shared media). ChatPage owns the container and slide animation.
 */

import React, { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  X, Mail, MessageSquare, Pencil, UserPlus, UserMinus, LogOut, Archive, ArchiveRestore,
  FileText, Loader2, Users, Hash, ShieldCheck
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetUserProfileQuery, useCreateConversationMutation, useUpdateGroupMutation,
  useModifyParticipantsMutation, useLeaveConversationMutation, useArchiveConversationMutation,
  useGetMessagesQuery
} from '../chatApi.js';
import { usePresence } from '../hooks/useChatRealtime.js';
import { ChatAvatar, ConversationAvatar, LastSeen, assetUrl, isImage, formatBytes } from './chatParts.jsx';
import { PeoplePicker, personLine } from './PeoplePicker.jsx';
import { Dialog, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { usePermission } from '../../../hooks/usePermission.js';

const errMsg = (err, fallback) => err?.data?.message || fallback;
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50';
const sectionTitle = 'mb-2 text-xs font-semibold text-slate-500 dark:text-[#7E9E8F]';
const rowBtn = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 ${focusRing}`;

const useMe = () => {
  const user = useSelector((s) => s.auth.user);
  return String(user?._id || user?.id || '');
};

function PanelHeader({ title, onClose }) {
  return (
    <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-[#1A3125]">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{title}</h2>
      <button type="button" onClick={onClose} aria-label="Close panel" className={`grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-[#7E9E8F] dark:hover:bg-[#13221B] cursor-pointer ${focusRing}`}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function Confirm({ open, title, body, confirmLabel, onConfirm, onClose, busy }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={busy}
      title={title}
      width="max-w-sm"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={btn.danger} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
        </>
      }
    >
      <p className="text-sm text-slate-600 dark:text-[#CBD5E1]">{body}</p>
    </Dialog>
  );
}

// ─── profile ───────────────────────────────────────────────────────────────

function ProfileView({ userId, onOpenConversation }) {
  const me = useMe();
  const { data, isLoading, isError } = useGetUserProfileQuery(userId);
  const [createConversation, { isLoading: opening }] = useCreateConversationMutation();
  const p = data?.data;

  if (isLoading) {
    return (
      <div className="grid place-items-center py-16" aria-busy="true">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label="Loading profile" />
      </div>
    );
  }
  if (isError || !p) return <p className="px-4 py-16 text-center text-sm text-slate-500 dark:text-[#7E9E8F]">This profile isn't available.</p>;

  const message = async () => {
    try {
      const res = await createConversation({ type: 'direct', participantId: p._id }).unwrap();
      onOpenConversation(res.data._id);
    } catch (err) {
      toast.error(errMsg(err, "Couldn't open the chat"));
    }
  };

  return (
    <div className="space-y-6 px-4 py-6">
      <div className="flex flex-col items-center text-center">
        <ChatAvatar user={p} size="xl" />
        <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-[#F8FAFC]">{p.name}</h3>
        {personLine(p) && <p className="text-sm text-slate-600 dark:text-[#CBD5E1]">{personLine(p)}</p>}
        <LastSeen user={p} className="mt-1 text-xs" />
        {p.isActive === false && <p className="mt-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600 dark:bg-[#13221B] dark:text-[#CBD5E1]">Account deactivated</p>}
        {String(p._id) !== me && (
          <button type="button" onClick={message} disabled={opening} className={`${btn.primary} mt-4`}>
            {opening ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MessageSquare className="h-4 w-4" aria-hidden="true" />}
            Message
          </button>
        )}
      </div>

      {p.email && (
        <div>
          <p className={sectionTitle}>Email</p>
          <a href={`mailto:${p.email}`} className={`flex items-center gap-2 break-all rounded-lg text-sm text-[#049856] hover:underline dark:text-[#3DDC97] ${focusRing}`}>
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            {p.email}
          </a>
        </div>
      )}

      {p.sharedConversations?.length > 0 && (
        <div>
          <p className={sectionTitle}>Groups in common ({p.sharedConversations.length})</p>
          <ul className="space-y-0.5">
            {p.sharedConversations.map((c) => (
              <li key={c._id}>
                <button type="button" onClick={() => onOpenConversation(c._id)} className={`${rowBtn} text-slate-700 hover:bg-slate-100 dark:text-[#CBD5E1] dark:hover:bg-[#13221B]`}>
                  {c.type === 'department' ? <Hash className="h-4 w-4 text-slate-400" aria-hidden="true" /> : <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />}
                  <span className="truncate">{c.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─── group / channel ───────────────────────────────────────────────────────

/** Member row; online members float up via CSS order so presence changes re-sort live. */
function MemberRow({ person, isAdminUser, isMe, canRemove, onOpen, onRemove }) {
  const { isOnline } = usePresence(person._id);
  return (
    <li style={{ order: isOnline ? 0 : 1 }} className="group flex items-center gap-1">
      <button type="button" onClick={() => onOpen(person._id)} className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer ${focusRing}`}>
        <ChatAvatar user={person} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium text-slate-900 dark:text-[#F8FAFC]">{person.name}{isMe && ' (you)'}</span>
            {isAdminUser && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#00C471]/12 px-1.5 py-px text-[10px] font-semibold text-[#049856] dark:bg-[#00C471]/15 dark:text-[#3DDC97]">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Admin
              </span>
            )}
          </span>
          <LastSeen user={person} className="block truncate text-[11px]" />
        </span>
      </button>
      {canRemove && (
        <button
          type="button"
          onClick={() => onRemove(person)}
          aria-label={`Remove ${person.name}`}
          title="Remove from group"
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-rose-500/10 cursor-pointer ${focusRing}`}
        >
          <UserMinus className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

function SharedMedia({ conversationId }) {
  const { data } = useGetMessagesQuery(conversationId);
  const { images, files } = useMemo(() => {
    const all = (data?.data || []).filter((m) => !m.isDeleted && !m._pending).flatMap((m) => m.attachments || []).reverse();
    return { images: all.filter(isImage), files: all.filter((a) => !isImage(a)) };
  }, [data]);

  return (
    <div>
      <p className={sectionTitle}>Shared media and files</p>
      {!images.length && !files.length && <p className="text-xs text-slate-500 dark:text-[#7E9E8F]">Nothing shared in the loaded messages yet.</p>}
      {images.length > 0 && (
        <ul className="mb-3 grid grid-cols-3 gap-1.5">
          {images.map((a, i) => (
            <li key={`${a.url}-${i}`}>
              <a href={assetUrl(a.url)} target="_blank" rel="noreferrer" className={`block aspect-square overflow-hidden rounded-lg bg-slate-100 dark:bg-[#13221B] ${focusRing}`} aria-label={`Open ${a.fileName || 'image'}`}>
                <img src={assetUrl(a.url)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform hover:scale-105" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((a, i) => (
            <li key={`${a.url}-${i}`}>
              <a href={assetUrl(a.url)} target="_blank" rel="noreferrer" className={`flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:bg-slate-50 dark:border-[#1A3125] dark:hover:bg-[#13221B] ${focusRing}`}>
                <FileText className="h-5 w-5 shrink-0 text-[#00C471]" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-slate-800 dark:text-[#F8FAFC]">{a.fileName || 'File'}</span>
                  <span className="text-[11px] text-slate-500 dark:text-[#7E9E8F]">{formatBytes(a.fileSize)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GroupDetails({ conversation: c, onOpenProfile, onLeft }) {
  const me = useMe();
  const { can } = usePermission();
  const isGroup = c.type === 'group';
  const canManage = isGroup && (c.isAdmin || can('chat.create_group'));
  const canArchive = can('chat.archive');

  const [updateGroup, { isLoading: saving }] = useUpdateGroupMutation();
  const [modifyParticipants] = useModifyParticipantsMutation();
  const [leaveConversation, { isLoading: leaving }] = useLeaveConversationMutation();
  const [archiveConversation, { isLoading: archiving }] = useArchiveConversationMutation();

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: '', description: '' });
  const [adding, setAdding] = useState(false);
  const [addingId, setAddingId] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const memberIds = useMemo(() => new Set(c.participants.map((p) => String(p._id))), [c.participants]);
  const nameErr = draft.name.trim().length < 2 ? 'Use at least 2 characters.' : draft.name.trim().length > 100 ? 'Keep it under 100 characters.' : '';

  const startEdit = () => {
    setDraft({ name: c.rawName || c.name || '', description: c.description || '' });
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    if (nameErr) return;
    try {
      await updateGroup({ id: c._id, name: draft.name.trim(), description: draft.description.trim() }).unwrap();
      setEditing(false);
      toast.success('Group updated');
    } catch (err) {
      toast.error(errMsg(err, "Couldn't update the group"));
    }
  };

  const add = async (person) => {
    if (addingId) return;
    setAddingId(person._id);
    try {
      await modifyParticipants({ id: c._id, action: 'add', userId: person._id }).unwrap();
      toast.success(`Added ${person.name}`);
    } catch (err) {
      toast.error(errMsg(err, `Couldn't add ${person.name}`));
    } finally {
      setAddingId(null);
    }
  };

  const remove = async () => {
    setRemoveBusy(true);
    try {
      await modifyParticipants({ id: c._id, action: 'remove', userId: removing._id }).unwrap();
      toast.success(`Removed ${removing.name}`);
      setRemoving(null);
    } catch (err) {
      toast.error(errMsg(err, `Couldn't remove ${removing.name}`));
    } finally {
      setRemoveBusy(false);
    }
  };

  const leave = async () => {
    try {
      await leaveConversation(c._id).unwrap();
      setConfirmLeave(false);
      toast.success(`You left ${c.name}`);
      onLeft();
    } catch (err) {
      toast.error(errMsg(err, "Couldn't leave the group"));
    }
  };

  const toggleArchive = async () => {
    try {
      await archiveConversation({ id: c._id, archived: !c.isArchived }).unwrap();
      toast.success(c.isArchived ? 'Conversation restored' : 'Conversation archived');
    } catch (err) {
      toast.error(errMsg(err, "Couldn't change the archive state"));
    }
  };

  return (
    <div className="space-y-6 px-4 py-6">
      {editing ? (
        <form onSubmit={save} className="space-y-3" noValidate>
          <div>
            <label htmlFor="edit-group-name" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-[#CBD5E1]">Name</label>
            <input id="edit-group-name" autoFocus value={draft.name} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} aria-invalid={Boolean(nameErr)} className={inputCls} />
            {nameErr && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{nameErr}</p>}
          </div>
          <div>
            <label htmlFor="edit-group-desc" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-[#CBD5E1]">Description</label>
            <textarea id="edit-group-desc" rows={3} maxLength={500} value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} className={textareaCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.quiet} onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
            <button type="submit" className={btn.primary} disabled={saving || Boolean(nameErr)}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col items-center text-center">
          <ConversationAvatar conversation={c} size="xl" />
          <h3 className="mt-3 flex items-center gap-1.5 text-lg font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {c.name}
            {canManage && (
              <button type="button" onClick={startEdit} aria-label="Edit name and description" className={`grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#13221B] dark:hover:text-white cursor-pointer ${focusRing}`}>
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#7E9E8F]">
            {c.type === 'department' ? 'Department channel' : 'Group'} · {c.participants.length} members
          </p>
          {c.description ? (
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600 dark:text-[#CBD5E1]">{c.description}</p>
          ) : (
            canManage && <button type="button" onClick={startEdit} className={`mt-3 text-sm text-[#049856] hover:underline dark:text-[#3DDC97] cursor-pointer rounded ${focusRing}`}>Add a description</button>
          )}
          {c.type === 'department' && <p className="mt-3 text-xs text-slate-500 dark:text-[#7E9E8F]">Members are kept in sync with the department automatically.</p>}
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold text-slate-500 dark:text-[#7E9E8F]">Members ({c.participants.length})</p>
          {canManage && (
            <button type="button" onClick={() => setAdding(true)} className={`${btn.ghost} text-[#049856] dark:text-[#3DDC97] ${focusRing}`}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Add members
            </button>
          )}
        </div>
        <ul className="flex flex-col gap-0.5">
          {c.participants.map((p) => (
            <MemberRow
              key={p._id}
              person={p}
              isMe={String(p._id) === me}
              isAdminUser={c.admin && String(c.admin) === String(p._id)}
              canRemove={canManage && String(p._id) !== me}
              onOpen={onOpenProfile}
              onRemove={setRemoving}
            />
          ))}
        </ul>
      </div>

      <SharedMedia conversationId={c._id} />

      {(isGroup || canArchive) && (
        <div className="space-y-1 border-t border-slate-200 pt-4 dark:border-[#1A3125]">
          {canArchive && (
            <button type="button" onClick={toggleArchive} disabled={archiving} className={`${rowBtn} text-slate-700 hover:bg-slate-100 dark:text-[#CBD5E1] dark:hover:bg-[#13221B]`}>
              {c.isArchived ? <ArchiveRestore className="h-4 w-4" aria-hidden="true" /> : <Archive className="h-4 w-4" aria-hidden="true" />}
              {c.isArchived ? 'Restore conversation' : 'Archive conversation'}
            </button>
          )}
          {isGroup && (
            <button type="button" onClick={() => setConfirmLeave(true)} className={`${rowBtn} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10`}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Leave group
            </button>
          )}
        </div>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add members" subtitle={`To ${c.name}`} icon={UserPlus} width="max-w-md">
        <PeoplePicker onPick={add} excludeIds={memberIds} busyId={addingId} label="Search people to add" />
      </Dialog>
      <Confirm
        open={Boolean(removing)}
        title={`Remove ${removing?.name || ''}?`}
        body={`${removing?.name || 'They'} will stop getting messages from ${c.name}. You can add them back later.`}
        confirmLabel="Remove"
        onConfirm={remove}
        onClose={() => setRemoving(null)}
        busy={removeBusy}
      />
      <Confirm
        open={confirmLeave}
        title={`Leave ${c.name}?`}
        body="You will stop getting messages from this group. A member who manages it can add you back."
        confirmLabel="Leave group"
        onConfirm={leave}
        onClose={() => setConfirmLeave(false)}
        busy={leaving}
      />
    </div>
  );
}

// ─── slot ──────────────────────────────────────────────────────────────────

export function DetailsPanel({ conversation, profileUserId, onClose, onOpenProfile, onOpenConversation, onLeft }) {
  const directUserId = conversation?.type === 'direct' ? conversation.otherParticipant?._id : null;
  const userId = profileUserId || directUserId;

  return (
    <aside aria-label={userId ? 'Profile' : 'Conversation details'} className="flex h-full min-h-0 flex-col bg-white dark:bg-[#111D17]">
      <PanelHeader title={userId ? 'Profile' : 'Details'} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {userId ? (
          <>
            <ProfileView key={userId} userId={userId} onOpenConversation={onOpenConversation} />
            {!profileUserId && conversation && <div className="px-4 pb-6"><SharedMedia conversationId={conversation._id} /></div>}
          </>
        ) : conversation ? (
          <GroupDetails key={conversation._id} conversation={conversation} onOpenProfile={onOpenProfile} onLeft={onLeft} />
        ) : (
          <p className="px-4 py-16 text-center text-sm text-slate-500 dark:text-[#7E9E8F]">Pick a conversation to see its details.</p>
        )}
      </div>
    </aside>
  );
}

export default DetailsPanel;
