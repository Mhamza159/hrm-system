/**
 * @file chatbot.actions.js
 * @description Turns the tool calls behind a reply into the buttons and citations shown under it.
 * Shared by the AI agent and the built-in engine so both produce the same cards.
 */

const L = (lang, en, ur) => (lang === 'ur-roman' ? ur : en);

/** @returns {{ actions: Array, sources: Array }} */
export function buildActions(calls, { lang, question }) {
  const actions = [];
  const sources = [];
  const add = (a) => {
    if (!actions.some((x) => x.type === a.type && JSON.stringify(x.payload) === JSON.stringify(a.payload))) actions.push(a);
  };

  for (const { name, result } of calls) {
    if (!result || result.error) continue;
    if (name === 'searchPolicies') {
      for (const s of result.results || []) if (!sources.some((x) => String(x.refId) === String(s.refId))) sources.push(s);
    }
    if (name === 'getMyLastPayslip' && result.found) {
      add({ type: 'download_payslip', label: L(lang, 'Download payslip PDF', 'Payslip PDF download karein'), payload: { payslipId: result.payslipId, url: result.downloadUrl, period: result.period } });
    }
    // Only the latest draft becomes a card: an earlier one in the same turn was superseded
    if (name === 'draftLeaveRequest' && result.ok) {
      const i = actions.findIndex((a) => a.type === 'confirm_leave');
      if (i >= 0) actions.splice(i, 1);
      actions.push({ type: 'confirm_leave', label: L(lang, 'Confirm leave request', 'Leave request confirm karein'), payload: result.draft, status: 'pending' });
    }
    if (name === 'getMyPendingApprovals' && result.waitingOnYou) {
      add({ type: 'open_page', label: L(lang, 'Open approvals', 'Approvals kholein'), payload: { path: '/leaves/approvals' } });
    }
    if (name === 'getMyLeaveBalance' && result.balances?.length) {
      add({ type: 'open_page', label: L(lang, 'Open my leaves', 'Meri leaves kholein'), payload: { path: '/leaves/my' } });
    }
    if (name === 'getMyAttendance' && !result.error) {
      add({ type: 'open_page', label: L(lang, 'Open attendance', 'Attendance kholein'), payload: { path: '/attendance/my' } });
    }
    if (name === 'getMyTasks' && result.total) {
      add({ type: 'open_page', label: L(lang, 'Open my tasks', 'Mere tasks kholein'), payload: { path: '/onboarding/my-tasks' } });
    }
  }

  const searched = calls.filter((c) => c.name === 'searchPolicies');
  if (searched.length && !sources.length) {
    add({ type: 'escalate_hr', label: L(lang, 'Ask HR', 'HR se poochein'), payload: { question } });
  }
  return { actions, sources };
}
