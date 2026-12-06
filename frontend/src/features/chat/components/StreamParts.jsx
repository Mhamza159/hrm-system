/**
 * @file StreamParts.jsx
 * @description Small leaf pieces of the message stream. Typing and presence subscribe here, in the
 * leaves, so a peer typing or coming online never re-renders the stream itself.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { usePresence, useTypingUsers } from '../hooks/useChatRealtime.js';
import { LastSeen } from './chatParts.jsx';

const firstName = (name = '') => name.split(/\s+/)[0] || name;

const typingLabel = (names) => {
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names[0]} and ${names.length - 1} others are typing…`;
};

const useOthersTyping = (conversationId, me) => useTypingUsers(conversationId).filter((u) => u !== String(me));

function PresenceProbe({ id, report }) {
  const { isOnline } = usePresence(id);
  useEffect(() => {
    report(id, isOnline);
    return () => report(id, false);
  }, [id, isOnline, report]);
  return null;
}

/** Live count of online people among `ids` (one presence subscription per id, no re-render upstream). */
function OnlineCount({ ids }) {
  const [online, setOnline] = useState(() => new Set());
  const report = useCallback(
    (id, on) =>
      setOnline((s) => {
        if (s.has(id) === on) return s;
        const next = new Set(s);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    []
  );
  return (
    <>
      {ids.map((id) => <PresenceProbe key={id} id={id} report={report} />)}
      {online.size}
    </>
  );
}

/** Header subtitle: typing… / last seen (direct) / members · online (group). */
export function HeaderStatus({ conversation, me, nameOf }) {
  const typing = useOthersTyping(conversation._id, me);
  const direct = conversation.type === 'direct';
  if (typing.length) {
    return (
      <span className="text-[#049856] dark:text-[#3DDC97]">
        {direct ? 'typing…' : typingLabel(typing.map((u) => firstName(nameOf(u))))}
      </span>
    );
  }
  if (direct) return <LastSeen user={conversation.otherParticipant} />;
  const members = conversation.participants || [];
  const others = members.map((p) => String(p._id)).filter((id) => id !== String(me));
  return (
    <span className="text-slate-500 dark:text-[#7E9E8F]">
      {members.length} {members.length === 1 ? 'member' : 'members'} · <OnlineCount ids={others} /> online
    </span>
  );
}

/** Three bouncing dots in a bubble at the bottom of the stream (names shown in groups). */
export function TypingBubble({ conversationId, me, nameOf, isGroup }) {
  const typing = useOthersTyping(conversationId, me);
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {typing.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: reduce ? 0 : 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="mt-3 flex items-center gap-2 px-4 sm:px-6"
          aria-label={typingLabel(typing.map((u) => firstName(nameOf(u))))}
        >
          <span className="inline-flex h-8 items-center gap-1 rounded-[18px] rounded-bl-md border border-slate-200 bg-white px-3.5 dark:border-[#1A3125] dark:bg-[#13221B]">
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-[#7E9E8F]"
                animate={reduce ? undefined : { y: [0, -3, 0] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: 'easeInOut' }}
              />
            ))}
          </span>
          {isGroup && (
            <span className="text-xs text-slate-500 dark:text-[#7E9E8F]">{typingLabel(typing.map((u) => firstName(nameOf(u))))}</span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** One day of messages with a sticky date pill that hands over to the next day's pill. */
export function DaySection({ label, children }) {
  return (
    <section aria-label={label}>
      <div className="pointer-events-none sticky top-2 z-10 my-3 flex justify-center">
        <span className="rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-sm backdrop-blur dark:border-[#1A3125] dark:bg-[#111D17]/90 dark:text-[#CBD5E1]">
          {label}
        </span>
      </div>
      {children}
    </section>
  );
}

export function UnreadDivider() {
  return (
    <div className="mb-1 mt-4 flex items-center gap-3 px-4 sm:px-6" role="separator" aria-label="Unread messages">
      <span className="h-px flex-1 bg-[#00C471]/40" />
      <span className="text-[11px] font-semibold text-[#049856] dark:text-[#3DDC97]">Unread messages</span>
      <span className="h-px flex-1 bg-[#00C471]/40" />
    </div>
  );
}
