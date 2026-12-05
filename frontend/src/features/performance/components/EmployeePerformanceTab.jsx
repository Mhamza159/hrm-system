/**
 * @file EmployeePerformanceTab.jsx
 * @description Performance tab on the employee profile: the latest finalized result, final rating
 * per cycle as a line chart, and every finalized cycle in a table.
 */

import React from 'react';
import { PerformanceHistory, ScoringExplainer } from './myReviewKit.jsx';

export const EmployeePerformanceTab = ({ employeeId }) => (
  <div className="space-y-4">
    <PerformanceHistory
      employeeId={employeeId}
      showLatest
      emptyText="No finalized appraisals yet. Results, ratings and approved raises appear here once HR finalizes a review."
    />
    <ScoringExplainer />
  </div>
);
