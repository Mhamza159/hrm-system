/**
 * @file BackButton.jsx
 * @description Top-left "Back" control for pages: returns to the previous in-app screen,
 * or to `fallback` when the page was opened directly (new tab, pasted URL, refresh).
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

export function BackButton({ fallback = '/', label = 'Back' }) {
  const navigate = useNavigate();

  const goBack = () => {
    // history.state.idx is React Router's position in this tab; 0 means nothing in-app to go back to
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(fallback);
  };

  return (
    <button
      type="button"
      onClick={goBack}
      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 dark:hover:bg-[#162820]"
    >
      <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      {label}
    </button>
  );
}
