// src/features/ai-sales-forecasting/__tests__/integration/advisory-contract.integration.test.ts
// -----------------------------------------------------------------------------
// Advisory-surface & Forecast_Contract integration tests for AI Sales Forecasting
// (Module: ai-sales-forecasting / Sales_Forecast_Engine).
//
// **Validates: Requirements 7.1, 7.2, 8.1, 8.2, 8.3**
//   - Req 7.1  get_forecast_contract returns per-Horizon_Day revenue base +
//              adjusted + model_version + generated_at over the 14-day horizon.
//   - Req 7.2  get_item_forecast returns per-Menu_Item_Ref qty base + adjusted.
//   - Req 8.1  The engine exposes forecasts/overrides/accuracy as read/advisory
//              data only and initiates NO operational side effect.
//   - Req 8.2  Consuming the contract records / implies no commitment to act.
//   - Req 8.3  No operational side effect beyond generate/override/sync/accuracy.
//
// This is an EXAMPLE-BASED integration suite (not property-based): it walks the
// full advisory flow once, end-to-end, against a REAL Supabase instance —
//   generate_forecast
//     -> get_forecast_contract returns 14 base+adjusted days (base == adjusted
//        before any override)
//   -> set_day_override
//     -> the contract reflects the adjusted value while the stored base row is
//        unchanged (P2: base immutable, adjusted derived)
//   -> record_day_close_accuracy
//     -> get_accuracy_series returns the aligned AI / manager-adjusted / actual
//        series
//   -> the read RPCs (get_forecast_contract / get_item_forecast /
//      get_accuracy_series / get_sync_freshness) produce NO side effects — they
//      add no audit, sync, forecast, or override rows (the advisory invariant).
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL (A1 / C12 env-gated pattern)
// -----------------------------------------------------------------------------
// The whole suite is SKIPPED by default via describe.skipIf(!DB_READY). It opts
// in only when ENTERPRISE_DB_TESTS=1 plus the Supabase connection env and an
// admin JWT are all present, so the default `npm test` / `npx vitest run` on a
// machine without a database stays green (exit 0, suite skipped — never failed).
//
// admin is the only privileged caller this suite needs: admin satisfies
// is_forecast_admin() (generate / sync / accuracy) AND can_override_forecast()
// for every site (admin/operations may override anywhere). The service-role key
// is used only for provisioning the test Location, RLS-bypassing fixture reads,
// and teardown.
//
// -----------------------------------------------------------------------------
// REQUIRED ENV (suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   ENTERPRISE_DB_TESTS                       — set to "1" to opt-in
//   SUPABASE_INTEGRATION_URL                  — e.g. http://127.0.0.1:54321
//   SUPABASE_INTEGRATION_ANON_KEY             — anon/publishable key
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY     — service role key (provisioning)
//   SUPABASE_INTEGRATION_ADMIN_JWT            — JWT whose app_metadata.roles
//                                               includes 'admin'
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting):
//        supabase start
//        supabase db reset
//   2. Provision an admin user and mint its JWT.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-sales-forecasting/__tests__/integration/advisory-contract.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or the
// admin JWT / connection env is missing, the whole suite is skipped cleanly.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT);

// describe.skipIf(!DB_READY): the suite still shows as a skipped row when the
// gate is off, rather than being silently elided.
const describeDb = describe.skipIf(!DB_READY);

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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between runs
// against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid site_code (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$). */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `ADV-${mid}-01`;
}
let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// ===== Coherent 14-horizon generation payload =============================

// Two menu items per horizon whose revenue contributions sum exactly to the
// per-horizon revenue base (item-sum coherence within tolerance; Req 2.3).
const ITEM_A = 'ADV-ITEM-A';
const ITEM_B = 'ADV-ITEM-B';

function forecastPayload(): {
  revenueByHorizon: number[];
  items: Array<{ horizon_day: number; menu_item_ref: string; qty: number; revenue: number }>;
} {
  const revenueByHorizon = Array.from({ length: 14 }, (_, i) => 1000 + i * 50);
  const items: Array<{ horizon_day: number; menu_item_ref: string; qty: number; revenue: number }> = [];
  revenueByHorizon.forEach((rev, i) => {
    const revA = rev * 0.6;
    const revB = rev - revA; // exact split so the sum reconciles
    items.push({ horizon_day: i + 1, menu_item_ref: ITEM_A, qty: 12, revenue: revA });
    items.push({ horizon_day: i + 1, menu_item_ref: ITEM_B, qty: 8, revenue: revB });
  });
  return { revenueByHorizon, items };
}

// ===========================================================================
// Advisory flow integration suite
// ===========================================================================

describeDb('ai-sales-forecasting — advisory surface & Forecast_Contract (integration)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  const siteCode = nextSiteCode();
  let companyId = '';
  let locationId = '';
  let runId = '';

  // Captured from the first contract read for the cross-step base-immutability check.
  let originalBaseByHorizon: Record<number, number> = {};
  let horizon1ForecastId = '';
  let horizon1TargetDate = '';
  let horizon1BaseRevenue = 0;

  const PCT_OVERRIDE = 10; // +10% day-level override on horizon 1
  const ACTUAL_REVENUE = 1234.56;

  async function provision(): Promise<void> {
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `ADV Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'forecast-adv@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    const { data: locData, error: locErr } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `ADV ${siteCode}`,
        site_code: siteCode,
        location_type: 'branch_kitchen',
        is_active: true,
      })
      .select('id')
      .single();
    if (locErr || !locData) {
      throw new Error(`failed to provision location ${siteCode}: ${locErr?.message ?? 'unknown'}`);
    }
    locationId = locData.id as string;
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await provision();
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // append-only logs (forecast_audit_log / forecast_input_sync_log) are left in
    // place by design. Deleting the sales_forecast rows cascades to their
    // sales_forecast_item lines and forecast_override rows.
    if (runId) {
      await svc.from('sales_forecast').delete().eq('generation_run_id', runId);
    }
    await svc.from('forecast_accuracy').delete().eq('site_code', siteCode);
    if (locationId) {
      await svc.from('locations').delete().eq('id', locationId);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =========================================================================
  // Step 1 — generate_forecast → get_forecast_contract returns 14 base+adjusted
  //          days, with adjusted == base before any override (Req 7.1).
  // =========================================================================
  it('generate_forecast then get_forecast_contract returns 14 base+adjusted horizon days', async () => {
    const { revenueByHorizon, items } = forecastPayload();
    const modelVersion = `baseline-adv-${RUN_STAMP}`;

    const { data: genData, error: genErr } = await admin.rpc('generate_forecast', {
      p_site_code: siteCode,
      p_forecast_date: '2031-03-01',
      p_model_version: modelVersion,
      p_input_hash: `hash-${modelVersion}`,
      p_revenue_by_horizon: revenueByHorizon,
      p_items: items,
      p_tolerance: 0.01,
    });
    expect(toErr(genErr)).toBeNull();
    expect(typeof genData).toBe('string');
    expect(genData as string).toMatch(UUID_RE);
    runId = genData as string;

    const { data: contract, error: contractErr } = await admin.rpc('get_forecast_contract', {
      p_site_code: siteCode,
    });
    expect(toErr(contractErr)).toBeNull();
    expect(Array.isArray(contract)).toBe(true);

    const rows = contract as Array<{
      horizon_day: number;
      target_date: string;
      revenue_base: number;
      revenue_adjusted: number;
      model_version: string;
      generated_at: string;
    }>;

    // Exactly 14 horizon days, 1..14, each carrying the full contract shape.
    expect(rows).toHaveLength(14);
    const horizons = rows.map((r) => r.horizon_day).sort((a, b) => a - b);
    expect(horizons).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));

    for (const r of rows) {
      expect(r.model_version).toBe(modelVersion);
      expect(r.generated_at).toBeTruthy();
      expect(r.target_date).toBeTruthy();
      expect(Number(r.revenue_base)).toBeGreaterThanOrEqual(0);
      // Before any override, adjusted equals the base.
      expect(Number(r.revenue_adjusted)).toBeCloseTo(Number(r.revenue_base), 2);
      // Each horizon's base matches the supplied per-horizon revenue.
      expect(Number(r.revenue_base)).toBeCloseTo(revenueByHorizon[r.horizon_day - 1], 2);
      originalBaseByHorizon[r.horizon_day] = Number(r.revenue_base);
    }

    // Resolve the horizon-1 forecast row id + target_date (service bypasses RLS)
    // for the override and accuracy steps that follow.
    const { data: h1, error: h1Err } = await svc
      .from('sales_forecast')
      .select('id, target_date, revenue_forecast')
      .eq('generation_run_id', runId)
      .eq('horizon_day', 1)
      .single();
    expect(toErr(h1Err)).toBeNull();
    horizon1ForecastId = (h1 as { id: string }).id;
    horizon1TargetDate = (h1 as { target_date: string }).target_date;
    horizon1BaseRevenue = Number((h1 as { revenue_forecast: number }).revenue_forecast);
    expect(horizon1ForecastId).toMatch(UUID_RE);
  });

  // =========================================================================
  // Step 2 — get_item_forecast returns per-Menu_Item_Ref qty base + adjusted
  //          for a horizon, adjusted == base before any item override (Req 7.2).
  // =========================================================================
  it('get_item_forecast returns per-item qty base + adjusted for a horizon day', async () => {
    const { data: itemData, error: itemErr } = await admin.rpc('get_item_forecast', {
      p_site_code: siteCode,
      p_horizon_day: 1,
    });
    expect(toErr(itemErr)).toBeNull();
    const items = itemData as Array<{ menu_item_ref: string; qty_base: number; qty_adjusted: number }>;

    expect(items.map((i) => i.menu_item_ref).sort()).toEqual([ITEM_A, ITEM_B]);
    for (const i of items) {
      expect(Number(i.qty_base)).toBeGreaterThanOrEqual(0);
      // No item-level override yet → adjusted equals base.
      expect(Number(i.qty_adjusted)).toBeCloseTo(Number(i.qty_base), 3);
    }
  });

  // =========================================================================
  // Step 3 — set_day_override → the contract reflects the adjusted value while
  //          the stored base row is unchanged (P2: base immutable, Req 7.1).
  // =========================================================================
  it('set_day_override changes the contract adjusted value but never the stored base', async () => {
    const { data: ovrData, error: ovrErr } = await admin.rpc('set_day_override', {
      p_forecast_id: horizon1ForecastId,
      p_override_type: 'pct',
      p_value: PCT_OVERRIDE,
    });
    expect(toErr(ovrErr)).toBeNull();
    expect(ovrData as string).toMatch(UUID_RE);

    // Contract now reflects the adjusted value for horizon 1; base is unchanged.
    const { data: contract, error: contractErr } = await admin.rpc('get_forecast_contract', {
      p_site_code: siteCode,
    });
    expect(toErr(contractErr)).toBeNull();
    const rows = contract as Array<{
      horizon_day: number;
      revenue_base: number;
      revenue_adjusted: number;
    }>;

    const h1 = rows.find((r) => r.horizon_day === 1);
    expect(h1).toBeDefined();
    // Base in the contract is still the original base.
    expect(Number(h1!.revenue_base)).toBeCloseTo(originalBaseByHorizon[1], 2);
    // Adjusted reflects +10% (base * 1.10).
    expect(Number(h1!.revenue_adjusted)).toBeCloseTo(originalBaseByHorizon[1] * 1.1, 2);
    // Base and adjusted are distinct values (both visible; P2).
    expect(Number(h1!.revenue_adjusted)).not.toBeCloseTo(Number(h1!.revenue_base), 2);

    // Every other horizon stays base == adjusted (only horizon 1 was overridden).
    for (const r of rows.filter((x) => x.horizon_day !== 1)) {
      expect(Number(r.revenue_adjusted)).toBeCloseTo(Number(r.revenue_base), 2);
    }

    // The underlying base row was NOT mutated by the override (P2).
    const { data: baseRow, error: baseErr } = await svc
      .from('sales_forecast')
      .select('revenue_forecast')
      .eq('id', horizon1ForecastId)
      .single();
    expect(toErr(baseErr)).toBeNull();
    expect(Number((baseRow as { revenue_forecast: number }).revenue_forecast)).toBeCloseTo(
      horizon1BaseRevenue,
      2,
    );
  });

  // =========================================================================
  // Step 4 — record_day_close_accuracy → get_accuracy_series returns the aligned
  //          AI forecasted / manager-adjusted / actual series (Req 5.x surfaced
  //          to the advisory accuracy view).
  // =========================================================================
  it('record_day_close_accuracy then get_accuracy_series returns AI / manager / actual', async () => {
    const { data: accId, error: accErr } = await admin.rpc('record_day_close_accuracy', {
      p_site_code: siteCode,
      p_target_date: horizon1TargetDate,
      p_actuals: { revenue: ACTUAL_REVENUE },
    });
    expect(toErr(accErr)).toBeNull();
    expect(accId as string).toMatch(UUID_RE);

    const { data: series, error: seriesErr } = await admin.rpc('get_accuracy_series', {
      p_site_code: siteCode,
      p_from: null,
      p_to: null,
    });
    expect(toErr(seriesErr)).toBeNull();
    const rows = series as Array<{
      site_code: string;
      target_date: string;
      forecasted: number;
      manager_adjusted: number;
      actual: number;
      abs_error: number;
      pct_error: number | null;
    }>;

    const entry = rows.find((r) => r.target_date === horizon1TargetDate);
    expect(entry).toBeDefined();
    // AI base forecasted == the horizon-1 base revenue.
    expect(Number(entry!.forecasted)).toBeCloseTo(horizon1BaseRevenue, 2);
    // manager_adjusted reflects the active +10% day override.
    expect(Number(entry!.manager_adjusted)).toBeCloseTo(horizon1BaseRevenue * 1.1, 2);
    // actual is the recorded revenue.
    expect(Number(entry!.actual)).toBeCloseTo(ACTUAL_REVENUE, 2);
    // abs_error == |forecasted - actual|.
    expect(Number(entry!.abs_error)).toBeCloseTo(Math.abs(horizon1BaseRevenue - ACTUAL_REVENUE), 2);
    // All three series (AI / manager / actual) are present together for comparison.
    expect(entry).toMatchObject({
      forecasted: expect.anything(),
      manager_adjusted: expect.anything(),
      actual: expect.anything(),
    });
  });

  // =========================================================================
  // Step 5 — Advisory invariant: the read RPCs produce NO side effects.
  //          Repeated reads add no audit, sync, forecast, or override rows, and
  //          never mutate the stored base (Req 8.1, 8.2, 8.3).
  // =========================================================================
  it('contract / item / accuracy / freshness reads produce no side effects (advisory invariant)', async () => {
    // Snapshot of all forecast-related row counts BEFORE the read-only calls
    // (service-role bypasses RLS to see the true totals for this site).
    async function countFor(table: string): Promise<number> {
      const { count, error } = await svc
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('site_code', siteCode);
      if (error) throw new Error(`${table} count failed: ${error.message}`);
      return count ?? 0;
    }
    async function countAuditFor(): Promise<number> {
      const { count, error } = await svc
        .from('forecast_audit_log')
        .select('id', { count: 'exact', head: true })
        .eq('site_code', siteCode);
      if (error) throw new Error(`forecast_audit_log count failed: ${error.message}`);
      return count ?? 0;
    }

    const before = {
      audit: await countAuditFor(),
      sync: await countFor('forecast_input_sync_log'),
      forecast: await countFor('sales_forecast'),
      accuracy: await countFor('forecast_accuracy'),
    };
    // forecast_override has no site_code-by-id count helper above; count directly.
    const overrideBefore = await svc
      .from('forecast_override')
      .select('id', { count: 'exact', head: true })
      .eq('site_code', siteCode);
    const overrideBeforeCount = overrideBefore.count ?? 0;

    const baseBefore = await svc
      .from('sales_forecast')
      .select('revenue_forecast')
      .eq('id', horizon1ForecastId)
      .single();
    const baseBeforeRevenue = Number((baseBefore.data as { revenue_forecast: number }).revenue_forecast);

    // Exercise every read RPC repeatedly — these are SECURITY INVOKER, read-only.
    for (let i = 0; i < 3; i += 1) {
      const c = await admin.rpc('get_forecast_contract', { p_site_code: siteCode });
      expect(toErr(c.error)).toBeNull();
      const it1 = await admin.rpc('get_item_forecast', { p_site_code: siteCode, p_horizon_day: 1 });
      expect(toErr(it1.error)).toBeNull();
      const acc = await admin.rpc('get_accuracy_series', {
        p_site_code: siteCode,
        p_from: null,
        p_to: null,
      });
      expect(toErr(acc.error)).toBeNull();
      const fresh = await admin.rpc('get_sync_freshness', { p_site_code: siteCode });
      expect(toErr(fresh.error)).toBeNull();
    }

    // No new rows were created by any read (no audit, sync, forecast, override,
    // or accuracy side effects) — the engine remained advisory-only.
    expect(await countAuditFor()).toBe(before.audit);
    expect(await countFor('forecast_input_sync_log')).toBe(before.sync);
    expect(await countFor('sales_forecast')).toBe(before.forecast);
    expect(await countFor('forecast_accuracy')).toBe(before.accuracy);

    const overrideAfter = await svc
      .from('forecast_override')
      .select('id', { count: 'exact', head: true })
      .eq('site_code', siteCode);
    expect(overrideAfter.count ?? 0).toBe(overrideBeforeCount);

    // The stored base value is still untouched after all the reads.
    const baseAfter = await svc
      .from('sales_forecast')
      .select('revenue_forecast')
      .eq('id', horizon1ForecastId)
      .single();
    expect(Number((baseAfter.data as { revenue_forecast: number }).revenue_forecast)).toBeCloseTo(
      baseBeforeRevenue,
      2,
    );
  });
});
