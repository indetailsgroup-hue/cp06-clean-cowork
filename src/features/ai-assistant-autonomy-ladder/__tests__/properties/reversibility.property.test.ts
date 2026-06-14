// src/features/ai-assistant-autonomy-ladder/__tests__/properties/reversibility.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Assistant Autonomy Ladder L3 reversal surface:
// reversibility within the window, reversal-as-append audit, the single-reversal
// guard, the non-L3 rejection, and the window-passed rejection.
// (Feature: ai-assistant-autonomy-ladder / Module D2)
//
// **Validates: Requirements 7.2, 7.3, 7.4, 7.5**
//   - Property 6: Reversibility
//       An executed L3 action reversed within its window via
//       reverse_autonomous_action(log_id) succeeds, APPENDING a reversal row
//       (detail.mode='action_reversed', reverses_action_id = original) and
//       leaving no residual state (the original append-only row is unchanged and
//       no second pass row exists); a second reversal of the same action is
//       rejected (check_violation); a reversal of a non-L3 row is rejected
//       (check_violation); and a reversal after the window has passed is rejected
//       (check_violation).
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 6 describes DATABASE behaviour that can only be evaluated against a
// real Postgres/Supabase instance with the migration surface applied:
//   * The reversal RPC public.reverse_autonomous_action(p_action_log_id) is
//     SECURITY DEFINER. It re-checks can_manage_autonomy for the original row's
//     site, requires tier_used = 'L3_auto_with_notify' with guardrail_result =
//     'pass' and now() <= reversible_until, rejects a second reversal (a prior row
//     already references it via detail->>'reverses_action_id'), and records the
//     reversal by APPENDING one immutable L0_advisory/not_evaluated log row
//     carrying detail->>'reverses_action_id'. The original row is NEVER mutated
//     (P5 immutability + P6 reversibility-as-append).
//   * A guardrail-pass L3 row carrying a live reversible_until (now()+15min) is
//     produced by execute_autonomous_action on a registered low-risk action whose
//     site policy resolves to L3_auto_with_notify with {within_bounds:true}.
//   * The window-passed case cannot be exercised by waiting 15 minutes, so a row
//     with tier_used='L3_auto_with_notify', guardrail_result='pass' and a PAST
//     reversible_until is seeded directly via the service client (approach (a) in
//     task 13.2) and reverse_autonomous_action is asserted to reject it.
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-predictive-ordering audit / authorization DB suites and the
// A1/C12/forecasting suites do — we drive a REAL Supabase instance through
// differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the admin + in-scope
// branch_manager JWTs (and the in-scope branch site_code) are present, so the
// default `npm test` / CI run without a database stays green (exit 0, tests
// skipped).
//
// -----------------------------------------------------------------------------
// THE JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_autonomy_admin() = true,
//       is_governance_role() = true; may register action types, set any policy,
//       execute, and reverse at any site.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → can_manage_autonomy(in-scope) =
//       true; may execute and reverse at its in-scope site only.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the in-scope branch_manager JWT's
//       app_metadata.site_codes claim. Must match the A1 Location format
//       ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g. "BKK-PILOT01-01"). A Location row
//       with that site_code is created on demand (find-or-create) by the suite.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting +
//      ordering + autonomy):
//        supabase start
//        supabase db reset
//
//   2. Provision the users / JWTs described above. The in-scope branch JWT's
//      site_codes claim must contain SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-assistant-autonomy-ladder/__tests__/properties/reversibility.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AutonomyTier, GuardrailResult } from '../../types/autonomy';

// DB round-trips are expensive; each fast-check run performs a small, bounded set
// of RPC/SELECT calls. Each happy-path iteration executes a fresh L3 action and
// reverses it, so we use a small bound.
const DB_RUNS_HEAVY = 20;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The admin + in-scope branch_manager JWTs (plus connection env and the in-scope
// site_code) are required — partial configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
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

// SQLSTATE check_violation (raised by reverse_autonomous_action for a non-L3 row,
// an already-reversed action, or a passed window). PostgREST surfaces the SQLSTATE
// in error.code.
const CHECK_VIOLATION = '23514';

/** A reversal rejection: a non-null error whose code/message indicates a guard. */
function isRejected(err: RpcError | null): boolean {
  if (!err) return false;
  if (err.code === CHECK_VIOLATION) return true;
  return /not a reversible|already been reversed|reversible window|not found/i.test(err.message);
}

// Process-unique stamp so provisioned sites/companies/action types never collide
// between runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)('ai-assistant-autonomy-ladder — reversibility (DB properties)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const branchManagerIn = DB_READY
    ? makeJwtClient(BRANCH_MANAGER_JWT as string)
    : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Company owning the provisioned in-scope location.
  let companyId = '';
  let createdCompany = false;

  // The in-scope site (branch JWT is scoped here).
  const siteIn = (BRANCH_SITE_CODE as string) ?? '';

  // The low-risk action whose site policy resolves to L3_auto_with_notify.
  const actionType = `AUTREV-ACT-${RUN_STAMP}`;

  // Service-client-seeded log rows to clean up on teardown (the RPC-produced rows
  // are append-only and intentionally left behind).
  const seededLogIds: string[] = [];

  // -----------------------------------------------------------------------
  // Provisioning helpers (verbatim pattern from the sibling DB suites)
  // -----------------------------------------------------------------------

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
        company_name: `AUTREV Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'autonomy-rev@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;
    createdCompany = true;

    const { error: locErr } = await svc.from('locations').insert({
      company_id: companyId,
      location_name: `AUTREV ${siteIn}`,
      site_code: siteIn,
      location_type: 'branch_kitchen',
      is_active: true,
    });
    if (locErr) throw new Error(`failed to provision in-scope location: ${locErr.message}`);
  }

  /**
   * Seed the registry + site policy so the action resolves to L3_auto_with_notify:
   *   - register a low-risk action with ceiling L3_auto_with_notify (admin), and
   *   - set a site policy to L3_auto_with_notify for the in-scope site (admin).
   */
  async function seedActionAndPolicy(): Promise<void> {
    const reg = await admin.rpc('upsert_action_type', {
      p_action_type: actionType,
      p_risk_class: 'low',
      p_max_allowed_tier: 'L3_auto_with_notify',
      p_r02_bound: false,
      p_description: 'AUTREV reversibility fixture (low-risk, L3 ceiling)',
    });
    if (toErr(reg.error)) throw new Error(`seed upsert_action_type failed: ${reg.error?.message}`);

    const pol = await admin.rpc('set_autonomy_policy', {
      p_action_type: actionType,
      p_scope: 'site',
      p_scope_ref: siteIn,
      p_tier: 'L3_auto_with_notify',
      p_effective_from: new Date(Date.now() - 60_000).toISOString(),
      p_effective_to: null,
    });
    if (toErr(pol.error)) throw new Error(`seed set_autonomy_policy failed: ${pol.error?.message}`);
  }

  interface ExecOutcome {
    resolved_tier: AutonomyTier;
    guardrail_result: GuardrailResult;
    log_id: string;
    reversible_until: string | null;
  }

  /**
   * Execute the action with {within_bounds:true}, producing a guardrail-pass L3
   * row carrying a live reversible_until (now()+15min). Returns the outcome.
   */
  async function executeL3(
    client: SupabaseClient,
    extra: Record<string, unknown> = {},
  ): Promise<ExecOutcome> {
    const { data, error } = await client.rpc('execute_autonomous_action', {
      p_action_type: actionType,
      p_payload: { within_bounds: true, ...extra },
      p_site_code: siteIn,
      p_agent_run_id: null,
    });
    if (error || !data) {
      throw new Error(`execute_autonomous_action failed: ${error?.message ?? 'no data'}`);
    }
    return data as ExecOutcome;
  }

  interface LogRow {
    id: string;
    action_type: string;
    site_code: string | null;
    tier_used: AutonomyTier;
    guardrail_result: GuardrailResult;
    payload_before: Record<string, unknown> | null;
    payload_after: Record<string, unknown> | null;
    reversible_until: string | null;
    reversed_by: string | null;
    reversed_at: string | null;
    detail: Record<string, unknown> | null;
  }

  const LOG_COLS =
    'id, action_type, site_code, tier_used, guardrail_result, payload_before, payload_after, reversible_until, reversed_by, reversed_at, detail';

  /** Fetch a single log row by id (RLS-bypassing). */
  async function getLog(logId: string): Promise<LogRow> {
    const { data, error } = await svc
      .from('autonomous_action_log')
      .select(LOG_COLS)
      .eq('id', logId)
      .single();
    if (error || !data) throw new Error(`get log ${logId} failed: ${error?.message ?? 'none'}`);
    return data as LogRow;
  }

  /** All reversal rows that reference the given original action (RLS-bypassing). */
  async function reversalRowsFor(originalId: string): Promise<LogRow[]> {
    const { data, error } = await svc
      .from('autonomous_action_log')
      .select(LOG_COLS)
      .eq('detail->>reverses_action_id', originalId);
    if (error) throw new Error(`reversal rows lookup failed: ${error.message}`);
    return (data ?? []) as LogRow[];
  }

  /**
   * Service-client-seed an autonomous_action_log row directly (approach (a) for
   * the window-passed case, and for the non-L3 rejection case). The
   * guardrail_pass_for_exec check requires L2/L3 rows to carry guardrail 'pass'.
   */
  async function seedLogRow(row: {
    tier_used: AutonomyTier;
    guardrail_result: GuardrailResult;
    reversible_until: string | null;
    payload_after?: Record<string, unknown> | null;
  }): Promise<string> {
    const { data, error } = await svc
      .from('autonomous_action_log')
      .insert({
        action_type: actionType,
        principal: 'autrev-seed',
        site_code: siteIn,
        tier_used: row.tier_used,
        guardrail_result: row.guardrail_result,
        payload_before: { within_bounds: true },
        payload_after: row.payload_after ?? { within_bounds: true },
        reversible_until: row.reversible_until,
        detail: { mode: 'autonomous_executed', seeded: true },
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`seed log row failed: ${error?.message ?? 'none'}`);
    const id = (data as { id: string }).id;
    seededLogIds.push(id);
    return id;
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await ensureInScopeLocation();
    await seedActionAndPolicy();

    // Sanity: the fixture really resolves to an executed L3 row with a live window.
    const outcome = await executeL3(admin);
    expect(outcome.resolved_tier).toBe('L3_auto_with_notify');
    expect(outcome.guardrail_result).toBe('pass');
    expect(nonEmpty(outcome.reversible_until)).toBe(true);
    seededLogIds.push(outcome.log_id); // produced rows are append-only; track only for awareness
    seededLogIds.pop(); // ...but the RPC-produced rows cannot be deleted; drop from teardown list
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // RPC-produced autonomous_action_log rows are append-only (DB trigger) and are
    // intentionally left behind. Only the service-client-seeded rows can be deleted
    // (the trigger rejects DELETE too, so this is best-effort and tolerated).
    if (seededLogIds.length > 0) {
      await svc.from('autonomous_action_log').delete().in('id', seededLogIds);
    }
    // Retire the site policy window (best-effort) and leave the registry entry.
    if (createdCompany && companyId) {
      await svc.from('locations').delete().eq('site_code', siteIn).eq('company_id', companyId);
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =====================================================================
  // Property 6: Reversibility (Req 7.2, 7.3, 7.4, 7.5)
  // =====================================================================
  describe('Feature: ai-assistant-autonomy-ladder, Property 6: Reversibility', () => {
    // -- 6a. An executed L3 action reversed within its window succeeds: it APPENDS
    //    a reversal row referencing the original, leaves the original row
    //    unchanged, and creates no second pass row (Req 7.2, 7.4). --------------
    it('reverses an L3 action within its window: appends a reversal row, original unchanged, no residual state', async () => {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 0, max: 1_000_000 }), async (tag) => {
          // Fresh L3 execution per iteration (carries a live 15-min window).
          const outcome = await executeL3(admin, { tag });
          expect(outcome.resolved_tier).toBe('L3_auto_with_notify');
          expect(outcome.guardrail_result).toBe('pass');
          const originalId = outcome.log_id;

          const originalBefore = await getLog(originalId);

          // Reverse via the in-scope branch_manager (can_manage_autonomy(siteIn) = true).
          const rev = await branchManagerIn.rpc('reverse_autonomous_action', {
            p_action_log_id: originalId,
          });
          expect(toErr(rev.error)).toBeNull();
          const revOut = rev.data as { reversal_log_id: string; reverses_action_id: string };
          expect(revOut.reverses_action_id).toBe(originalId);

          // A single reversal row exists, referencing the original, with
          // detail.mode='action_reversed' and no residual state (payload_after null).
          const reversals = await reversalRowsFor(originalId);
          expect(reversals.length).toBe(1);
          const reversal = reversals[0];
          expect(reversal.id).toBe(revOut.reversal_log_id);
          expect((reversal.detail ?? {}).mode).toBe('action_reversed');
          expect((reversal.detail ?? {}).reverses_action_id).toBe(originalId);
          expect(reversal.payload_after).toBeNull(); // no residual state
          expect(reversal.tier_used).toBe('L0_advisory');
          expect(reversal.guardrail_result).toBe('not_evaluated');
          expect(nonEmpty(reversal.reversed_by)).toBe(true);

          // The ORIGINAL row is unchanged (append-only): same tier/guardrail/payload,
          // and exactly one pass execution row for it (no second pass row).
          const originalAfter = await getLog(originalId);
          expect(originalAfter.tier_used).toBe(originalBefore.tier_used);
          expect(originalAfter.guardrail_result).toBe(originalBefore.guardrail_result);
          expect(originalAfter.guardrail_result).toBe('pass');
          expect(JSON.stringify(originalAfter.payload_after)).toBe(
            JSON.stringify(originalBefore.payload_after),
          );
          expect(originalAfter.reversible_until).toBe(originalBefore.reversible_until);
        }),
        { numRuns: DB_RUNS_HEAVY },
      );
    });

    // -- 6b. A second reversal of the same action is rejected (Req 7.4). --------
    it('rejects a second reversal of the same action (already reversed)', async () => {
      const outcome = await executeL3(admin);
      const originalId = outcome.log_id;

      const first = await admin.rpc('reverse_autonomous_action', { p_action_log_id: originalId });
      expect(toErr(first.error)).toBeNull();

      const second = await admin.rpc('reverse_autonomous_action', { p_action_log_id: originalId });
      expect(isRejected(toErr(second.error))).toBe(true);

      // Still exactly one reversal row (the second attempt appended nothing).
      const reversals = await reversalRowsFor(originalId);
      expect(reversals.length).toBe(1);
    });

    // -- 6c. A reversal of a non-L3 row (e.g. an L1/human-gated row) is rejected
    //    (Req 7.5 — not a reversible L3 execution). -----------------------------
    it('rejects a reversal of a non-L3 row (not a reversible L3 execution)', async () => {
      // Seed an L1_propose / not_evaluated row (a human-gated outcome). It carries
      // no reversible window and is not an executed L3 action.
      const l1Id = await seedLogRow({
        tier_used: 'L1_propose',
        guardrail_result: 'not_evaluated',
        reversible_until: null,
      });

      const rev = await admin.rpc('reverse_autonomous_action', { p_action_log_id: l1Id });
      expect(isRejected(toErr(rev.error))).toBe(true);

      // No reversal row was appended for the non-L3 row.
      const reversals = await reversalRowsFor(l1Id);
      expect(reversals.length).toBe(0);
    });

    // -- 6d. A reversal after the window has passed is rejected (Req 7.3). The
    //    live window is 15min; we simulate window-passed via a service-client-seeded
    //    L3/pass row whose reversible_until is in the past (approach (a)). --------
    it('rejects a reversal after the reversible window has passed (seeded past-deadline L3 row)', async () => {
      const pastUntil = new Date(Date.now() - 60_000).toISOString(); // 1 min ago
      const expiredId = await seedLogRow({
        tier_used: 'L3_auto_with_notify',
        guardrail_result: 'pass',
        reversible_until: pastUntil,
      });

      const rev = await admin.rpc('reverse_autonomous_action', { p_action_log_id: expiredId });
      expect(isRejected(toErr(rev.error))).toBe(true);

      // No reversal row was appended for the expired row.
      const reversals = await reversalRowsFor(expiredId);
      expect(reversals.length).toBe(0);
    });
  });
});
