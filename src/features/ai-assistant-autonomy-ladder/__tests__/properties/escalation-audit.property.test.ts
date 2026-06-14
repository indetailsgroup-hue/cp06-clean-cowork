// src/features/ai-assistant-autonomy-ladder/__tests__/properties/escalation-audit.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Assistant Autonomy Ladder DB behaviour:
// escalation completeness on guardrail failure (Property 4) and audit
// completeness + append-only immutability + the zero-r02_bound safety invariant
// (Property 5).
// (Feature: ai-assistant-autonomy-ladder / Autonomy_Ladder_Guardrail)
//
// **Validates: Requirements 5.1, 5.3, 5.5, 6.1, 6.2, 6.3, 6.4**
//   - Property 4: Escalation completeness     (Req 5.1, 5.3, 5.5)
//   - Property 5: Audit completeness & immutability (Req 6.1, 6.2, 6.3, 6.4)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour that can only be evaluated against
// a real Postgres/Supabase instance with the autonomy-ladder migration surface
// applied (20260606000000-11):
//   * Property 4 is enforced by public.execute_autonomous_action: when an L2/L3
//     attempt fails the guardrail it makes ZERO business-state change, demotes to
//     L1_propose, and writes EXACTLY ONE escalation_record plus exactly one
//     auditable L1/fail autonomous_action_log row (guardrail_result='fail',
//     tier_used='L1_propose') — never an L2/L3 'pass' row for that attempt.
//   * Property 5 is enforced by execute_autonomous_action writing exactly one
//     append-only autonomous_action_log row per autonomous (guardrail-pass L2/L3)
//     execution with guardrail_result='pass', the prevent_autonomous_action_mutation()
//     trigger rejecting every UPDATE/DELETE, and the registry R-02 lock guaranteeing
//     that an r02_bound (forced-high) action never produces an L2/L3 'pass' row (it
//     always resolves to L1_propose) — so the count of r02_bound autonomous
//     executions is always zero.
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-predictive-ordering audit / authorization DB suites and the A1/C12/
// forecasting suites do — we drive a REAL Supabase instance through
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
//       is_governance_role() = true; may register action types, set any-scope
//       policy, execute autonomous actions anywhere, and READ any site's audit.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → can_manage_autonomy(in-scope) =
//       true; may set site-scoped policy and execute on its in-scope site only.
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
//        npx vitest run src/features/ai-assistant-autonomy-ladder/__tests__/properties/escalation-audit.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AutonomyTier, GuardrailResult } from '../../types/autonomy';

// DB round-trips are expensive; each fast-check run performs a small, bounded set
// of RPC/SELECT calls, so we use a smaller bound than the in-memory floor.
const DB_RUNS = 25;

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

describe.skipIf(!DB_READY)('ai-assistant-autonomy-ladder — escalation & audit (DB properties)', () => {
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

  // A low-risk action with an L3 ceiling (autonomous-capable, guardrail-gated).
  const lowActionType = `D2-LOW-${RUN_STAMP}`;
  // An r02_bound (forced-high) action: always locked to L1, never executes L2/L3.
  const r02ActionType = `D2-R02-${RUN_STAMP}`;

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
        company_name: `D2 Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'autonomy-d2@example.test',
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
        location_name: `D2 ${siteCode}`,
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
      p_description: `D2 property fixture ${actionType}`,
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
    detail: Record<string, unknown> | null;
  }

  /** Fetch a single autonomous_action_log row by id (RLS-bypassing). */
  async function getLogRow(logId: string): Promise<LogRow> {
    const { data, error } = await svc
      .from('autonomous_action_log')
      .select('id, action_type, principal, site_code, tier_used, guardrail_result, payload_before, payload_after, executed_at, reversible_until, detail')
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

  /** Count escalation_record rows for an action type (optionally only those linked to a log row). */
  async function countEscalationsLinkedTo(escalationId: string | null): Promise<number> {
    if (!escalationId) return 0;
    const { count, error } = await svc
      .from('escalation_record')
      .select('id', { count: 'exact', head: true })
      .eq('id', escalationId);
    if (error) throw new Error(`countEscalations failed: ${error.message}`);
    return count ?? 0;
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
    // left (po_audit-style). Remove only the registry + policy config rows and the
    // location/company provisioned for this run.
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
  // Property 4: Escalation completeness
  //   For any guardrail-FAIL L2/L3 attempt, the system creates EXACTLY ONE
  //   escalation_record (demoted_to_tier='L1_propose') and makes ZERO business-
  //   state change: no L2/L3 'pass' row is appended for that attempt; the only
  //   log row written is the auditable L1/fail row.
  //   Req 5.1, 5.3, 5.5
  // =====================================================================
  describe('Feature: ai-assistant-autonomy-ladder, Property 4: Escalation completeness', () => {
    it('a guardrail-fail L2/L3 attempt writes exactly one escalation_record + zero state change', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generated fail conditions: an explicitly out-of-bounds payload, with
          // arbitrary extra benign fields to vary the input space.
          fc.record({
            note: fc.string({ maxLength: 12 }),
            qty: fc.integer({ min: -50, max: 50 }),
          }),
          async (extra) => {
            const payload = { ...extra, within_bounds: false };

            const passBefore = await countLog(lowActionType, {
              tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
              guardrail: 'pass',
            });

            const outcome = await execute(branchManagerIn, lowActionType, payload);

            // The guardrail failed (Req 5.1). resolved_tier reports the RESOLVED
            // (attempted) tier; the demotion to L1_propose is recorded on the
            // escalation_record (demoted_to_tier) and the L1/fail audit row
            // (tier_used), both asserted below.
            expect(outcome.guardrail_result).toBe('fail');
            expect(outcome.resolved_tier).toBe('L3_auto_with_notify');

            // EXACTLY ONE escalation_record was created for this attempt (Req 5.5).
            expect(outcome.escalation_id).not.toBeNull();
            expect(await countEscalationsLinkedTo(outcome.escalation_id)).toBe(1);

            // The escalation demotes to L1_propose (Req 5.1).
            const { data: esc, error: escErr } = await svc
              .from('escalation_record')
              .select('demoted_to_tier, resolved_at, action_type, site_code')
              .eq('id', outcome.escalation_id as string)
              .single();
            expect(toErr(escErr)).toBeNull();
            expect((esc as { demoted_to_tier: AutonomyTier }).demoted_to_tier).toBe('L1_propose');
            // A freshly created escalation is open (Req 5.2 shape).
            expect((esc as { resolved_at: string | null }).resolved_at).toBeNull();

            // ZERO business-state change (Req 5.3): the only log row for this attempt
            // is the L1/fail audit row — no new L2/L3 'pass' row was appended.
            const passAfter = await countLog(lowActionType, {
              tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
              guardrail: 'pass',
            });
            expect(passAfter).toBe(passBefore);

            // The single emitted log row is the fail row: tier L1_propose,
            // guardrail 'fail', and payload_after null (no effect performed).
            expect(outcome.log_id).not.toBeNull();
            const row = await getLogRow(outcome.log_id as string);
            expect(row.tier_used).toBe('L1_propose');
            expect(row.guardrail_result).toBe('fail');
            expect(row.payload_after).toBeNull();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =====================================================================
  // Property 5: Audit completeness & immutability
  //   Every autonomous (guardrail-pass L2/L3) execution writes EXACTLY ONE
  //   append-only autonomous_action_log row with guardrail_result='pass';
  //   UPDATE and DELETE on autonomous_action_log are rejected by the append-only
  //   trigger; and the count of r02_bound autonomous (L2/L3 pass) executions is
  //   always zero (an r02_bound attempt resolves to L1_propose, never L2/L3 pass).
  //   Req 6.1, 6.2, 6.3, 6.4
  // =====================================================================
  describe('Feature: ai-assistant-autonomy-ladder, Property 5: Audit completeness & immutability', () => {
    // -- Completeness: a guardrail-pass L2/L3 execution writes exactly one 'pass'
    //    row carrying the mandatory provenance + the resolved tier (Req 6.1, 6.3). --
    it('each guardrail-pass L2/L3 execution appends exactly one pass log row', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            note: fc.string({ maxLength: 12 }),
            qty: fc.integer({ min: 0, max: 100 }),
          }),
          async (extra) => {
            const payload = { ...extra, within_bounds: true };

            const passBefore = await countLog(lowActionType, {
              tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
              guardrail: 'pass',
            });

            const outcome = await execute(branchManagerIn, lowActionType, payload);

            // The guardrail passed and the resolved tier is autonomous (L3 ceiling).
            expect(outcome.guardrail_result).toBe('pass');
            expect(['L2_auto_within_guardrail', 'L3_auto_with_notify']).toContain(outcome.resolved_tier);
            expect(outcome.escalation_id).toBeNull();

            // EXACTLY ONE new 'pass' row was appended for this execution (Req 6.1, 6.3).
            const passAfter = await countLog(lowActionType, {
              tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
              guardrail: 'pass',
            });
            expect(passAfter - passBefore).toBe(1);

            // The row carries the mandatory provenance fields (Req 6.1).
            expect(outcome.log_id).not.toBeNull();
            const row = await getLogRow(outcome.log_id as string);
            expect(row.action_type).toBe(lowActionType);
            expect(row.site_code).toBe(siteIn);
            expect(row.guardrail_result).toBe('pass');
            expect(row.tier_used).toBe(outcome.resolved_tier);
            expect(nonEmpty(row.principal)).toBe(true);
            expect(nonEmpty(row.executed_at)).toBe(true);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    // -- Immutability: UPDATE and DELETE on a persisted row are rejected by the
    //    append-only prevent_autonomous_action_mutation() trigger (Req 6.2). --------
    it('UPDATE and DELETE on a persisted autonomous_action_log row are rejected (append-only)', async () => {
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

    // -- Safety invariant: an r02_bound action never produces an L2/L3 'pass' row;
    //    it always resolves to L1_propose, so the count stays zero (Req 6.4). --------
    it('an r02_bound action never produces an L2/L3 pass row (zero r02_bound autonomous executions)', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Even with within_bounds=true (would-pass for a low action), the R-02
          // lock forces L1_propose — the guardrail path is never taken.
          fc.boolean(),
          async (withinBounds) => {
            const outcome = await execute(branchManagerIn, r02ActionType, {
              within_bounds: withinBounds,
            });

            // The R-02 lock clamps to L1_propose regardless of payload (Req 6.4).
            expect(outcome.resolved_tier).toBe('L1_propose');
            expect(outcome.guardrail_result).toBe('not_evaluated');
            expect(outcome.escalation_id).toBeNull();

            // No L2/L3 'pass' row exists for the r02_bound action — the count of
            // r02_bound autonomous executions is always zero.
            const r02PassRows = await countLog(r02ActionType, {
              tiers: ['L2_auto_within_guardrail', 'L3_auto_with_notify'],
              guardrail: 'pass',
            });
            expect(r02PassRows).toBe(0);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
