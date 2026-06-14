// src/features/enterprise-structure/__tests__/properties/company.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Company database logic (Module A1).
// Exercises the Security Definer RPC contract: create_company,
// deactivate_company, plus the create_brand dependency for the cascade-guard.
//
// **Validates: Requirements 1.1, 1.2, 1.5**
//   - Property 1: Company creation produces valid record
//   - Property 2: tax_id uniqueness enforcement
//   - Property 3: Company deactivation blocked by active brands
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These properties describe DATABASE behaviour (UUID generation, is_active /
// created_at defaults, the unique(tax_id) constraint, and the deactivate guard
// inside deactivate_company). They can only be verified against a real Postgres
// + PostgREST stack — there is no in-process DB harness (no pg-mem / pglite) in
// this repo. We therefore follow the same opt-in pattern as
// `src/lib/schemas/__tests__/sensory-panel-rls.integration.test.ts`: the suite
// talks to a real Supabase instance and is SKIPPED by default so that the
// normal `npm test` run stays green on machines without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 RPCs + tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains a governance role
//      (one of: admin, operations, finance, executive_owner). create_company /
//      deactivate_company call is_enterprise_governance_role(), so a plain
//      anon or service_role token will NOT pass the governance check.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>   # teardown
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<governance-role JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/enterprise-structure/__tests__/properties/company.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB-backed fast-check suites run 100 iterations with several network round-trips
// each; raise the per-test/hook budgets file-wide so a busy local Supabase stack
// never trips vitest's 5s default timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

// fast-check run budget — task requires a minimum of 100 runs. DB round-trips
// are expensive, so each run is kept to a small, bounded number of RPC calls.
const NUM_RUNS = 100;

// ===== Harness configuration ================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;

const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof GOVERNANCE_JWT === 'string' &&
  GOVERNANCE_JWT.length > 0;

// Skip the entire suite unless explicitly opted-in with a configured DB.
const describeDb = INTEGRATION_READY ? describe : describe.skip;

/** Governance-scoped client: passes is_enterprise_governance_role(). */
function makeGovernanceClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${GOVERNANCE_JWT}` } },
  });
}

/** Service-role client for teardown (bypasses RLS). */
function makeAdminClient(): SupabaseClient | null {
  if (!SERVICE_KEY) return null;
  return createClient(URL as string, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ===== Generators ===========================================================

// Process-unique 13-digit tax_id source. Using a deterministic counter avoids
// spurious uniqueness collisions between fast-check runs while still producing
// a fresh, valid Thai tax_id (^\d{13}$) for every company we create.
const RUN_STAMP = String(Date.now() % 10_000_000).padStart(7, '0'); // 7 digits
let taxIdCounter = 0;
function nextTaxId(): string {
  taxIdCounter += 1;
  return `${RUN_STAMP}${String(taxIdCounter % 1_000_000).padStart(6, '0')}`; // 13 digits
}

// Process-unique brand_code (^[A-Z0-9]{3,10}$), unique within a fresh company.
let brandCounter = 0;
function nextBrandCode(): string {
  brandCounter += 1;
  return `B${String(brandCounter % 100000).padStart(5, '0')}`; // e.g. B00001 (6 chars)
}

/** company_name that is 1..200 chars after trim (RPC trims before length check). */
const validCompanyName = fc
  .string({ minLength: 1, maxLength: 200 })
  .map((s) => s.trim())
  .filter((s) => s.length >= 1 && s.length <= 200);

/** contact_email matching the RPC regex ^[^@]+@[^@]+\.[^@]+$. */
const validEmail = fc
  .tuple(
    fc.stringMatching(/^[a-z0-9]{1,12}$/),
    fc.stringMatching(/^[a-z0-9]{1,12}$/),
    fc.constantFrom('com', 'co.th', 'org', 'net'),
  )
  .map(([local, domain, tld]) => `${local}@${domain}.${tld}`);

/** brand_name that is 1..100 chars after trim. */
const validBrandName = fc
  .string({ minLength: 1, maxLength: 100 })
  .map((s) => s.trim())
  .filter((s) => s.length >= 1 && s.length <= 100);

// ===== RPC helpers ==========================================================

interface RpcError {
  message: string;
  code?: string;
}

async function createCompany(
  client: SupabaseClient,
  name: string,
  taxId: string,
  email: string,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('create_company', {
    p_company_name: name,
    p_tax_id: taxId,
    p_contact_email: email,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function createBrand(
  client: SupabaseClient,
  companyId: string,
  name: string,
  code: string,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('create_brand', {
    p_company_id: companyId,
    p_brand_name: name,
    p_brand_code: code,
    p_description: null,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function deactivateCompany(
  client: SupabaseClient,
  companyId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('deactivate_company', { p_company_id: companyId });
  return { error: error ? { message: error.message, code: error.code } : null };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ===== Tests ================================================================

describeDb('enterprise-structure-topology — Company operations (DB properties)', () => {
  const client = INTEGRATION_READY ? makeGovernanceClient() : (null as unknown as SupabaseClient);
  const admin = INTEGRATION_READY ? makeAdminClient() : null;

  // Track everything we insert so teardown can remove it (service_role bypasses
  // RLS; brands must be deleted before their parent company FK).
  const createdCompanyIds: string[] = [];
  const createdBrandIds: string[] = [];

  afterAll(async () => {
    if (!admin) return;
    if (createdBrandIds.length > 0) {
      await admin.from('brands').delete().in('id', createdBrandIds);
    }
    if (createdCompanyIds.length > 0) {
      await admin.from('companies').delete().in('id', createdCompanyIds);
    }
  });

  // =========================================================================
  // Property 1: Company creation produces valid record
  //   Req 1.1 — valid inputs → record with generated UUID, is_active=true,
  //   created_at timestamp.
  // =========================================================================
  describe('Feature: enterprise-structure-topology, Property 1: Company creation produces valid record', () => {
    it('valid inputs create a record with UUID, is_active=true, and created_at', async () => {
      await fc.assert(
        fc.asyncProperty(
          validCompanyName,
          validEmail,
          async (companyName, email) => {
            const taxId = nextTaxId();
            const { id, error } = await createCompany(client, companyName, taxId, email);

            expect(error).toBeNull();
            expect(id).not.toBeNull();
            expect(id as string).toMatch(UUID_RE);
            createdCompanyIds.push(id as string);

            // Verify the persisted record reflects the required defaults.
            const { data: row, error: readErr } = await client
              .from('companies')
              .select('id, company_name, tax_id, is_active, created_at')
              .eq('id', id as string)
              .single();

            expect(readErr).toBeNull();
            expect(row?.id).toBe(id);
            expect(row?.tax_id).toBe(taxId);
            expect(row?.company_name).toBe(companyName.trim());
            expect(row?.is_active).toBe(true);
            expect(row?.created_at).toBeTruthy();
            expect(Number.isNaN(Date.parse(row?.created_at as string))).toBe(false);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 2: tax_id uniqueness enforcement
  //   Req 1.2 — a second company with a duplicate tax_id is rejected.
  // =========================================================================
  describe('Feature: enterprise-structure-topology, Property 2: tax_id uniqueness enforcement', () => {
    it('a second company with the same tax_id is rejected', async () => {
      await fc.assert(
        fc.asyncProperty(
          validCompanyName,
          validCompanyName,
          validEmail,
          async (firstName, secondName, email) => {
            const taxId = nextTaxId();

            const first = await createCompany(client, firstName, taxId, email);
            expect(first.error).toBeNull();
            expect(first.id).not.toBeNull();
            createdCompanyIds.push(first.id as string);

            // Same tax_id → must be rejected by the unique constraint.
            const second = await createCompany(client, secondName, taxId, email);
            expect(second.error).not.toBeNull();
            // Postgres unique_violation = SQLSTATE 23505; PostgREST may relabel.
            expect(second.error?.code ?? second.error?.message ?? '').toMatch(
              /23505|duplicate|unique|already exists|PGRST/i,
            );
            // No row should have been created for the duplicate.
            if (second.id) createdCompanyIds.push(second.id);
            expect(second.id).toBeNull();
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 3: Company deactivation blocked by active brands
  //   Req 1.5 — a company with >= 1 active brand cannot be deactivated.
  // =========================================================================
  describe('Feature: enterprise-structure-topology, Property 3: Company deactivation blocked by active brands', () => {
    it('deactivation is rejected while at least one active brand exists', async () => {
      await fc.assert(
        fc.asyncProperty(
          validCompanyName,
          validBrandName,
          async (companyName, brandName) => {
            const taxId = nextTaxId();
            const brandCode = nextBrandCode();

            // Arrange: an active company with one active brand.
            const company = await createCompany(client, companyName, taxId, 'ops@tcck.co.th');
            expect(company.error).toBeNull();
            expect(company.id).not.toBeNull();
            createdCompanyIds.push(company.id as string);

            const brand = await createBrand(client, company.id as string, brandName, brandCode);
            expect(brand.error).toBeNull();
            expect(brand.id).not.toBeNull();
            createdBrandIds.push(brand.id as string);

            // Act + Assert: deactivating the company must be blocked.
            const { error } = await deactivateCompany(client, company.id as string);
            expect(error).not.toBeNull();
            expect(error?.message ?? '').toMatch(/active brand/i);

            // And the company must still be active.
            const { data: row } = await client
              .from('companies')
              .select('is_active')
              .eq('id', company.id as string)
              .single();
            expect(row?.is_active).toBe(true);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
