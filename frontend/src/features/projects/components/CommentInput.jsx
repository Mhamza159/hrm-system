/**
 * @file CommentInput.jsx
 * @description Rich input field for Comments & Threaded Replies with Emoji shortcut and @Mention hints.
 */

import React, { useState } from 'react';
import { Send, Smile, AtSign, Loader2 } from 'lucide-react';

const COMMON_EMOJIS = ['👍', '❤️', '🎉', '🚀', '👀'];

export default function CommentInput({
  onSubmit,
  isLoading = false,
  placeholder = 'Add a comment or @mention a teammate... (Ctrl+Enter to post)',
  buttonLabel = 'Post Comment',
  autoFocus = false,
  onCancel = null
}) {
  const [content, setContent] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (!content.trim() || isLoading) return;
    onSubmit(content.trim());
    setContent('');
    setShowEmojis(false);
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleInsertEmoji = (emoji) => {
    setContent((prev) => `${prev} ${emoji} `);
    setShowEmojis(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="relative rounded-xl border border-slate-200 dark:border-[#1E382B] bg-white dark:bg-[#070D0B] focus-within:ring-1 focus-within:ring-emerald-500 focus-within:border-emerald-500 transition-all overflow-hidden">
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          maxLength={4000}
          className="w-full p-3 text-xs bg-transparent text-slate-900 dark:text-emerald-100 placeholder:text-slate-400 focus:outline-none resize-none"
        />

        {/* Toolbar & Actions */}
        <div className="flex items-center justify-between px-3 py-2 bg-slate-50/70 dark:bg-[#0D1512] border-t border-slate-100 dark:border-[#182B22]">
          <div className="flex items-center space-x-1.5 relative">
            <button
              type="button"
              onClick={() => setShowEmojis(!showEmojis)}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-emerald-400 rounded-md hover:bg-slate-200/50 dark:hover:bg-[#16271F] transition-colors"
              title="Insert emoji"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>

            {showEmojis && (
              <div className="absolute left-0 bottom-8 z-20 flex items-center space-x-1 p-1.5 rounded-lg bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1E382B] shadow-lg animate-in fade-in zoom-in-95">
                {COMMON_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleInsertEmoji(emoji)}
                    className="p-1 text-sm hover:scale-125 transition-transform"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setContent((prev) => `${prev} @`)}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-emerald-400 rounded-md hover:bg-slate-200/50 dark:hover:bg-[#16271F] transition-colors"
              title="Mention teammate"
            >
              <AtSign className="w-3.5 h-3.5" />
            </button>

            <span className="text-[10px] text-slate-400 font-mono pl-1">
              {content.length}/4000
            </span>
          </div>

          <div className="flex items-center space-x-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-2.5 py-1 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              disabled={isLoading || !content.trim()}
              className="inline-flex items-center space-x-1 px-3 py-1 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors"
            >
              {isLoading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
              <span>{buttonLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
