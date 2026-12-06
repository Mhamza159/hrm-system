/**
 * @file useChatRealtime.js
 * @description Socket wiring for Internal Chat.
 *
 * - useChatRealtime(activeId, { onRemoved })  mount once in ChatPage. Patches the RTK cache from
 *   socket events (no refetch per message), joins the active room for typing, resyncs on reconnect.
 * - usePresence(userId)  { isOnline, lastSeenAt } for any component, live.
 * - useTypingUsers(conversationId)  array of userIds typing right now.
 * - useTypingEmitter(conversationId)  { onInput, stop } throttled typing signal for the composer.
 * - useChatNotifier()  mount once app-wide (Sidebar): unread badge + toast when not on /chat.
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useSocket } from '../../notifications/hooks/useSocket.js';
import { baseApi } from '../../../lib/baseApi.js';
import { chatApi, upsertMessage, bumpConversation } from '../chatApi.js';

// ─── tiny external stores (presence + typing) ──────────────────────────────

const createStore = (initial) => {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set: (fn) => {
      state = fn(state);
      subs.forEach((s) => s());
    },
    subscribe: (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    }
  };
};

// { online: { [userId]: true }, lastSeen: { [userId]: iso } }
const presence = createStore({ online: {}, lastSeen: {} });
// { [conversationId]: { [userId]: expiresAtMs } }
const typing = createStore({});

const TYPING_TTL = 4000;

export const seedPresence = (participants = []) => {
  presence.set((s) => {
    const online = { ...s.online };
    const lastSeen = { ...s.lastSeen };
    participants.forEach((p) => {
      const id = String(p._id);
      if (p.isOnline && !(id in online)) online[id] = true;
      if (p.lastSeenAt && !lastSeen[id]) lastSeen[id] = p.lastSeenAt;
    });
    return { online, lastSeen };
  });
};

export const usePresence = (userId) => {
  const id = String(userId || '');
  const isOnline = useSyncExternalStore(presence.subscribe, () => Boolean(presence.get().online[id]));
  const lastSeenAt = useSyncExternalStore(presence.subscribe, () => presence.get().lastSeen[id] || null);
  return { isOnline, lastSeenAt };
};

const EMPTY = [];
const typingCache = new Map(); // conversationId -> { ref, value }, keeps snapshots stable
export const useTypingUsers = (conversationId) =>
  useSyncExternalStore(typing.subscribe, () => {
    const entry = typing.get()[conversationId];
    const hit = typingCache.get(conversationId);
    if (hit && hit.ref === entry) return hit.value;
    const value = entry && Object.keys(entry).length ? Object.keys(entry) : EMPTY;
    typingCache.set(conversationId, { ref: entry, value });
    return value;
  });

const setTyping = (conversationId, userId, on) =>
  typing.set((s) => {
    const conv = { ...(s[conversationId] || {}) };
    if (on) conv[userId] = Date.now() + TYPING_TTL;
    else delete conv[userId];
    return { ...s, [conversationId]: conv };
  });

// Expire stale typing flags (a peer closed the tab mid-sentence)
if (typeof window !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    const s = typing.get();
    const stale = Object.entries(s).some(([, c]) => Object.values(c).some((t) => t < now));
    if (!stale) return;
    typing.set((cur) =>
      Object.fromEntries(
        Object.entries(cur).map(([cid, c]) => [cid, Object.fromEntries(Object.entries(c).filter(([, t]) => t >= now))])
      )
    );
  }, 1500);
}

const currentUserId = (state) => String(state.auth?.user?._id || state.auth?.user?.id || '');

// ─── realtime hook for the chat page ───────────────────────────────────────

export const useChatRealtime = (activeId, { onRemoved } = {}) => {
  const dispatch = useDispatch();
  const socket = useSocket();
  const me = useSelector(currentUserId);
  const activeRef = useRef(activeId);
  const onRemovedRef = useRef(onRemoved);
  activeRef.current = activeId;
  onRemovedRef.current = onRemoved;

  // Event listeners: attached once per socket instance
  useEffect(() => {
    if (!socket) return undefined;

    const requestPresence = () =>
      socket.emit('chat:presence_request', (ids = []) => {
        presence.set((s) => ({ ...s, online: Object.fromEntries(ids.map((id) => [String(id), true])) }));
      });

    const onMessage = (msg) => {
      const mine = String(msg.senderId) === me;
      dispatch(chatApi.util.updateQueryData('getMessages', msg.conversationId, (d) => upsertMessage(d, msg)));
      let known = false;
      dispatch(chatApi.util.updateQueryData('getConversations', undefined, (d) => {
        known = bumpConversation(d, msg, {
          incrementUnread: !mine && msg.messageType !== 'system' && activeRef.current !== msg.conversationId
        });
      }));
      if (!known) dispatch(baseApi.util.invalidateTags([{ type: 'Conversation', id: 'LIST' }]));
      if (!mine) setTyping(msg.conversationId, String(msg.senderId), false);
    };

    const onUpdated = (msg) => {
      dispatch(chatApi.util.updateQueryData('getMessages', msg.conversationId, (d) => upsertMessage(d, msg)));
      dispatch(chatApi.util.updateQueryData('getConversations', undefined, (d) => {
        const c = d?.data?.find((x) => x._id === msg.conversationId);
        if (c?.lastMessage?.sentAt && new Date(c.lastMessage.sentAt).getTime() === new Date(msg.createdAt).getTime()) {
          c.lastMessage.content = msg.isDeleted ? 'Message deleted' : msg.content || 'Sent an attachment';
        }
      }));
    };

    const onRead = ({ conversationId, userId, readAt }) => {
      const reader = String(userId);
      dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => {
        d?.data?.forEach((m) => {
          if (String(m.senderId) !== reader && !m.readBy?.some((r) => String(r.userId) === reader)) {
            (m.readBy ||= []).push({ userId: reader, readAt });
          }
        });
      }));
      if (reader === me) {
        dispatch(chatApi.util.updateQueryData('getConversations', undefined, (d) => {
          const c = d?.data?.find((x) => x._id === conversationId);
          if (c) c.unreadCount = 0;
        }));
      }
    };

    const onTyping = ({ conversationId, userId, isTyping }) => setTyping(conversationId, String(userId), isTyping);

    const onPresence = ({ userId, status, lastSeen }) =>
      presence.set((s) => {
        const online = { ...s.online };
        if (status === 'online') online[userId] = true;
        else delete online[userId];
        return { online, lastSeen: lastSeen ? { ...s.lastSeen, [userId]: lastSeen } : s.lastSeen };
      });

    const onChanged = ({ conversationId }) =>
      dispatch(baseApi.util.invalidateTags([{ type: 'Conversation', id: conversationId }, { type: 'Conversation', id: 'LIST' }]));

    const onRemovedEvt = ({ conversationId }) => {
      dispatch(baseApi.util.invalidateTags([{ type: 'Conversation', id: 'LIST' }, 'ChatUnread']));
      if (activeRef.current === String(conversationId)) onRemovedRef.current?.(String(conversationId));
    };

    // After a reconnect: rooms are gone and events may have been missed
    const onConnect = () => {
      requestPresence();
      if (activeRef.current) socket.emit('chat:join', activeRef.current);
      dispatch(baseApi.util.invalidateTags([
        { type: 'Conversation', id: 'LIST' },
        ...(activeRef.current ? [{ type: 'Message', id: activeRef.current }] : [])
      ]));
    };

    socket.on('chat:message', onMessage);
    socket.on('chat:message_updated', onUpdated);
    socket.on('chat:read', onRead);
    socket.on('chat:typing', onTyping);
    socket.on('chat:presence', onPresence);
    socket.on('chat:conversation_changed', onChanged);
    socket.on('chat:conversation_removed', onRemovedEvt);
    socket.on('connect', onConnect);
    if (socket.connected) requestPresence();

    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:message_updated', onUpdated);
      socket.off('chat:read', onRead);
      socket.off('chat:typing', onTyping);
      socket.off('chat:presence', onPresence);
      socket.off('chat:conversation_changed', onChanged);
      socket.off('chat:conversation_removed', onRemovedEvt);
      socket.off('connect', onConnect);
    };
  }, [socket, dispatch, me]);

  // Room membership for the open conversation (typing indicators)
  useEffect(() => {
    if (!socket || !activeId) return undefined;
    socket.emit('chat:join', activeId);
    return () => socket.emit('chat:leave', activeId);
  }, [socket, activeId]);
};

/** Throttled typing signal: "true" at most every 2.5s while typing, "false" after 3s idle or on stop(). */
export const useTypingEmitter = (conversationId) => {
  const socket = useSocket();
  const lastSent = useRef(0);
  const idle = useRef(null);

  const stop = useCallback(() => {
    clearTimeout(idle.current);
    if (lastSent.current && socket && conversationId) {
      socket.emit('chat:typing', { conversationId, isTyping: false });
    }
    lastSent.current = 0;
  }, [socket, conversationId]);

  const onInput = useCallback(() => {
    if (!socket || !conversationId) return;
    const now = Date.now();
    if (now - lastSent.current > 2500) {
      socket.emit('chat:typing', { conversationId, isTyping: true });
      lastSent.current = now;
    }
    clearTimeout(idle.current);
    idle.current = setTimeout(stop, 3000);
  }, [socket, conversationId, stop]);

  useEffect(() => stop, [stop]);
  return { onInput, stop };
};

// ─── app-wide notifier (badge + toast outside /chat) ───────────────────────

export const useChatNotifier = (enabled) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const socket = useSocket();
  const me = useSelector(currentUserId);
  const { data } = chatApi.endpoints.getUnreadTotal.useQuery(undefined, { skip: !enabled });

  useEffect(() => {
    if (!enabled || !socket) return undefined;
    const onMessage = (msg) => {
      if (String(msg.senderId) === me || msg.messageType === 'system') return;
      const onChat = window.location.pathname.startsWith('/chat');
      dispatch(baseApi.util.invalidateTags(['ChatUnread']));
      if (!onChat) {
        toast.message(msg.senderName, {
          description: (msg.content || 'Sent an attachment').slice(0, 90),
          action: { label: 'Open', onClick: () => navigate(`/chat?c=${msg.conversationId}`) }
        });
      }
    };
    const onRead = () => dispatch(baseApi.util.invalidateTags(['ChatUnread']));
    socket.on('chat:message', onMessage);
    socket.on('chat:read', onRead);
    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:read', onRead);
    };
  }, [enabled, socket, me, dispatch, navigate]);

  return data?.data?.total || 0;
};
