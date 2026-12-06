/**
 * @file UnansweredAnswerModal.jsx
 * @description HR answers (or re-answers) a question an employee sent from the assistant.
 * The answer lands in the employee's chat; sharing it as an FAQ is opt-in because answers can be personal.
 */

import React, { useEffect, useState } from 'react';
import { Bell, MessageSquareReply } from 'lucide-react';
import { toast } from 'sonner';
import { useAnswerUnansweredQuestionMutation } from '../chatbotApi.js';
import { Avatar, Dialog, Field, btn, textareaCls } from '../../../components/common/kit.jsx';
import { timeAgo } from '../../projects/components/reportKit.jsx';

const MIN = 2;
const MAX = 2000;

export const UnansweredAnswerModal = ({ isOpen, questionItem, onClose }) => {
  const [answer, setAnswer] = useState('');
  const [shareAsFaq, setShareAsFaq] = useState(false);
  const [error, setError] = useState('');
  const [send, { isLoading }] = useAnswerUnansweredQuestionMutation();

  useEffect(() => {
    if (!questionItem) return;
    setAnswer(questionItem.answer || '');
    setShareAsFaq(Boolean(questionItem.shareAsFaq));
    setError('');
  }, [questionItem]);

  const q = questionItem;
  const who = q?.employeeId?.name || q?.userId?.name || 'Employee';
  const editing = q?.status === 'Answered';
  const len = answer.trim().length;

  const submit = async (e) => {
    e.preventDefault();
    if (len < MIN) return setError('Write an answer first.');
    try {
      await send({ id: q._id, answer: answer.trim(), shareAsFaq }).unwrap();
      toast.success(editing ? 'Answer updated. The employee was notified.' : `Answer sent to ${who}.`);
      onClose();
    } catch (err) {
      setError(err?.data?.message || err?.message || 'Could not send the answer.');
    }
  };

  return (
    <Dialog
      open={Boolean(isOpen && q)}
      onClose={onClose}
      busy={isLoading}
      title={editing ? 'Edit answer' : 'Answer question'}
      subtitle={`Question from ${who}`}
      icon={MessageSquareReply}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="answer-question-form" className={btn.primary} disabled={isLoading || len < MIN || answer.length > MAX}>
            {isLoading ? 'Sending…' : editing ? 'Update answer' : 'Send answer'}
          </button>
        </>
      }
    >
      {q && (
        <form id="answer-question-form" onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1A3125] dark:bg-[#0A110D]">
            <div className="flex items-center gap-3">
              <Avatar name={who} src={q.employeeId?.avatar} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{who}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {[q.employeeId?.employeeCode, `asked ${timeAgo(q.createdAt)}`].filter(Boolean).join(' · ')}
                  {q.userLanguage === 'ur-roman' && ' · Roman Urdu'}
                </p>
              </div>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-100">{q.question}</p>
          </section>

          <Field
            label="Your answer"
            htmlFor="uq-answer"
            error={error || null}
            hint={q.userLanguage === 'ur-roman' ? 'They asked in Roman Urdu. Answer in whichever language reads best for them.' : null}
          >
            <textarea
              id="uq-answer"
              rows={8}
              maxLength={MAX}
              className={textareaCls}
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                if (error) setError('');
              }}
              placeholder="Write a clear, complete answer."
              aria-describedby="uq-count"
            />
          </Field>
          <p id="uq-count" className="-mt-3 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {answer.length.toLocaleString()} / {MAX.toLocaleString()}
          </p>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40 dark:border-[#1A3125]">
            <input
              type="checkbox"
              checked={shareAsFaq}
              onChange={(e) => setShareAsFaq(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#00C471]"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">Let the assistant reuse this answer for everyone</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">Leave off for personal answers.</span>
            </span>
          </label>

          <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            Your answer is posted in the employee's chat and they get a notification.
          </p>
        </form>
      )}
    </Dialog>
  );
};

export default UnansweredAnswerModal;
