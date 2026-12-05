/**
 * @file CommentItem.jsx
 * @description One comment with reactions, a 24-hour edit window for its author, and a reply thread.
 * Delete follows useProjectAccess().canDeleteComment; reply and react need comment.create.
 */

import React, { useState } from 'react';
import { MessageSquare, Edit2, Trash2, Smile, CornerDownRight, Check, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useGetCommentsQuery, useCreateCommentMutation, useUpdateCommentMutation, useDeleteCommentMutation, useToggleReactionMutation } from '../commentsApi.js';
import CommentInput from './CommentInput.jsx';
import { useProjectAccess } from './projectParts.jsx';
import { Avatar, Dialog, btn, textareaCls } from '../../../components/common/kit.jsx';

const EMOJI_OPTIONS = ['👍', '❤️', '🎉', '🚀', '👀'];
const DAY = 24 * 60 * 60 * 1000;
const iconBtn = 'grid h-7 w-7 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-[#1A3125] cursor-pointer';

const relTime = (ts) => {
  if (!ts) return '';
  const min = Math.floor((Date.now() - new Date(ts).getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  if (min < 1440) return `${Math.floor(min / 60)}h ago`;
  if (min < 10080) return `${Math.floor(min / 1440)}d ago`;
  return new Date(ts).toLocaleDateString();
};

export default function CommentItem({ comment, entityType, isChild = false }) {
  const access = useProjectAccess();
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(comment.content || '');
  const [showReplyInput, setShowReplyInput] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [updateComment, { isLoading: isUpdating }] = useUpdateCommentMutation();
  const [deleteComment, { isLoading: isDeleting }] = useDeleteCommentMutation();
  const [createReply, { isLoading: isReplying }] = useCreateCommentMutation();
  const [toggleReaction] = useToggleReactionMutation();

  const { data: repliesRes, isLoading: isLoadingReplies } = useGetCommentsQuery(
    { entityType: comment.entityType, entityId: comment.entityId, parentId: comment._id },
    { skip: !showReplies || isChild }
  );
  const replies = repliesRes?.data || [];

  const author = comment.authorId || {};
  const isAuthor = access.isMe(author);
  const canEdit = isAuthor && Date.now() - new Date(comment.createdAt).getTime() < DAY;
  const canDelete = access.canDeleteComment(comment, entityType || comment.entityType);
  const replyCount = comment.replyCount || replies.length;

  const handleSaveEdit = async () => {
    if (!editContent.trim()) return;
    try {
      await updateComment({ id: comment._id, content: editContent.trim() }).unwrap();
      setIsEditing(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save your edit. Comments can only be edited for 24 hours.');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteComment(comment._id).unwrap();
      toast.success('Comment deleted');
      setConfirmDelete(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the comment. Try again.');
    }
  };

  const handleSendReply = async (text) => {
    try {
      await createReply({ entityType: comment.entityType, entityId: comment.entityId, parentId: comment._id, content: text }).unwrap();
      setShowReplyInput(false);
      setShowReplies(true);
      return true;
    } catch (err) {
      toast.error(err?.data?.message || 'Could not post your reply. Try again.');
      return false;
    }
  };

  const handleToggleReaction = async (emoji) => {
    try {
      await toggleReaction({ id: comment._id, emoji }).unwrap();
      setShowEmojiPicker(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not add your reaction.');
    }
  };

  return (
    <div className={`space-y-2 ${isChild ? 'pl-5 pt-2' : ''}`}>
      <div className="group flex gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1A3125] dark:bg-[#111D17]">
        <Avatar name={author.name || 'Teammate'} src={author.avatar} size="sm" />

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">{author.name || 'Teammate'}</span>
              <span className="shrink-0 text-[11px] text-slate-400" title={comment.createdAt ? new Date(comment.createdAt).toLocaleString() : ''}>
                {relTime(comment.createdAt)}
                {comment.isEdited && ' · edited'}
              </span>
            </p>

            <div className="flex items-center gap-0.5">
              {access.canComment && (
                <div className="relative">
                  <button type="button" onClick={() => setShowEmojiPicker((v) => !v)} className={`${iconBtn} hover:text-emerald-600`} title="React" aria-label="Add a reaction" aria-expanded={showEmojiPicker}>
                    <Smile className="h-3.5 w-3.5" />
                  </button>
                  {showEmojiPicker && (
                    <div className="absolute right-0 top-8 z-20 flex gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-[#1A3125] dark:bg-[#111D17]">
                      {EMOJI_OPTIONS.map((em) => (
                        <button key={em} type="button" onClick={() => handleToggleReaction(em)} className="rounded p-1 text-sm hover:bg-slate-100 dark:hover:bg-[#1A3125]">
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {canEdit && !isEditing && (
                <button type="button" onClick={() => setIsEditing(true)} className={`${iconBtn} hover:text-emerald-600`} title="Edit (within 24 hours)" aria-label="Edit comment">
                  <Edit2 className="h-3.5 w-3.5" />
                </button>
              )}
              {canDelete && (
                <button type="button" onClick={() => setConfirmDelete(true)} className={`${iconBtn} hover:text-rose-600`} title="Delete" aria-label="Delete comment">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {isEditing ? (
            <div className="space-y-2 pt-1">
              <textarea rows={2} value={editContent} onChange={(e) => setEditContent(e.target.value)} aria-label="Edit comment" className={textareaCls} />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditContent(comment.content || '');
                  }}
                  className={btn.ghost}
                >
                  <X className="h-3 w-3" /> Cancel
                </button>
                <button type="button" onClick={handleSaveEdit} disabled={isUpdating || !editContent.trim()} className={`${btn.primary} h-8 px-3`}>
                  {isUpdating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                  Save
                </button>
              </div>
            </div>
          ) : (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">{comment.content}</p>
          )}

          {comment.reactions?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {comment.reactions.map((r) => {
                const mine = (r.users || []).some((u) => access.isMe(u));
                return (
                  <button
                    key={r.emoji}
                    type="button"
                    disabled={!access.canComment}
                    onClick={() => handleToggleReaction(r.emoji)}
                    aria-pressed={mine}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-default ${
                      mine
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-400'
                    }`}
                  >
                    <span>{r.emoji}</span>
                    <span className="font-mono text-[10px]">{r.users?.length || 0}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!isChild && (access.canComment || replyCount > 0) && (
            <div className="flex items-center gap-3 pt-1 text-[11px] font-medium">
              {access.canComment && (
                <button type="button" onClick={() => setShowReplyInput((v) => !v)} className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer">
                  <CornerDownRight className="h-3 w-3" /> Reply
                </button>
              )}
              {replyCount > 0 && (
                <button type="button" onClick={() => setShowReplies((v) => !v)} className="inline-flex items-center gap-1 text-emerald-600 hover:underline dark:text-emerald-400 cursor-pointer">
                  <MessageSquare className="h-3 w-3" />
                  {showReplies ? 'Hide replies' : `View ${replyCount} repl${replyCount === 1 ? 'y' : 'ies'}`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showReplyInput && !isChild && (
        <div className="pl-5">
          <CommentInput onSubmit={handleSendReply} isLoading={isReplying} placeholder={`Reply to ${author.name || 'this comment'}…`} buttonLabel="Post reply" autoFocus onCancel={() => setShowReplyInput(false)} />
        </div>
      )}

      {showReplies && !isChild && (
        <div className="ml-4 space-y-2 border-l-2 border-slate-200 dark:border-[#1A3125]">
          {isLoadingReplies ? (
            <p className="flex items-center gap-2 p-3 pl-5 text-xs text-slate-400">
              <Loader2 className="h-3 w-3 animate-spin text-emerald-500" /> Loading replies…
            </p>
          ) : replies.length === 0 ? (
            <p className="py-1 pl-5 text-xs text-slate-400">No replies yet.</p>
          ) : (
            replies.map((reply) => <CommentItem key={reply._id} comment={reply} entityType={entityType} isChild />)
          )}
        </div>
      )}

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        busy={isDeleting}
        icon={Trash2}
        title="Delete this comment?"
        subtitle="This can’t be undone."
        footer={
          <>
            <button type="button" onClick={() => setConfirmDelete(false)} disabled={isDeleting} className={btn.quiet}>
              Keep comment
            </button>
            <button type="button" onClick={handleDelete} disabled={isDeleting} className={btn.danger}>
              {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete comment
            </button>
          </>
        }
      >
        <p className="line-clamp-3 text-sm text-slate-600 dark:text-slate-300">{comment.content}</p>
      </Dialog>
    </div>
  );
}
