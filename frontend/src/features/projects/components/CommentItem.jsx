/**
 * @file CommentItem.jsx
 * @description Threaded Comment Card with In-line 24h Edit, Emoji Reactions, and Reply Tree.
 */

import React, { useState } from 'react';
import {
  MessageSquare,
  Edit2,
  Trash2,
  Smile,
  CornerDownRight,
  Clock,
  Check,
  X,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetCommentsQuery,
  useCreateCommentMutation,
  useUpdateCommentMutation,
  useDeleteCommentMutation,
  useToggleReactionMutation
} from '../commentsApi.js';
import CommentInput from './CommentInput.jsx';

const EMOJI_OPTIONS = ['👍', '❤️', '🎉', '🚀', '👀'];

const formatRelativeTime = (timestamp) => {
  if (!timestamp) return '';
  const now = Date.now();
  const past = new Date(timestamp).getTime();
  const diffSec = Math.floor((now - past) / 1000);

  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString();
};

export default function CommentItem({
  comment,
  currentUserId,
  isSuperAdmin = false,
  isChild = false
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(comment.content || '');
  const [showReplyInput, setShowReplyInput] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const [updateComment, { isLoading: isUpdating }] = useUpdateCommentMutation();
  const [deleteComment, { isLoading: isDeleting }] = useDeleteCommentMutation();
  const [createReply, { isLoading: isReplying }] = useCreateCommentMutation();
  const [toggleReaction] = useToggleReactionMutation();

  // Lazy-load child replies when expanded
  const { data: repliesRes, isLoading: isLoadingReplies } = useGetCommentsQuery(
    {
      entityType: comment.entityType,
      entityId: comment.entityId,
      parentId: comment._id
    },
    { skip: !showReplies || isChild }
  );

  const replies = repliesRes?.data || [];

  const author = comment.authorId || {};
  const isAuthor = String(author._id || author) === String(currentUserId);
  const ageMs = Date.now() - new Date(comment.createdAt).getTime();
  const isWithin24h = ageMs < 24 * 60 * 60 * 1000;
  const canEdit = isAuthor && isWithin24h;
  const canDelete = isAuthor || isSuperAdmin;

  const handleSaveEdit = async () => {
    if (!editContent.trim()) return;
    try {
      await updateComment({
        id: comment._id,
        content: editContent.trim()
      }).unwrap();
      toast.success('Comment updated');
      setIsEditing(false);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to update comment');
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete this comment?')) return;
    try {
      await deleteComment(comment._id).unwrap();
      toast.success('Comment deleted');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to delete comment');
    }
  };

  const handleSendReply = async (replyText) => {
    try {
      await createReply({
        entityType: comment.entityType,
        entityId: comment.entityId,
        parentId: comment._id,
        content: replyText
      }).unwrap();
      toast.success('Reply posted');
      setShowReplyInput(false);
      setShowReplies(true);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to post reply');
    }
  };

  const handleToggleReaction = async (emoji) => {
    try {
      await toggleReaction({ id: comment._id, emoji }).unwrap();
      setShowEmojiPicker(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to toggle reaction');
    }
  };

  const initials = author.name
    ? author.name
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'U';

  return (
    <div className={`space-y-2.5 ${isChild ? 'pl-6 pt-2' : ''}`}>
      <div className="flex space-x-3 p-3.5 rounded-xl border border-slate-200/70 dark:border-[#1E382B] bg-white dark:bg-[#0D1512] transition-colors group">
        {/* Author Avatar */}
        <div className="flex-shrink-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40 flex items-center justify-center text-[11px] font-semibold">
            {initials}
          </div>
        </div>

        {/* Comment Content Area */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Author & Timestamp Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 truncate">
              <span className="text-xs font-semibold text-slate-900 dark:text-emerald-100 truncate">
                {author.name || 'Teammate'}
              </span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center space-x-1">
                <Clock className="w-2.5 h-2.5" />
                <span>{formatRelativeTime(comment.createdAt)}</span>
              </span>
              {comment.isEdited && (
                <span className="text-[10px] text-slate-400 dark:text-slate-500 italic">
                  (edited)
                </span>
              )}
            </div>

            {/* Actions Menu */}
            <div className="flex items-center space-x-1 opacity-80 group-hover:opacity-100 transition-opacity">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-emerald-400 rounded hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                  title="React with emoji"
                >
                  <Smile className="w-3 h-3" />
                </button>
                {showEmojiPicker && (
                  <div className="absolute right-0 top-6 z-20 flex items-center space-x-1 p-1 rounded-lg bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1E382B] shadow-lg animate-in fade-in zoom-in-95">
                    {EMOJI_OPTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => handleToggleReaction(em)}
                        className="p-1 text-xs hover:scale-125 transition-transform"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {canEdit && !isEditing && (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="p-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 rounded hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                  title="Edit comment (within 24 hours)"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
              )}

              {canDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                  title="Delete comment"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Comment Body */}
          {isEditing ? (
            <div className="space-y-2 pt-1">
              <textarea
                rows={2}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg bg-slate-50 dark:bg-[#070D0B] border border-slate-200 dark:border-[#1E382B] text-slate-900 dark:text-emerald-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <div className="flex items-center space-x-1.5 justify-end">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="inline-flex items-center space-x-1 px-2 py-1 text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                >
                  <X className="w-3 h-3" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isUpdating || !editContent.trim()}
                  className="inline-flex items-center space-x-1 px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-md shadow-sm transition-colors"
                >
                  {isUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                  <span>Save</span>
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {comment.content}
            </p>
          )}

          {/* Emoji Reactions Bar */}
          {comment.reactions && comment.reactions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {comment.reactions.map((r) => {
                const hasReacted = (r.users || []).some(
                  (u) => String(u._id || u) === String(currentUserId)
                );
                return (
                  <button
                    key={r.emoji}
                    type="button"
                    onClick={() => handleToggleReaction(r.emoji)}
                    className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                      hasReacted
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-[#111D17] dark:text-slate-400 dark:border-[#1E382B]'
                    }`}
                  >
                    <span>{r.emoji}</span>
                    <span className="font-mono text-[10px]">{r.users?.length || 0}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Footer Controls: Reply Button & View Replies */}
          {!isChild && (
            <div className="flex items-center space-x-3 pt-1 text-[11px]">
              <button
                type="button"
                onClick={() => setShowReplyInput(!showReplyInput)}
                className="inline-flex items-center space-x-1 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 font-medium transition-colors"
              >
                <CornerDownRight className="w-3 h-3" />
                <span>Reply</span>
              </button>

              {(comment.replyCount > 0 || replies.length > 0) && (
                <button
                  type="button"
                  onClick={() => setShowReplies(!showReplies)}
                  className="inline-flex items-center space-x-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>
                    {showReplies
                      ? 'Hide replies'
                      : `View ${comment.replyCount || replies.length} repl${(comment.replyCount || replies.length) === 1 ? 'y' : 'ies'}`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Reply Input */}
      {showReplyInput && !isChild && (
        <div className="pl-6 pt-1 animate-in fade-in duration-150">
          <CommentInput
            onSubmit={handleSendReply}
            isLoading={isReplying}
            placeholder={`Reply to ${author.name || 'comment'}...`}
            buttonLabel="Post Reply"
            autoFocus={true}
            onCancel={() => setShowReplyInput(false)}
          />
        </div>
      )}

      {/* Nested Replies Thread */}
      {showReplies && !isChild && (
        <div className="border-l-2 border-slate-200 dark:border-[#1A2E24] ml-3.5 space-y-2">
          {isLoadingReplies ? (
            <div className="p-3 text-xs text-slate-400 flex items-center space-x-2 pl-6">
              <Loader2 className="w-3 h-3 animate-spin text-emerald-500" />
              <span>Loading replies...</span>
            </div>
          ) : replies.length === 0 ? (
            <p className="text-xs text-slate-400 pl-6 py-1">No replies yet.</p>
          ) : (
            replies.map((reply) => (
              <CommentItem
                key={reply._id}
                comment={reply}
                currentUserId={currentUserId}
                isSuperAdmin={isSuperAdmin}
                isChild={true}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
