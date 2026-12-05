/**
 * @file CommentInput.jsx
 * @description Comment / reply box with quick emoji and @mention helpers. Ctrl+Enter posts.
 * The text is cleared only after onSubmit succeeds (onSubmit may return false or throw).
 */

import React, { useState } from 'react';
import { Send, Smile, AtSign, Loader2 } from 'lucide-react';
import { btn } from '../../../components/common/kit.jsx';

const COMMON_EMOJIS = ['👍', '❤️', '🎉', '🚀', '👀'];
const toolBtn = 'grid h-7 w-7 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-emerald-300 cursor-pointer';

export default function CommentInput({ onSubmit, isLoading = false, placeholder = 'Write a comment… (Ctrl+Enter to post)', buttonLabel = 'Post comment', autoFocus = false, onCancel = null }) {
  const [content, setContent] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!content.trim() || isLoading) return;
    try {
      const ok = await onSubmit(content.trim());
      if (ok !== false) {
        setContent('');
        setShowEmojis(false);
      }
    } catch {
      // the caller already reported the error; keep the text so it isn't lost
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:border-[#00C471] focus-within:ring-2 focus-within:ring-[#00C471]/30 dark:border-[#1A3125] dark:bg-[#0A110D]">
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          autoFocus={autoFocus}
          maxLength={4000}
          className="w-full resize-none bg-transparent p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
        />
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-2 py-1.5 dark:border-[#1A3125] dark:bg-[#111D17]">
          <div className="relative flex items-center gap-1">
            <button type="button" onClick={() => setShowEmojis((v) => !v)} className={toolBtn} title="Insert emoji" aria-label="Insert emoji" aria-expanded={showEmojis}>
              <Smile className="h-3.5 w-3.5" />
            </button>
            {showEmojis && (
              <div className="absolute bottom-8 left-0 z-20 flex gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg dark:border-[#1A3125] dark:bg-[#111D17]">
                {COMMON_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setContent((prev) => `${prev} ${emoji} `);
                      setShowEmojis(false);
                    }}
                    className="rounded p-1 text-sm hover:bg-slate-100 dark:hover:bg-[#1A3125]"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setContent((prev) => `${prev} @`)} className={toolBtn} title="Mention a teammate" aria-label="Mention a teammate">
              <AtSign className="h-3.5 w-3.5" />
            </button>
            <span className="pl-1 font-mono text-[10px] text-slate-400">{content.length}/4000</span>
          </div>
          <div className="flex items-center gap-1.5">
            {onCancel && (
              <button type="button" onClick={onCancel} className={btn.ghost}>
                Cancel
              </button>
            )}
            <button type="submit" disabled={isLoading || !content.trim()} className={`${btn.primary} h-8 px-3`}>
              {isLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
              {buttonLabel}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
