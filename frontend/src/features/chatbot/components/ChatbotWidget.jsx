/**
 * @file ChatbotWidget.jsx
 * @description Floating HR assistant: a launcher in the bottom-right corner that opens a compact
 * chat panel. It continues the latest conversation and shares every piece with the full-screen page.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Bot, Maximize2, MessageSquarePlus, X } from 'lucide-react';
import { useGetAssistantCapabilitiesQuery, useGetChatThreadsQuery } from '../chatbotApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { useSafeMotion } from '../../../lib/motion.js';
import { AiStatusPill, Composer, EmptyChat, MessageList, useAssistantChat } from './assistantParts.jsx';

const headBtn = 'grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:text-slate-400 dark:hover:bg-[#13221B] dark:hover:text-slate-100 cursor-pointer';

const SIZE = 56; // launcher diameter
const MARGIN = 16;
const DRAG_THRESHOLD = 5; // px moved before a press counts as a drag, not a click
const STORE_KEY = 'hrm.assistantLauncher';

const clamp = (p) => ({
  x: Math.min(Math.max(MARGIN, p.x), window.innerWidth - SIZE - MARGIN),
  y: Math.min(Math.max(MARGIN, p.y), window.innerHeight - SIZE - MARGIN)
});
const defaultPos = () => ({ x: window.innerWidth - SIZE - 24, y: window.innerHeight - SIZE - 24 });
const loadPos = () => {
  try {
    const p = JSON.parse(localStorage.getItem(STORE_KEY));
    // Stored as viewport fractions so the spot survives a window resize
    if (p && Number.isFinite(p.fx) && Number.isFinite(p.fy)) return clamp({ x: p.fx * window.innerWidth, y: p.fy * window.innerHeight });
  } catch {
    // corrupt value: fall back to the corner
  }
  return clamp(defaultPos());
};

/** Opens the panel on whichever side of the launcher has room */
const panelStyle = (pos) => {
  const w = Math.min(400, window.innerWidth - 2 * MARGIN);
  const below = pos.y + SIZE / 2 < window.innerHeight / 2;
  const left = pos.x + SIZE / 2 < window.innerWidth / 2 ? pos.x : pos.x + SIZE - w;
  const room = below ? window.innerHeight - (pos.y + SIZE + 12) - MARGIN : pos.y - 12 - MARGIN;
  return {
    width: w,
    height: Math.max(320, Math.min(600, room)),
    left: Math.min(Math.max(MARGIN, left), window.innerWidth - w - MARGIN),
    ...(below ? { top: pos.y + SIZE + 12 } : { bottom: window.innerHeight - pos.y + 12 })
  };
};

function WidgetPanel({ caps, onClose, pos }) {
  const navigate = useNavigate();
  const motionProps = useSafeMotion();
  const { data: threadsRes, isLoading } = useGetChatThreadsQuery({});
  // undefined: follow the latest thread; null: the user started a new chat
  const [picked, setPicked] = useState(undefined);
  const threadId = picked === undefined ? threadsRes?.data?.items?.[0]?._id || null : picked;
  const onThreadCreated = useCallback((id) => setPicked(id), []);
  const chat = useAssistantChat({ threadId, onThreadCreated });

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div
      {...motionProps}
      role="dialog"
      aria-label="HR Assistant"
      data-testid="chatbot-window"
      style={panelStyle(pos)}
      className="fixed z-[90] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:right-6 dark:border-[#1A3125] dark:bg-[#0A110D]"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 dark:border-[#1A3125] dark:bg-[#111D17]">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300" aria-hidden="true">
          <Bot className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-white">HR Assistant</h2>
          {caps && <AiStatusPill ai={caps.ai} />}
        </div>
        <button type="button" className={headBtn} aria-label="New chat" title="New chat" onClick={() => setPicked(null)}>
          <MessageSquarePlus className="h-4 w-4" />
        </button>
        <button type="button" className={headBtn} aria-label="Open full screen" title="Open full screen" onClick={() => navigate(threadId ? `/assistant?thread=${threadId}` : '/assistant')}>
          <Maximize2 className="h-4 w-4" />
        </button>
        <button type="button" className={headBtn} aria-label="Close assistant" title="Close" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {isLoading || chat.loading ? (
          <div className="space-y-3" aria-label="Loading conversation">
            {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]" />)}
          </div>
        ) : (
          <MessageList chat={chat} className="space-y-5">
            {!chat.messages.length && <EmptyChat compact capabilities={caps} onPick={chat.send} disabled={chat.sending} />}
          </MessageList>
        )}
      </div>

      <div className="shrink-0 border-t border-slate-100 p-3 dark:border-[#1A3125]">
        <Composer onSend={chat.send} sending={chat.sending} autoFocus testIds={{ input: 'chatbot-input', send: 'chatbot-send-btn' }} />
      </div>
    </motion.div>
  );
}

export const ChatbotWidget = () => {
  const user = useSelector((s) => s.auth.user);
  // The widget mounts outside AbilityProvider (App.jsx), where can() always says no; canScope reads the store
  const { canScope } = usePermission();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const allowed = !!user && canScope('chatbot.use', 'own');
  const { data: capsRes } = useGetAssistantCapabilitiesQuery(undefined, { skip: !allowed });
  const caps = capsRes?.data;
  const close = useCallback(() => setOpen(false), []);
  const [pos, setPos] = useState(loadPos);
  const drag = useRef(null);

  useEffect(() => {
    const onResize = () => setPos((p) => clamp(p));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const save = (p) => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ fx: p.x / window.innerWidth, fy: p.y / window.innerHeight }));
    } catch {
      // private mode: position just isn't remembered
    }
  };
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    drag.current = { startX: e.clientX, startY: e.clientY, origin: pos, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    setPos(clamp({ x: d.origin.x + dx, y: d.origin.y + dy }));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) save(pos);
    else setOpen((v) => !v);
  };
  // Keyboard users can move it too: arrows nudge, Home puts it back in the corner
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 80 : 24;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta && e.key !== 'Home') return;
    e.preventDefault();
    const next = e.key === 'Home' ? clamp(defaultPos()) : clamp({ x: pos.x + delta[0], y: pos.y + delta[1] });
    setPos(next);
    save(next);
  };

  if (!allowed || caps?.enabled === false || pathname.startsWith('/assistant')) return null;

  return (
    <>
      <AnimatePresence>{open && <WidgetPanel caps={caps} onClose={close} pos={pos} />}</AnimatePresence>
      <button
        type="button"
        data-testid="chatbot-launcher-btn"
        aria-label={open ? 'Close HR assistant' : 'Open HR assistant (drag or use arrow keys to move)'}
        title="Drag to move"
        aria-expanded={open}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKeyDown}
        onClick={(e) => e.detail === 0 && setOpen((v) => !v)}
        style={{ left: pos.x, top: pos.y, touchAction: 'none' }}
        className="fixed z-[90] grid h-14 w-14 select-none place-items-center rounded-full bg-[#00C471] text-white shadow-lg shadow-emerald-900/20 transition-colors hover:bg-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0A110D] cursor-grab active:cursor-grabbing"
      >
        {open ? <X className="h-6 w-6" /> : <Bot className="h-6 w-6" />}
      </button>
    </>
  );
};
