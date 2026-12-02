/**
 * Measures how often the recruitment AI gets resumes and fit scores right, against the labelled
 * sets in tests/fixtures/aiEvalSet.js (synthetic people). Two sets are reported separately:
 * "tuning" (the keyword engine was improved against it) and "held-out" (never tuned on).
 *
 *   node src/scripts/aiAccuracyEval.js          keyword engine only (no network)
 *   node src/scripts/aiAccuracyEval.js --live   the configured LLM provider (uses API quota;
 *                                               spaces calls out to stay under free-tier limits)
 *
 * Prints a percentage per field and every miss. Never prints keys.
 */
import { RESUMES, PAIRS, HELD_OUT, HELD_OUT_PAIRS, JOBS, scoreRun } from '../../tests/fixtures/aiEvalSet.js';

const live = process.argv.includes('--live');
if (live) {
  await import('../config/env.js');
} else {
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
}

const { parseResumeText, screenCandidateFit, getAvailableProviders } = await import('../services/ai.service.js');

const providers = getAvailableProviders().map((p) => `${p.name} (${p.model})`);
if (live && providers.length === 0) {
  console.log('No LLM provider is configured, so --live would only measure the keyword engine.');
  process.exit(1);
}
console.log(`Engine: ${live ? providers.join(' -> ') : 'Keyword (Heuristic)'}`);

const gapMs = live ? 6500 : 0; // free Gemini tier allows about 10 requests a minute
const pause = () => new Promise((r) => setTimeout(r, gapMs));

const evaluate = async (label, resumes, pairs) => {
  const parsed = {};
  const engines = { parse: {}, screen: {} };
  for (const [id, r] of Object.entries(resumes)) {
    parsed[id] = await parseResumeText(r.text, { force: true });
    engines.parse[parsed[id].aiProvider] = (engines.parse[parsed[id].aiProvider] || 0) + 1;
    await pause();
  }
  const screened = {};
  for (const [rid, jid] of pairs) {
    const job = JOBS[jid];
    const s = await screenCandidateFit({
      parsedProfile: parsed[rid],
      cvText: resumes[rid].text,
      jobTitle: job.title,
      jobDescription: job.description,
      jobRequirements: job.requirements,
      minExperienceYears: job.minExperienceYears,
      force: true
    });
    engines.screen[s.aiProvider] = (engines.screen[s.aiProvider] || 0) + 1;
    screened[`${rid}:${jid}`] = s;
    await pause();
  }
  const { fields, overall, misses } = scoreRun(parsed, screened, resumes, pairs);
  console.log(`\n${label}: ${Object.keys(resumes).length} resumes, ${pairs.length} job pairs`);
  console.log(`Answered by: parsing ${JSON.stringify(engines.parse)}, screening ${JSON.stringify(engines.screen)}`);
  console.table(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, `${v}%`])));
  console.log(`Overall: ${overall}%`);
  if (misses.length) console.log(`Misses (${misses.length}):\n- ${misses.join('\n- ')}`);
};

await evaluate('Tuning set', RESUMES, PAIRS);
await evaluate('Held-out set', HELD_OUT, HELD_OUT_PAIRS);
