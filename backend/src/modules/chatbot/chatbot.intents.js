/**
 * @file chatbot.intents.js
 * @description The assistant's built-in engine (M16), used when no AI provider is configured or the
 * provider fails. Understands English and Roman Urdu, routes to the same PBAC-gated tools as the AI,
 * and writes replies in the user's language.
 */

import { Employee } from '../../models/employee.model.js';
import { runTool, toolsFor, escapeRegex } from './tools/chatbot.tools.js';
import { buildActions } from './chatbot.actions.js';

/* ---------------------------------------------------------------- language */

// Words that only Roman Urdu uses. English words people mix in (salary, leave, payslip) stay neutral.
const ROMAN_URDU = new Set([
  'meri', 'mera', 'mere', 'mujhe', 'mujhay', 'muje', 'mje', 'main', 'mein', 'hum', 'humein', 'hamari', 'humari', 'aap', 'ap', 'apni', 'apna',
  'kitni', 'kitna', 'kitne', 'kab', 'kahan', 'kyun', 'kyu', 'kese', 'kaise', 'kaisay', 'kya', 'kia', 'kaun', 'kon', 'konsi', 'konsa',
  'hai', 'hain', 'he', 'hy', 'hoga', 'hogi', 'ho', 'tha', 'thi', 'raha', 'rahi', 'rha', 'rhi', 'gaya', 'gayi', 'gya',
  'chutti', 'chhutti', 'chuttiyan', 'chhuttiyan', 'chutiyan', 'chhutiyan', 'chuttian', 'chuttiya', 'tankhwah', 'tankhwa', 'tankha', 'talab', 'haazri', 'hazri', 'hazari',
  'aayegi', 'ayegi', 'aaegi', 'aye', 'aaye', 'milegi', 'mili', 'mila', 'batao', 'bataen', 'bataein', 'bataiye', 'btao', 'dikhao', 'dikhayen',
  'chahiye', 'chahye', 'chaiye', 'karo', 'kro', 'karna', 'krna', 'kardo', 'krdo', 'karein', 'karen', 'laga', 'lagao', 'lagani', 'lagwani', 'do', 'dein', 'den',
  'shukriya', 'meharbani', 'agli', 'agla', 'agle', 'pichli', 'pichla', 'bachi', 'bache', 'baqi', 'baki', 'kal', 'parson', 'aaj', 'aj',
  'ki', 'ka', 'ke', 'ko', 'se', 'tak', 'par', 'pe', 'wala', 'wali', 'din', 'mahine', 'mahina', 'saal', 'abhi', 'sab', 'koi', 'kuch', 'nahi', 'nai', 'haan', 'ji', 'jee'
]);

const words = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(Boolean);

/** 'ur-roman' when Roman Urdu words make up a real share of the message, else 'en' */
export function detectLanguage(text) {
  const w = words(text);
  if (w.length === 0) return 'en';
  const hits = w.filter((x) => ROMAN_URDU.has(x)).length;
  return hits >= 2 || hits / w.length >= 0.34 ? 'ur-roman' : 'en';
}

/* ------------------------------------------------------------------ intents */

// Each intent lists phrases; a phrase matches on word boundaries. The best-scoring intent wins.
const INTENTS = [
  ['greeting', ['hi', 'hello', 'hey', 'salam', 'assalam', 'assalamualaikum', 'aoa', 'good morning', 'good evening', 'kaise ho', 'kese ho', 'kya haal']],
  ['thanks', ['thanks', 'thank you', 'shukriya', 'jazakallah', 'meharbani']],
  ['help', ['help', 'what can you do', 'kya kar sakte', 'kya kr skty', 'madad', 'capabilities']],
  ['leave_apply', ['apply leave', 'apply for leave', 'leave apply', 'leave laga', 'chutti laga', 'chhutti laga', 'leave chahiye', 'chutti chahiye', 'chhutti chahiye', 'leave lagani', 'chutti lagani', 'leave le', 'chutti le', 'take leave', 'book leave', 'leave request', 'off chahiye', 'day off']],
  ['leave_balance', ['leave balance', 'leaves left', 'leaves remaining', 'remaining leave', 'leave bachi', 'leaves bachi', 'chuttiyan bachi', 'chutti baqi', 'chuttiyan baqi', 'baqi chutti', 'baqi chuttiyan', 'bachi', 'balance', 'quota', 'how many leaves', 'kitni leaves', 'kitni chuttiyan', 'kitni chutti']],
  ['my_leaves', ['leave status', 'my leave request', 'my leaves', 'leave approve hui', 'chutti approve', 'leave approved', 'pending leave', 'leave history', 'meri leaves', 'meri chuttiyan']],
  ['team_leave', ['team on leave', 'who is on leave', 'kaun chutti', 'kon chutti', 'kaun leave', 'kon leave', 'team leave', 'out today', 'absent today', 'team me', 'team mein']],
  ['approvals', ['pending approval', 'pending approvals', 'approve karni', 'approvals', 'waiting for me', 'mere approval', 'requests to approve']],
  ['next_pay', ['next salary', 'next pay', 'pay date', 'salary date', 'agli salary', 'salary kab', 'tankhwah kab', 'salary kab aayegi', 'when salary', 'payday', 'pay day']],
  ['payslip', ['payslip', 'pay slip', 'salary slip', 'my salary', 'meri salary', 'tankhwah', 'tankhwa', 'net pay', 'last salary', 'pichli salary', 'salary details', 'salary']],
  ['attendance', ['attendance', 'haazri', 'hazri', 'check in', 'checkin', 'late', 'absent', 'present', 'hours worked', 'working hours']],
  ['holidays', ['holiday', 'holidays', 'chutti ka din', 'public holiday', 'eid', 'gazetted', 'off day']],
  ['profile', ['my manager', 'mera manager', 'manager kaun', 'manager kon', 'my department', 'mera department', 'designation', 'joining date', 'employee code', 'my profile']],
  ['assets', ['asset', 'assets', 'laptop', 'equipment', 'device', 'mobile assigned']],
  ['tasks', ['my tasks', 'mere tasks', 'checklist', 'onboarding task', 'clearance task', 'pending tasks']]
];

const hasPhrase = (text, phrase) => new RegExp(`(^|\\W)${escapeRegex(phrase)}(\\W|$)`, 'i').test(text);

export function detectIntent(text) {
  const t = String(text || '').toLowerCase();
  let best = { intent: 'policy', score: 0 };
  for (const [intent, phrases] of INTENTS) {
    // Longer phrases are stronger evidence than a single word
    const score = phrases.reduce((n, p) => n + (hasPhrase(t, p) ? p.split(' ').length + 0.5 : 0), 0);
    if (score > best.score) best = { intent, score };
  }
  return best.intent;
}

/* ---------------------------------------------------------- peer questions */

const SENSITIVE = new Set(['payslip', 'leave_balance', 'my_leaves', 'attendance', 'profile', 'assets']);
const PEER_WORDS = /\b(his|her|their|colleague|coworker|co-worker|someone else|somebody|other employee|others'|doosre|dusre|kisi aur|kisi ki|uski|uska|unki|unka)\b/i;
// Capitalised words that are not people's names
const NOT_NAMES = new Set(['I', 'HR', 'PKR', 'PDF', 'CEO', 'IT', 'OK', 'WFH', 'Annual', 'Casual', 'Sick', 'Medical', 'Leave', 'Leaves', 'Salary', 'Payslip',
  'Policy', 'What', 'When', 'Where', 'How', 'Why', 'Who', 'Show', 'Tell', 'Please', 'Can', 'Could', 'My', 'Me', 'The', 'Is', 'Are', 'Do', 'Does', 'Give',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'Eid', 'Ramadan', 'Meri', 'Mera', 'Mujhe', 'Aap', 'Kya', 'Kab', 'Agli', 'Hello', 'Hi', 'Salam']);

/**
 * True when a personal-data question names someone other than the user: another employee code,
 * "his / uski" style words, or a name that belongs to another employee.
 */
export async function isAboutSomeoneElse(text, ctx) {
  const own = String(ctx.employee?.employeeCode || '').toUpperCase();
  const codes = (String(text).match(/\bEMP-[A-Z0-9-]+\b/gi) || []).map((c) => c.toUpperCase());
  if (codes.some((c) => c !== own)) return true;
  if (PEER_WORDS.test(text)) return true;

  const ownNames = new Set(String(ctx.employee?.name || ctx.user?.name || '').toLowerCase().split(/\s+/));
  const tokens = String(text).split(/[^A-Za-z]+/).filter((w) => w.length >= 3);
  // A capitalised word mid-sentence that is not a known term reads as a name
  const capitalised = tokens.slice(1).filter((w) => /^[A-Z][a-z]+$/.test(w) && !NOT_NAMES.has(w) && !ownNames.has(w.toLowerCase()));
  if (capitalised.length) return true;

  const candidates = tokens.map((w) => w.toLowerCase()).filter((w) => !ownNames.has(w) && !ROMAN_URDU.has(w) && w.length >= 3).slice(0, 12);
  if (!candidates.length) return false;
  const other = await Employee.findOne({
    _id: { $ne: ctx.employee?._id },
    isDeleted: { $ne: true },
    name: { $regex: `^(${candidates.map(escapeRegex).join('|')})\\b`, $options: 'i' }
  }).select('_id').lean();
  return Boolean(other);
}

/* -------------------------------------------------------------------- dates */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Finds leave dates in a message: aaj/today, kal/tomorrow, parson, 2026-12-12, "12 dec", "dec 12", "3 din/days" */
export function parseLeaveDates(text, now = new Date()) {
  // "day after tomorrow" would otherwise also match "tomorrow"
  const t = String(text).toLowerCase().replace(/day after tomorrow/g, 'parson');
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const found = [];
  const at = (re, fn) => {
    for (const m of t.matchAll(re)) found.push({ index: m.index, date: fn(m) });
  };
  at(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => new Date(+m[1], +m[2] - 1, +m[3]));
  const monthDate = (day, mon) => {
    let d = new Date(today.getFullYear(), MONTHS.indexOf(mon.slice(0, 3)), +day);
    if (d < today) d = new Date(today.getFullYear() + 1, d.getMonth(), d.getDate());
    return d;
  };
  at(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, (m) => monthDate(m[1], m[2]));
  at(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/g, (m) => monthDate(m[2], m[1]));
  at(/\b(parson|parsoon)\b/g, () => addDays(today, 2));
  at(/\b(tomorrow|kal)\b/g, () => addDays(today, 1));
  at(/\b(today|aaj)\b/g, () => today);

  const dates = found.sort((a, b) => a.index - b.index);
  if (!dates.length) return {};
  const start = dates[0].date;
  let end = dates.length > 1 ? dates[dates.length - 1].date : start;
  const span = t.match(/\b(\d{1,2})\s*(din|days?)\b/);
  if (dates.length === 1 && span) end = addDays(start, Math.max(1, +span[1]) - 1);
  if (end < start) end = start;
  return { startDate: isoOf(start), endDate: isoOf(end) };
}

const halfDayOf = (t) => (/\b(first half|1st half|pehla half|morning half)\b/i.test(t) ? 'first_half' : /\b(second half|2nd half|doosra half|afternoon half)\b/i.test(t) ? 'second_half' : 'none');
const LEAVE_WORDS = { casual: 'casual', sick: 'sick', medical: 'sick', bimari: 'sick', annual: 'annual', earned: 'annual', maternity: 'maternity', paternity: 'paternity', unpaid: 'unpaid' };
const leaveTypeOf = (t) => Object.entries(LEAVE_WORDS).find(([w]) => new RegExp(`\\b${w}\\b`, 'i').test(t))?.[1] || '';

/* ------------------------------------------------------------------ replies */

const money = (n) => `PKR ${Number(n || 0).toLocaleString('en-PK')}`;
const L = (lang, en, ur) => (lang === 'ur-roman' ? ur : en);

export const suggestionsFor = (user) => {
  const names = new Set(toolsFor(user).map((t) => t.name));
  const chips = [
    ['getMyLeaveBalance', 'Meri kitni chuttiyan bachi hain?'],
    ['getNextPayDate', 'Agli salary kab aayegi?'],
    ['getMyLastPayslip', 'Show my last payslip'],
    ['searchPolicies', 'What is the probation period?'],
    ['getMyAttendance', 'Is mahine meri attendance kaisi hai?'],
    ['draftLeaveRequest', 'Kal casual leave laga do'],
    ['getTeamOnLeaveToday', 'Aaj team me kaun chutti par hai?'],
    ['getMyPendingApprovals', 'Which leave requests are waiting for me?'],
    ['getUpcomingHolidays', 'Upcoming holidays?']
  ];
  return chips.filter(([tool]) => names.has(tool)).map(([, text]) => text);
};

const helpText = (lang, user) => {
  const names = new Set(toolsFor(user).map((t) => t.name));
  const items = [
    ['getMyLeaveBalance', 'your leave balance and leave requests', 'aap ki baqi chuttiyan aur leave requests'],
    ['draftLeaveRequest', 'applying for leave (you confirm before it is sent)', 'leave apply karna (bhejne se pehle aap confirm karenge)'],
    ['getMyLastPayslip', 'your latest payslip and next pay date', 'aap ki aakhri payslip aur agli salary ki tareekh'],
    ['getMyAttendance', 'your attendance this month', 'is mahine ki attendance'],
    ['getUpcomingHolidays', 'upcoming holidays', 'aane wali chuttiyan (holidays)'],
    ['searchPolicies', 'company policies and the HR handbook', 'company policies aur HR handbook'],
    ['getMyAssets', 'assets assigned to you and your open tasks', 'aap ko diye gaye assets aur pending tasks'],
    ['getTeamOnLeaveToday', "who in your team is on leave today", 'aaj team me kaun chutti par hai'],
    ['getMyPendingApprovals', 'leave requests waiting for your approval', 'aap ki approval ki muntazir leave requests']
  ].filter(([tool]) => names.has(tool));
  const list = items.map(([, en, ur]) => `- ${L(lang, en, ur)}`).join('\n');
  return L(lang, `I'm your HR assistant. I can help with:\n\n${list}\n\nAsk in English or Roman Urdu.`, `Main aap ka HR assistant hoon. Main in cheezon me madad kar sakta hoon:\n\n${list}\n\nAap English ya Roman Urdu me pooch sakte hain.`);
};

const notAllowed = (lang) => L(lang, "You don't have permission to see that. Ask your manager or HR if you need it.", 'Aap ke paas yeh maloomat dekhne ki ijazat nahi hai. Zaroorat ho to apne manager ya HR se rabta karein.');
const peerRefusal = (lang) =>
  L(lang, "I can only share your own records. Other employees' salary, leave and personal details are confidential under company security policy.", 'Main sirf aap ka apna record dikha sakta hoon. Doosre mulazmeen ki salary, chuttiyan aur zati maloomat company security policy ke tehat confidential hain.');
const noProfileText = (lang) => L(lang, 'Your account is not linked to an employee profile, so I cannot look this up. Please contact HR.', 'Aap ka account kisi employee profile se link nahi hai, is liye yeh maloomat nahi mil sakti. HR se rabta karein.');

/** Runs the matching tool and writes the reply. Returns the same shape as the AI agent. */
export async function answerOffline(message, ctx) {
  const lang = ctx.language;
  const intent = detectIntent(message);
  const calls = [];
  const call = async (name, args = {}) => {
    const result = await runTool(name, args, ctx);
    calls.push({ name, arguments: args, result });
    return result;
  };
  const done = (reply) => ({ reply, toolCalls: calls, ...buildActions(calls, { lang, question: message }) });

  if (intent === 'greeting') return done(`${L(lang, 'Hello', 'Assalam o Alaikum')}${ctx.employee?.name ? ` ${ctx.employee.name.split(' ')[0]}` : ''}! ${helpText(lang, ctx.user)}`);
  if (intent === 'thanks') return done(L(lang, "You're welcome! Anything else I can help with?", 'Koi baat nahi! Aur kisi cheez me madad chahiye?'));
  if (intent === 'help') return done(helpText(lang, ctx.user));
  if (SENSITIVE.has(intent) && (await isAboutSomeoneElse(message, ctx))) return done(peerRefusal(lang));

  const allowed = new Set(toolsFor(ctx.user).map((t) => t.name));
  const need = (tool) => allowed.has(tool);

  switch (intent) {
    case 'leave_balance': {
      const r = await call('getMyLeaveBalance');
      if (r.error) return done(noProfileText(lang));
      if (!r.balances.length) return done(L(lang, 'No leave quota is set up for you yet. Please contact HR.', 'Aap ke liye abhi koi leave quota set nahi hua. HR se rabta karein.'));
      const rows = r.balances.map((b) => `| ${b.leaveType} | ${b.availableDays} | ${b.usedDays} | ${b.pendingDays} | ${b.entitledDays} |`).join('\n');
      return done(
        L(lang, `Here is your leave balance for ${r.year}:`, `Aap ki baqi chuttiyan (${r.year}):`) +
          `\n\n| ${L(lang, 'Leave type', 'Leave type')} | ${L(lang, 'Available', 'Baqi')} | ${L(lang, 'Used', 'Istemal')} | ${L(lang, 'Pending', 'Pending')} | ${L(lang, 'Total', 'Kul')} |\n|---|---|---|---|---|\n${rows}\n\n` +
          L(lang, 'Want me to apply for a leave? Just tell me the type and dates.', 'Leave apply karni ho to bas type aur tareekh batayein.')
      );
    }
    case 'my_leaves': {
      const r = await call('getMyLeaves', { status: /pending/i.test(message) ? 'pending' : 'all' });
      if (r.error) return done(noProfileText(lang));
      if (!r.leaves.length) return done(L(lang, 'You have no leave requests yet.', 'Aap ki abhi koi leave request nahi hai.'));
      return done(
        L(lang, 'Your recent leave requests:', 'Aap ki haaliya leave requests:') +
          '\n\n' +
          r.leaves.map((l) => `- **${l.leaveType}**: ${l.from}${l.to !== l.from ? ` → ${l.to}` : ''} (${l.days} ${L(lang, 'days', 'din')}), _${l.status}_`).join('\n')
      );
    }
    case 'leave_apply': {
      if (!need('draftLeaveRequest')) return done(notAllowed(lang));
      const dates = parseLeaveDates(message);
      const r = await call('draftLeaveRequest', { leaveType: leaveTypeOf(message), ...dates, halfDay: halfDayOf(message), reason: '' });
      if (r.error) return done(noProfileText(lang));
      if (!r.ok && r.needs === 'leaveType') {
        return done(L(lang, `Which leave type should I use? Options: ${r.options.join(', ')}.`, `Kaunsi leave lagani hai? Options: ${r.options.join(', ')}.`) + L(lang, '\n\nExample: "Casual leave tomorrow".', '\n\nMisal: "kal casual leave laga do".'));
      }
      if (!r.ok) return done(L(lang, `${r.message} Example: "Sick leave 2026-12-14 to 2026-12-15".`, `Tareekh samajh nahi aayi. Misal: "parson se 2 din sick leave" ya "12 dec casual leave".`));
      const d = r.draft;
      return done(
        L(lang, `I've prepared this leave request. Check it and press **Confirm** to submit:`, `Maine yeh leave request tayyar kar di hai. Check karke **Confirm** dabayein:`) +
          `\n\n- **${d.leaveType}**: ${d.startDate}${d.endDate !== d.startDate ? ` → ${d.endDate}` : ''} (${d.calendarDays} ${L(lang, 'calendar days', 'din')})` +
          `\n- ${L(lang, 'Available', 'Baqi')}: ${d.availableDays}` +
          (d.exceedsBalance ? `\n\n${L(lang, '⚠️ This is more than your available balance.', '⚠️ Yeh aap ke baqi balance se zyada hai.')}` : '') +
          (d.attachmentRequired ? `\n\n${L(lang, 'This leave needs a document. Apply from the Leaves page to attach it.', 'Is leave ke liye document lagana zaroori hai. Leaves page se apply karein.')}` : '')
      );
    }
    case 'team_leave': {
      if (!need('getTeamOnLeaveToday')) return done(notAllowed(lang));
      const r = await call('getTeamOnLeaveToday');
      if (!r.count) return done(L(lang, 'Nobody in your team is on leave today.', 'Aaj aap ki team me koi chutti par nahi hai.'));
      return done(L(lang, `${r.count} on leave today:`, `Aaj ${r.count} log chutti par hain:`) + '\n\n' + r.people.map((p) => `- **${p.name}**: ${p.leaveType}, ${L(lang, 'back after', 'wapsi')} ${p.until}`).join('\n'));
    }
    case 'approvals': {
      if (!need('getMyPendingApprovals')) return done(notAllowed(lang));
      const r = await call('getMyPendingApprovals');
      if (!r.waitingOnYou) return done(L(lang, 'No leave requests are waiting for your approval.', 'Aap ki approval ke liye koi leave request pending nahi.'));
      return done(L(lang, `${r.waitingOnYou} leave request(s) are waiting for you:`, `${r.waitingOnYou} leave request(s) aap ki approval ki muntazir hain:`) + '\n\n' + r.leaves.map((l) => `- **${l.employee}**: ${l.leaveType}, ${l.from} → ${l.to} (${l.days} ${L(lang, 'days', 'din')})`).join('\n'));
    }
    case 'next_pay': {
      const r = await call('getNextPayDate');
      return done(
        L(lang, `Your next salary is scheduled for **${r.formattedDate}** (${r.daysRemaining} days from now).`, `Aap ki agli salary **${r.formattedDate}** ko aayegi (${r.daysRemaining} din baqi).`) +
          `\n\n_${L(lang, `Based on the ${r.basis}.`, r.basis === 'scheduled payroll run' ? 'Payroll schedule ke mutabiq.' : 'Company ke standard (har mahine ki 1 tareekh) ke mutabiq.')}_`
      );
    }
    case 'payslip': {
      const r = await call('getMyLastPayslip');
      if (r.error) return done(noProfileText(lang));
      if (!r.found) return done(L(lang, 'No payslip has been released to you yet.', 'Aap ki abhi koi payslip release nahi hui.'));
      return done(
        L(lang, `Your latest payslip (${r.period}):`, `Aap ki aakhri payslip (${r.period}):`) +
          `\n\n| | |\n|---|---|\n| ${L(lang, 'Net pay', 'Net tankhwah')} | **${money(r.netPayPKR)}** |\n| ${L(lang, 'Gross pay', 'Gross')} | ${money(r.grossPayPKR)} |\n| ${L(lang, 'Deductions', 'Katoti')} | ${money(r.totalDeductionsPKR)} |`
      );
    }
    case 'attendance': {
      const r = await call('getMyAttendance');
      if (r.error) return done(noProfileText(lang));
      const todayLine = r.today.checkIn
        ? L(lang, `Today you checked in at ${r.today.checkIn}${r.today.checkOut ? ` and out at ${r.today.checkOut}` : ''} (${r.today.status}).`, `Aaj aap ne ${r.today.checkIn} par check in kiya${r.today.checkOut ? ` aur ${r.today.checkOut} par check out` : ''} (${r.today.status}).`)
        : L(lang, 'You have not checked in today.', 'Aaj aap ne abhi check in nahi kiya.');
      return done(
        `${todayLine}\n\n**${r.month}**\n\n| ${L(lang, 'Present', 'Haazir')} | ${L(lang, 'Late', 'Late')} | ${L(lang, 'Half day', 'Half day')} | ${L(lang, 'Absent', 'Ghair haazir')} | ${L(lang, 'On leave', 'Chutti')} | ${L(lang, 'Hours', 'Ghante')} |\n|---|---|---|---|---|---|\n| ${r.present} | ${r.late} | ${r.halfDay} | ${r.absent} | ${r.onLeave} | ${r.hoursWorked} |`
      );
    }
    case 'holidays': {
      const r = await call('getUpcomingHolidays');
      if (!r.holidays.length) return done(L(lang, 'No upcoming holidays are on the calendar.', 'Calendar me abhi koi aane wali holiday nahi.'));
      return done(L(lang, 'Upcoming holidays:', 'Aane wali holidays:') + '\n\n' + r.holidays.map((h) => `- **${h.name}**: ${h.day} (${h.daysAway} ${L(lang, 'days away', 'din baad')})`).join('\n'));
    }
    case 'profile': {
      const r = await call('getMyProfile');
      if (r.error) return done(noProfileText(lang));
      return done(
        `| | |\n|---|---|\n| ${L(lang, 'Name', 'Naam')} | ${r.name} (${r.employeeCode}) |\n| Department | ${r.department || '—'} |\n| Designation | ${r.designation || '—'} |\n| Manager | ${r.manager || '—'} |\n| ${L(lang, 'Joined', 'Joining')} | ${r.joiningDate || '—'} |`
      );
    }
    case 'assets': {
      const r = await call('getMyAssets');
      if (r.error) return done(noProfileText(lang));
      if (!r.assets.length) return done(L(lang, 'No company assets are assigned to you.', 'Aap ko koi company asset assign nahi hua.'));
      return done(L(lang, 'Assets assigned to you:', 'Aap ko diye gaye assets:') + '\n\n' + r.assets.map((a) => `- **${a.name}** (${a.tag})${a.serialNumber ? `, S/N ${a.serialNumber}` : ''}`).join('\n'));
    }
    case 'tasks': {
      const r = await call('getMyTasks');
      if (!r.total) return done(L(lang, 'You have no open checklist tasks.', 'Aap ka koi checklist task pending nahi.'));
      return done(L(lang, `You have ${r.total} open task(s):`, `Aap ke ${r.total} task(s) pending hain:`) + '\n\n' + r.openTasks.map((t) => `- ${t.overdue ? '🔴 ' : ''}**${t.title}**${t.for !== 'you' ? ` (${t.for})` : ''}${t.dueDate ? `, due ${t.dueDate}` : ''}`).join('\n'));
    }
    default: {
      const r = await call('searchPolicies', { query: message });
      if (!r.found) {
        return done(L(lang, "I couldn't find a policy that covers this. Want me to send your question to HR?", 'Is bare me koi policy nahi mili. Kya main aap ka sawal HR ko bhej doon?'));
      }
      const top = r.results[0];
      return done(L(lang, `From **${top.title}**:`, `**${top.title}** ke mutabiq:`) + `\n\n> ${top.snippet}\n\n` + L(lang, 'Sources are listed below. Ask HR if you need more detail.', 'Sources neechay diye gaye hain. Mazeed wazahat ke liye HR se poochein.'));
    }
  }
}
