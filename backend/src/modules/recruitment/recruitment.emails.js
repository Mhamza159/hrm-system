/**
 * @file recruitment.emails.js
 * @description Every email a candidate receives, and a delivery record for each one.
 *
 * - Wording carries the company name from Settings, never a hardcoded brand.
 * - Every applicant-typed value is escaped; meeting links must be http(s).
 * - Each send is recorded on the candidate (emailLog) as sent, failed or not_configured, so HR can
 *   see whether the candidate was actually told. Sending never throws: a mail problem must not undo
 *   the recruitment action that triggered it.
 */

import { Candidate } from '../../models/candidate.model.js';
import { emailService } from '../../services/email.service.js';
import { SettingService } from '../settings/setting.service.js';
import { generateOfferLetterBuffer } from '../../services/offerPdf.service.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeLink = (url) => (/^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : '');
const pkt = (d, opts) => new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', ...opts }).format(new Date(d));
const rupees = (paisa) => `PKR ${Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK')}`;

export const companyName = async () => {
  try {
    const c = await SettingService.getSetting('company');
    return c?.name || 'Our company';
  } catch {
    return 'Our company';
  }
};

const layout = (company, heading, body) => `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;color:#334155">
    <div style="border-bottom:2px solid #00C471;padding-bottom:12px;margin-bottom:20px">
      <h2 style="margin:0;font-size:20px;color:#0f172a">${esc(heading)}</h2>
      <p style="margin:4px 0 0;font-size:13px;font-weight:600;color:#00a35e">${esc(company)} · Recruitment</p>
    </div>
    ${body}
    <p style="margin-top:24px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b">${esc(company)} recruitment team. Reply to this email if you have any questions.</p>
  </div>`;
const p = (html) => `<p style="font-size:14px;line-height:1.6;margin:0 0 12px">${html}</p>`;
const box = (rows) =>
  `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #00C471;border-radius:8px;padding:16px;margin:20px 0">${rows
    .filter(Boolean)
    .map(([k, v]) => `<p style="margin:0 0 8px;font-size:13px"><strong>${esc(k)}:</strong> ${v}</p>`)
    .join('')}</div>`;

/** The candidate emails. Each returns { subject, html, attachments? } */
export const templates = {
  application_received: ({ c, job, company }) => ({
    subject: `Application received: ${job.title}`,
    html: layout(company, 'We have your application', [
      p(`Dear ${esc(c.name)},`),
      p(`Thank you for applying for the <strong>${esc(job.title)}</strong> role at ${esc(company)}. Our team reviews every application and will contact you if your profile matches what we need.`),
      p('You do not need to do anything else for now.')
    ].join(''))
  }),

  interview_invite: ({ c, job, company, interview }) => {
    const link = safeLink(interview.meetingLink);
    return {
      subject: `Interview invitation: ${job.title}, round ${interview.roundNumber}`,
      html: layout(company, 'Interview invitation', [
        p(`Dear ${esc(c.name)},`),
        p(`We would like to invite you to an interview for the <strong>${esc(job.title)}</strong> role.`),
        box([
          ['Round', `${esc(interview.roundNumber)} · ${esc(interview.roundType)}`],
          ['When', `${esc(pkt(interview.scheduledDate, { dateStyle: 'full', timeStyle: 'short' }))} (Pakistan time)`],
          ['Length', `${esc(interview.durationMinutes || 45)} minutes`],
          link ? ['Join', `<a href="${esc(link)}" style="color:#00a35e;font-weight:600">${esc(link)}</a>`] : ['Where', 'We will confirm the location with you.']
        ]),
        p('If this time does not work for you, reply to this email and we will find another.')
      ].join(''))
    };
  },

  interview_cancelled: ({ c, job, company, interview }) => ({
    subject: `Interview cancelled: ${job.title}, round ${interview.roundNumber}`,
    html: layout(company, 'Your interview is cancelled', [
      p(`Dear ${esc(c.name)},`),
      p(`The round ${esc(interview.roundNumber)} interview for the <strong>${esc(job.title)}</strong> role on ${esc(pkt(interview.scheduledDate, { dateStyle: 'full', timeStyle: 'short' }))} (Pakistan time) has been cancelled. Please do not attend at that time.`),
      p('If a new time is arranged, you will receive a fresh invitation. We are sorry for any inconvenience.')
    ].join(''))
  }),

  technical_test: ({ c, job, company, test }) => {
    const link = safeLink(test.testUrl);
    return {
      subject: `Technical assessment: ${job.title}`,
      html: layout(company, 'Your technical assessment', [
        p(`Dear ${esc(c.name)},`),
        p(`As the next step for the <strong>${esc(job.title)}</strong> role, please complete the assessment below.`),
        box([
          ['Assessment', link ? `<a href="${esc(link)}" style="color:#00a35e;font-weight:600">${esc(link)}</a>` : esc(test.testUrl)],
          ['Instructions', esc(test.instructions || 'Please complete it within 48 hours.')]
        ]),
        p('Reply to this email if anything about the assessment is unclear.')
      ].join(''))
    };
  },

  offer: ({ c, job, company, offer, attachment }) => ({
    subject: `Job offer: ${job.title} at ${company}`,
    html: layout(company, 'Your job offer', [
      p(`Dear ${esc(c.name)},`),
      p(`We are delighted to offer you the <strong>${esc(job.title)}</strong> role at ${esc(company)}.`),
      box([
        ['Monthly basic salary', esc(rupees(offer.baseSalaryPaisa))],
        offer.allowances?.length ? ['Allowances', offer.allowances.map((a) => `${esc(a.name)} ${esc(rupees(a.amountPaisa))}`).join(', ')] : null,
        ['Joining date', esc(pkt(offer.joiningDate, { dateStyle: 'full' }))],
        ['Probation', `${esc(offer.probationMonths ?? 3)} months`]
      ]),
      p(attachment ? 'Your offer letter is attached. Please reply to this email to accept or decline the offer.' : 'Please reply to this email to accept or decline the offer; your offer letter will follow.')
    ].join('')),
    attachments: attachment ? [{ filename: `Offer_Letter_${String(c.name).replace(/[^a-z0-9]+/gi, '_')}.pdf`, content: attachment, contentType: 'application/pdf' }] : undefined
  }),

  rejection: ({ c, job, company }) => ({
    subject: `Your application for ${job.title}`,
    html: layout(company, 'Thank you for applying', [
      p(`Dear ${esc(c.name)},`),
      p(`Thank you for your interest in the <strong>${esc(job.title)}</strong> role and for the time you gave us. After careful consideration, we will not be taking your application further this time.`),
      p('We will keep your details on file and may contact you about future roles that fit your experience. We wish you every success.')
    ].join(''))
  }),

  hired: ({ c, job, company, offer }) => ({
    subject: `Welcome to the Team! Employment Confirmation - ${job.title}`,
    html: layout(company, `Welcome to the team, ${c.name}`, [
      p(`Dear ${esc(c.name)},`),
      p(`We are pleased to confirm your appointment as <strong>${esc(job.title)}</strong>.`),
      box([
        offer?.baseSalaryPaisa ? ['Monthly basic salary', esc(rupees(offer.baseSalaryPaisa))] : null,
        ['Start date', offer?.joiningDate ? esc(pkt(offer.joiningDate, { dateStyle: 'full' })) : 'We will confirm it with you']
      ]),
      p('Our people team will contact you with your sign-in details and your first-day plan.')
    ].join(''))
  })
};

/**
 * Sends one candidate email and records the outcome on the candidate.
 * @returns {Promise<{ status: 'sent'|'failed'|'not_configured', error?: string }>}
 */
export const sendCandidateEmail = async (candidate, type, data = {}) => {
  if (!candidate?.email) return { status: 'failed', error: 'The candidate has no email address' };
  let entry;
  try {
    const company = await companyName();
    const job = data.job || candidate.jobId || {};
    let attachment = null;
    if (type === 'offer') {
      try {
        attachment = await generateOfferLetterBuffer({ candidate, job, offerDetails: data.offer, companyName: company });
      } catch (err) {
        console.warn('[Recruitment] Offer letter PDF could not be attached:', err.message);
      }
    }
    const mail = templates[type]({ c: candidate, job: { title: job.title || 'the role' }, company, attachment, ...data });
    const res = await emailService.sendMail({ to: candidate.email, ...mail });
    entry = {
      type,
      subject: mail.subject,
      to: candidate.email,
      status: res?.simulated ? 'not_configured' : res?.success ? 'sent' : 'failed',
      provider: res?.provider || '',
      error: res?.simulated ? 'No email provider is configured on the server' : res?.success ? '' : String(res?.error || 'Unknown error').slice(0, 300),
      at: new Date()
    };
  } catch (err) {
    entry = { type, subject: type, to: candidate.email, status: 'failed', provider: '', error: String(err.message).slice(0, 300), at: new Date() };
  }
  if (entry.status !== 'sent') console.warn(`[Recruitment] ${type} email to ${entry.to}: ${entry.status} (${entry.error})`);
  try {
    // Written straight to the database (callers send after their own save, so nothing overwrites it)
    await Candidate.updateOne({ _id: candidate._id }, { $push: { emailLog: { $each: [entry], $slice: -50 } } });
  } catch {
    // The record is informative; never fail the action over it
  }
  return { status: entry.status, error: entry.error };
};
