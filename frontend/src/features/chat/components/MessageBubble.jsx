/**
 * @file MessageBubble.jsx
 * @description One row of the message stream: bubble, reply quote, attachments, meta (time, edited,
 * delivery status), reactions and the hover / long-press action toolbar. Memoised: every prop is a
 * primitive or a reference that immer keeps stable, so a new message re-renders only its own row.
 */

import React, { memo, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check, CheckCheck, Clock, Copy, CornerUpLeft, Download, FileText, MoreHorizontal, Pencil, RotateCw, Trash2
} from 'lucide-react';
import {
  ChatAvatar, QUICK_REACTIONS, assetUrl, formatBytes, formatTime, groupReactions, isImage, useMessageMotion
} from './chatParts.jsx';

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50';
const toolBtn = `grid h-7 w-7 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#9FC2B0] dark:hover:bg-[#1A3125] dark:hover:text-white cursor-pointer ${ring}`;

/** Centered one-line event ("Ali added Sara"), never a bubble. */
const SystemLine = ({ message }) => (
  <div id={`msg-${message._id}`} className="my-3 flex justify-center px-6">
    <p className="max-w-md text-center text-[11px] text-slate-500 dark:text-[#7E9E8F]">
      {message.content} <span className="opacity-70">· {formatTime(message.createdAt)}</span>
    </p>
  </div>
);

/** Ticks for my messages. On the solid brand bubble "read" is the bright double tick. */
function Status({ status, seenBy, isGroup, onToggleSeen }) {
  if (status === 'pending') return <Clock className="h-3 w-3" aria-label="Sending" />;
  if (status === 'failed') return null;
  const Icon = status === 'read' ? CheckCheck : Check;
  const icon = <Icon className={`h-3.5 w-3.5 ${status === 'read' ? 'text-white' : 'opacity-70'}`} aria-label={status === 'read' ? 'Read' : 'Sent'} />;
  if (!isGroup) return icon;
  const seen = `Seen by ${seenBy}`;
  return (
    <button type="button" title={seen} aria-label={seen} onClick={onToggleSeen} className={`inline-flex rounded cursor-pointer ${ring}`}>
      {icon}
    </button>
  );
}

function Attachments({ attachments, mine }) {
  const images = attachments.filter(isImage);
  const files = attachments.filter((a) => !isImage(a));
  return (
    <div className="space-y-1.5">
      {images.length > 0 && (
        <div className={`grid gap-1 ${images.length > 1 ? 'grid-cols-2' : ''}`}>
          {images.map((a) => (
            <a key={a.url} href={assetUrl(a.url)} target="_blank" rel="noreferrer" className={`block overflow-hidden rounded-xl ${ring}`}>
              <img src={assetUrl(a.url)} alt={a.fileName || 'Image'} loading="lazy" className="max-h-72 w-full object-cover" />
            </a>
          ))}
        </div>
      )}
      {files.map((a) => (
        <a
          key={a.url}
          href={assetUrl(a.url)}
          target="_blank"
          rel="noreferrer"
          download={a.fileName}
          className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${ring} ${
            mine ? 'bg-white/15 hover:bg-white/25' : 'bg-slate-50 hover:bg-slate-100 dark:bg-[#0A110D] dark:hover:bg-[#1A3125]'
          }`}
        >
          <FileText className="h-5 w-5 shrink-0 opacity-80" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{a.fileName || 'Attachment'}</span>
            <span className="block text-[11px] opacity-70">{formatBytes(a.fileSize)}</span>
          </span>
          <Download className="h-4 w-4 shrink-0 opacity-70" />
        </a>
      ))}
    </div>
  );
}

function MessageBubbleImpl({
  message: m, mine, firstInRun, lastInRun, isGroup, sender, status, seenBy, highlighted, animateIn,
  canEdit, canDelete, me, nameOf, actions
}) {
  const motionProps = useMessageMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSeen, setShowSeen] = useState(false);
  const press = useRef(null);
  const row = useRef(null);

  // A tap anywhere else closes a toolbar opened by touch
  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => !row.current?.contains(e.target) && setMenuOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  if (m.messageType === 'system') return <SystemLine message={m} />;

  const deleted = m.isDeleted;
  const live = !deleted && !m._pending;
  const showSender = isGroup && !mine && firstInRun;
  const who = sender || { _id: m.senderId, name: m.senderName, avatar: m.senderAvatar };
  const reactions = deleted ? [] : groupReactions(m.reactions, me);

  // Long-press opens the toolbar on touch screens
  const onPointerDown = (e) => {
    if (e.pointerType !== 'touch' || !live) return;
    press.current = setTimeout(() => setMenuOpen(true), 450);
  };
  const cancelPress = () => clearTimeout(press.current);

  const tail = lastInRun ? (mine ? 'rounded-br-md' : 'rounded-bl-md') : '';
  const bubbleCls = deleted
    ? 'border border-dashed border-slate-300 bg-transparent text-slate-500 italic dark:border-[#1A3125] dark:text-[#7E9E8F]'
    : mine
      ? `bg-[#00C471] text-white ${m._failed ? 'opacity-80' : ''}`
      : 'border border-slate-200 bg-white text-slate-900 dark:border-[#1A3125] dark:bg-[#13221B] dark:text-[#F8FAFC]';
  const hasText = deleted || Boolean(m.content);
  const metaWidth = 44 + (m.editedAt && !deleted ? 34 : 0) + (mine && !deleted ? 20 : 0);
  const metaCls = deleted || !mine ? 'text-slate-400 dark:text-[#7E9E8F]' : 'text-white/80';

  return (
    <motion.div
      ref={row}
      id={`msg-${m._id}`}
      initial={animateIn ? motionProps.initial : false}
      animate={motionProps.animate}
      transition={motionProps.transition}
      className={`group relative flex gap-2 px-4 sm:px-6 ${firstInRun ? 'mt-3' : 'mt-0.5'} ${mine ? 'flex-row-reverse' : ''}`}
      onPointerDown={onPointerDown}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => live && e.nativeEvent.pointerType === 'touch' && e.preventDefault()}
      onMouseLeave={() => setMenuOpen(false)}
    >
      {isGroup && !mine && (
        <div className="w-8 shrink-0">
          {firstInRun && (
            <button type="button" onClick={() => actions.openProfile(String(m.senderId))} aria-label={`View ${who.name}'s profile`} className={`rounded-full cursor-pointer ${ring}`}>
              <ChatAvatar user={who} size="sm" showPresence={false} />
            </button>
          )}
        </div>
      )}

      <div className={`flex min-w-0 max-w-[78%] flex-col sm:max-w-[68%] ${mine ? 'items-end' : 'items-start'}`}>
        {showSender && (
          <button type="button" onClick={() => actions.openProfile(String(m.senderId))} className={`mb-0.5 ml-1 rounded text-xs font-semibold text-slate-700 hover:underline dark:text-[#CBD5E1] cursor-pointer ${ring}`}>
            {who.name}
          </button>
        )}

        <div
          className={`relative rounded-[18px] px-3 py-2 text-[14px] leading-relaxed transition-shadow duration-500 ${tail} ${bubbleCls} ${
            highlighted ? 'ring-2 ring-amber-400/80 ring-offset-2 ring-offset-slate-50 dark:ring-offset-[#0A110D]' : ''
          }`}
        >
          {!deleted && m.replyTo && (
            <button
              type="button"
              onClick={() => actions.jumpTo(m.replyTo._id)}
              className={`mb-1.5 block w-full rounded-lg border-l-[3px] px-2 py-1 text-left text-xs cursor-pointer ${ring} ${
                mine ? 'border-white/70 bg-white/15 text-white/90' : 'border-[#00C471] bg-slate-50 text-slate-600 dark:bg-[#0A110D] dark:text-[#CBD5E1]'
              }`}
            >
              <span className="block font-semibold">{m.replyTo.senderName}</span>
              <span className="line-clamp-2 opacity-90">
                {m.replyTo.isDeleted ? 'This message was deleted' : m.replyTo.content || (m.replyTo.hasAttachment ? 'Attachment' : '')}
              </span>
            </button>
          )}

          {deleted ? (
            <span className="text-[13px]">
              This message was deleted
              <span aria-hidden="true" className="inline-block" style={{ width: metaWidth }} />
            </span>
          ) : (
            <>
              {m.attachments?.length > 0 && <Attachments attachments={m.attachments} mine={mine} />}
              {m.content && (
                <p className={`whitespace-pre-wrap break-words ${m.attachments?.length ? 'mt-1.5' : ''}`}>
                  {m.content}
                  <span aria-hidden="true" className="inline-block" style={{ width: metaWidth }} />
                </p>
              )}
            </>
          )}

          {/* Meta sits in the last text line's free space (the spacer above reserves it) */}
          <span className={`${hasText ? 'absolute bottom-1.5 right-3' : 'mt-1 flex justify-end'} inline-flex items-center gap-1 text-[10.5px] leading-none ${metaCls}`}>
            {m.editedAt && !deleted && <span>edited</span>}
            <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
            {mine && !deleted && <Status status={status} seenBy={seenBy} isGroup={isGroup} onToggleSeen={() => setShowSeen((v) => !v)} />}
          </span>
        </div>

        {status === 'failed' && (
          <button type="button" onClick={() => actions.retry(m)} className={`mt-1 inline-flex items-center gap-1 rounded text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400 cursor-pointer ${ring}`}>
            <RotateCw className="h-3 w-3" /> Not sent · Retry
          </button>
        )}
        {showSeen && isGroup && mine && status !== 'pending' && status !== 'failed' && (
          <span className="mt-0.5 text-[11px] text-slate-500 dark:text-[#7E9E8F]">Seen by {seenBy}</span>
        )}

        {reactions.length > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${mine ? 'justify-end' : ''}`}>
            {reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => actions.react(m._id, r.emoji)}
                title={r.userIds.map(nameOf).join(', ')}
                aria-label={`${r.emoji} ${r.count}, ${r.mine ? 'remove your reaction' : 'react'}`}
                aria-pressed={r.mine}
                className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs cursor-pointer transition-colors ${ring} ${
                  r.mine
                    ? 'border-[#00C471]/50 bg-[#00C471]/15 text-[#049856] dark:text-[#3DDC97]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-[#CBD5E1] dark:hover:bg-[#13221B]'
                }`}
              >
                <span>{r.emoji}</span>
                <span className="font-medium tabular-nums">{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {live && (
        <>
          {/* Toolbar: hover on desktop, focus-within for keyboard, the … button or long-press on touch */}
          <div
            role="toolbar"
            aria-label="Message actions"
            className={`absolute -top-4 z-20 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-md transition-opacity duration-150 dark:border-[#1A3125] dark:bg-[#111D17] ${
              mine ? 'right-4 sm:right-6' : isGroup ? 'left-14 sm:left-16' : 'left-4 sm:left-6'
            } ${
              menuOpen
                ? 'opacity-100'
                : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 [@media(hover:none)]:hidden'
            }`}
          >
            {QUICK_REACTIONS.map((e) => (
              <button key={e} type="button" aria-label={`React ${e}`} onClick={() => { actions.react(m._id, e); setMenuOpen(false); }} className={`${toolBtn} text-sm`}>
                {e}
              </button>
            ))}
            <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-[#1A3125]" />
            <button type="button" aria-label="Reply" title="Reply" onClick={() => { actions.reply(m); setMenuOpen(false); }} className={toolBtn}>
              <CornerUpLeft className="h-3.5 w-3.5" />
            </button>
            {m.content && (
              <button type="button" aria-label="Copy text" title="Copy" onClick={() => { actions.copy(m.content); setMenuOpen(false); }} className={toolBtn}>
                <Copy className="h-3.5 w-3.5" />
              </button>
            )}
            {canEdit && (
              <button type="button" aria-label="Edit message" title="Edit" onClick={() => { actions.edit(m); setMenuOpen(false); }} className={toolBtn}>
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {canDelete && (
              <button type="button" aria-label="Delete message" title="Delete" onClick={() => { actions.remove(m); setMenuOpen(false); }} className={`${toolBtn} hover:text-rose-600`}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {!menuOpen && (
            <button
              type="button"
              aria-label="Message actions"
              onClick={() => setMenuOpen(true)}
              className={`hidden h-7 w-7 shrink-0 place-items-center self-center rounded-md text-slate-400 [@media(hover:none)]:grid cursor-pointer ${ring}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          )}
        </>
      )}
    </motion.div>
  );
}

export const MessageBubble = memo(MessageBubbleImpl);
