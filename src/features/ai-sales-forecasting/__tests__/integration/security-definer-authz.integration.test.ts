// src/features/ai-sales-forecasting/__tests__/integration/security-definer-authz.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration suite for the AI Sales Forecasting SECURITY DEFINER
// RPC authorization surface (Module: ai-sales-forecasting / Sales_Forecast_Engine).
//
// **Validates: Requirements 10.5, 10.6**
//   - Every mutating RPC is SECURITY DEFINER, re-checks the caller internally, and
//     rejects unauthorized and wrong-site callers.
//   - is_forecast_admin() gating: generate_forecast / record_input_sync /
//     record_day_close_accuracy are permitted for admin + operations and rejected
//     for governance-read-only, branch_manager (in/out), branch_operator, and the
//     plain principal.
//   - can_override_forecast(site_code) gating: set_day_override / set_item_override /
//     remove_override are permitted for admin + operations (anywhere) and the
//     in-scope branch_manager (own site), and rejected for the out-of-scope
//     branch_manager, branch_operator, governance-read-only, and the principal.
//   - Inactive/unknown site rejection: generate_forecast validates the site against
//     A1's public.get_active_site_codes() and rejects an inactive/unknown site even
//     for an authorized (admin) caller.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL (A1 / C12 env-gated pattern)
// -----------------------------------------------------------------------------
// There is no client-side function to exercise here: the authorization decision
// lives inside the SECURITY DEFINER RPCs, which re-check `is_forecast_admin()`
// (generate / sync / accuracy) or `can_override_forecast(site_code)` (overrides)
// and resolve the actor via `resolve_actor()`. So — exactly like the sibling
// forecasting `accessControl.property.test.ts` suite and the A1/C12 suites — we
// drive a REAL Supabase instance through seven differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND all seven JWTs (and the
// in-scope branch site_code) are present, so the default test run stays green on
// machines without a database (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE SEVEN JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT             roles ⊇ ['admin']      → is_forecast_admin()=true, override anywhere
//   SUPABASE_INTEGRATION_OPERATIONS_JWT        roles ⊇ ['operations'] → same authority as admin for this module
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT        finance|executive_owner (NOT admin/operations) → read-only, no writes
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT    ['branch_manager'] scoped to the in-scope site → may override own site
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT['branch_manager'] scoped elsewhere → may NOT override the test site
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT   ['branch_operator'] in-scope → no writes at all
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT         plain principal (no forecasting role) → no writes at all
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE      Site_Code baked into the branch JWTs' claim (A1 format)
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. supabase start && supabase db reset   (applies A1 + C12 + forecasting migrations)
//   2. Provision seven users, mint a JWT for each with the roles/site_codes above.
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
//   4. npx vitest run src/features/ai-sales-forecasting/__tests__/integration/security-definer-authz.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { OverrideType } from '../../types/forecasting';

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
 * "permission denied[: ...]".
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

/**
 * True when an error is an A1 site-validation rejection (unknown/inactive site).
 * generate_forecast raises with errcode = 'check_violation' (SQLSTATE 23514) and
 * a message naming the offending site_code.
 */
function isSiteRejection(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '23514' ||
    msg.includes('unknown or inactive') ||
    msg.includes('check_violation') ||
    msg.includes('check constraint')
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between runs.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "AZD"); claimed by no branch JWT. */
function nextOutOfScopeSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `AZD-${mid}-01`;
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
  const base = Date.UTC(2032, 0, 1);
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

// ===========================================================================
// DB-backed example suite — gated; skips cleanly with no env
// ===========================================================================

describe.skipIf(!DB_READY)(
  'ai-sales-forecasting — SECURITY DEFINER RPC authorization (integration)',
  () => {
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
    // The in-scope site (branch JWTs scoped here) and a fresh out-of-scope site.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    const createdLocationIds: string[] = [];
    const createdRunIds: string[] = [];
    const accuracySiteCodes = new Set<string>();

    // A forecast on siteIn whose day/item ids drive the override-authorization cases.
    let dayForecastIdIn = '';
    let itemForecastIdIn = '';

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
      const { data: companyData, error: companyErr } = await svc
        .from('companies')
        .insert({
          company_name: `SDA Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'forecast-sda@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;
      createdCompany = true;
      await provisionLocation(siteIn, 'branch_kitchen', true);
    }

    async function provisionLocation(
      siteCode: string,
      locationType: 'central_kitchen' | 'branch_kitchen',
      isActive: boolean,
    ): Promise<string> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `SDA ${siteCode}`,
          site_code: siteCode,
          location_type: locationType,
          is_active: isActive,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
      return data.id as string;
    }

    /** Resolve the horizon-1 forecast row id + a child item id for a run. */
    async function dayAndItemForRun(
      runId: string,
    ): Promise<{ forecastId: string; itemId: string }> {
      const { data: fcRows, error: fcErr } = await svc
        .from('sales_forecast')
        .select('id')
        .eq('generation_run_id', runId)
        .eq('horizon_day', 1)
        .limit(1);
      if (fcErr) throw new Error(`read sales_forecast failed: ${fcErr.message}`);
      const fcRow = Array.isArray(fcRows) && fcRows.length > 0 ? fcRows[0] : null;
      if (!fcRow) throw new Error('no horizon-1 forecast row for run');
      const forecastId = (fcRow as { id: string }).id;

      const { data: itemRows, error: itemErr } = await svc
        .from('sales_forecast_item')
        .select('id')
        .eq('forecast_id', forecastId)
        .limit(1);
      if (itemErr) throw new Error(`read sales_forecast_item failed: ${itemErr.message}`);
      const itemRow = Array.isArray(itemRows) && itemRows.length > 0 ? itemRows[0] : null;
      if (!itemRow) throw new Error('no item row for run');
      return { forecastId, itemId: (itemRow as { id: string }).id };
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      await ensureInScopeLocation();
      siteOut = nextOutOfScopeSiteCode();
      await provisionLocation(siteOut, 'central_kitchen', true);

      // Seed an in-scope forecast (admin) whose day/item ids drive override cases.
      const seedModel = `sda-seed-${Date.now()}`;
      const { runId, error } = await generateForecast(admin, siteIn, nextForecastDate(), seedModel);
      if (error || !runId) {
        throw new Error(`override-seed generate_forecast failed: ${error?.message ?? 'unknown'}`);
      }
      createdRunIds.push(runId);
      const { forecastId, itemId } = await dayAndItemForRun(runId);
      dayForecastIdIn = forecastId;
      itemForecastIdIn = itemId;
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Append-only logs are intentionally left in place. Deleting a sales_forecast
      // row cascades to its item lines and forecast_override rows.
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

    // =======================================================================
    // is_forecast_admin() gated mutations: generate / sync / accuracy
    //   Permitted for admin + operations; rejected for everyone else. (Req 10.5, 10.6)
    // =======================================================================
    describe('is_forecast_admin() gating — generate_forecast / record_input_sync / record_day_close_accuracy', () => {
      it('admin may generate_forecast, record_input_sync, and record_day_close_accuracy', async () => {
        const gen = await generateForecast(admin, siteIn, nextForecastDate(), `sda-adm-${Date.now()}`);
        expect(gen.error).toBeNull();
        expect(gen.runId).toMatch(UUID_RE);
        createdRunIds.push(gen.runId as string);

        const sync = await recordInputSync(admin, siteIn, 'pos', 'success', 7);
        expect(sync.error).toBeNull();
        expect(sync.id).toMatch(UUID_RE);

        const accDate = nextForecastDate();
        const acc = await recordDayCloseAccuracy(admin, siteIn, accDate, 2500);
        expect(acc.error).toBeNull();
        expect(acc.id).toMatch(UUID_RE);
        accuracySiteCodes.add(siteIn);
      });

      it('operations may generate_forecast, record_input_sync, and record_day_close_accuracy', async () => {
        const gen = await generateForecast(operations, siteIn, nextForecastDate(), `sda-ops-${Date.now()}`);
        expect(gen.error).toBeNull();
        expect(gen.runId).toMatch(UUID_RE);
        createdRunIds.push(gen.runId as string);

        const sync = await recordInputSync(operations, siteIn, 'line', 'success', 3);
        expect(sync.error).toBeNull();
        expect(sync.id).toMatch(UUID_RE);

        const acc = await recordDayCloseAccuracy(operations, siteIn, nextForecastDate(), 1800);
        expect(acc.error).toBeNull();
        expect(acc.id).toMatch(UUID_RE);
        accuracySiteCodes.add(siteIn);
      });

      const unauthorizedAdminCallers: Array<[string, () => SupabaseClient]> = [
        ['governance (read-only)', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(unauthorizedAdminCallers)(
        '%s is rejected from generate_forecast',
        async (_label, client) => {
          const res = await generateForecast(client(), siteIn, nextForecastDate(), `sda-deny-${Date.now()}`);
          expect(res.runId).toBeNull();
          expect(isPermissionDenied(res.error)).toBe(true);
        },
      );

      it.each(unauthorizedAdminCallers)(
        '%s is rejected from record_input_sync',
        async (_label, client) => {
          const res = await recordInputSync(client(), siteIn, 'pos', 'success', 1);
          expect(res.id).toBeNull();
          expect(isPermissionDenied(res.error)).toBe(true);
        },
      );

      it.each(unauthorizedAdminCallers)(
        '%s is rejected from record_day_close_accuracy',
        async (_label, client) => {
          const res = await recordDayCloseAccuracy(client(), siteIn, nextForecastDate(), 999);
          expect(res.id).toBeNull();
          expect(isPermissionDenied(res.error)).toBe(true);
        },
      );
    });

    // =======================================================================
    // can_override_forecast(site_code) gated mutations: set / remove override
    //   admin + operations anywhere; in-scope branch_manager on its own site;
    //   rejected for out-of-scope branch_manager, branch_operator, governance,
    //   and the principal. (Req 10.5, 10.6)
    // =======================================================================
    describe('can_override_forecast() gating — set_day_override / set_item_override / remove_override', () => {
      it('admin may set and remove a day override on the in-scope site', async () => {
        const set = await setDayOverride(admin, dayForecastIdIn, 'pct', 5);
        expect(set.error).toBeNull();
        expect(set.id).toMatch(UUID_RE);
        const rm = await removeOverride(admin, set.id as string);
        expect(rm.error).toBeNull();
      });

      it('operations may set and remove an item override on the in-scope site', async () => {
        const set = await setItemOverride(operations, itemForecastIdIn, 'flat', 2);
        expect(set.error).toBeNull();
        expect(set.id).toMatch(UUID_RE);
        const rm = await removeOverride(operations, set.id as string);
        expect(rm.error).toBeNull();
      });

      it('in-scope branch_manager may set and remove a day override on its own site', async () => {
        const set = await setDayOverride(branchManagerIn, dayForecastIdIn, 'pct', 3);
        expect(set.error).toBeNull();
        expect(set.id).toMatch(UUID_RE);
        const rm = await removeOverride(branchManagerIn, set.id as string);
        expect(rm.error).toBeNull();
      });

      it('in-scope branch_manager may set and remove an item override on its own site', async () => {
        const set = await setItemOverride(branchManagerIn, itemForecastIdIn, 'pct', 4);
        expect(set.error).toBeNull();
        expect(set.id).toMatch(UUID_RE);
        const rm = await removeOverride(branchManagerIn, set.id as string);
        expect(rm.error).toBeNull();
      });

      const unauthorizedOverrideCallers: Array<[string, () => SupabaseClient]> = [
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['governance (read-only)', () => governance],
        ['plain principal', () => principal],
      ];

      it.each(unauthorizedOverrideCallers)(
        '%s is rejected from set_day_override on the in-scope site',
        async (_label, client) => {
          const res = await setDayOverride(client(), dayForecastIdIn, 'pct', 5);
          expect(res.id).toBeNull();
          expect(isPermissionDenied(res.error)).toBe(true);
        },
      );

      it.each(unauthorizedOverrideCallers)(
        '%s is rejected from set_item_override on the in-scope site',
        async (_label, client) => {
          const res = await setItemOverride(client(), itemForecastIdIn, 'flat', 1);
          expect(res.id).toBeNull();
          expect(isPermissionDenied(res.error)).toBe(true);
        },
      );

      it.each(unauthorizedOverrideCallers)(
        '%s is rejected from remove_override on an active in-scope override',
        async (_label, client) => {
          // Seed an active override with an authorized caller, then attempt removal.
          const seeded = await setDayOverride(admin, dayForecastIdIn, 'pct', 6);
          expect(seeded.error).toBeNull();
          expect(seeded.id).toMatch(UUID_RE);

          const rm = await removeOverride(client(), seeded.id as string);
          expect(isPermissionDenied(rm.error)).toBe(true);

          // The override remains active (still owned/removable by an authorized caller).
          const cleanup = await removeOverride(admin, seeded.id as string);
          expect(cleanup.error).toBeNull();
        },
      );
    });

    // =======================================================================
    // Inactive / unknown site rejection via get_active_site_codes()
    //   Even an authorized admin caller is rejected when the target site is
    //   inactive or unknown to A1's canonical site list. (Req 10.5 + A1 validation)
    // =======================================================================
    describe('inactive/unknown-site rejection via get_active_site_codes()', () => {
      it('admin generate_forecast is rejected for a never-provisioned (unknown) site', async () => {
        const unknownSite = nextOutOfScopeSiteCode(); // valid A1 format, no Location row
        const res = await generateForecast(admin, unknownSite, nextForecastDate(), `sda-unk-${Date.now()}`);
        expect(res.runId).toBeNull();
        expect(isSiteRejection(res.error)).toBe(true);
      });

      it('admin generate_forecast is rejected for an inactive site', async () => {
        // Provision an INACTIVE Location: present in `locations` but excluded from
        // get_active_site_codes(), so generation must reject it.
        const inactiveSite = nextOutOfScopeSiteCode();
        await provisionLocation(inactiveSite, 'central_kitchen', false);
        const res = await generateForecast(admin, inactiveSite, nextForecastDate(), `sda-ina-${Date.now()}`);
        expect(res.runId).toBeNull();
        expect(isSiteRejection(res.error)).toBe(true);
      });
    });
  },
);
