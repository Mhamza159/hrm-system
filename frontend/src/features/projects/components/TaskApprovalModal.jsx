/**
 * @file TaskApprovalModal.jsx
 * @description Forwarding wrapper around TaskReviewModal for full backward compatibility.
 * Replaces the old 2-button dialog with the complete 4-panel Review & Quality Sign-Off Modal.
 */

import React from 'react';
import { TaskReviewModal } from './TaskReviewModal.jsx';

export const TaskApprovalModal = (props) => {
  return <TaskReviewModal {...props} />;
};

export { TaskReviewModal };
