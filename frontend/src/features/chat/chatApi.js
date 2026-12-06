/**
 * @file chatApi.js
 * @description RTK Query slice for Internal Chat (M24).
 *
 * Messages are never refetched after a send. The sender sees an optimistic bubble at once
 * (`_pending`), the server reply swaps it for the saved message (matched by clientId), and
 * everyone else gets the message through the socket, patched straight into the cache
 * (see hooks/useChatRealtime.js). Older history is paged with a `before` cursor and merged
 * into the same cache entry.
 */

import { baseApi } from '../../lib/baseApi.js';

const PAGE = 40;

/** Inserts or replaces a message in a cached stream; pending bubbles are matched by clientId. */
export const upsertMessage = (draft, msg) => {
  if (!draft?.data) return;
  let i = draft.data.findIndex((m) => m._id === msg._id);
  if (i === -1 && msg.clientId) i = draft.data.findIndex((m) => m._pending && m.clientId === msg.clientId);
  if (i === -1) draft.data.push(msg);
  else draft.data[i] = msg;
};

/** Moves a conversation to the top of the cached list with its new last message. */
export const bumpConversation = (draft, msg, { incrementUnread }) => {
  if (!draft?.data) return false;
  const i = draft.data.findIndex((c) => c._id === msg.conversationId);
  if (i === -1) return false;
  const conv = draft.data[i];
  conv.lastMessage = {
    content: msg.content || (msg.attachments?.length ? 'Sent an attachment' : ''),
    senderId: msg.senderId,
    sentAt: msg.createdAt,
    messageType: msg.messageType
  };
  conv.lastMessageAt = msg.createdAt;
  if (incrementUnread) conv.unreadCount = (conv.unreadCount || 0) + 1;
  draft.data.splice(i, 1);
  draft.data.unshift(conv);
  return true;
};

export const chatApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getConversations: builder.query({
      query: () => '/conversations',
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'Conversation', id: _id })),
        { type: 'Conversation', id: 'LIST' }
      ]
    }),

    getUnreadTotal: builder.query({
      query: () => '/chat/unread',
      providesTags: ['ChatUnread']
    }),

    getDirectory: builder.query({
      query: (q = '') => `/chat/directory?limit=100${q ? `&q=${encodeURIComponent(q)}` : ''}`,
      providesTags: ['ChatDirectory']
    }),

    getUserProfile: builder.query({
      query: (id) => `/chat/users/${id}`
    }),

    createConversation: builder.mutation({
      query: (body) => ({ url: '/conversations', method: 'POST', body }),
      invalidatesTags: [{ type: 'Conversation', id: 'LIST' }]
    }),

    updateGroup: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/conversations/${id}`, method: 'PATCH', body }),
      invalidatesTags: (r, e, { id }) => [{ type: 'Conversation', id }, { type: 'Conversation', id: 'LIST' }]
    }),

    modifyParticipants: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/conversations/${id}/participants`, method: 'PATCH', body }),
      invalidatesTags: (r, e, { id }) => [{ type: 'Conversation', id }, { type: 'Conversation', id: 'LIST' }]
    }),

    leaveConversation: builder.mutation({
      query: (id) => ({ url: `/conversations/${id}/leave`, method: 'POST' }),
      invalidatesTags: [{ type: 'Conversation', id: 'LIST' }, 'ChatUnread']
    }),

    archiveConversation: builder.mutation({
      query: ({ id, archived = true }) => ({ url: `/conversations/${id}/archive`, method: 'PATCH', body: { archived } }),
      invalidatesTags: (r, e, { id }) => [{ type: 'Conversation', id }, { type: 'Conversation', id: 'LIST' }]
    }),

    /** Latest page. A refetch keeps the older pages already loaded and any bubbles still sending. */
    getMessages: builder.query({
      query: (conversationId) => `/conversations/${conversationId}/messages?limit=${PAGE}`,
      providesTags: (r, e, conversationId) => [{ type: 'Message', id: conversationId }],
      merge: (cache, incoming) => {
        const oldest = incoming.data[0]?.createdAt;
        const older = oldest ? cache.data.filter((m) => !m._pending && m.createdAt < oldest) : [];
        const pending = cache.data.filter(
          (m) => m._pending && !incoming.data.some((x) => x.clientId && x.clientId === m.clientId)
        );
        return {
          ...incoming,
          data: [...older, ...incoming.data, ...pending],
          meta: older.length ? cache.meta : incoming.meta
        };
      }
    }),

    loadOlderMessages: builder.mutation({
      query: ({ conversationId, before }) => ({
        url: `/conversations/${conversationId}/messages?limit=${PAGE}&before=${encodeURIComponent(before)}`,
        method: 'GET'
      }),
      async onQueryStarted({ conversationId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            chatApi.util.updateQueryData('getMessages', conversationId, (draft) => {
              const have = new Set(draft.data.map((m) => m._id));
              draft.data.unshift(...data.data.filter((m) => !have.has(m._id)));
              draft.meta = data.meta;
            })
          );
        } catch {
          /* the caller shows the error */
        }
      }
    }),

    /**
     * args: { conversationId, clientId, content, attachments, messageType, replyTo, optimistic }
     * `optimistic` = { senderId, senderName, senderAvatar, replyPreview } is UI-only and not sent.
     */
    sendMessage: builder.mutation({
      query: ({ conversationId, ...args }) => {
        const body = { ...args };
        delete body.optimistic; // UI-only, never sent
        return { url: `/conversations/${conversationId}/messages`, method: 'POST', body };
      },
      async onQueryStarted({ conversationId, optimistic, ...body }, { dispatch, queryFulfilled }) {
        const now = new Date().toISOString();
        const temp = {
          _id: body.clientId,
          clientId: body.clientId,
          _pending: true,
          conversationId,
          senderId: optimistic?.senderId,
          senderName: optimistic?.senderName || 'You',
          senderAvatar: optimistic?.senderAvatar || '',
          content: body.content || '',
          messageType: body.messageType || 'text',
          attachments: body.attachments || [],
          readBy: [],
          reactions: [],
          replyTo: optimistic?.replyPreview || null,
          editedAt: null,
          isDeleted: false,
          createdAt: now,
          updatedAt: now
        };
        dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => upsertMessage(d, temp)));
        dispatch(chatApi.util.updateQueryData('getConversations', undefined, (d) => {
          bumpConversation(d, temp, { incrementUnread: false });
        }));
        try {
          const { data } = await queryFulfilled;
          dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => {
            // The socket copy may already be in the list; drop the pending one in that case
            if (d.data.some((m) => m._id === data.data._id)) {
              d.data = d.data.filter((m) => !(m._pending && m.clientId === body.clientId));
            } else {
              upsertMessage(d, data.data);
            }
          }));
        } catch {
          dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => {
            const m = d.data.find((x) => x._pending && x.clientId === body.clientId);
            if (m) m._failed = true;
          }));
        }
      }
    }),

    editMessage: builder.mutation({
      query: ({ id, content }) => ({ url: `/messages/${id}`, method: 'PATCH', body: { content } }),
      async onQueryStarted({ id, conversationId, content }, { dispatch, queryFulfilled }) {
        const patch = dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => {
          const m = d.data.find((x) => x._id === id);
          if (m) Object.assign(m, { content, editedAt: new Date().toISOString() });
        }));
        try {
          const { data } = await queryFulfilled;
          dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => upsertMessage(d, data.data)));
        } catch {
          patch.undo();
        }
      }
    }),

    deleteMessage: builder.mutation({
      query: ({ id }) => ({ url: `/messages/${id}`, method: 'DELETE' }),
      async onQueryStarted({ id, conversationId }, { dispatch, queryFulfilled }) {
        const patch = dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => {
          const m = d.data.find((x) => x._id === id);
          if (m) Object.assign(m, { isDeleted: true, content: '', attachments: [], reactions: [] });
        }));
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      }
    }),

    toggleReaction: builder.mutation({
      query: ({ id, emoji }) => ({ url: `/messages/${id}/reactions`, method: 'POST', body: { emoji } }),
      async onQueryStarted({ id, conversationId, emoji, userId }, { dispatch, queryFulfilled }) {
        const patch = dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => {
          const m = d.data.find((x) => x._id === id);
          if (!m) return;
          const i = m.reactions.findIndex((r) => r.emoji === emoji && String(r.userId) === String(userId));
          if (i >= 0) m.reactions.splice(i, 1);
          else m.reactions.push({ emoji, userId });
        }));
        try {
          const { data } = await queryFulfilled;
          dispatch(chatApi.util.updateQueryData('getMessages', conversationId, (d) => upsertMessage(d, data.data)));
        } catch {
          patch.undo();
        }
      }
    }),

    markConversationAsRead: builder.mutation({
      query: (id) => ({ url: `/conversations/${id}/read`, method: 'PATCH' }),
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        dispatch(chatApi.util.updateQueryData('getConversations', undefined, (d) => {
          const c = d?.data?.find((x) => x._id === id);
          if (c) c.unreadCount = 0;
        }));
        try {
          await queryFulfilled;
        } finally {
          dispatch(baseApi.util.invalidateTags(['ChatUnread']));
        }
      }
    }),

    searchMessages: builder.query({
      query: ({ q, conversationId }) =>
        `/messages/search?q=${encodeURIComponent(q)}${conversationId ? `&conversationId=${conversationId}` : ''}`
    }),

    uploadAttachment: builder.mutation({
      query: (formData) => ({ url: '/chat/upload', method: 'POST', body: formData })
    }),

    syncDepartmentChannel: builder.mutation({
      query: () => ({ url: '/conversations/sync-department', method: 'GET' }),
      invalidatesTags: [{ type: 'Conversation', id: 'LIST' }]
    })
  })
});

export const {
  useGetConversationsQuery,
  useGetUnreadTotalQuery,
  useGetDirectoryQuery,
  useGetUserProfileQuery,
  useCreateConversationMutation,
  useUpdateGroupMutation,
  useModifyParticipantsMutation,
  useLeaveConversationMutation,
  useArchiveConversationMutation,
  useGetMessagesQuery,
  useLoadOlderMessagesMutation,
  useSendMessageMutation,
  useEditMessageMutation,
  useDeleteMessageMutation,
  useToggleReactionMutation,
  useMarkConversationAsReadMutation,
  useLazySearchMessagesQuery,
  useUploadAttachmentMutation,
  useSyncDepartmentChannelMutation
} = chatApi;
