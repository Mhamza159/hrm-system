/**
 * @file chatParts.jsx
 * @description Shared Internal Chat primitives: motion presets, avatar with live presence,
 * last-seen text, attachment URLs, file helpers. Both the chat stream and the panels use these.
 */

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Users, Hash } from 'lucide-react';
import { usePresence } from '../hooks/useChatRealtime.js';
import { getApiBaseUrl } from '../../../lib/baseApi.js';

export const springs = {
  snappy: { type: 'spring', stiffness: 420, damping: 34 },
  gentle: { type: 'spring', stiffness: 220, damping: 26 },
  panel: { type: 'spring', stiffness: 320, damping: 34 }
};

/** Entrance for a new message: rises a few px; opacity only when reduced motion is on. */
export const useMessageMotion = () => {
  const reduce = useReducedMotion();
  return reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.12 } }
    : { initial: { opacity: 0, y: 8, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: springs.snappy };
};

/** Local uploads come back as "/uploads/chat/x"; prefix the API host when it lives elsewhere. */
export const assetUrl = (url = '') => {
  if (!url.startsWith('/')) return url;
  const base = getApiBaseUrl();
  return base.startsWith('http') ? `${new URL(base).origin}${url}` : url;
};

export const isImage = (a) => (a?.fileType || '').startsWith('image/');
export const formatBytes = (n = 0) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;

export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

const sameDay = (a, b) => a.toDateString() === b.toDateString();

/** "Active now" / "Last seen 5 min ago" / "Last seen yesterday at 18:04" / "Last seen 12 Nov". */
export const formatLastSeen = (iso, isOnline) => {
  if (isOnline) return 'Active now';
  if (!iso) return 'Offline';
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'Last seen just now';
  if (diff < 3600) return `Last seen ${Math.floor(diff / 60)} min ago`;
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay(d, new Date())) return `Last seen today at ${time}`;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return `Last seen yesterday at ${time}`;
  return `Last seen ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
};

export const formatTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Day separator label: Today / Yesterday / Monday / 12 Nov 2026. */
export const formatDay = (iso) => {
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return 'Today';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  if ((now - d) / 86400000 < 7) return d.toLocaleDateString([], { weekday: 'long' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Conversation-list timestamp: 14:05 / Yesterday / Mon / 12/11. */
export const formatListTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return formatTime(iso);
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  if ((now - d) / 86400000 < 7) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
};

const SIZES = { xs: 'w-6 h-6 text-[10px]', sm: 'w-8 h-8 text-xs', md: 'w-10 h-10 text-sm', lg: 'w-14 h-14 text-lg', xl: 'w-20 h-20 text-2xl' };
const DOTS = { xs: 'w-2 h-2', sm: 'w-2.5 h-2.5', md: 'w-3 h-3', lg: 'w-3.5 h-3.5', xl: 'w-4 h-4' };

/** Person avatar with a live presence dot (pass showPresence={false} to hide). */
export function ChatAvatar({ user, size = 'md', showPresence = true }) {
  const { isOnline } = usePresence(user?._id);
  const reduce = useReducedMotion();
  return (
    <span className="relative inline-flex shrink-0">
      {user?.avatar ? (
        <img src={assetUrl(user.avatar)} alt="" className={`${SIZES[size]} rounded-full object-cover`} />
      ) : (
        <span
          aria-hidden="true"
          className={`${SIZES[size]} rounded-full grid place-items-center font-semibold bg-[#00C471]/12 text-[#049856] dark:bg-[#00C471]/15 dark:text-[#3DDC97]`}
        >
          {initials(user?.name)}
        </span>
      )}
      {showPresence && (
        <motion.span
          key={isOnline ? 'on' : 'off'}
          initial={reduce ? false : { scale: 0.4 }}
          animate={{ scale: 1 }}
          transition={springs.snappy}
          className={`absolute -bottom-0.5 -right-0.5 ${DOTS[size]} rounded-full ring-2 ring-white dark:ring-[#111D17] ${
            isOnline ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-[#33473D]'
          }`}
          aria-label={isOnline ? 'Online' : 'Offline'}
        />
      )}
    </span>
  );
}

/** Avatar for a conversation: the other person (direct) or a group / channel glyph. */
export function ConversationAvatar({ conversation, size = 'md' }) {
  if (conversation?.type === 'direct') return <ChatAvatar user={conversation.otherParticipant} size={size} />;
  const Icon = conversation?.type === 'department' ? Hash : Users;
  return (
    <span
      aria-hidden="true"
      className={`${SIZES[size]} shrink-0 rounded-2xl grid place-items-center bg-slate-100 text-slate-600 dark:bg-[#1A3125] dark:text-[#9FC2B0]`}
    >
      <Icon className="w-1/2 h-1/2" />
    </span>
  );
}

/** "Active now" / "Last seen …" line that stays live. */
export function LastSeen({ user, className = '' }) {
  const { isOnline, lastSeenAt } = usePresence(user?._id);
  return (
    <span className={`${isOnline ? 'text-[#049856] dark:text-[#3DDC97]' : 'text-slate-500 dark:text-[#7E9E8F]'} ${className}`}>
      {formatLastSeen(lastSeenAt || user?.lastSeenAt, isOnline)}
    </span>
  );
}

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '😮', '🙏'];

/** Groups raw reactions into [{ emoji, count, mine, userIds }]. */
export const groupReactions = (reactions = [], me) => {
  const map = new Map();
  reactions.forEach((r) => {
    const g = map.get(r.emoji) || { emoji: r.emoji, count: 0, mine: false, userIds: [] };
    g.count += 1;
    g.userIds.push(String(r.userId));
    if (String(r.userId) === String(me)) g.mine = true;
    map.set(r.emoji, g);
  });
  return [...map.values()];
};

export const newClientId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
