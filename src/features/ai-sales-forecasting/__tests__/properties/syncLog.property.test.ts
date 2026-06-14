// src/features/ai-sales-forecasting/__tests__/properties/syncLog.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Sales Forecasting input-synchronization log
// (Module: ai-sales-forecasting / Sales_Forecast_Engine).
//
// **Validates: Requirements 3.2, 3.5**
//   - Property 7: Sync log immutability        (Req 3.2)
//   - Property 8: Sync freshness resolution    (Req 3.5)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour of the append-only
// `public.forecast_input_sync_log` table, its immutability trigger
// (`public.prevent_sync_log_mutation`), the SECURITY DEFINER RPC that appends
// rows (`public.record_input_sync` -> input_synced / input_sync_failed), and the
// SECURITY INVOKER read RPC (`public.get_sync_freshness`). They can only be
// verified against a real Postgres + PostgREST stack, so they follow the same
// opt-in, env-gated pattern as the A1/C12 property suites: the suite talks to a
// real Supabase instance and is SKIPPED by default so the normal `npm test`
// run stays green on machines without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures A1 + C12 + forecasting RPCs exist
//
//   2. Mint a JWT whose app_metadata.roles contains a forecast-admin role
//      (admin or operations). record_input_sync calls is_forecast_admin(); a
//      plain anon / service_role token does NOT pass.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>   # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                  # privileged RPCs
//
//   4. Run just this file:
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/syncLog.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build (exit 0, tests skipped).
//
// NOTE: forecast_input_sync_log is append-only (Property 7 is precisely that the
// immutability trigger rejects UPDATE/DELETE). Teardown therefore removes only
// the locations / company it provisioned — it never attempts to delete sync-log
// or audit rows. Because rows for a site accumulate and cannot be deleted, the
// freshness property (Property 8) computes its EXPECTED values from the actual
// DB rows for the site at assertion time, so it stays self-consistent across
// iterations regardless of accumulation.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SyncSource, SyncStatus } from '../../types/forecasting';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Every Sync_Source enum value (mirrors public.sync_source).
const SYNC_SOURCES: readonly SyncSource[] = ['pos', 'line', 'aggregator'];
// Every Sync_Status enum value (mirrors public.sync_status).
const SYNC_STATUSES: readonly SyncStatus[] = ['success', 'failed', 'partial'];

// ===========================================================================
// Harness configuration (A1/C12 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const DB_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof ADMIN_JWT === 'string' &&
  ADMIN_JWT.length > 0;

const describeDb = DB_READY ? describe : describe.skip;

/** Forecast-admin-scoped client (admin role): passes is_forecast_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/** Service-role client for provisioning, teardown, and mutation attempts. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

// A single forecast_input_sync_log row, as selected by these tests.
interface SyncLogRow {
  id: string;
  source: SyncSource;
  site_code: string;
  status: SyncStatus;
  record_count: number;
  error_detail: Record<string, unknown> | null;
  synced_at: string;
}

const SYNC_COLUMNS = 'id, source, site_code, status, record_count, error_detail, synced_at';

// A single row returned by get_sync_freshness.
interface FreshnessRow {
  site_code: string;
  source: SyncSource;
  last_success_synced_at: string | null;
  last_success_record_count: number | null;
  last_attempt_synced_at: string | null;
  last_attempt_status: SyncStatus | null;
  last_attempt_record_count: number | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "SLU". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `SLU-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// ===== RPC / data helpers ===================================================

async function recordInputSync(
  client: SupabaseClient,
  siteCode: string,
  source: SyncSource,
  status: SyncStatus,
  recordCount: number,
  errorDetail: Record<string, unknown> | null = null,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('record_input_sync', {
    p_site_code: siteCode,
    p_source: source,
    p_status: status,
    p_record_count: recordCount,
    p_error_detail: errorDetail,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function getSyncFreshness(
  client: SupabaseClient,
  siteCode: string,
): Promise<FreshnessRow[]> {
  const { data, error } = await client.rpc('get_sync_freshness', { p_site_code: siteCode });
  if (error) throw new Error(`get_sync_freshness failed: ${error.message}`);
  return (data ?? []) as FreshnessRow[];
}

const epoch = (iso: string | null): number => (iso === null ? NaN : Date.parse(iso));

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('ai-sales-forecasting — Input synchronization log (DB properties)', () => {
  const admin = DB_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active branch sites provisioned up-front for the two properties.
  let siteImmutable = '';
  let siteFreshness = '';

  const createdLocationIds: string[] = [];

  /** All sync-log rows for a site (service client bypasses RLS). */
  async function syncRows(siteCode: string): Promise<SyncLogRow[]> {
    const { data, error } = await svc
      .from('forecast_input_sync_log')
      .select(SYNC_COLUMNS)
      .eq('site_code', siteCode);
    if (error) throw new Error(`failed to read sync log: ${error.message}`);
    return (data ?? []) as SyncLogRow[];
  }

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Sync Log ${siteCode}`,
        site_code: siteCode,
        location_type: locationType,
        is_active: true,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
    }
    createdLocationIds.push(data.id as string);
    return data.id as string;
  }

  beforeAll(async () => {
    if (!DB_READY) return;

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Sync Log Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'sync-log@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    siteImmutable = nextActiveSiteCode();
    siteFreshness = nextActiveSiteCode();
    await provisionLocation(siteImmutable, 'branch_kitchen');
    await provisionLocation(siteFreshness, 'central_kitchen');
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // forecast_input_sync_log and forecast_audit_log are append-only (enforced
    // by DB triggers and asserted by Property 7), so their rows are intentionally
    // left in place. Only the provisioned A1 rows are removed.
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =========================================================================
  // Feature: ai-sales-forecasting, Property 7: Sync log immutability
  //   For any persisted Forecast_Input_Sync_Log entry, an UPDATE or DELETE
  //   operation SHALL be rejected by the database. The service-role client
  //   bypasses RLS, but the BEFORE UPDATE OR DELETE trigger
  //   (prevent_sync_log_mutation) still fires, so the rejection holds even for
  //   service-role, and the row is left unchanged. Req 3.2
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 7: Sync log immutability', () => {
    it('rejects UPDATE and DELETE on an existing sync-log row and leaves it unchanged', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...SYNC_SOURCES),
          fc.constantFrom(...SYNC_STATUSES),
          fc.integer({ min: 0, max: 100_000 }),
          async (source, status, recordCount) => {
            // Arrange: append a fresh sync-log row via the SECURITY DEFINER RPC.
            const errorDetail = status === 'failed' ? { reason: 'synthetic failure' } : null;
            const { id, error } = await recordInputSync(
              admin,
              siteImmutable,
              source,
              status,
              recordCount,
              errorDetail,
            );
            expect(error).toBeNull();
            expect(id).toMatch(UUID_RE);
            const syncId = id as string;

            // Snapshot the row as persisted.
            const { data: original, error: readErr } = await svc
              .from('forecast_input_sync_log')
              .select(SYNC_COLUMNS)
              .eq('id', syncId)
              .single();
            expect(readErr).toBeNull();
            const before = original as SyncLogRow;

            // Act 1: UPDATE is rejected by the immutability trigger.
            const upd = await svc
              .from('forecast_input_sync_log')
              .update({ record_count: recordCount + 1, status: 'failed' })
              .eq('id', syncId)
              .select('id');
            expect(upd.error).not.toBeNull();
            expect(upd.error?.message ?? '').toMatch(/append-only|not allowed/i);

            // Act 2: DELETE is rejected by the immutability trigger.
            const del = await svc
              .from('forecast_input_sync_log')
              .delete()
              .eq('id', syncId)
              .select('id');
            expect(del.error).not.toBeNull();
            expect(del.error?.message ?? '').toMatch(/append-only|not allowed/i);

            // Assert: the row is unchanged and still present.
            const { data: reread, error: rereadErr } = await svc
              .from('forecast_input_sync_log')
              .select(SYNC_COLUMNS)
              .eq('id', syncId)
              .single();
            expect(rereadErr).toBeNull();
            const after = reread as SyncLogRow;
            expect(after.id).toBe(before.id);
            expect(after.source).toBe(before.source);
            expect(after.site_code).toBe(before.site_code);
            expect(after.status).toBe(before.status);
            expect(after.record_count).toBe(before.record_count);
            expect(after.synced_at).toBe(before.synced_at);
            // The blocked UPDATE never changed status to failed.
            expect(after.status).toBe(status);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Feature: ai-sales-forecasting, Property 8: Sync freshness resolution
  //   For any set of Forecast_Input_Sync_Log entries for a Site_Code, the
  //   reported freshness per Sync_Source SHALL equal the maximum synced_at among
  //   entries with status success for that Site_Code and Sync_Source. The
  //   EXPECTED values are computed from the actual DB rows for the site at
  //   assertion time, so the property stays self-consistent under the
  //   append-only table's accumulation across iterations. Req 3.5
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 8: Sync freshness resolution', () => {
    it('reports per-source freshness as the max synced_at among successful syncs', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              source: fc.constantFrom(...SYNC_SOURCES),
              status: fc.constantFrom(...SYNC_STATUSES),
              recordCount: fc.integer({ min: 0, max: 50_000 }),
            }),
            { minLength: 1, maxLength: 5 },
          ),
          async (attempts) => {
            // Arrange: append the generated sequence of sync attempts. Each RPC
            // call is its own transaction, so synced_at is assigned server-side
            // in append order.
            for (const a of attempts) {
              const errorDetail = a.status === 'failed' ? { reason: 'synthetic failure' } : null;
              const { id, error } = await recordInputSync(
                admin,
                siteFreshness,
                a.source,
                a.status,
                a.recordCount,
                errorDetail,
              );
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
            }

            // Compute the EXPECTED freshness from the actual DB state for the site.
            const rows = await syncRows(siteFreshness);
            expect(rows.length).toBeGreaterThan(0);

            const expectedSuccessMax = new Map<SyncSource, number>();
            const expectedAttemptMax = new Map<SyncSource, number>();
            const sourcesWithAttempts = new Set<SyncSource>();
            for (const r of rows) {
              sourcesWithAttempts.add(r.source);
              const t = epoch(r.synced_at);
              const prevAttempt = expectedAttemptMax.get(r.source);
              if (prevAttempt === undefined || t > prevAttempt) {
                expectedAttemptMax.set(r.source, t);
              }
              if (r.status === 'success') {
                const prevSuccess = expectedSuccessMax.get(r.source);
                if (prevSuccess === undefined || t > prevSuccess) {
                  expectedSuccessMax.set(r.source, t);
                }
              }
            }

            // Act: read freshness through the RPC.
            const freshness = await getSyncFreshness(admin, siteFreshness);
            const bySource = new Map<SyncSource, FreshnessRow>();
            for (const f of freshness) bySource.set(f.source, f);

            // Assert 1: exactly the sources with attempts are reported.
            expect(new Set(freshness.map((f) => f.source))).toEqual(sourcesWithAttempts);

            // Assert 2: per-source success freshness equals the max success synced_at;
            //           null when the source has no successful sync.
            for (const source of sourcesWithAttempts) {
              const row = bySource.get(source);
              expect(row).toBeDefined();
              const expectedSuccess = expectedSuccessMax.get(source);
              if (expectedSuccess === undefined) {
                expect((row as FreshnessRow).last_success_synced_at).toBeNull();
              } else {
                expect(epoch((row as FreshnessRow).last_success_synced_at)).toBe(expectedSuccess);
              }
              // Assert 3: the latest-attempt freshness equals the max attempt synced_at.
              expect(epoch((row as FreshnessRow).last_attempt_synced_at)).toBe(
                expectedAttemptMax.get(source),
              );
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
