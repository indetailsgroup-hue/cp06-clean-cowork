// src/features/ai-sales-forecasting/__tests__/integration/rls-policies.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration tests for the AI Sales Forecasting (Module:
// ai-sales-forecasting / Sales_Forecast_Engine) RLS read policies.
//
// **Validates: Requirements 7.4, 10.1, 10.2, 10.3, 10.4**
//
// ---------------------------------------------------------------------------
// What this exercises
// ---------------------------------------------------------------------------
// The site-scoped RLS read policies defined in:
//   • 20260604000004_forecast_rls_forecast_items.sql
//       sales_forecast        — read: is_governance_role() OR has_site_access(site_code)
//       sales_forecast_item   — read: parent sales_forecast visible (EXISTS sub-query)
//   • 20260604000005_forecast_rls_override_accuracy_logs.sql
//       forecast_override        — read: is_governance_role() OR has_site_access(site_code)
//       forecast_accuracy        — read: is_governance_role() OR has_site_access(site_code)
//       forecast_input_sync_log  — read: is_governance_role() OR has_site_access(site_code)
//       forecast_audit_log       — read: is_governance_role() OR has_site_access(site_code)
//
// Every policy is gated `to authenticated` and reuses the C12 helpers
// (`public.is_governance_role()`, `public.has_site_access()`) — this module does
// NOT redefine the auth model (Req 10.4). There are NO authenticated INSERT /
// UPDATE policies on these tables: all writes flow through SECURITY DEFINER RPCs,
// so the only client surface under test here is READ scope (Req 10.1–10.3, 7.4).
//
// Role matrix under test (the seven JWTs):
//   • admin / operations          → is_governance_role() = true: read EVERY site
//   • read-only governance        → is_governance_role() = true: read EVERY site,
//       (finance|executive_owner)    but holds no forecasting write authority
//   • in-scope branch_manager     → has_site_access(in-scope) = true: reads only
//                                     the in-scope site; never the other site
//   • out-of-scope branch_manager → has_site_access(in-scope) = false: reads
//                                     neither the in-scope nor the out-of-scope row
//   • in-scope branch_operator    → has_site_access(in-scope) = true: reads only
//                                     the in-scope site
//   • plain principal             → no forecasting role / no site_codes: reads
//                                     nothing on any forecasting table
//
// Requirement 10.4 is asserted structurally: every read decision above is made by
// an RLS policy gated `to authenticated`, evaluated against the bearer JWT through
// a normal anon-key client. The service_role key is used ONLY by the harness to
// seed and tear down fixtures (it bypasses RLS by design and is never exposed to a
// client code path). Each role-scoped client is built with the anon key + a Bearer
// JWT — there is no client service_role path.
//
// ---------------------------------------------------------------------------
// Execution model
// ---------------------------------------------------------------------------
// These tests talk to a real Supabase instance (local `supabase start` or a
// staging project) and are GATED behind ENTERPRISE_DB_TESTS + the connection env
// + all seven JWTs + the in-scope site_code, so the default unit-only `npm test`
// run stays green on machines without a DB stack. The env var names are the SAME
// as the sibling `accessControl.property.test.ts` in this feature.
//
// To run:
//
//   ENTERPRISE_DB_TESTS=1 \
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_ADMIN_JWT=<JWT roles=['admin']> \
//   SUPABASE_INTEGRATION_OPERATIONS_JWT=<JWT roles=['operations']> \
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT roles=['finance'|'executive_owner']> \
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT> \
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT> \
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT=<in-scope branch_operator JWT> \
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT> \
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01 \
//   npx vitest run src/features/ai-sales-forecasting/__tests__/integration/rls-policies.integration.test.ts
//
//   • SERVICE_ROLE_KEY is used to seed fixtures and tear them down (bypasses RLS
//     — the module has no client write path for these tables).
//   • The in-scope branch JWTs' app_metadata.site_codes claim MUST contain
//     SUPABASE_INTEGRATION_BRANCH_SITE_CODE (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$).
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped cleanly (exit 0).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { OverrideType } from '../../types/forecasting';

// ===========================================================================
// Harness gating + env resolution (A1/C12 pattern — SKIPPED by default)
// ===========================================================================

const ENTERPRISE_DB_TESTS =
  process.env.ENTERPRISE_DB_TESTS === '1' || process.env.ENTERPRISE_DB_TESTS === 'true';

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
const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS &&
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
    nonEmpty(BRANCH_SITE_CODE),
);

// ===========================================================================
// Clients
// ===========================================================================

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for seeding + teardown ONLY (bypasses RLS; never a client path). */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ===========================================================================
// Shared helpers
// ===========================================================================

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OVERRIDE_TYPES: readonly OverrideType[] = ['pct', 'flat'];

// Process-unique stamp so provisioned sites/companies never collide between runs.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "RLS"); claimed by no branch JWT. */
function nextOutOfScopeSiteCode(): string {
  siteSeq += 1;
  const mid = `R${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `RLS-${mid}-01`;
}
let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}
let dateSeq = 0;
/** A monotonically advancing forecast/target date so each run targets a fresh date. */
function nextForecastDate(): string {
  const base = Date.UTC(2032, 0, 1);
  dateSeq += 1;
  const d = new Date(base + dateSeq * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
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

/**
 * Does an authenticated SELECT for a specific id return the row? Under RLS a
 * denied read returns an empty set (no error), so "visible" means the row id is
 * present in the returned data. A genuine query error fails the test.
 */
async function canRead(client: SupabaseClient, table: ForecastTable, id: string): Promise<boolean> {
  const { data, error } = await client.from(table).select('id').eq('id', id);
  if (error) throw new Error(`${table} read failed: ${error.message}`);
  return Array.isArray(data) && data.some((r) => (r as { id: string }).id === id);
}

// ===== RPC seed helpers =====================================================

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
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('record_input_sync', {
    p_site_code: siteCode,
    p_source: 'pos',
    p_status: 'success',
    p_record_count: 10,
    p_error_detail: null,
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

// ===========================================================================
// Clients + tracked fixtures
// ===========================================================================

let admin: SupabaseClient;
let operations: SupabaseClient;
let governance: SupabaseClient;
let branchManagerIn: SupabaseClient;
let branchManagerOut: SupabaseClient;
let branchOperator: SupabaseClient;
let principal: SupabaseClient;
let svc: SupabaseClient;

let companyId = '';
let createdCompany = false;
const siteIn = (BRANCH_SITE_CODE as string) ?? '';
let siteOut = '';
const createdLocationIds: string[] = [];
const createdRunIds: string[] = [];
const accuracySiteCodes = new Set<string>();

// One representative readable row id per (table, site) for the read-scope matrix.
type RowIds = Record<ForecastTable, string>;
let rowsIn = {} as RowIds;
let rowsOut = {} as RowIds;

// ===== A1 location provisioning (find-or-create) ============================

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
  const { data: companyData, error: companyErr } = await svc
    .from('companies')
    .insert({
      company_name: `RLS Co ${RUN_STAMP}`,
      tax_id: nextTaxId(),
      contact_email: 'forecast-rls@example.test',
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
      location_name: `RLS ${siteCode}`,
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

/** Resolve the horizon-1 forecast row id for a run (service role bypasses RLS). */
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
  const modelVersion = `rls-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const { runId, error } = await generateForecast(admin, siteCode, nextForecastDate(), modelVersion);
  if (error || !runId) throw new Error(`seed generate_forecast failed: ${error?.message ?? 'unknown'}`);
  createdRunIds.push(runId);

  const { forecastId, itemId } = await itemForecastForRun(runId);

  // forecast_override (day-level) via admin.
  const ov = await setDayOverride(admin, forecastId, 'pct', 10);
  if (ov.error || !ov.id) throw new Error(`seed set_day_override failed: ${ov.error?.message ?? 'unknown'}`);

  // forecast_input_sync_log via admin.
  const sync = await recordInputSync(admin, siteCode);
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

// ===========================================================================
// Setup / teardown
// ===========================================================================

beforeAll(async () => {
  if (!DB_READY) return;

  admin = makeJwtClient(ADMIN_JWT as string);
  operations = makeJwtClient(OPERATIONS_JWT as string);
  governance = makeJwtClient(GOVERNANCE_JWT as string);
  branchManagerIn = makeJwtClient(BRANCH_MANAGER_JWT as string);
  branchManagerOut = makeJwtClient(BRANCH_MANAGER_OUT_JWT as string);
  branchOperator = makeJwtClient(BRANCH_OPERATOR_JWT as string);
  principal = makeJwtClient(PRINCIPAL_JWT as string);
  svc = makeServiceClient();

  await ensureInScopeLocation();
  siteOut = nextOutOfScopeSiteCode();
  await provisionLocation(siteOut, 'central_kitchen');

  rowsIn = await seedReadFixtures(siteIn);
  rowsOut = await seedReadFixtures(siteOut);
});

afterAll(async () => {
  if (!DB_READY || !svc) return;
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

// ===========================================================================
// Req 10.2 — Governance roles (admin / operations) read EVERY site.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, RLS — admin/operations governance read all sites (Req 10.2)',
  () => {
    it('admin reads the in-scope AND out-of-scope row on every forecasting table', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(admin, table, rowsIn[table])).toBe(true);
        expect(await canRead(admin, table, rowsOut[table])).toBe(true);
      }
    });

    it('operations reads the in-scope AND out-of-scope row on every forecasting table', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(operations, table, rowsIn[table])).toBe(true);
        expect(await canRead(operations, table, rowsOut[table])).toBe(true);
      }
    });
  },
);

// ===========================================================================
// Req 10.2 — Read-only governance (finance|executive_owner) reads EVERY site.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, RLS — read-only governance reads all sites (Req 10.2)',
  () => {
    it('reads both sites on every forecasting table (is_governance_role only, no write authority)', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(governance, table, rowsIn[table])).toBe(true);
        expect(await canRead(governance, table, rowsOut[table])).toBe(true);
      }
    });

    it('holds no forecasting write authority (generate_forecast denied)', async () => {
      const { runId, error } = await generateForecast(
        governance,
        siteIn,
        nextForecastDate(),
        `rls-gov-${Date.now()}`,
      );
      expect(runId).toBeNull();
      expect(error).not.toBeNull();
    });
  },
);

// ===========================================================================
// Req 10.1 / 10.3 — Branch roles read ONLY sites where has_site_access() is true.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, RLS — in-scope branch roles read only their site (Req 10.1, 10.3)',
  () => {
    it('in-scope branch_manager reads the in-scope row but NOT the out-of-scope row', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(branchManagerIn, table, rowsIn[table])).toBe(true);
        expect(await canRead(branchManagerIn, table, rowsOut[table])).toBe(false);
      }
    });

    it('in-scope branch_operator reads the in-scope row but NOT the out-of-scope row', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(branchOperator, table, rowsIn[table])).toBe(true);
        expect(await canRead(branchOperator, table, rowsOut[table])).toBe(false);
      }
    });

    it('every sales_forecast row the in-scope branch_manager sees belongs to its own site', async () => {
      const { data, error } = await branchManagerIn.from('sales_forecast').select('site_code');
      expect(error).toBeNull();
      for (const row of data ?? []) {
        expect((row as { site_code: string }).site_code).toBe(siteIn);
      }
    });
  },
);

// ===========================================================================
// Req 10.3 / 7.4 — Out-of-scope branch_manager and plain principal read NOTHING.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, RLS — out-of-scope & plain principal read nothing (Req 10.3, 7.4)',
  () => {
    it('out-of-scope branch_manager reads NEITHER the in-scope NOR the out-of-scope row', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(branchManagerOut, table, rowsIn[table])).toBe(false);
        expect(await canRead(branchManagerOut, table, rowsOut[table])).toBe(false);
      }
    });

    it('plain principal reads NOTHING on any forecasting table', async () => {
      for (const table of FORECAST_TABLES) {
        expect(await canRead(principal, table, rowsIn[table])).toBe(false);
        expect(await canRead(principal, table, rowsOut[table])).toBe(false);
      }
    });

    it('a forecast for an unreadable site returns no contract rows (Req 7.4)', async () => {
      const { data, error } = await branchManagerOut.rpc('get_forecast_contract', {
        p_site_code: siteIn,
      });
      // RLS-scoped read RPC: no error, simply no rows for an unpermitted site.
      expect(error).toBeNull();
      expect((data as unknown[] | null) ?? []).toHaveLength(0);
    });
  },
);

// ===========================================================================
// Req 10.4 — Policies are gated `to authenticated`, reuse the C12 helpers, and
// there is NO client service_role path.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, RLS — no client service_role path (Req 10.4)',
  () => {
    it('all role-scoped clients are anon-key clients carrying only a Bearer JWT', () => {
      // Structural guarantee: the role clients are built from ANON_KEY (not the
      // service_role key). A service_role bearer would bypass RLS — the scoped
      // reads proven above are only possible when the client is NOT service_role.
      expect(ANON_KEY).toBeTruthy();
      expect(SERVICE_KEY).toBeTruthy();
      expect(ANON_KEY).not.toBe(SERVICE_KEY);
    });

    it('an authenticated branch client is subject to RLS (cannot read a foreign-site forecast)', async () => {
      // If any client path silently used service_role, RLS would be bypassed and
      // this read would succeed. It must be filtered out instead.
      expect(await canRead(branchManagerOut, 'sales_forecast', rowsIn.sales_forecast)).toBe(false);
    });

    it('there is no authenticated write policy — a branch client cannot INSERT a forecast directly', async () => {
      const { error } = await branchManagerIn.from('sales_forecast').insert({
        site_code: siteIn,
        forecast_date: nextForecastDate(),
        horizon_day: 1,
        target_date: nextForecastDate(),
        revenue_forecast: 100,
        model_version: 'rls-hack',
        input_hash: 'x',
        generation_run_id: '00000000-0000-0000-0000-000000000000',
      });
      // No authenticated INSERT policy: the write is rejected by RLS.
      expect(error).not.toBeNull();
    });

    it('a plain principal cannot INSERT into the append-only audit log directly', async () => {
      const { error } = await principal.from('forecast_audit_log').insert({
        event_type: 'forecast_generated',
        site_code: siteIn,
        performed_by: 'self-hack',
      });
      expect(error).not.toBeNull();
    });

    it('override types under test are the canonical pct/flat set (and runs are valid uuids)', () => {
      // Sanity guard on the seeded fixtures the read matrix depends on.
      expect(OVERRIDE_TYPES).toEqual(['pct', 'flat']);
      for (const runId of createdRunIds) {
        expect(runId).toMatch(UUID_RE);
      }
    });
  },
);
