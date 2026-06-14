// src/features/ai-assistant-autonomy-ladder/__tests__/integration/registry-policy.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the AI Assistant Autonomy Ladder registry / policy /
// resolution RPC surface, exercised against a REAL Supabase instance with the
// autonomy-ladder migration surface applied (20260606000000-11).
// (Feature: ai-assistant-autonomy-ladder / Autonomy_Ladder_Guardrail)
//
// **Validates: Requirements 1.2, 1.3, 1.6, 2.2, 2.3, 3.1, 3.2**
//   - Registry ceiling + r02 ⇒ high enforcement      (Req 1.2, 1.3, 1.6)
//   - Policy-within-ceiling rejection                (Req 2.3)
//   - Site validation against get_active_site_codes  (Req 2.2)
//   - resolve_effective_tier clamps to the ceiling and
//     locks high/r02_bound to L0/L1                  (Req 3.1, 3.2)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These assertions describe DATABASE behaviour that can only be evaluated against
// a real Postgres/Supabase instance:
//   * upsert_action_type forces risk_class=high when r02_bound and rejects a
//     max_allowed_tier above the risk-class ceiling (check_violation).
//   * set_autonomy_policy rejects a tier above the registered ceiling and an
//     unknown/inactive site scope_ref (check_violation), and validates a real
//     in-scope site against A1's public.get_active_site_codes().
//   * resolve_effective_tier replicates the effective-tier math: ceiling clamp
//     then R-02 lock of r02_bound/high actions to at most L1_propose.
//
// There is no client-side function to integration-test, so — exactly as the
// sibling ai-assistant-autonomy-ladder DB property suites and the A1/C12/
// forecasting/ordering suites do — we drive a REAL Supabase instance through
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
//       policy, and READ any site's configuration.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → can_manage_autonomy(in-scope) =
//       true; may set site-scoped policy on its in-scope site only.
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
//        npx vitest run src/features/ai-assistant-autonomy-ladder/__tests__/integration/registry-policy.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AutonomyTier } from '../../types/autonomy';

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

// A site_code that is NOT registered in the enterprise structure (used to assert
// the A1 active-site validation rejects an unknown/inactive scope_ref). Conforms
// to the A1 Location format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ but is never
// provisioned, so it is unknown/inactive.
const UNKNOWN_SITE_CODE = `ZZZ-NOPE${RUN_STAMP}-99`;

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)('ai-assistant-autonomy-ladder — registry/policy & resolution (integration)', () => {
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

  // Action types registered for this run; removed on teardown.
  const registeredActionTypes: string[] = [];

  // Distinct action types per test family so independent runs never interfere.
  const r02ActionType = `D2I-R02-${RUN_STAMP}`; // r02_bound ⇒ forced high, locked L1
  const lowL1ActionType = `D2I-LOWL1-${RUN_STAMP}`; // low risk, ceiling L1_propose
  const lowL3SiteActionType = `D2I-LOWL3S-${RUN_STAMP}`; // low risk, ceiling L3, site policy L3
  const lowL3R02SiteActionType = `D2I-R02S-${RUN_STAMP}`; // r02_bound, ceiling L1, site policy L1
  const lowL1CeilActionType = `D2I-LOWL1C-${RUN_STAMP}`; // low risk, ceiling L1, site policy L1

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

  /** Register an action type via the governance RPC (admin JWT). Returns the RPC error (if any). */
  async function registerActionType(
    actionType: string,
    riskClass: 'low' | 'medium' | 'high',
    maxAllowedTier: AutonomyTier,
    r02Bound: boolean,
  ): Promise<RpcError | null> {
    const { error } = await admin.rpc('upsert_action_type', {
      p_action_type: actionType,
      p_risk_class: riskClass,
      p_max_allowed_tier: maxAllowedTier,
      p_r02_bound: r02Bound,
      p_description: `D2 integration fixture ${actionType}`,
    });
    if (!error && !registeredActionTypes.includes(actionType)) {
      registeredActionTypes.push(actionType);
    }
    return toErr(error);
  }

  /** Set an autonomy policy via the governance RPC. Returns the RPC error (if any). */
  async function setPolicy(
    client: SupabaseClient,
    actionType: string,
    scope: 'global' | 'role' | 'site',
    scopeRef: string | null,
    tier: AutonomyTier,
  ): Promise<RpcError | null> {
    const { error } = await client.rpc('set_autonomy_policy', {
      p_action_type: actionType,
      p_scope: scope,
      p_scope_ref: scopeRef,
      p_tier: tier,
      p_effective_from: new Date(Date.now() - 60_000).toISOString(),
      p_effective_to: null,
    });
    return toErr(error);
  }

  /** Read back a single registry row by action_type (RLS-bypassing service read). */
  async function getRegistryRow(actionType: string): Promise<{
    risk_class: 'low' | 'medium' | 'high';
    max_allowed_tier: AutonomyTier;
    r02_bound: boolean;
  } | null> {
    const { data, error } = await svc
      .from('action_type_registry')
      .select('risk_class, max_allowed_tier, r02_bound')
      .eq('action_type', actionType)
      .maybeSingle();
    if (error) throw new Error(`getRegistryRow(${actionType}) failed: ${error.message}`);
    return (data as {
      risk_class: 'low' | 'medium' | 'high';
      max_allowed_tier: AutonomyTier;
      r02_bound: boolean;
    } | null) ?? null;
  }

  /** Resolve the effective tier for an action in the in-scope site (admin JWT). */
  async function resolveTier(actionType: string, siteCode: string): Promise<AutonomyTier> {
    const { data, error } = await admin.rpc('resolve_effective_tier', {
      p_action_type: actionType,
      p_site_code: siteCode,
    });
    if (error || data == null) {
      throw new Error(`resolve_effective_tier(${actionType}) failed: ${error?.message ?? 'no data'}`);
    }
    return data as AutonomyTier;
  }

  // Tier rank for "never exceeds" assertions (L0 < L1 < L2 < L3).
  const TIER_ORDER: AutonomyTier[] = [
    'L0_advisory',
    'L1_propose',
    'L2_auto_within_guardrail',
    'L3_auto_with_notify',
  ];
  const rank = (t: AutonomyTier): number => TIER_ORDER.indexOf(t);

  beforeAll(async () => {
    if (!DB_READY) return;
    await ensureInScopeLocation();
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // Remove only the registry + policy config rows provisioned for this run, plus
    // the location/company (append-only log/escalation rows are never written here).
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
  // Registry ceiling + r02 ⇒ high enforcement (Req 1.2, 1.3, 1.6)
  // =====================================================================
  describe('registry ceiling + r02 ⇒ high enforcement (Req 1.2, 1.3, 1.6)', () => {
    it('upsert_action_type with r02_bound=true forces risk_class=high (read back via the registry)', async () => {
      // Register an r02_bound action passing a benign risk_class — the RPC must
      // force risk_class=high (Req 1.2).
      const err = await registerActionType(r02ActionType, 'low', 'L1_propose', true);
      expect(err).toBeNull();

      const row = await getRegistryRow(r02ActionType);
      expect(row).not.toBeNull();
      expect(row?.risk_class).toBe('high'); // forced high regardless of the passed 'low'
      expect(row?.r02_bound).toBe(true);
      // A forced-high action can carry at most L1_propose as its ceiling.
      expect(['L0_advisory', 'L1_propose']).toContain(row?.max_allowed_tier);

      // get_action_registry exposes the same forced-high row (RLS-scoped read).
      const { data, error } = await admin.rpc('get_action_registry');
      expect(toErr(error)).toBeNull();
      const found = (data as { action_type: string; risk_class: string }[]).find(
        (r) => r.action_type === r02ActionType,
      );
      expect(found?.risk_class).toBe('high');
    });

    it('upsert_action_type with a non-low risk + an L2/L3 max_allowed_tier is rejected (check_violation)', async () => {
      // A non-low (high) action requesting an L2 ceiling exceeds the risk-class
      // ceiling and must be rejected (Req 1.3, 1.6).
      const errL2 = await registerActionType(
        `D2I-BAD-L2-${RUN_STAMP}`,
        'high',
        'L2_auto_within_guardrail',
        false,
      );
      expect(errL2).not.toBeNull();
      expect(errL2?.code).toBe('check_violation');

      // The same holds for an L3 ceiling on a non-low action.
      const errL3 = await registerActionType(
        `D2I-BAD-L3-${RUN_STAMP}`,
        'medium',
        'L3_auto_with_notify',
        false,
      );
      expect(errL3).not.toBeNull();
      expect(errL3?.code).toBe('check_violation');
    });
  });

  // =====================================================================
  // Policy-within-ceiling rejection (Req 2.3)
  // =====================================================================
  describe('policy-within-ceiling rejection (Req 2.3)', () => {
    it('a tier above the registered ceiling is rejected; a tier at/below the ceiling succeeds', async () => {
      // Register a low action whose ceiling is L1_propose.
      const regErr = await registerActionType(lowL1ActionType, 'low', 'L1_propose', false);
      expect(regErr).toBeNull();

      // A site policy at L2 exceeds the L1 ceiling → rejected (Req 2.3).
      const overErr = await setPolicy(
        admin,
        lowL1ActionType,
        'site',
        siteIn,
        'L2_auto_within_guardrail',
      );
      expect(overErr).not.toBeNull();
      expect(overErr?.code).toBe('check_violation');

      // A site policy at exactly the L1 ceiling succeeds.
      const okErr = await setPolicy(admin, lowL1ActionType, 'site', siteIn, 'L1_propose');
      expect(okErr).toBeNull();
    });
  });

  // =====================================================================
  // Site validation against get_active_site_codes() (Req 2.2)
  // =====================================================================
  describe('site validation against get_active_site_codes() (Req 2.2)', () => {
    it('a site policy with an unknown/inactive scope_ref is rejected; a valid in-scope site succeeds', async () => {
      // Use the low/L3-ceiling action so the policy tier itself is within the ceiling
      // and only the site validation is under test.
      const regErr = await registerActionType(
        lowL3SiteActionType,
        'low',
        'L3_auto_with_notify',
        false,
      );
      expect(regErr).toBeNull();

      // An unknown/inactive site_code is rejected by the A1 active-site check (Req 2.2).
      const unknownErr = await setPolicy(
        admin,
        lowL3SiteActionType,
        'site',
        UNKNOWN_SITE_CODE,
        'L3_auto_with_notify',
      );
      expect(unknownErr).not.toBeNull();
      expect(unknownErr?.code).toBe('check_violation');

      // A valid, active in-scope site succeeds.
      const okErr = await setPolicy(
        admin,
        lowL3SiteActionType,
        'site',
        siteIn,
        'L3_auto_with_notify',
      );
      expect(okErr).toBeNull();
    });
  });

  // =====================================================================
  // resolve_effective_tier clamps to the ceiling and locks high/r02_bound to L0/L1
  // (Req 3.1, 3.2)
  // =====================================================================
  describe('resolve_effective_tier clamps to ceiling and locks high/r02_bound to L0/L1 (Req 3.1, 3.2)', () => {
    it('a low action ceiling L3 with a site policy L3 resolves to L3_auto_with_notify', async () => {
      // lowL3SiteActionType was registered (ceiling L3) and given a site policy L3
      // in the site-validation test above. Resolution returns the full L3 tier.
      const tier = await resolveTier(lowL3SiteActionType, siteIn);
      expect(tier).toBe('L3_auto_with_notify');
      // And it never exceeds the registered ceiling (Req 3.1).
      expect(rank(tier)).toBeLessThanOrEqual(rank('L3_auto_with_notify'));
    });

    it('an r02_bound (high) action resolves to at most L1_propose regardless of policy (Req 3.2)', async () => {
      // Register an r02_bound action (forced high, ceiling locked to L1).
      const regErr = await registerActionType(
        lowL3R02SiteActionType,
        'high',
        'L1_propose',
        true,
      );
      expect(regErr).toBeNull();

      // Attempting a site policy ABOVE L1 is rejected (the ceiling is L1) — proving
      // no policy can lift an r02_bound action above L1.
      const overErr = await setPolicy(
        admin,
        lowL3R02SiteActionType,
        'site',
        siteIn,
        'L3_auto_with_notify',
      );
      expect(overErr).not.toBeNull();
      expect(overErr?.code).toBe('check_violation');

      // A site policy at the L1 ceiling is allowed.
      const okErr = await setPolicy(admin, lowL3R02SiteActionType, 'site', siteIn, 'L1_propose');
      expect(okErr).toBeNull();

      // The R-02 lock guarantees the resolved tier is at most L1_propose (Req 3.2).
      const tier = await resolveTier(lowL3R02SiteActionType, siteIn);
      expect(rank(tier)).toBeLessThanOrEqual(rank('L1_propose'));
    });

    it('a low action ceiling L1 with a site policy L1 never resolves above L1_propose (Req 3.1)', async () => {
      // Register a low action with an L1 ceiling and a site policy at L1.
      const regErr = await registerActionType(lowL1CeilActionType, 'low', 'L1_propose', false);
      expect(regErr).toBeNull();
      const okErr = await setPolicy(admin, lowL1CeilActionType, 'site', siteIn, 'L1_propose');
      expect(okErr).toBeNull();

      // The registry ceiling always wins: the resolved tier never exceeds L1.
      const tier = await resolveTier(lowL1CeilActionType, siteIn);
      expect(rank(tier)).toBeLessThanOrEqual(rank('L1_propose'));
    });

    it('an in-scope branch_manager can set a site policy within the ceiling (Req 2.2, 3.1)', async () => {
      // The in-scope branch_manager can manage its own site; setting an L1 policy on
      // the already-registered low/L1 action succeeds and resolution stays ≤ L1.
      const bmErr = await setPolicy(branchManagerIn, lowL1CeilActionType, 'site', siteIn, 'L1_propose');
      expect(bmErr).toBeNull();
      const tier = await resolveTier(lowL1CeilActionType, siteIn);
      expect(rank(tier)).toBeLessThanOrEqual(rank('L1_propose'));
    });
  });
});
