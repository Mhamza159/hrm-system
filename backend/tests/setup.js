import { afterAll, expect } from 'vitest';
import mongoose from 'mongoose';
import os from 'os';
import path from 'path';

/**
 * SAFETY GUARD: tests must never touch a real database. Some test files connected with the
 * raw process.env.MONGO_URI (= hrm_production) or env.MONGO_URI (= hrm_development) and ran
 * deleteMany() there. Every mongoose.connect() during a test run is now forced onto an
 * isolated hrm_test_<file> database, whatever URI the test passes.
 */
export const forceTestDbUri = (uri, testPath = '') => {
  const raw = String(uri || '');
  const [base, query] = raw.split('?');
  const schemeEnd = base.indexOf('://') + 3;
  const slash = base.indexOf('/', schemeEnd);
  const hostPart = slash === -1 ? base : base.slice(0, slash);
  const dbName = slash === -1 ? '' : base.slice(slash + 1);
  if (dbName.startsWith('hrm_test_')) return raw;
  const slug = (testPath.split(/[\\/]/).pop() || 'unknown')
    .replace(/\.test\.[cm]?js$/, '')
    .replace(/[^a-z0-9]+/gi, '_')
    .toLowerCase();
  // Atlas caps db names at 38 bytes: "hrm_test_" (9) + 22-char slug + "_" + 6-char hash = 38
  let hash = 0;
  for (const ch of slug) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const file = slug.length <= 29 ? slug : `${slug.slice(0, 22)}_${hash.toString(36).padStart(6, '0').slice(-6)}`;
  return `${hostPart}/hrm_test_${file}${query !== undefined ? `?${query}` : ''}`;
};

const originalConnect = mongoose.connect.bind(mongoose);
mongoose.connect = (uri, ...args) => originalConnect(forceTestDbUri(uri, expect.getState().testPath || ''), ...args);

// SAFETY GUARD: never deliver real email/WhatsApp from tests (backend/.env carries live Gmail SMTP).
// Pre-set the delivery keys to empty: dotenv never overrides existing vars, so the services fall back
// to their built-in mock transports. (No app imports here — importing app modules in a setup file
// would bind them before a test file's vi.mock() and silently defeat those mocks.)
// Same for the AI providers: tests must not spend real Gemini/OpenAI quota or depend on a live model.
// Tests that exercise the providers set fake keys and mock fetch themselves.
for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'BREVO_API_KEY', 'RESEND_API_KEY', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID',
  'GEMINI_API_KEY', 'OPENAI_API_KEY']) {
  process.env[key] = '';
}

// Test-DB snapshots go to the OS temp folder, never the real backend/backups recovery folder
process.env.BACKUP_DIR = path.join(os.tmpdir(), 'hrm-test-backups');

/**
 * Drop ephemeral hrm_test_* databases to respect the MongoDB Atlas 500-collection cap.
 *
 * Vitest runs afterAll hooks in stack order, so this file's afterAll runs AFTER each test
 * file's own afterAll — which has usually disconnected already. We therefore also drop
 * right before the test file closes its connection.
 */
const dropIfTestDb = async () => {
  try {
    const conn = mongoose.connection;
    if (conn?.readyState === 1 && conn.name?.startsWith('hrm_test_')) {
      // Let fire-and-forget work (notify → settings bootstrap, audit writes) and background index
      // builds settle first, or they re-create collections after the drop
      await new Promise((r) => setTimeout(r, 250));
      await Promise.all(Object.values(conn.models).map((m) => m.init().catch(() => {})));
      await conn.dropDatabase();
    }
  } catch {
    // Teardown must never fail a test run
  }
};

const originalDisconnect = mongoose.disconnect.bind(mongoose);
mongoose.disconnect = async (...args) => {
  await dropIfTestDb();
  return originalDisconnect(...args);
};

const originalClose = mongoose.connection.close.bind(mongoose.connection);
mongoose.connection.close = async (...args) => {
  await dropIfTestDb();
  return originalClose(...args);
};

afterAll(async () => {
  await dropIfTestDb();
  try {
    if (mongoose.connection?.readyState === 1) await originalDisconnect();
  } catch {
    // ignore
  }
});
