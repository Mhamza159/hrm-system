/**
 * @file chatbotApi.js
 * @description RTK Query slice for the HR assistant (M16): conversations, asking, confirm cards,
 * feedback, questions to HR, the knowledge base, settings and insights.
 */

import { baseApi } from '../../lib/baseApi.js';

const THREADS = { type: 'ChatThreads', id: 'LIST' };
const QUEUE = { type: 'UnansweredQuestion', id: 'LIST' };
const MINE = { type: 'UnansweredQuestion', id: 'MINE' };

export const chatbotApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Assistant
    getAssistantCapabilities: builder.query({
      query: () => '/chatbot/capabilities',
      providesTags: [{ type: 'Chatbot', id: 'CAPS' }]
    }),
    getChatThreads: builder.query({
      query: (params = {}) => ({ url: '/chatbot/threads', params }),
      providesTags: [THREADS]
    }),
    getThreadMessages: builder.query({
      query: (threadId) => `/chatbot/threads/${threadId}/messages`,
      providesTags: (r, e, threadId) => [{ type: 'ChatMessages', id: threadId }]
    }),
    createChatThread: builder.mutation({
      query: (body = {}) => ({ url: '/chatbot/threads', method: 'POST', body }),
      invalidatesTags: [THREADS]
    }),
    renameChatThread: builder.mutation({
      query: ({ id, title }) => ({ url: `/chatbot/threads/${id}`, method: 'PATCH', body: { title } }),
      invalidatesTags: [THREADS]
    }),
    deleteChatThread: builder.mutation({
      query: (id) => ({ url: `/chatbot/threads/${id}`, method: 'DELETE' }),
      invalidatesTags: (r, e, id) => [THREADS, { type: 'ChatMessages', id }, { type: 'Chatbot', id: 'HISTORY' }]
    }),
    /** body: { message, threadId? } → { reply, messageId, threadId, threadTitle, actions, sources, language, provider, createdAt } */
    askChatbot: builder.mutation({
      query: (body) => ({ url: '/chatbot/ask', method: 'POST', body }),
      invalidatesTags: [THREADS, { type: 'Chatbot', id: 'CAPS' }, { type: 'Chatbot', id: 'HISTORY' }]
    }),
    setMessageFeedback: builder.mutation({
      query: ({ messageId, rating }) => ({ url: `/chatbot/messages/${messageId}/feedback`, method: 'PATCH', body: { rating } })
    }),
    /** { messageId, cancel? } → { status, leaveId?, days?, message? } */
    confirmLeaveCard: builder.mutation({
      query: ({ messageId, cancel = false }) => ({ url: `/chatbot/messages/${messageId}/confirm-leave`, method: 'POST', body: { cancel } }),
      invalidatesTags: [THREADS, 'Leave']
    }),

    // Legacy single conversation (latest thread)
    getChatHistory: builder.query({
      query: () => '/chatbot/history',
      providesTags: [{ type: 'Chatbot', id: 'HISTORY' }]
    }),
    clearChatHistory: builder.mutation({
      query: () => ({ url: '/chatbot/history', method: 'DELETE' }),
      invalidatesTags: [THREADS, { type: 'Chatbot', id: 'HISTORY' }]
    }),

    // Questions to HR
    escalateQuestion: builder.mutation({
      query: (body) => ({ url: '/chatbot/escalate', method: 'POST', body }),
      invalidatesTags: [QUEUE, MINE]
    }),
    getMyEscalations: builder.query({
      query: () => '/chatbot/escalations/my',
      providesTags: [MINE]
    }),
    getUnansweredQuestions: builder.query({
      query: (params = {}) => ({ url: '/chatbot/unanswered', params }),
      providesTags: [QUEUE]
    }),
    answerUnansweredQuestion: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/chatbot/unanswered/${id}/answer`, method: 'PATCH', body }),
      invalidatesTags: [QUEUE, MINE, { type: 'Chatbot', id: 'INSIGHTS' }]
    }),
    dismissUnansweredQuestion: builder.mutation({
      query: ({ id, reason }) => ({ url: `/chatbot/unanswered/${id}/dismiss`, method: 'PATCH', body: { reason } }),
      invalidatesTags: [QUEUE, MINE, { type: 'Chatbot', id: 'INSIGHTS' }]
    }),

    // Knowledge base
    getPolicyDocs: builder.query({
      query: (params = {}) => ({ url: '/chatbot/policies', params }),
      providesTags: [{ type: 'PolicyDoc', id: 'LIST' }]
    }),
    uploadPolicyDoc: builder.mutation({
      query: (formData) => ({ url: '/chatbot/policies', method: 'POST', body: formData }),
      invalidatesTags: [{ type: 'PolicyDoc', id: 'LIST' }]
    }),
    updatePolicyDoc: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/chatbot/policies/${id}`, method: 'PATCH', body }),
      invalidatesTags: [{ type: 'PolicyDoc', id: 'LIST' }]
    }),
    deletePolicyDoc: builder.mutation({
      query: (id) => ({ url: `/chatbot/policies/${id}`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'PolicyDoc', id: 'LIST' }]
    }),

    // Settings and insights
    getChatbotSettings: builder.query({
      query: () => '/chatbot/settings',
      providesTags: [{ type: 'Settings', id: 'CHATBOT' }]
    }),
    updateChatbotSettings: builder.mutation({
      query: (body) => ({ url: '/chatbot/settings', method: 'PATCH', body }),
      invalidatesTags: [{ type: 'Settings', id: 'CHATBOT' }, { type: 'Chatbot', id: 'CAPS' }, { type: 'Chatbot', id: 'INSIGHTS' }]
    }),
    getAssistantInsights: builder.query({
      query: (params = {}) => ({ url: '/chatbot/insights', params }),
      providesTags: [{ type: 'Chatbot', id: 'INSIGHTS' }]
    })
  })
});

/** Downloads a payslip PDF with the caller's token (a plain link has none and gets a 401). */
export async function downloadPayslipPdf({ url, accessToken, fileName }) {
  const res = await fetch(url, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, credentials: 'include' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Download failed (${res.status})`);
  }
  const href = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href, download: fileName || 'payslip.pdf' }).click();
  URL.revokeObjectURL(href);
}

export const {
  useGetAssistantCapabilitiesQuery,
  useGetChatThreadsQuery,
  useGetThreadMessagesQuery,
  useCreateChatThreadMutation,
  useRenameChatThreadMutation,
  useDeleteChatThreadMutation,
  useAskChatbotMutation,
  useSetMessageFeedbackMutation,
  useConfirmLeaveCardMutation,
  useGetChatHistoryQuery,
  useClearChatHistoryMutation,
  useEscalateQuestionMutation,
  useGetMyEscalationsQuery,
  useGetUnansweredQuestionsQuery,
  useAnswerUnansweredQuestionMutation,
  useDismissUnansweredQuestionMutation,
  useGetPolicyDocsQuery,
  useUploadPolicyDocMutation,
  useUpdatePolicyDocMutation,
  useDeletePolicyDocMutation,
  useGetChatbotSettingsQuery,
  useUpdateChatbotSettingsMutation,
  useGetAssistantInsightsQuery
} = chatbotApi;
