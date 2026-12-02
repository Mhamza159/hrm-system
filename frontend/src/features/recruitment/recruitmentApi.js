/**
 * @file recruitmentApi.js
 * @description RTK Query endpoints for recruitment: requisitions, jobs, candidates, interviews,
 * offers, referrals, analytics and the live AI engine.
 *
 * Tags: every change to a candidate refreshes that candidate's detail ('Candidate', id), the
 * board ('Candidates', 'LIST') and the analytics ('Candidates', 'ANALYTICS').
 */

import { baseApi } from '../../lib/baseApi.js';

const candidateTags = (id) => [
  { type: 'Candidate', id },
  { type: 'Candidates', id: 'LIST' },
  { type: 'Candidates', id: 'ANALYTICS' },
  { type: 'Jobs', id: 'LIST' } // applicant counts on the job cards
];

/**
 * Files (CV, offer letter) come through the normal authenticated pipeline, so an expired session
 * refreshes the same way as every other request. The blob becomes an object URL string: state
 * stays serialisable and no access token ever goes into a URL.
 */
const asObjectUrl = async (response) =>
  response.ok ? URL.createObjectURL(await response.blob()) : response.json().catch(() => ({ message: 'Could not open the file.' }));

export const recruitmentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Requisitions
    getRequisitions: builder.query({
      query: (params = {}) => ({ url: '/recruitment/requisitions', params }),
      providesTags: (result) => [
        ...(result?.data?.items || []).map(({ _id }) => ({ type: 'Requisitions', id: _id })),
        { type: 'Requisitions', id: 'LIST' }
      ]
    }),
    createRequisition: builder.mutation({
      query: (body) => ({ url: '/recruitment/requisitions', method: 'POST', body }),
      invalidatesTags: [{ type: 'Requisitions', id: 'LIST' }]
    }),
    decideRequisition: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/recruitment/requisitions/${id}/decide`, method: 'PATCH', body }),
      invalidatesTags: [{ type: 'Requisitions', id: 'LIST' }, { type: 'Jobs', id: 'LIST' }]
    }),

    // Jobs
    getJobs: builder.query({
      query: (params = {}) => ({ url: '/recruitment/jobs', params }),
      providesTags: (result) => [
        ...(result?.data?.items || []).map(({ _id }) => ({ type: 'Jobs', id: _id })),
        { type: 'Jobs', id: 'LIST' }
      ]
    }),
    getJobById: builder.query({
      query: (id) => `/recruitment/jobs/${id}`,
      providesTags: (result, error, id) => [{ type: 'Job', id }]
    }),
    createJob: builder.mutation({
      query: (body) => ({ url: '/recruitment/jobs', method: 'POST', body }),
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, { type: 'Jobs', id: 'INTERNAL_LIST' }, { type: 'Jobs', id: 'PUBLIC_LIST' }]
    }),
    updateJob: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/recruitment/jobs/${id}`, method: 'PATCH', body }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Job', id },
        { type: 'Jobs', id: 'LIST' },
        { type: 'Jobs', id: 'INTERNAL_LIST' },
        { type: 'Jobs', id: 'PUBLIC_LIST' }
      ]
    }),
    deleteJob: builder.mutation({
      query: (id) => ({ url: `/recruitment/jobs/${id}`, method: 'DELETE' }),
      invalidatesTags: (result, error, id) => [{ type: 'Job', id }, { type: 'Jobs', id: 'LIST' }]
    }),
    restoreJob: builder.mutation({
      query: (id) => ({ url: `/recruitment/jobs/${id}/restore`, method: 'POST' }),
      invalidatesTags: (result, error, id) => [{ type: 'Job', id }, { type: 'Jobs', id: 'LIST' }]
    }),
    permanentDeleteJob: builder.mutation({
      query: (id) => ({ url: `/recruitment/jobs/${id}/permanent`, method: 'DELETE' }),
      invalidatesTags: (result, error, id) => [{ type: 'Job', id }, { type: 'Jobs', id: 'LIST' }]
    }),

    // Public careers (no sign-in)
    getPublicJobs: builder.query({
      query: (params = {}) => ({ url: '/recruitment/public/jobs', params }),
      providesTags: [{ type: 'Jobs', id: 'PUBLIC_LIST' }]
    }),
    getPublicJobBySlug: builder.query({
      query: (slug) => `/recruitment/public/jobs/${slug}`,
      providesTags: (result, error, slug) => [{ type: 'Job', id: slug }]
    }),
    applyForJob: builder.mutation({
      query: ({ jobId, formData }) => ({ url: `/recruitment/public/jobs/${jobId}/apply`, method: 'POST', body: formData }),
      invalidatesTags: [{ type: 'Candidates', id: 'LIST' }, { type: 'Candidates', id: 'ANALYTICS' }]
    }),

    // Candidates
    getCandidates: builder.query({
      query: (params = {}) => ({ url: '/recruitment/candidates', params }),
      providesTags: (result) => [
        ...(result?.data?.items || []).map(({ _id }) => ({ type: 'Candidates', id: _id })),
        { type: 'Candidates', id: 'LIST' }
      ]
    }),
    getCandidateById: builder.query({
      query: (id) => `/recruitment/candidates/${id}`,
      providesTags: (result, error, id) => [{ type: 'Candidate', id }]
    }),
    screenCandidate: builder.mutation({
      query: (id) => ({ url: `/recruitment/candidates/${id}/screen`, method: 'POST' }),
      invalidatesTags: (result, error, id) => candidateTags(id)
    }),
    updateCandidateStage: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/recruitment/candidates/${id}/stage`, method: 'PATCH', body }),
      // Moves feel instant on the board; rolled back if the server refuses
      async onQueryStarted({ id, stage, listArgs }, { dispatch, queryFulfilled }) {
        if (!listArgs) return;
        const patch = dispatch(
          recruitmentApi.util.updateQueryData('getCandidates', listArgs, (draft) => {
            const c = draft?.data?.items?.find((x) => x._id === id);
            if (c) c.stage = stage;
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
      invalidatesTags: (result, error, { id }) => candidateTags(id)
    }),
    deleteCandidate: builder.mutation({
      query: (id) => ({ url: `/recruitment/candidates/${id}`, method: 'DELETE' }),
      invalidatesTags: (result, error, id) => candidateTags(id)
    }),
    getCandidateCvUrl: builder.query({
      query: (id) => ({ url: `/recruitment/candidates/${id}/cv`, responseHandler: asObjectUrl }),
      keepUnusedDataFor: 0
    }),

    // Interviews
    scheduleInterview: builder.mutation({
      query: ({ candidateId, ...body }) => ({ url: `/recruitment/candidates/${candidateId}/interviews`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),
    submitScorecard: builder.mutation({
      query: ({ interviewId, candidateId, ...body }) => ({ url: `/recruitment/interviews/${interviewId}/scorecard`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),
    cancelInterview: builder.mutation({
      query: ({ interviewId, candidateId, ...body }) => ({ url: `/recruitment/interviews/${interviewId}/cancel`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),

    // Technical test
    sendTechnicalTest: builder.mutation({
      query: ({ candidateId, ...body }) => ({ url: `/recruitment/candidates/${candidateId}/technical-test`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),
    recordTechnicalTestResult: builder.mutation({
      query: ({ candidateId, ...body }) => ({ url: `/recruitment/candidates/${candidateId}/technical-test`, method: 'PATCH', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),

    // Offer and hire
    issueOfferLetter: builder.mutation({
      query: ({ candidateId, ...body }) => ({ url: `/recruitment/candidates/${candidateId}/offer`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),
    recordOfferResponse: builder.mutation({
      query: ({ candidateId, ...body }) => ({ url: `/recruitment/candidates/${candidateId}/offer/response`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => candidateTags(candidateId)
    }),
    getOfferPdfUrl: builder.query({
      query: ({ candidateId, ...params }) => ({ url: `/recruitment/candidates/${candidateId}/offer/pdf`, params, responseHandler: asObjectUrl }),
      keepUnusedDataFor: 0
    }),
    hireCandidate: builder.mutation({
      query: ({ candidateId, ...body }) => ({ url: `/recruitment/candidates/${candidateId}/hire`, method: 'POST', body }),
      invalidatesTags: (result, error, { candidateId }) => [
        ...candidateTags(candidateId),
        { type: 'Employee', id: 'LIST' },
        { type: 'Employees', id: 'LIST' },
        { type: 'Checklists', id: 'LIST' }
      ]
    }),

    // Internal board and referrals
    getInternalJobs: builder.query({
      query: (params = {}) => ({ url: '/recruitment/jobs/internal', params }),
      providesTags: [{ type: 'Jobs', id: 'INTERNAL_LIST' }]
    }),
    submitReferral: builder.mutation({
      query: (formData) => ({ url: '/recruitment/referrals', method: 'POST', body: formData }),
      invalidatesTags: [
        { type: 'Candidates', id: 'LIST' },
        { type: 'Candidates', id: 'MY_REFERRALS' },
        { type: 'Candidates', id: 'ANALYTICS' },
        { type: 'Jobs', id: 'INTERNAL_LIST' }
      ]
    }),
    getMyReferrals: builder.query({
      query: () => ({ url: '/recruitment/referrals/my' }),
      providesTags: [{ type: 'Candidates', id: 'MY_REFERRALS' }]
    }),

    // Analytics and the live AI engine
    getRecruitmentAnalytics: builder.query({
      query: (params = {}) => ({ url: '/recruitment/analytics', params }),
      providesTags: [{ type: 'Candidates', id: 'ANALYTICS' }]
    }),
    getAiStatus: builder.query({
      query: () => '/recruitment/ai-status',
      keepUnusedDataFor: 600
    })
  })
});

export const {
  useGetRequisitionsQuery,
  useCreateRequisitionMutation,
  useDecideRequisitionMutation,
  useGetJobsQuery,
  useGetJobByIdQuery,
  useCreateJobMutation,
  useUpdateJobMutation,
  useDeleteJobMutation,
  useRestoreJobMutation,
  usePermanentDeleteJobMutation,
  useGetPublicJobsQuery,
  useGetPublicJobBySlugQuery,
  useApplyForJobMutation,
  useGetCandidatesQuery,
  useGetCandidateByIdQuery,
  useDeleteCandidateMutation,
  useScreenCandidateMutation,
  useUpdateCandidateStageMutation,
  useLazyGetCandidateCvUrlQuery,
  useScheduleInterviewMutation,
  useSubmitScorecardMutation,
  useCancelInterviewMutation,
  useSendTechnicalTestMutation,
  useRecordTechnicalTestResultMutation,
  useIssueOfferLetterMutation,
  useRecordOfferResponseMutation,
  useLazyGetOfferPdfUrlQuery,
  useHireCandidateMutation,
  useGetInternalJobsQuery,
  useSubmitReferralMutation,
  useGetMyReferralsQuery,
  useGetRecruitmentAnalyticsQuery,
  useGetAiStatusQuery
} = recruitmentApi;
