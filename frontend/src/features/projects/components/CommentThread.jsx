/**
 * @file CommentThread.jsx
 * @description Master Discussion & Real-Time Threading Container for Projects, Tasks, and Squads.
 */

import React from 'react';
import { MessageSquare, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useGetCommentsQuery, useCreateCommentMutation } from '../commentsApi.js';
import CommentInput from './CommentInput.jsx';
import CommentItem from './CommentItem.jsx';
import { useAuth } from '../../../hooks/useAuth.js';

export default function CommentThread({
  entityType = 'Task',
  entityId,
  title = 'Discussions & Activity'
}) {
  const { user, isSuperAdmin } = useAuth();

  const { data, isLoading } = useGetCommentsQuery(
    { entityType, entityId },
    { skip: !entityId }
  );

  const [createComment, { isLoading: isPosting }] = useCreateCommentMutation();

  const comments = data?.data || [];

  const handlePostRootComment = async (text) => {
    try {
      await createComment({
        entityType,
        entityId,
        content: text
      }).unwrap();
      toast.success('Comment posted');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to post comment');
    }
  };

  return (
    <div className="space-y-4">
      {/* Thread Header */}
      <div className="flex items-center justify-between pb-1">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-emerald-100 uppercase tracking-wider">
              {title}
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {comments.length} comment{comments.length !== 1 ? 's' : ''} on this {entityType}
            </p>
          </div>
        </div>
      </div>

      {/* Root Comment Authoring Input */}
      <CommentInput
        onSubmit={handlePostRootComment}
        isLoading={isPosting}
        placeholder={`Write a comment or discuss with the team... Use @ to mention teammates`}
        buttonLabel="Post Comment"
      />

      {/* Comments List */}
      <div className="space-y-3 pt-2">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center space-x-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
            <span>Loading discussion...</span>
          </div>
        ) : comments.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#1E382B] space-y-2">
            <MessageSquare className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              No discussions yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-xs mx-auto">
              Start the conversation, clarify requirements, or mention teammates.
            </p>
          </div>
        ) : (
          comments.map((comment) => (
            <CommentItem
              key={comment._id}
              comment={comment}
              currentUserId={user?._id}
              isSuperAdmin={isSuperAdmin}
            />
          ))
        )}
      </div>
    </div>
  );
}
