/**
 * @file tasksApi.js
 * @description RTK Query API slice for Project Tasks, Subtasks, and Approval Reviews.
 *
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 * - Cache Invalidation: 'Tasks', 'Projects'
 */

import { baseApi } from "../../lib/baseApi.js";

export const tasksApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getTasks: builder.query({
      query: (params = {}) => ({
        url: "/tasks",
        params,
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: "Tasks", id: _id })),
              { type: "Tasks", id: "LIST" },
            ]
          : [{ type: "Tasks", id: "LIST" }],
    }),

    getTaskById: builder.query({
      query: (id) => `/tasks/${id}`,
      providesTags: (result, error, id) => [{ type: "Tasks", id }],
    }),

    createTask: builder.mutation({
      query: (body) => ({
        url: "/tasks",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
      ],
    }),

    updateTask: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/tasks/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tasks", id },
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
        { type: "ProjectsDashboard", id: "SUMMARY" },
        "Dashboard",
      ],
    }),

    toggleSubtask: builder.mutation({
      query: ({ id, subtaskId, isCompleted }) => ({
        url: `/tasks/${id}/subtasks/${subtaskId}/toggle`,
        method: "PATCH",
        body: isCompleted !== undefined ? { isCompleted } : {},
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tasks", id },
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
      ],
    }),

    manageSubtasks: builder.mutation({
      query: ({ id, subtasks }) => ({
        url: `/tasks/${id}/subtasks`,
        method: "PUT",
        body: { subtasks },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tasks", id },
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
      ],
    }),

    submitTaskForReview: builder.mutation({
      query: ({ id, notes }) => ({
        url: `/tasks/${id}/submit-review`,
        method: "PUT",
        body: { notes },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tasks", id },
        { type: "Tasks", id: "LIST" },
        { type: "ProjectsDashboard", id: "SUMMARY" },
        "Dashboard",
      ],
    }),

    approveTask: builder.mutation({
      query: ({ id, approved, notes }) => ({
        url: `/tasks/${id}/approve`,
        method: "PUT",
        body: { approved, notes },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tasks", id },
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
        { type: "ProjectsDashboard", id: "SUMMARY" },
        "Dashboard",
      ],
    }),

    decideTaskReview: builder.mutation({
      query: ({ id, decision, notes }) => ({
        url: `/tasks/${id}/review-decision`,
        method: "PUT",
        body: { decision, notes },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Tasks", id },
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
        { type: "ProjectsDashboard", id: "SUMMARY" },
        "Dashboard",
      ],
    }),

    deleteTask: builder.mutation({
      query: (id) => ({
        url: `/tasks/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: [
        { type: "Tasks", id: "LIST" },
        { type: "Projects", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useGetTasksQuery,
  useGetTaskByIdQuery,
  useCreateTaskMutation,
  useUpdateTaskMutation,
  useToggleSubtaskMutation,
  useManageSubtasksMutation,
  useSubmitTaskForReviewMutation,
  useApproveTaskMutation,
  useDecideTaskReviewMutation,
  useDeleteTaskMutation,
} = tasksApi;
