// src/features/ai-sales-forecasting/__tests__/properties/accessControl.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for AI Sales Forecasting authorization + RLS scope
// (Module: ai-sales-forecasting / Sales_Forecast_Engine).
//
// **Validates: Requirements 7.4, 10.1, 10.2, 10.3, 10.6**
//   - Property 17: RLS read scope (P6 — read)      (Req 7.4, 10.1, 10.2, 10.3)
//   - Property 18: Write-path authorization (P6 — write)            (Req 10.6)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE access-control behaviour evaluated against
// the *authenticated caller's JWT claims* — at the RLS layer (the site-scoped
// read policies on sales_forecast / sales_forecast_item / forecast_override /
// forecast_accuracy / forecast_input_sync_log / forecast_audit_log, all gated
// `to authenticated` and reusing the C12 helpers `is_governance_role()` /
// `has_site_access()`), and inside the SECURITY DEFINER mutation RPCs, which
// re-check `is_forecast_admin()` (generate / sync / accuracy) or
// `can_override_forecast(site_code)` (overrides) and resolve the actor via
// `resolve_actor()`. There is no client-side function to property-test, so —
// exactly as the sibling C12 `accessControl.property.test.ts` and A1 suites do —
// we drive a REAL Supabase instance through SEVEN differently-claimed JWTs.
//
// Like the other DB-backed forecasting suites (auditTrail / syncLog), this file
// is self-contained and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND all seven JWTs (and the
// in-scope branch site_code) are present, so the default `npm test` run stays
// green on machines without a database (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE SEVEN JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin'        → is_forecast_admin() = true,
//       is_governance_role() = true (reads every site, may generate/sync/accuracy,
//       may override anywhere).
//   SUPABASE_INTEGRATION_OPERATIONS_JWT
//       app_metadata.roles includes 'operations'   → same write/read authority as
//       admin for this module (is_forecast_admin() + is_governance_role()).
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       READ-ONLY governance: roles includes 'finance' or 'executive_owner' (and
//       NOT admin/operations) → is_governance_role() = true (reads every site) but
//       is_forecast_admin() = false and can_override_forecast() = false (no writes).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       → reads only its in-scope site; may override its in-scope site; may NOT
//       generate/sync/record-accuracy.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT
//       roles: ['branch_manager'], site_codes does NOT include the in-scope test
//       site (scoped to some other site) → cannot read the in-scope test rows and
//       cannot override the in-scope forecast.
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT
//       roles: ['branch_operator'], site_codes includes the in-scope test site
//       → reads only its in-scope site; may NOT override and may NOT generate/
//       sync/record-accuracy.
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A "plain" principal: roles empty / no forecasting role → reads nothing and
//       performs no mutation.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the branch_manager / branch_operator (in-scope)
//       JWTs' app_metadata.site_codes claim. Must match the A1 Location format
//       ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g. "BKK-PILOT01-01"). A Location row
//       with that site_code is created on demand (find-or-create) by the suite, so
//       it only needs to exist in the JWT claim.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting):
//        supabase start
//        supabase db reset
//
//   2. Provision seven users and mint a JWT for each with the roles/site_codes
//      described above. The branch (in-scope) JWTs' site_codes claim must contain
//      the value exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_OPERATIONS_JWT=<operations JWT>
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<finance|executive_owner JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT=<in-scope branch_operator JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/accessControl.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any
// of the seven JWTs / the site_code is missing, the whole suite is skipped — it
// will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { OverrideType } from '../../types/forecasting';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC/SELECT calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// ===========================================================================
// Harness configuration (A1/C12 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const OPERATIONS_JWT = process.env.SUPABASE_INTEGRATION_OPERATIONS_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_MANAGER_OUT_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT;
const BRANCH_OPERATOR_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// All seven JWTs (plus connection env and the in-scope site_code) are required —
// partial config skips.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(OPERATIONS_JWT) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
  nonEmpty(BRANCH_MANAGER_OUT_JWT) &&
  nonEmpty(BRANCH_OPERATOR_JWT) &&
  nonEmpty(PRINCIPAL_JWT) &&
  nonEmpty(BRANCH_SITE_CODE);

const describeDb = DB_READY ? describe : describe.skip;

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture reads. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

/**
 * True when an error is a forecasting authorization rejection. The SECURITY
 * DEFINER mutation RPCs raise with SQLSTATE 42501 and a message of
 * "permission denied[: ...]". Direct table writes blocked by RLS also surface
 * 42501 / "permission denied" / "row-level security".
 */
function isPermissionDenied(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security')
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const OVERRIDE_TYPES: readonly OverrideType[] = ['pct', 'flat'];

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "ACL"); claimed by no branch JWT. */
function nextOutOfScopeSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `ACL-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}
// A monotonically advancing forecast/target date so each generation/accuracy
// recording targets a fresh (site_code, forecast_date|target_date).
let dateSeq = 0;
function nextForecastDate(): string {
  const base = Date.UTC(2031, 0, 1);
  dateSeq += 1;
  const d = new Date(base + dateSeq * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// ===== RPC helpers ==========================================================

/** A coherent 14-horizon payload (one item line per horizon reconciles the sum). */
function forecastPayload(): {
  revenueByHorizon: number[];
  items: Array<{ horizon_day: number; menu_item_ref: string; qty: number; revenue: number }>;
} {
  const revenueByHorizon = Array.from({ length: 14 }, (_, i) => 1000 + i * 10);
  const items = revenueByHorizon.map((rev, i) => ({
    horizon_day: i + 1,
    menu_item_ref: 'ITEM-1',
    qty: 10,
    revenue: rev,
  }));
  return { revenueByHorizon, items };
}

async function generateForecast(
  client: SupabaseClient,
  siteCode: string,
  forecastDate: string,
  modelVersion: string,
): Promise<{ runId: string | null; error: RpcError | null }> {
  const { revenueByHorizon, items } = forecastPayload();
  const { data, error } = await client.rpc('generate_forecast', {
    p_site_code: siteCode,
    p_forecast_date: forecastDate,
    p_model_version: modelVersion,
    p_input_hash: `hash-${modelVersion}`,
    p_revenue_by_horizon: revenueByHorizon,
    p_items: items,
    p_tolerance: 0.01,
  });
  return { runId: typeof data === 'string' ? data : null, error: toErr(error) };
}

async function recordInputSync(
  client: SupabaseClient,
  siteCode: string,
  source: 'pos' | 'line' | 'aggregator',
  status: 'success' | 'failed' | 'partial',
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
  return { id: typeof data === 'string' ? data : null, error: toErr(error) };
}

async function setDayOverride(
  client: SupabaseClient,
  forecastId: string,
  overrideType: OverrideType,
  value: number,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('set_day_override', {
    p_forecast_id: forecastId,
    p_override_type: overrideType,
    p_value: value,
  });
  return { id: typeof data === 'string' ? data : null, error: toErr(error) };
}

async function setItemOverride(
  client: SupabaseClient,
  forecastItemId: string,
  overrideType: OverrideType,
  value: number,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('set_item_override', {
    p_forecast_item_id: forecastItemId,
    p_override_type: overrideType,
    p_value: value,
  });
  return { id: typeof data === 'string' ? data : null, error: toErr(error) };
}

async function removeOverride(
  client: SupabaseClient,
  overrideId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('remove_override', { p_override_id: overrideId });
  return { error: toErr(error) };
}

async function recordDayCloseAccuracy(
  client: SupabaseClient,
  siteCode: string,
  targetDate: string,
  revenue: number,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('record_day_close_accuracy', {
    p_site_code: siteCode,
    p_target_date: targetDate,
    p_actuals: { revenue },
  });
  return { id: typeof data === 'string' ? data : null, error: toErr(error) };
}

// The six RLS-scoped readable forecasting tables.
type ForecastTable =
  | 'sales_forecast'
  | 'sales_forecast_item'
  | 'forecast_override'
  | 'forecast_accuracy'
  | 'forecast_input_sync_log'
  | 'forecast_audit_log';

const FORECAST_TABLES: readonly ForecastTable[] = [
  'sales_forecast',
  'sales_forecast_item',
  'forecast_override',
  'forecast_accuracy',
  'forecast_input_sync_log',
  'forecast_audit_log',
];

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('ai-sales-forecasting — authorization + RLS scope (DB properties)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const operations = DB_READY
    ? makeJwtClient(OPERATIONS_JWT as string)
    : (null as unknown as SupabaseClient);
  const governance = DB_READY
    ? makeJwtClient(GOVERNANCE_JWT as string)
    : (null as unknown as SupabaseClient);
  const branchManagerIn = DB_READY
    ? makeJwtClient(BRANCH_MANAGER_JWT as string)
    : (null as unknown as SupabaseClient);
  const branchManagerOut = DB_READY
    ? makeJwtClient(BRANCH_MANAGER_OUT_JWT as string)
    : (null as unknown as SupabaseClient);
  const branchOperator = DB_READY
    ? makeJwtClient(BRANCH_OPERATOR_JWT as string)
    : (null as unknown as SupabaseClient);
  const principal = DB_READY
    ? makeJwtClient(PRINCIPAL_JWT as string)
    : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Provisioned company that owns the test locations.
  let companyId = '';
  let createdCompany = false;
  // The in-scope site (branch JWTs are scoped here) and a fresh out-of-scope site.
  const siteIn = (BRANCH_SITE_CODE as string) ?? '';
  let siteOut = '';
  const createdLocationIds: string[] = [];
  const createdRunIds: string[] = [];
  const accuracySiteCodes = new Set<string>();

  // One representative readable row id per (table, site) for the read-scope matrix.
  type RowIds = Record<ForecastTable, string>;
  let rowsIn = {} as RowIds;
  let rowsOut = {} as RowIds;

  // A forecast on siteIn whose day/item ids drive the write-path override matrix.
  let dayForecastIdIn = '';
  let itemForecastIdIn = '';

  /** Count visible rows for a given id under a caller's RLS view (0 or 1). */
  async function visibleById(
    client: SupabaseClient,
    table: ForecastTable,
    id: string,
  ): Promise<number> {
    const { count, error } = await client
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('id', id);
    // RLS returns no error and simply scopes rows out; a genuine error should fail.
    if (error) throw new Error(`${table} read failed: ${error.message}`);
    return count ?? 0;
  }

  /** Find-or-create the active in-scope Location matching the branch JWTs' claim. */
  async function ensureInScopeLocation(): Promise<void> {
    const { data: existing, error: findErr } = await svc
      .from('locations')
      .select('id, company_id')
      .eq('site_code', siteIn)
      .maybeSingle();
    if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);
    if (existing) {
      companyId = existing.company_id as string;
      return; // shared fixture — do NOT track for teardown.
    }
    // Not present yet — create a company + active Location for it (tracked).
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `ACL Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'forecast-acl@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;
    createdCompany = true;
    await provisionLocation(siteIn, 'branch_kitchen');
  }

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `ACL ${siteCode}`,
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

  /** Resolve the horizon-1 forecast row id for a run. */
  async function dayForecastForRun(runId: string): Promise<string> {
    const { data, error } = await svc
      .from('sales_forecast')
      .select('id')
      .eq('generation_run_id', runId)
      .eq('horizon_day', 1)
      .limit(1);
    if (error) throw new Error(`read sales_forecast failed: ${error.message}`);
    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    if (!row) throw new Error('no horizon-1 forecast row for run');
    return (row as { id: string }).id;
  }

  /** Resolve a forecast-item id belonging to a run. */
  async function itemForecastForRun(runId: string): Promise<{ forecastId: string; itemId: string }> {
    const forecastId = await dayForecastForRun(runId);
    const { data, error } = await svc
      .from('sales_forecast_item')
      .select('id')
      .eq('forecast_id', forecastId)
      .limit(1);
    if (error) throw new Error(`read sales_forecast_item failed: ${error.message}`);
    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    if (!row) throw new Error('no item row for run');
    return { forecastId, itemId: (row as { id: string }).id };
  }

  /** Seed every readable table for a site and capture one representative id each. */
  async function seedReadFixtures(siteCode: string): Promise<RowIds> {
    const modelVersion = `acl-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const { runId, error } = await generateForecast(admin, siteCode, nextForecastDate(), modelVersion);
    if (error || !runId) throw new Error(`seed generate_forecast failed: ${error?.message ?? 'unknown'}`);
    createdRunIds.push(runId);

    const { forecastId, itemId } = await itemForecastForRun(runId);

    // forecast_override (day-level) via admin.
    const ov = await setDayOverride(admin, forecastId, 'pct', 10);
    if (ov.error || !ov.id) throw new Error(`seed set_day_override failed: ${ov.error?.message ?? 'unknown'}`);

    // forecast_input_sync_log via admin.
    const sync = await recordInputSync(admin, siteCode, 'pos', 'success', 10);
    if (sync.error || !sync.id) throw new Error(`seed record_input_sync failed: ${sync.error?.message ?? 'unknown'}`);

    // forecast_accuracy via admin (fresh target_date).
    const acc = await recordDayCloseAccuracy(admin, siteCode, nextForecastDate(), 1234);
    if (acc.error || !acc.id) throw new Error(`seed record_day_close_accuracy failed: ${acc.error?.message ?? 'unknown'}`);
    accuracySiteCodes.add(siteCode);

    // forecast_audit_log: pick any audit row for the site (service bypasses RLS).
    const { data: auditRows, error: auditErr } = await svc
      .from('forecast_audit_log')
      .select('id')
      .eq('site_code', siteCode)
      .limit(1);
    if (auditErr || !auditRows || auditRows.length === 0) {
      throw new Error(`seed audit lookup failed: ${auditErr?.message ?? 'no audit rows'}`);
    }

    return {
      sales_forecast: forecastId,
      sales_forecast_item: itemId,
      forecast_override: ov.id,
      forecast_accuracy: acc.id,
      forecast_input_sync_log: sync.id,
      forecast_audit_log: (auditRows[0] as { id: string }).id,
    };
  }

  beforeAll(async () => {
    if (!DB_READY) return;

    await ensureInScopeLocation();
    siteOut = nextOutOfScopeSiteCode();
    await provisionLocation(siteOut, 'central_kitchen');

    rowsIn = await seedReadFixtures(siteIn);
    rowsOut = await seedReadFixtures(siteOut);

    // A dedicated in-scope forecast for the write-path override matrix, so the
    // override negative/positive attempts never collide with the read fixtures.
    const wpModel = `acl-wp-${Date.now()}`;
    const { runId, error } = await generateForecast(admin, siteIn, nextForecastDate(), wpModel);
    if (error || !runId) throw new Error(`write-path seed failed: ${error?.message ?? 'unknown'}`);
    createdRunIds.push(runId);
    const { forecastId, itemId } = await itemForecastForRun(runId);
    dayForecastIdIn = forecastId;
    itemForecastIdIn = itemId;
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // forecast_audit_log and forecast_input_sync_log are append-only (DB triggers),
    // so their rows are intentionally left in place. Deleting a sales_forecast row
    // cascades to its sales_forecast_item lines and forecast_override rows.
    if (createdRunIds.length > 0) {
      await svc.from('sales_forecast').delete().in('generation_run_id', createdRunIds);
    }
    for (const site of accuracySiteCodes) {
      await svc.from('forecast_accuracy').delete().eq('site_code', site);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (createdCompany && companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =========================================================================
  // Property 17: RLS read scope (P6 — read)
  //   For any authenticated principal, reads of every forecasting table SHALL
  //   return rows only for Site_Codes where the principal holds a Governance_Role
  //   or has_site_access(site_code) is true, and SHALL return no rows otherwise.
  //   Req 7.4, 10.1, 10.2, 10.3
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 17: RLS read scope (P6 — read)', () => {
    type Caller =
      | 'admin'
      | 'operations'
      | 'governance'
      | 'branchManagerIn'
      | 'branchOperator'
      | 'branchManagerOut'
      | 'principal';

    const clientFor = (c: Caller): SupabaseClient => {
      switch (c) {
        case 'admin':
          return admin;
        case 'operations':
          return operations;
        case 'governance':
          return governance;
        case 'branchManagerIn':
          return branchManagerIn;
        case 'branchOperator':
          return branchOperator;
        case 'branchManagerOut':
          return branchManagerOut;
        case 'principal':
          return principal;
      }
    };

    // Governance roles (admin/operations/finance/executive_owner) read all sites.
    const GOVERNANCE_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
      'admin',
      'operations',
      'governance',
    ]);
    // Callers scoped to the in-scope test site (branch_manager / branch_operator).
    const IN_SCOPE_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
      'branchManagerIn',
      'branchOperator',
    ]);

    it('every caller sees forecasting rows exactly for the sites their claims permit', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<Caller>(
            'admin',
            'operations',
            'governance',
            'branchManagerIn',
            'branchOperator',
            'branchManagerOut',
            'principal',
          ),
          fc.constantFrom<ForecastTable>(...FORECAST_TABLES),
          async (callerKind, table) => {
            const client = clientFor(callerKind);
            const isGovernance = GOVERNANCE_CALLERS.has(callerKind);
            const isInScope = IN_SCOPE_CALLERS.has(callerKind);

            const inVisible = await visibleById(client, table, rowsIn[table]);
            const outVisible = await visibleById(client, table, rowsOut[table]);

            // Governance reads BOTH the in-scope and out-of-scope rows.
            if (isGovernance) {
              expect(inVisible).toBe(1);
              expect(outVisible).toBe(1);
              return;
            }
            // In-scope branch roles read the in-scope row only; never the other site.
            if (isInScope) {
              expect(inVisible).toBe(1);
              expect(outVisible).toBe(0);
              return;
            }
            // Out-of-scope branch_manager and the plain principal read neither.
            expect(inVisible).toBe(0);
            expect(outVisible).toBe(0);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 18: Write-path authorization (P6 — write)
  //   For any principal lacking the role permitted for a generation, override,
  //   synchronization, or accuracy mutation on a given Site_Code, the SECURITY
  //   DEFINER RPC SHALL reject the operation with a permission-denied error.
  //   Req 10.6
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 18: Write-path authorization (P6 — write)', () => {
    // Mutations gated by is_forecast_admin() (admin/operations only).
    type AdminOp = 'generate_forecast' | 'record_input_sync' | 'record_day_close_accuracy';
    // Mutations gated by can_override_forecast(site) (admin/operations anywhere,
    // branch_manager on its own site).
    type OverrideOp = 'set_day_override' | 'set_item_override' | 'remove_override';

    type UnauthCaller = 'governance' | 'branchManagerIn' | 'branchManagerOut' | 'branchOperator' | 'principal';
    const unauthClientFor = (c: UnauthCaller): SupabaseClient => {
      switch (c) {
        case 'governance':
          return governance;
        case 'branchManagerIn':
          return branchManagerIn;
        case 'branchManagerOut':
          return branchManagerOut;
        case 'branchOperator':
          return branchOperator;
        case 'principal':
          return principal;
      }
    };

    it('admin / operations may generate, sync, and record accuracy; in-scope branch_manager may override its site', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<'admin' | 'operations'>('admin', 'operations'),
          fc.constantFrom(...OVERRIDE_TYPES),
          fc.integer({ min: 0, max: 50 }),
          async (adminKind, overrideType, magnitude) => {
            const writer = adminKind === 'admin' ? admin : operations;

            // is_forecast_admin() write paths succeed.
            const gen = await generateForecast(writer, siteIn, nextForecastDate(), `acl-pos-${Date.now()}`);
            expect(gen.error).toBeNull();
            expect(gen.runId).toMatch(UUID_RE);
            createdRunIds.push(gen.runId as string);

            const sync = await recordInputSync(writer, siteIn, 'pos', 'success', 5);
            expect(sync.error).toBeNull();
            expect(sync.id).toMatch(UUID_RE);

            const acc = await recordDayCloseAccuracy(writer, siteIn, nextForecastDate(), 999);
            expect(acc.error).toBeNull();
            expect(acc.id).toMatch(UUID_RE);
            accuracySiteCodes.add(siteIn);

            // can_override_forecast(siteIn) write path: in-scope branch_manager
            // succeeds on the in-scope forecast, then we remove the override.
            const dayId = await dayForecastForRun(gen.runId as string);
            const mgrOv = await setDayOverride(branchManagerIn, dayId, overrideType, magnitude);
            expect(mgrOv.error).toBeNull();
            expect(mgrOv.id).toMatch(UUID_RE);
            const rm = await removeOverride(branchManagerIn, mgrOv.id as string);
            expect(rm.error).toBeNull();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('callers lacking is_forecast_admin() are rejected from generate / sync / accuracy', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<UnauthCaller>(
            'governance',
            'branchManagerIn',
            'branchManagerOut',
            'branchOperator',
            'principal',
          ),
          fc.constantFrom<AdminOp>('generate_forecast', 'record_input_sync', 'record_day_close_accuracy'),
          async (callerKind, op) => {
            const client = unauthClientFor(callerKind);
            let error: RpcError | null = null;
            let createdId: string | null = null;

            switch (op) {
              case 'generate_forecast': {
                const r = await generateForecast(client, siteIn, nextForecastDate(), `acl-neg-${Date.now()}`);
                error = r.error;
                createdId = r.runId;
                break;
              }
              case 'record_input_sync': {
                const r = await recordInputSync(client, siteIn, 'pos', 'success', 3);
                error = r.error;
                createdId = r.id;
                break;
              }
              case 'record_day_close_accuracy': {
                const r = await recordDayCloseAccuracy(client, siteIn, nextForecastDate(), 500);
                error = r.error;
                createdId = r.id;
                break;
              }
            }

            // The mutation must be rejected with permission denied and produce no row.
            expect(createdId).toBeNull();
            expect(error).not.toBeNull();
            expect(isPermissionDenied(error)).toBe(true);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('callers lacking can_override_forecast(site) are rejected from override mutations', async () => {
      // Everyone here lacks override authority on siteIn: read-only governance
      // (finance/executive_owner is not admin/operations), the out-of-scope
      // branch_manager (no site access), the branch_operator (not a manager), and
      // the plain principal.
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<UnauthCaller>(
            'governance',
            'branchManagerOut',
            'branchOperator',
            'principal',
          ),
          fc.constantFrom<OverrideOp>('set_day_override', 'set_item_override', 'remove_override'),
          fc.constantFrom(...OVERRIDE_TYPES),
          fc.integer({ min: 0, max: 50 }),
          async (callerKind, op, overrideType, magnitude) => {
            const client = unauthClientFor(callerKind);
            let error: RpcError | null = null;
            let createdId: string | null = null;

            switch (op) {
              case 'set_day_override': {
                const r = await setDayOverride(client, dayForecastIdIn, overrideType, magnitude);
                error = r.error;
                createdId = r.id;
                break;
              }
              case 'set_item_override': {
                const r = await setItemOverride(client, itemForecastIdIn, overrideType, magnitude);
                error = r.error;
                createdId = r.id;
                break;
              }
              case 'remove_override': {
                // Provision a real active override (via admin) for the unauthorized
                // caller to attempt to remove; it must stay active afterwards.
                const seed = await setDayOverride(admin, dayForecastIdIn, 'pct', 5);
                expect(seed.error).toBeNull();
                expect(seed.id).toMatch(UUID_RE);
                const r = await removeOverride(client, seed.id as string);
                error = r.error;

                // The override the unauthorized caller targeted is still active.
                const { data: row } = await svc
                  .from('forecast_override')
                  .select('is_active')
                  .eq('id', seed.id as string)
                  .single();
                expect((row as { is_active: boolean } | null)?.is_active).toBe(true);

                // Clean up via admin so the single-active-override index stays clear.
                await removeOverride(admin, seed.id as string);
                break;
              }
            }

            expect(isPermissionDenied(error)).toBe(true);
            if (op !== 'remove_override') {
              expect(createdId).toBeNull();
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
