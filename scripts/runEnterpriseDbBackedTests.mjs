// Run the env-gated DB-backed test suites against a running local Supabase stack.
//
// Mints the full role-matrix of HS256 JWTs (signed with the local JWT secret), wires the
// SUPABASE_INTEGRATION_* env the DB-backed tests expect, and runs vitest with
// ENTERPRISE_DB_TESTS=1 so the otherwise-skipped DB-backed property/integration suites run.
//
// Reads connection details from the environment (as emitted by `supabase status -o env`),
// falling back to the deterministic local-dev defaults so it works out of the box against
// `supabase start` on a developer machine or CI runner.
//
// Usage:
//   node scripts/runEnterpriseDbBackedTests.mjs [vitestPathOrPattern ...]
// Defaults to the channel-profitability suite (verified end to end against a real DB).
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

// --- Connection + signing material (env first, then local-dev defaults) ---------------
const JWT_SECRET =
  process.env.JWT_SECRET ||
  process.env.SUPABASE_INTEGRATION_JWT_SECRET ||
  'super-secret-jwt-token-with-at-least-32-characters-long';
const URL =
  process.env.API_URL ||
  process.env.SUPABASE_INTEGRATION_URL ||
  'http://127.0.0.1:54321';
const ANON_KEY =
  process.env.ANON_KEY ||
  process.env.SUPABASE_INTEGRATION_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_ROLE_KEY =
  process.env.SERVICE_ROLE_KEY ||
  process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

// In-scope branch site (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$) baked into the
// in-scope branch JWTs; out-of-scope site claimed by no in-scope JWT.
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE || 'BKK-PILOT01-01';
const OUT_SITE_CODE = 'CNX-OTHER02-02';

function b64url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function mint({ roles = [], siteCodes = [], subject }) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'supabase-demo',
    sub: subject,
    email: `${subject}@a15.test`,
    role: 'authenticated',
    aud: 'authenticated',
    iat: now,
    exp: now + 60 * 60 * 6,
    app_metadata: { roles, site_codes: siteCodes },
  };
  const signingInput = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify(payload),
  )}`;
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(signingInput).digest();
  return `${signingInput}.${b64url(sig)}`;
}

const env = {
  ...process.env,
  ENTERPRISE_DB_TESTS: '1',
  SUPABASE_INTEGRATION_URL: URL,
  SUPABASE_INTEGRATION_ANON_KEY: ANON_KEY,
  SUPABASE_INTEGRATION_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
  SUPABASE_INTEGRATION_ADMIN_JWT: mint({ roles: ['admin'], subject: 'admin-ci' }),
  SUPABASE_INTEGRATION_FINANCE_JWT: mint({ roles: ['finance'], subject: 'finance-ci' }),
  SUPABASE_INTEGRATION_OPERATIONS_JWT: mint({ roles: ['operations'], subject: 'ops-ci' }),
  SUPABASE_INTEGRATION_GOVERNANCE_JWT: mint({ roles: ['executive_owner'], subject: 'gov-ci' }),
  SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT: mint({
    roles: ['branch_manager'],
    siteCodes: [BRANCH_SITE_CODE],
    subject: 'bm-in-ci',
  }),
  SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT: mint({
    roles: ['branch_manager'],
    siteCodes: [OUT_SITE_CODE],
    subject: 'bm-out-ci',
  }),
  SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT: mint({
    roles: ['branch_operator'],
    siteCodes: [BRANCH_SITE_CODE],
    subject: 'bo-ci',
  }),
  SUPABASE_INTEGRATION_PRINCIPAL_JWT: mint({ roles: [], subject: 'principal-ci' }),
  SUPABASE_INTEGRATION_BRANCH_SITE_CODE: BRANCH_SITE_CODE,
};

const scope = process.argv.slice(2);
const target = scope.length > 0 ? scope : ['src/features/channel-profitability'];

// Sequential file execution avoids cross-file races on the shared DB fixtures.
const args = ['vitest', 'run', ...target, '--no-file-parallelism'];
const result = spawnSync('npx', args, { env, stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
