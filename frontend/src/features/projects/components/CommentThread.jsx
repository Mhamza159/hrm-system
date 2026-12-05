/**
 * @file CommentThread.jsx
 * @description Discussion thread for a project, task or team: post, reply, react, edit and delete,
 * each shown only to people the backend would allow.
 */

import React from 'react';
import { MessageSquare, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useGetCommentsQuery, useCreateCommentMutation } from '../commentsApi.js';
import CommentInput from './CommentInput.jsx';
import CommentItem from './CommentItem.jsx';
import { useProjectAccess } from './projectParts.jsx';
import { StaggerList, StaggerItem } from '../../../components/common/kit.jsx';

export default function CommentThread({ entityType = 'Task', entityId, title = 'Comments' }) {
  const { canComment } = useProjectAccess();
  const { data, isLoading } = useGetCommentsQuery({ entityType, entityId }, { skip: !entityId });
  const [createComment, { isLoading: isPosting }] = useCreateCommentMutation();
  const comments = data?.data || [];

  const handlePost = async (text) => {
    try {
      await createComment({ entityType, entityId, content: text }).unwrap();
      return true;
    } catch (err) {
      toast.error(err?.data?.message || 'Could not post your comment. Try again.');
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
          <MessageSquare className="h-4 w-4" />
        </span>
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {comments.length} comment{comments.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {canComment && <CommentInput onSubmit={handlePost} isLoading={isPosting} placeholder="Write a comment… (Ctrl+Enter to post)" buttonLabel="Post comment" />}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading comments…
        </div>
      ) : comments.length === 0 ? (
        <div className="space-y-1 rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-[#1A3125]">
          <MessageSquare className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">No comments yet</p>
          <p className="mx-auto max-w-xs text-xs text-slate-400">{canComment ? 'Ask a question or share an update to start the conversation.' : 'Comments from the team will appear here.'}</p>
        </div>
      ) : (
        <StaggerList className="space-y-3">
          {comments.map((comment) => (
            <StaggerItem key={comment._id}>
              <CommentItem comment={comment} entityType={entityType} />
            </StaggerItem>
          ))}
        </StaggerList>
      )}
    </div>
  );
}
