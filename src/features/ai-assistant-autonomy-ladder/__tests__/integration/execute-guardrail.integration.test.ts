// src/features/ai-assistant-autonomy-ladder/__tests__/integration/execute-guardrail.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the AI Assistant Autonomy Ladder autonomous-execution
// surface, exercised against a REAL Supabase instance with the full migration
// surface applied (A1 + C12 + forecasting + ordering + autonomy 20260606000000-11).
// (Feature: ai-assistant-autonomy-ladder / Module D2)
//
// **Validates: Requirements 4.3, 4.4, 4.6, 5.1, 5.3, 6.1, 6.2, 6.4, 7.2, 7.3**
//   - L2/L3 guardrail PASS executes + writes exactly one append-only log row
//     (guardrail_result='pass'); an L3 pass sets reversible_until ~15 min ahead.
//                                                          (Req 4.3, 6.1, 7.2 setup)
//   - A guardrail FAIL (within_bounds:false) demotes to L1_propose, writes exactly
//     one escalation_record, and makes zero business-state change (no L2/L3 pass
//     row appended).                                       (Req 4.4, 5.1, 5.3)
//   - An r02_bound action never executes autonomously: it resolves to L1_propose
//     with guardrail_result='not_evaluated' and never produces an L2/L3 pass row.
//                                                          (Req 4.6, 6.4)
//   - An executed L3 action reverses within its window (a reversal row is appended)
//     and a reversal after the window has passed is rejected (check_violation).
//                                                          (Req 7.2, 7.3)
//   - The append-only autonomous_action_log rejects UPDATE and DELETE.   (Req 6.2)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These behaviours can only be evaluated against a real Postgres/Supabase
// instance with the autonomy-ladder migration surface applied. There is no
// client-side function to test directly, so — exactly as the sibling
// ai-predictive-ordering audit / authorization DB suites and the A1/C12/
// forecasting/ordering suites do, and matching the autonomy property suites
// verbatim — we drive a REAL Supabase instance through differently-claimed JWTs.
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
//       is_governance_role() = true; may register action types, set any-scope
//       policy, execute autonomous actions anywhere, reverse, and READ any site.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → can_manage_autonomy(in-scope) =
//       true; may set site-scoped policy, execute, and reverse on its in-scope
//       site only.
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
//      ordering + autonomy-ladder):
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
//        npx vitest run src/features/ai-assistant-autonomy-ladder/__tests__/integration/execute-guardrail.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AutonomyTier, GuardrailResult } from '../../types/autonomy';

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering pattern) — SKIPPED by default
// (copied verbatim from escalation-audit.property.test.ts)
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

// SQLSTATE check_violation (raised by reverse_autonomous_action for a passed
// window). PostgREST surfaces the SQLSTATE in error.code.
const CHECK_VIOLATION = '23514';

/** A reversal rejection: a non-null error whose code/message indicates a guard. */
function isRejected(err: RpcError | null): boolean {
  if (!err) return false;
  if (err.code === CHECK_VIOLATION) return true;
  return /not a reversible|already been reversed|reversible window|not found/i.test(err.message);
}

// Process-unique stamp so provisioned sites/companies/action-types never collide
// between runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// The execute_autonomous_action outcome shape (jsonb return).
interface ExecOutcome {
  action_type: string;
  site_code: string;
  resolved_tier: AutonomyTier;
  guardrail_result: GuardrailResult;
  log_id: string | null;
  escalation_id: string | null;
  reversible_until: string | null;
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)('ai-assistant-autonomy-ladder — execute / guardrail / escalation / reversal (integration)', () => {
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
  const createdLocationIds: string[] = [];

  // Action types registered for this run (left in place; teardown removes the
  // registry + policy rows but the append-only autonomous_action_log /
  // escalation_record rows are intentionally left).
  const registeredActionTypes: string[] = [];

  // Service-client-seeded log rows to clean up on teardown (the RPC-produced rows
  // are append-only and intentionally left behind).
  const seededLogIds: string[] = [];

  // A low-risk action with an L3 ceiling (autonomous-capable, guardrail-gated).
  const lowActionType = `D2I-LOW-${RUN_STAMP}`;
  // An r02_bound (forced-high) action: always locked to L1, never executes L2/L3.
  const r02ActionType = `D2I-R02-${RUN_STAMP}`;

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
        company_name: `D2I Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'autonomy-d2i@example.test',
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
  ): Promise<void> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `D2I ${siteCode}`,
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
  }

  /** Register an action type via the governance RPC (admin JWT). */
  async function registerActionType(
    actionType: string,
    riskClass: 'low' | 'medium' | 'high',
    maxAllowedTier: AutonomyTier,
    r02Bound: boolean,
  ): Promise<void> {
    const { error } = await admin.rpc('upsert_action_type', {
      p_action_type: actionType,
      p_risk_class: riskClass,
      p_max_allowed_tier: maxAllowedTier,
      p_r02_bound: r02Bound,
      p_description: `D2 integration fixture ${actionType}`,
    });
    if (error) throw new Error(`upsert_action_type(${actionType}) failed: ${error.message}`);
    if (!registeredActionTypes.includes(actionType)) registeredActionTypes.push(actionType);
  }

  /** Set a site-scoped autonomy policy via the governance RPC (admin JWT). */
  async function setSitePolicy(actionType: string, tier: AutonomyTier): Promise<void> {
    const { error } = await admin.rpc('set_autonomy_policy', {
      p_action_type: actionType,
      p_scope: 'site',
      p_scope_ref: siteIn,
      p_tier: tier,
      p_effective_from: new Date(Date.now() - 60_000).toISOString(),
      p_effective_to: null,
    });
    if (error) throw new Error(`set_autonomy_policy(${actionType}) failed: ${error.message}`);
  }

  /** Invoke execute_autonomous_action and return its parsed outcome. */
  async function execute(
    client: SupabaseClient,
    actionType: string,
    payload: Record<string, unknown>,
  ): Promise<ExecOutcome> {
    const { data, error } = await client.rpc('execute_autonomous_action', {
      p_action_type: actionType,
      p_payload: payload,
      p_site_code: siteIn,
      p_agent_run_id: null,
    });
    if (error || !data) {
      throw new Error(`execute_autonomous_action(${actionType}) failed: ${error?.message ?? 'no data'}`);
    }
    return data as ExecOutcome;
  }

  interface LogRow {
    id: string;
    action_type: string;
    principal: string;
    site_code: string | null;
    tier_used: AutonomyTier;
    guardrail_result: GuardrailResult;
    payload_before: Record<string, unknown> | null;
    payload_after: Record<string, unknown> | null;
    executed_at: string;
    reversible_until: string | null;
    reversed_by: string | null;
    reversed_at: string | null;
    detail: Record<string, unknown> | null;
  }

  const LOG_COLS =
    'id, action_type, principal, site_code, tier_used, guardrail_result, payload_before, payload_after, executed_at, reversible_until, reversed_by, reversed_at, detail';

  /** Fetch a single autonomous_action_log row by id (RLS-bypassing). */
  async function getLogRow(logId: string): Promise<LogRow> {
    const { data, error } = await svc
      .from('autonomous_action_log')
      .select(LOG_COLS)
      .eq('id', logId)
      .single();
    if (error || !data) throw new Error(`getLogRow(${logId}) failed: ${error?.message ?? 'none'}`);
    return data as LogRow;
  }

  /** Count autonomous_action_log rows for an action type matching a tier/result filter. */
  async function countLog(
    actionType: string,
    filter: { tiers?: AutonomyTier[]; guardrail?: GuardrailResult },
  ): Promise<number> {
    let q = svc
      .from('autonomous_action_log')
      .select('id', { count: 'exact', head: true })
      .eq('action_type', actionType);
    if (filter.tiers && filter.tiers.length > 0) q = q.in('tier_used', filter.tiers);
    if (filter.guardrail) q = q.eq('guardrail_result', filter.guardrail);
    const { count, error } = await q;
    if (error) throw new Error(`countLog(${actionType}) failed: ${error.message}`);
    return count ?? 0;
  }

  /** Count escalation_record rows by id (RLS-bypassing). */
  async function countEscalationsLinkedTo(escalationId: string | null): Promise<number> {
    if (!escalationId) return 0;
    const { count, error } = await svc
      .from('escalation_record')
      .select('id', { count: 'exact', head: true })
      .eq('id', escalationId);
    if (error) throw new Error(`countEscalations failed: ${error.message}`);
    return count ?? 0;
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
   * Service-client-seed an autonomous_action_log row directly (used to simulate a
   * passed reversible window — the 15-min live window cannot be exercised by
   * waiting). The guardrail_pass_for_exec check requires L2/L3 rows to carry
   * guardrail 'pass'.
   */
  async function seedLogRow(row: {
    tier_used: AutonomyTier;
    guardrail_result: GuardrailResult;
    reversible_until: string | null;
  }): Promise<string> {
    const { data, error } = await svc
      .from('autonomous_action_log')
      .insert({
        action_type: lowActionType,
        principal: 'd2i-seed',
        site_code: siteIn,
        tier_used: row.tier_used,
        guardrail_result: row.guardrail_result,
        payload_before: { within_bounds: true },
        payload_after: { within_bounds: true },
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

    // Low-risk action: ceiling L3, then a site policy at L3 so the guardrail
    // governs every execution (pass when within_bounds, fail otherwise).
    await registerActionType(lowActionType, 'low', 'L3_auto_with_notify', false);
    await setSitePolicy(lowActionType, 'L3_auto_with_notify');

    // r02_bound action: upsert forces risk_class=high and locks the ceiling to L1.
    // A site policy attempting L3 is futile — resolution clamps to L1_propose, so
    // no L2/L3 'pass' row can ever be written for it (the safety invariant).
    await registerActionType(r02ActionType, 'high', 'L1_propose', true);
    await setSitePolicy(r02ActionType, 'L1_propose');
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // autonomous_action_log + escalation_record are append-only / intentionally
    // left (po_audit-style). Best-effort delete of service-seeded rows (the trigger
    // rejects DELETE too, so this is tolerated). Remove the registry + policy config
    // rows and the location/company provisioned for this run.
    if (seededLogIds.length > 0) {
      await svc.from('autonomous_action_log').delete().in('id', seededLogIds);
    }
    if (registeredActionTypes.length > 0) {
      await svc.from('autonomy_policy').delete().in('action_type', registeredActionTypes);
      await svc.from('action_type_registry').delete().in('action_type', registeredActionTypes);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (createdCompany && companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =====================================================================
  // 1. L2/L3 guardrail PASS executes + writes exactly one append-only pass row;
  //    an L3 pass sets reversible_until ~15 min ahead. (Req 4.3, 6.1, 7.2 setup)
  // =====================================================================
  describe('guardrail PASS — autonomous execution + append-only audit (Req 4.3, 6.1)', () => {
    it('an L3 guardrail-pass execution writes exactly one pass log row with reversible_until ~15 min ahead', async () => {
      const passBefore = await countLog(lowActionType, {
        tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
        guardrail: 'pass',
      });

      const outcome = await execute(branchManagerIn, lowActionType, { within_bounds: true, qty: 7 });

      // The guardrail passed and the resolved tier is autonomous (L3 ceiling).
      expect(outcome.guardrail_result).toBe('pass');
      expect(outcome.resolved_tier).toBe('L3_auto_with_notify');
      expect(outcome.escalation_id).toBeNull();
      expect(outcome.log_id).not.toBeNull();

      // EXACTLY ONE new 'pass' row was appended for this execution (Req 6.1).
      const passAfter = await countLog(lowActionType, {
        tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
        guardrail: 'pass',
      });
      expect(passAfter - passBefore).toBe(1);

      // The persisted row carries the mandatory provenance + the pass result.
      const row = await getLogRow(outcome.log_id as string);
      expect(row.action_type).toBe(lowActionType);
      expect(row.site_code).toBe(siteIn);
      expect(row.tier_used).toBe('L3_auto_with_notify');
      expect(row.guardrail_result).toBe('pass');
      expect(nonEmpty(row.principal)).toBe(true);

      // An L3 pass sets reversible_until ~15 min ahead of execution (Req 7.2 setup).
      expect(nonEmpty(outcome.reversible_until)).toBe(true);
      const ahead =
        new Date(outcome.reversible_until as string).getTime() - new Date(row.executed_at).getTime();
      // Allow generous tolerance around the 15-minute window (clock skew, latency).
      expect(ahead).toBeGreaterThanOrEqual(14 * 60_000);
      expect(ahead).toBeLessThanOrEqual(16 * 60_000);
    });
  });

  // =====================================================================
  // 2. A guardrail FAIL (within_bounds:false) demotes to L1_propose, writes
  //    exactly one escalation_record, and makes zero state change. (Req 4.4, 5.1, 5.3)
  // =====================================================================
  describe('guardrail FAIL — demote to L1_propose + one escalation + zero state change (Req 4.4, 5.1, 5.3)', () => {
    it('an out-of-bounds execution demotes to L1_propose, writes one escalation, and appends no L2/L3 pass row', async () => {
      const passBefore = await countLog(lowActionType, {
        tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
        guardrail: 'pass',
      });

      const outcome = await execute(branchManagerIn, lowActionType, { within_bounds: false, qty: -3 });

      // The guardrail failed (Req 4.4, 5.1). The outcome's resolved_tier reports the
      // tier the ladder RESOLVED to (the attempted L3), while the demotion to
      // L1_propose is recorded on the escalation_record (demoted_to_tier) and the
      // emitted audit row (tier_used) — both asserted below.
      expect(outcome.guardrail_result).toBe('fail');
      expect(outcome.resolved_tier).toBe('L3_auto_with_notify');

      // EXACTLY ONE escalation_record was created for this attempt (Req 5.1).
      expect(outcome.escalation_id).not.toBeNull();
      expect(await countEscalationsLinkedTo(outcome.escalation_id)).toBe(1);

      const { data: esc, error: escErr } = await svc
        .from('escalation_record')
        .select('demoted_to_tier, resolved_at')
        .eq('id', outcome.escalation_id as string)
        .single();
      expect(toErr(escErr)).toBeNull();
      expect((esc as { demoted_to_tier: AutonomyTier }).demoted_to_tier).toBe('L1_propose');
      expect((esc as { resolved_at: string | null }).resolved_at).toBeNull();

      // ZERO business-state change (Req 5.3): no new L2/L3 'pass' row appended.
      const passAfter = await countLog(lowActionType, {
        tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
        guardrail: 'pass',
      });
      expect(passAfter).toBe(passBefore);

      // The single emitted log row is the fail row: L1_propose / fail / no effect.
      expect(outcome.log_id).not.toBeNull();
      const row = await getLogRow(outcome.log_id as string);
      expect(row.tier_used).toBe('L1_propose');
      expect(row.guardrail_result).toBe('fail');
      expect(row.payload_after).toBeNull();
    });
  });

  // =====================================================================
  // 3. An r02_bound action never executes autonomously. (Req 4.6, 6.4)
  // =====================================================================
  describe('R-02 lock — an r02_bound action never executes autonomously (Req 4.6, 6.4)', () => {
    it('resolves an r02_bound (forced-high) action to L1_propose / not_evaluated with no L2/L3 pass row', async () => {
      // Even with within_bounds=true (would-pass for a low action), the R-02 lock
      // forces L1_propose — the guardrail path is never taken.
      const outcome = await execute(branchManagerIn, r02ActionType, { within_bounds: true });

      expect(outcome.resolved_tier).toBe('L1_propose');
      expect(outcome.guardrail_result).toBe('not_evaluated');
      expect(outcome.escalation_id).toBeNull();

      // No L2/L3 'pass' row exists for the r02_bound action — the count of
      // r02_bound autonomous executions is always zero (Req 4.6, 6.4).
      const r02PassRows = await countLog(r02ActionType, {
        tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
        guardrail: 'pass',
      });
      expect(r02PassRows).toBe(0);
    });
  });

  // =====================================================================
  // 4. L3 reversal: within window appends a reversal row; after the window is
  //    rejected (check_violation). (Req 7.2, 7.3)
  // =====================================================================
  describe('reversal — within window appends, after window rejected (Req 7.2, 7.3)', () => {
    it('reverses an L3 action within its window: appends a reversal row leaving the original unchanged', async () => {
      const outcome = await execute(admin, lowActionType, { within_bounds: true });
      expect(outcome.resolved_tier).toBe('L3_auto_with_notify');
      expect(outcome.guardrail_result).toBe('pass');
      const originalId = outcome.log_id as string;
      const originalBefore = await getLogRow(originalId);

      // Reverse via the in-scope branch_manager (can_manage_autonomy(siteIn)=true).
      const rev = await branchManagerIn.rpc('reverse_autonomous_action', {
        p_action_log_id: originalId,
      });
      expect(toErr(rev.error)).toBeNull();
      const revOut = rev.data as { reversal_log_id: string; reverses_action_id: string };
      expect(revOut.reverses_action_id).toBe(originalId);

      // Exactly one reversal row was APPENDED, referencing the original (Req 7.2).
      const reversals = await reversalRowsFor(originalId);
      expect(reversals.length).toBe(1);
      const reversal = reversals[0];
      expect(reversal.id).toBe(revOut.reversal_log_id);
      expect((reversal.detail ?? {}).mode).toBe('action_reversed');
      expect((reversal.detail ?? {}).reverses_action_id).toBe(originalId);
      expect(reversal.payload_after).toBeNull(); // no residual state
      expect(reversal.tier_used).toBe('L0_advisory');
      expect(reversal.guardrail_result).toBe('not_evaluated');

      // The ORIGINAL row is unchanged (append-only).
      const originalAfter = await getLogRow(originalId);
      expect(originalAfter.tier_used).toBe(originalBefore.tier_used);
      expect(originalAfter.guardrail_result).toBe('pass');
      expect(originalAfter.reversible_until).toBe(originalBefore.reversible_until);
    });

    it('rejects a reversal after the reversible window has passed (seeded past-deadline L3 row)', async () => {
      const pastUntil = new Date(Date.now() - 60_000).toISOString(); // 1 min ago
      const expiredId = await seedLogRow({
        tier_used: 'L3_auto_with_notify',
        guardrail_result: 'pass',
        reversible_until: pastUntil,
      });

      const rev = await admin.rpc('reverse_autonomous_action', { p_action_log_id: expiredId });
      expect(isRejected(toErr(rev.error))).toBe(true);

      // No reversal row was appended for the expired row (Req 7.3).
      const reversals = await reversalRowsFor(expiredId);
      expect(reversals.length).toBe(0);
    });
  });

  // =====================================================================
  // 5. The append-only autonomous_action_log rejects UPDATE and DELETE. (Req 6.2)
  // =====================================================================
  describe('append-only — UPDATE / DELETE rejected by the immutability trigger (Req 6.2)', () => {
    it('rejects UPDATE and DELETE on a persisted autonomous_action_log row', async () => {
      const outcome = await execute(branchManagerIn, lowActionType, { within_bounds: true });
      expect(outcome.log_id).not.toBeNull();
      const logId = outcome.log_id as string;

      // The service client has no RLS restriction; the rejection comes from the
      // append-only trigger, not from RLS.
      const upd = await svc
        .from('autonomous_action_log')
        .update({ principal: 'tamper' })
        .eq('id', logId);
      expect(toErr(upd.error)).not.toBeNull();

      const del = await svc.from('autonomous_action_log').delete().eq('id', logId);
      expect(toErr(del.error)).not.toBeNull();

      // The row survives untouched.
      const after = await getLogRow(logId);
      expect(after.id).toBe(logId);
      expect(after.principal).not.toBe('tamper');
    });
  });
});
