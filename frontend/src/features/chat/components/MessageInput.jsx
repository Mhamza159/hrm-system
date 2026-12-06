/**
 * @file MessageInput.jsx
 * @description The composer. All typing state lives here, so a keystroke never re-renders the
 * stream. Sends are optimistic (the bubble appears at once); attachments upload first and are
 * sent with the message. Also handles reply, edit mode, paste-to-attach and a small emoji picker.
 */

import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { CornerUpLeft, FileText, Loader2, Paperclip, Pencil, SendHorizontal, Smile, X } from 'lucide-react';
import { useEditMessageMutation, useSendMessageMutation, useUploadAttachmentMutation } from '../chatApi.js';
import { useTypingEmitter } from '../hooks/useChatRealtime.js';
import { formatBytes, isImage, newClientId } from './chatParts.jsx';

const MAX_CHARS = 5000;
const MAX_FILE = 10 * 1024 * 1024;
const MAX_FILES = 10;
const ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip';
const EMOJI = [
  '😀', '😂', '😊', '😍', '🤔', '😅', '😎', '😢', '😮', '😴',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '👀', '🤝', '✌️', '👋',
  '❤️', '🔥', '🎉', '✅', '❌', '⭐', '💯', '🚀', '☕', '📌'
];
const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50';
const iconBtn = `grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed dark:text-[#7E9E8F] dark:hover:bg-[#13221B] dark:hover:text-[#F8FAFC] cursor-pointer ${ring}`;

const errorText = (err, fallback) => err?.data?.message || fallback;

function EmojiPicker({ onPick, onClose }) {
  const box = useRef(null);
  useEffect(() => {
    const away = (e) => !box.current?.parentElement?.contains(e.target) && onClose();
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  return (
    <motion.div
      ref={box}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.12 }}
      style={{ transformOrigin: 'bottom left' }}
      role="dialog"
      aria-label="Emoji"
      className="absolute bottom-12 left-0 z-30 grid w-[17rem] grid-cols-6 gap-0.5 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-[#1A3125] dark:bg-[#111D17]"
    >
      {EMOJI.map((e) => (
        <button key={e} type="button" aria-label={`Insert ${e}`} onClick={() => onPick(e)} className={`grid h-9 w-9 place-items-center rounded-lg text-lg hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer ${ring}`}>
          {e}
        </button>
      ))}
    </motion.div>
  );
}

function Strip({ icon: Icon, title, text, onClose, closeLabel }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: 0.16 }}
      className="overflow-hidden"
    >
      <div className="mb-2 flex items-center gap-2.5 rounded-lg border-l-[3px] border-[#00C471] bg-slate-50 px-3 py-1.5 dark:bg-[#0A110D]">
        <Icon className="h-4 w-4 shrink-0 text-[#049856] dark:text-[#3DDC97]" />
        <div className="min-w-0 flex-1 text-xs">
          <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">{title}</p>
          <p className="truncate text-slate-500 dark:text-[#7E9E8F]">{text}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={closeLabel} className={`grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-white cursor-pointer ${ring}`}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.div>
  );
}

function MessageInputImpl({ conversationId, me, reply, editing, onCancel, onSent }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]); // { key, name, size, type, preview, status: 'uploading'|'done', data }
  const [emojiOpen, setEmojiOpen] = useState(false);
  const ta = useRef(null);
  const fileInput = useRef(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  const [sendMessage] = useSendMessageMutation();
  const [editMessage] = useEditMessageMutation();
  const [upload] = useUploadAttachmentMutation();
  const { onInput, stop } = useTypingEmitter(conversationId);

  // Auto-grow up to ~6 lines
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 152)}px`;
  }, [text]);

  // Entering edit mode prefills; leaving it clears. Reply just focuses.
  const editId = editing?._id;
  const wasEditing = useRef(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  useEffect(() => {
    if (editId) setText(editingRef.current?.content || '');
    else if (wasEditing.current) setText('');
    wasEditing.current = Boolean(editId);
    if (editId) ta.current?.focus();
  }, [editId]); // keyed on the id only: a live update of the message must not overwrite the draft
  useEffect(() => {
    if (reply?._id) ta.current?.focus();
  }, [reply?._id]);

  // Free image previews on unmount
  useEffect(() => () => filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)), []);

  const removeFile = (key) =>
    setFiles((list) => {
      const f = list.find((x) => x.key === key);
      if (f?.preview) URL.revokeObjectURL(f.preview);
      return list.filter((x) => x.key !== key);
    });

  const addFiles = (picked) => {
    const room = MAX_FILES - filesRef.current.length;
    if (picked.length > room) toast.error(`You can attach up to ${MAX_FILES} files per message`);
    picked.slice(0, Math.max(room, 0)).forEach((file) => {
      if (file.size > MAX_FILE) {
        toast.error(`${file.name} is larger than 10 MB`);
        return;
      }
      const key = newClientId();
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
      setFiles((list) => [...list, { key, name: file.name || 'Pasted image', size: file.size, type: file.type, preview, status: 'uploading' }]);
      const form = new FormData();
      form.append('file', file);
      upload(form)
        .unwrap()
        .then((res) => setFiles((list) => list.map((x) => (x.key === key ? { ...x, status: 'done', data: res.data } : x))))
        .catch((err) => {
          toast.error(errorText(err, `Couldn't upload ${file.name || 'the file'}`));
          removeFile(key);
        });
    });
  };

  const uploading = files.some((f) => f.status === 'uploading');
  const trimmed = text.trim();
  const canSend = editing ? Boolean(trimmed) : !uploading && Boolean(trimmed || files.length);

  const submit = () => {
    if (!canSend) return;
    if (editing) {
      if (trimmed !== editing.content) {
        editMessage({ id: editing._id, conversationId, content: trimmed })
          .unwrap()
          .catch((err) => toast.error(errorText(err, "Couldn't edit the message")));
      }
      setText('');
      onCancel();
      return;
    }
    const attachments = files.map((f) => f.data);
    sendMessage({
      conversationId,
      clientId: newClientId(),
      content: trimmed,
      attachments,
      messageType: attachments.length ? (attachments.every(isImage) ? 'image' : 'file') : 'text',
      replyTo: reply?._id || null,
      optimistic: {
        senderId: me.id,
        senderName: me.name,
        senderAvatar: me.avatar,
        replyPreview: reply
          ? { _id: reply._id, senderName: reply.senderName, content: reply.content, hasAttachment: Boolean(reply.attachments?.length), isDeleted: false }
          : null
      }
    });
    stop();
    files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
    setFiles([]);
    setText('');
    setEmojiOpen(false);
    if (reply) onCancel();
    onSent();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape' && (reply || editing)) {
      e.preventDefault();
      onCancel();
    }
  };

  const onPaste = (e) => {
    if (editing) return;
    const images = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    e.preventDefault();
    addFiles(images);
  };

  const insertEmoji = (emoji) => {
    const el = ta.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, MAX_CHARS);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  return (
    <div className="shrink-0 border-t border-slate-200 bg-white px-3 pb-3 pt-2 sm:px-5 dark:border-[#1A3125] dark:bg-[#111D17]">
      <AnimatePresence initial={false}>
        {editing ? (
          <Strip key="edit" icon={Pencil} title="Editing message" text={editing.content} onClose={onCancel} closeLabel="Cancel editing" />
        ) : reply ? (
          <Strip
            key={`reply-${reply._id}`}
            icon={CornerUpLeft}
            title={`Replying to ${String(reply.senderId) === String(me.id) ? 'yourself' : reply.senderName}`}
            text={reply.content || (reply.attachments?.length ? 'Attachment' : '')}
            onClose={onCancel}
            closeLabel="Cancel reply"
          />
        ) : null}
      </AnimatePresence>

      {files.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Attachments">
          {files.map((f) => (
            <li key={f.key} className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-1 pl-1 pr-7 text-xs dark:border-[#1A3125] dark:bg-[#0A110D]">
              {f.preview ? (
                <img src={f.preview} alt="" className="h-9 w-9 rounded-md object-cover" />
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-md bg-white text-slate-500 dark:bg-[#13221B] dark:text-[#9FC2B0]">
                  <FileText className="h-4 w-4" />
                </span>
              )}
              <span className="max-w-[10rem]">
                <span className="block truncate font-medium text-slate-800 dark:text-[#F8FAFC]">{f.name}</span>
                <span className="flex items-center gap-1 text-slate-500 dark:text-[#7E9E8F]">
                  {f.status === 'uploading' && <Loader2 className="h-3 w-3 animate-spin" />}
                  {f.status === 'uploading' ? 'Uploading…' : formatBytes(f.size)}
                </span>
              </span>
              <button type="button" onClick={() => removeFile(f.key)} aria-label={`Remove ${f.name}`} className={`absolute right-1 top-1 grid h-5 w-5 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-white cursor-pointer ${ring}`}>
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative flex items-end gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1 transition-colors focus-within:border-[#00C471]/60 focus-within:bg-white dark:border-[#1A3125] dark:bg-[#0A110D] dark:focus-within:bg-[#0A110D]">
        <button type="button" className={iconBtn} aria-label="Attach a file" title="Attach (max 10 MB)" disabled={Boolean(editing)} onClick={() => fileInput.current?.click()}>
          <Paperclip className="h-[18px] w-[18px]" />
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            addFiles([...e.target.files]);
            e.target.value = '';
          }}
        />
        <div className="relative">
          <button type="button" className={iconBtn} aria-label="Insert emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((v) => !v)}>
            <Smile className="h-[18px] w-[18px]" />
          </button>
          <AnimatePresence>{emojiOpen && <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} />}</AnimatePresence>
        </div>
        <textarea
          ref={ta}
          rows={1}
          value={text}
          maxLength={MAX_CHARS}
          onChange={(e) => {
            setText(e.target.value);
            if (!editing) onInput();
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          placeholder={editing ? 'Edit your message' : 'Write a message'}
          aria-label={editing ? 'Edit message' : 'Message'}
          className="max-h-[152px] min-h-[36px] flex-1 resize-none bg-transparent px-1.5 py-2 text-[14px] leading-5 text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-[#F8FAFC] dark:placeholder:text-[#7E9E8F]"
        />
        {text.length > 4500 && (
          <span className={`self-center px-1 text-[11px] tabular-nums ${text.length >= MAX_CHARS ? 'text-rose-500' : 'text-slate-400 dark:text-[#7E9E8F]'}`} aria-live="polite">
            {text.length}/{MAX_CHARS}
          </span>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label={editing ? 'Save edit' : 'Send message'}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#00C471] text-white transition-colors hover:bg-[#049856] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed dark:disabled:bg-[#1A3125] dark:disabled:text-[#7E9E8F] cursor-pointer ${ring}`}
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
        </button>
      </div>
      <p className="mt-1.5 hidden px-1 text-[11px] text-slate-400 sm:block dark:text-[#7E9E8F]">
        Enter to send · Shift + Enter for a new line{reply || editing ? ' · Esc to cancel' : ''}
      </p>
    </div>
  );
}

export const MessageInput = memo(MessageInputImpl);
