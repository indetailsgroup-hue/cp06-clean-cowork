// src/features/ai-sales-forecasting/__tests__/edge/dbRejection.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for DB-ENFORCED rejection / persistence paths that have no
// pure client-side equivalent. Self-contained and SKIPPED by default — they opt
// in only when ENTERPRISE_DB_TESTS=1 plus the Supabase connection env, an admin
// JWT, the service-role key, and the in-scope branch site_code are present
// (the A1/C12 env-gated pattern). When unset, the whole suite is skipped and the
// default `npm test` run stays green on machines without a database.
//
// Covers:
//   - unknown / inactive site rejection by generate_forecast            (Req 1.5)
//   - duplicate item line rejection (sales_forecast_item unique)         (Req 2.2)
//   - item-sum divergence rejection by generate_forecast                 (Req 2.4)
//   - failed sync persisted WITH prior successful data intact            (Req 3.4)
//   - zero-actual accuracy records abs_error and OMITS pct_error         (Req 5.4)
//
// HOW TO RUN (local stack with A1 + C12 + forecasting migrations applied):
//   export ENTERPRISE_DB_TESTS=1
//   export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//   export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//   export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//   export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//   export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//   npx vitest run src/features/ai-sales-forecasting/__tests__/edge/dbRejection.edge.test.ts
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(BRANCH_SITE_CODE);

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let dateSeq = 0;
function nextForecastDate(): string {
  const base = Date.UTC(2032, 0, 1);
  dateSeq += 1;
  return new Date(base + dateSeq * 86_400_000).toISOString().slice(0, 10);
}

/** A coherent 14-horizon payload: one item line per horizon reconciles the sum. */
function coherentPayload(): {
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
  items: Array<{ horizon_day: number; menu_item_ref: string; qty: number; revenue: number }>,
  revenueByHorizon: number[],
  modelVersion: string,
  tolerance = 0.01,
): Promise<{ runId: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('generate_forecast', {
    p_site_code: siteCode,
    p_forecast_date: nextForecastDate(),
    p_model_version: modelVersion,
    p_input_hash: `hash-${modelVersion}`,
    p_revenue_by_horizon: revenueByHorizon,
    p_items: items,
    p_tolerance: tolerance,
  });
  return { runId: typeof data === 'string' ? data : null, error: toErr(error) };
}

describe.skipIf(!DB_READY)('ai-sales-forecasting — DB-enforced rejection / persistence paths', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  const siteIn = (BRANCH_SITE_CODE as string) ?? '';
  let companyId = '';
  let createdCompany = false;
  const createdLocationIds: string[] = [];
  const createdRunIds: string[] = [];
  const accuracySiteCodes = new Set<string>();

  async function ensureInScopeLocation(): Promise<void> {
    const { data: existing, error: findErr } = await svc
      .from('locations')
      .select('id, company_id')
      .eq('site_code', siteIn)
      .maybeSingle();
    if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);
    if (existing) {
      companyId = existing.company_id as string;
      return;
    }
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `EDGE Co ${RUN_STAMP}`,
        tax_id: `${RUN_STAMP}00000001`.slice(0, 13).padEnd(13, '0'),
        contact_email: 'forecast-edge@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;
    createdCompany = true;
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `EDGE ${siteIn}`,
        site_code: siteIn,
        location_type: 'branch_kitchen',
        is_active: true,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision location ${siteIn}: ${error?.message ?? 'unknown'}`);
    }
    createdLocationIds.push(data.id as string);
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await ensureInScopeLocation();
  });

  afterAll(async () => {
    if (!DB_READY) return;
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

  it('rejects generate_forecast for an unknown / inactive site_code (Req 1.5)', async () => {
    const unknownSite = `ZZZ-NOSUCH${RUN_STAMP}-99`;
    const { revenueByHorizon, items } = coherentPayload();
    const { runId, error } = await generateForecast(
      admin,
      unknownSite,
      items,
      revenueByHorizon,
      `edge-unknown-${Date.now()}`,
    );
    expect(runId).toBeNull();
    expect(error).not.toBeNull();
    expect((error?.message ?? '').toLowerCase()).toMatch(/unknown|inactive|not.*active|site/);
  });

  it('rejects a duplicate item line for the same (horizon, menu_item_ref) (Req 2.2)', async () => {
    const { revenueByHorizon, items } = coherentPayload();
    // Duplicate ITEM-1 on horizon 1 (split its revenue so the sum still reconciles).
    const dupItems = [
      { horizon_day: 1, menu_item_ref: 'ITEM-1', qty: 5, revenue: revenueByHorizon[0] / 2 },
      { horizon_day: 1, menu_item_ref: 'ITEM-1', qty: 5, revenue: revenueByHorizon[0] / 2 },
      ...items.slice(1),
    ];
    const { runId, error } = await generateForecast(
      admin,
      siteIn,
      dupItems,
      revenueByHorizon,
      `edge-dup-${Date.now()}`,
    );
    if (runId) createdRunIds.push(runId);
    expect(runId).toBeNull();
    expect(error).not.toBeNull();
  });

  it('rejects a run whose item-revenue sum diverges beyond tolerance (Req 2.4)', async () => {
    const { revenueByHorizon, items } = coherentPayload();
    // Inflate horizon 1's item revenue well beyond the 0.01 tolerance.
    const badItems = items.map((it) =>
      it.horizon_day === 1 ? { ...it, revenue: it.revenue + 50 } : it,
    );
    const { runId, error } = await generateForecast(
      admin,
      siteIn,
      badItems,
      revenueByHorizon,
      `edge-div-${Date.now()}`,
    );
    if (runId) createdRunIds.push(runId);
    expect(runId).toBeNull();
    expect(error).not.toBeNull();
  });

  it('persists a failed sync WHILE keeping the prior successful data intact (Req 3.4)', async () => {
    // Record a successful sync, then a failed one, for the same site/source.
    const okCount = 42;
    const ok = await admin.rpc('record_input_sync', {
      p_site_code: siteIn,
      p_source: 'pos',
      p_status: 'success',
      p_record_count: okCount,
      p_error_detail: null,
    });
    expect(toErr(ok.error)).toBeNull();

    const fail = await admin.rpc('record_input_sync', {
      p_site_code: siteIn,
      p_source: 'pos',
      p_status: 'failed',
      p_record_count: 0,
      p_error_detail: { message: 'edge timeout' },
    });
    expect(toErr(fail.error)).toBeNull();

    // The prior successful row is still present and unchanged (append-only).
    const { data: okRows, error: okErr } = await svc
      .from('forecast_input_sync_log')
      .select('record_count, status')
      .eq('site_code', siteIn)
      .eq('source', 'pos')
      .eq('status', 'success')
      .eq('record_count', okCount);
    expect(okErr).toBeNull();
    expect((okRows ?? []).length).toBeGreaterThanOrEqual(1);

    // get_sync_freshness still resolves the latest SUCCESSFUL synced_at (not the failure).
    const fresh = await admin.rpc('get_sync_freshness', { p_site_code: siteIn });
    expect(toErr(fresh.error)).toBeNull();
    const posRow = (fresh.data as Array<{ source: string; last_success_synced_at: string | null }> | null)?.find(
      (r) => r.source === 'pos',
    );
    expect(posRow?.last_success_synced_at ?? null).not.toBeNull();
  });

  it('records abs_error and OMITS pct_error when the actual is zero (Req 5.4)', async () => {
    // Seed a coherent forecast so there is a forecasted value to compare against.
    const { revenueByHorizon, items } = coherentPayload();
    const gen = await generateForecast(
      admin,
      siteIn,
      items,
      revenueByHorizon,
      `edge-acc-${Date.now()}`,
    );
    expect(gen.error).toBeNull();
    if (gen.runId) createdRunIds.push(gen.runId);

    const targetDate = nextForecastDate();
    const acc = await admin.rpc('record_day_close_accuracy', {
      p_site_code: siteIn,
      p_target_date: targetDate,
      p_actuals: { revenue: 0 },
    });
    expect(toErr(acc.error)).toBeNull();
    accuracySiteCodes.add(siteIn);

    const { data: row, error: readErr } = await svc
      .from('forecast_accuracy')
      .select('abs_error, pct_error, actual')
      .eq('site_code', siteIn)
      .eq('target_date', targetDate)
      .maybeSingle();
    expect(readErr).toBeNull();
    expect(row).not.toBeNull();
    expect(Number(row?.actual)).toBe(0);
    // abs_error is recorded; pct_error is null (no divide-by-zero).
    expect(row?.abs_error ?? null).not.toBeNull();
    expect(row?.pct_error ?? null).toBeNull();
  });
});
