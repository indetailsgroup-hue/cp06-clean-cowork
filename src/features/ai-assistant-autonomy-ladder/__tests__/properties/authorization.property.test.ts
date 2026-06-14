// src/features/ai-assistant-autonomy-ladder/__tests__/properties/authorization.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for AI Assistant Autonomy Ladder authorization + RLS scope.
// (Feature: ai-assistant-autonomy-ladder / Autonomy_Ladder_Guardrail — Module D2)
//
// **Validates: Requirements 8.1, 8.2, 8.3, 8.5**
//   - Property 7: Authorization & RLS scope (Req 8.1, 8.2, 8.3, 8.5)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 7 describes DATABASE access-control behaviour evaluated against the
// *authenticated caller's JWT claims*, in two layers:
//
//   * Write-path authorization lives inside the SECURITY DEFINER mutation RPCs,
//     which re-check the caller and reject with SQLSTATE 42501:
//       - upsert_action_type            — requires is_autonomy_admin() (admin/operations)
//       - set_autonomy_policy (global/role) — requires is_autonomy_admin()
//       - set_autonomy_policy (site)    — requires can_manage_autonomy(site)
//       - execute_autonomous_action     — requires can_manage_autonomy(site)
//       - reverse_autonomous_action     — requires can_manage_autonomy(site)
//       - resolve_escalation            — requires can_manage_autonomy(site)
//     can_manage_autonomy(site) = admin/operations anywhere, OR an in-scope
//     branch_manager (has_site_access(site)). Read-only governance, an out-of-scope
//     branch_manager, a branch_operator, and a plain principal all lack it.
//
//   * RLS read scope lives at the RLS layer (migration 20260606000004), all gated
//     `to authenticated`:
//       - action_type_registry / autonomy_policy — governance config catalog,
//         using(true): readable by ANY authenticated caller.
//       - autonomous_action_log / escalation_record — site-scoped:
//         is_governance_role() OR has_site_access(site_code). Governance reads
//         every site; in-scope branch roles read only their site; out-of-scope /
//         plain callers read nothing.
//     There is NO authenticated INSERT/UPDATE/DELETE policy on any of these
//     tables — every write flows through a SECURITY DEFINER RPC, and no client
//     ever uses service_role for reads (service_role only seeds + tears down).
//     An unauthenticated anon client reads nothing (the `to authenticated` gate).
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-predictive-ordering authorization suite does — we drive a REAL Supabase
// instance through SEVEN differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND all seven JWTs (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a
// database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE SEVEN JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin'      → is_autonomy_admin() = true,
//       is_governance_role() = true (reads every site; may manage the registry /
//       set any-scope policy / execute / reverse / resolve on any site).
//   SUPABASE_INTEGRATION_OPERATIONS_JWT
//       app_metadata.roles includes 'operations' → same write/read authority as admin
//       for this module (is_autonomy_admin() + is_governance_role()).
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       READ-ONLY governance: roles includes 'finance' or 'executive_owner' (and NOT
//       admin/operations) → is_governance_role() = true (reads every site) but
//       is_autonomy_admin() = false and can_manage_autonomy() = false (no writes).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       → reads only its in-scope site; may set site-scoped policy / execute / reverse /
//       resolve on its in-scope site; may NOT manage the registry or set global/role policy.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT
//       roles: ['branch_manager'], site_codes does NOT include the in-scope test site
//       → cannot read the in-scope test rows and cannot manage the in-scope site.
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT
//       roles: ['branch_operator'], site_codes includes the in-scope test site → reads
//       only its in-scope site; may NOT manage autonomy (not a branch_manager).
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A "plain" principal: roles empty / no autonomy role → reads nothing and
//       performs no mutation.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the branch_manager / branch_operator (in-scope)
//       JWTs' app_metadata.site_codes claim. Must match the A1 Location format
//       ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g. "BKK-PILOT01-01"). A Location row with
//       that site_code is created on demand (find-or-create) by the suite.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting +
//      ordering + autonomy):
//        supabase start
//        supabase db reset
//
//   2. Provision seven users and mint a JWT for each with the roles/site_codes
//      described above. The in-scope branch JWTs' site_codes claim must contain the
//      value exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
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
//        npx vitest run src/features/ai-assistant-autonomy-ladder/__tests__/properties/authorization.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any of
// the seven JWTs / the site_code is missing, the whole suite is skipped — it will
// not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// RPC/SELECT calls. Lightweight caller-matrix scenarios use the 100-run floor; heavy
// per-iteration mutation scenarios use a smaller bound.
const DB_RUNS = 100;
const DB_RUNS_HEAVY = 20;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering pattern) — SKIPPED by default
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
// partial configuration skips the whole suite.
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

/** A bare anon client (no Authorization header) — runs as the `anon` role. */
function makeAnonClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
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
 * True when an error is an autonomy authorization rejection. The SECURITY DEFINER
 * mutation RPCs raise with SQLSTATE 42501 and a "permission denied[: ...]" message.
 * Direct table writes blocked by RLS also surface 42501 / "row-level security".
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

// Process-unique stamp so provisioned sites/companies/action types never collide
// between runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "AUT"); claimed by no branch JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `AUT-${mid}-01`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'ai-assistant-autonomy-ladder — authorization + RLS scope (DB properties)',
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
    const anon = DB_READY ? makeAnonClient() : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // Company owning the provisioned locations.
    let companyId = '';
    let createdCompany = false;

    // The in-scope site (branch JWTs are scoped here) and a fresh out-of-scope site.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    const createdLocationIds: string[] = [];

    // The single registered action type used across the suite (low risk, not
    // r02_bound, ceiling L3) so an L2/L3 execution can resolve and a guardrail
    // pass / fail can be produced on demand.
    const actionType = `AUT-D2-${RUN_STAMP}`;

    // Representative readable-row ids.
    //   - registryId / policyId: the governance config catalog (using(true)), so
    //     they are readable by EVERY authenticated caller (no site dimension).
    //   - autonomous_action_log / escalation_record: site-scoped, captured per site.
    let registryId = '';
    let policyIdIn = '';
    type ScopedTable = 'autonomous_action_log' | 'escalation_record';
    const SCOPED_TABLES: readonly ScopedTable[] = ['autonomous_action_log', 'escalation_record'];
    type CatalogTable = 'action_type_registry' | 'autonomy_policy';
    const CATALOG_TABLES: readonly CatalogTable[] = ['action_type_registry', 'autonomy_policy'];
    type RowIds = Record<ScopedTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // A standing reversible L3 row + open escalation on the in-scope site, used as
    // the targets for the unauthorized reverse / resolve attempts (auth is
    // re-checked FIRST inside each RPC, so these targets are never consumed).
    let wpReversibleLogId = '';
    let wpOpenEscalationId = '';

    // -----------------------------------------------------------------------
    // Provisioning helpers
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
          company_name: `AUT Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'autonomy-aut@example.test',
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
          location_name: `AUT ${siteCode}`,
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

    /** Execute the seed action type on a site with a within_bounds flag (as admin). */
    async function executeSeed(
      siteCode: string,
      withinBounds: boolean,
    ): Promise<{ logId: string; escalationId: string | null; reversibleUntil: string | null }> {
      const { data, error } = await admin.rpc('execute_autonomous_action', {
        p_action_type: actionType,
        p_payload: { within_bounds: withinBounds },
        p_site_code: siteCode,
        p_agent_run_id: null,
      });
      if (error || !data) {
        throw new Error(`seed execute_autonomous_action failed: ${error?.message ?? 'unknown'}`);
      }
      const out = data as {
        log_id: string;
        escalation_id: string | null;
        reversible_until: string | null;
      };
      return {
        logId: out.log_id,
        escalationId: out.escalation_id,
        reversibleUntil: out.reversible_until,
      };
    }

    /** Seed the site-scoped read fixtures for a site: one pass L3 log + one escalation. */
    async function seedSiteReadFixtures(siteCode: string): Promise<RowIds> {
      const pass = await executeSeed(siteCode, true); // guardrail pass → L3 log row
      const fail = await executeSeed(siteCode, false); // guardrail fail → escalation_record
      if (!fail.escalationId) {
        throw new Error(`seed guardrail-fail did not produce an escalation for ${siteCode}`);
      }
      return {
        autonomous_action_log: pass.logId,
        escalation_record: fail.escalationId,
      };
    }

    /** Count visible rows for a given id under a caller's RLS view (0 or 1). */
    async function visibleById(
      client: SupabaseClient,
      table: ScopedTable | CatalogTable,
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

    beforeAll(async () => {
      if (!DB_READY) return;

      await ensureInScopeLocation();
      siteOut = nextSiteCode();
      await provisionLocation(siteOut, 'central_kitchen');

      // Register the action type (governance config catalog row) as admin.
      const { data: regId, error: regErr } = await admin.rpc('upsert_action_type', {
        p_action_type: actionType,
        p_risk_class: 'low',
        p_max_allowed_tier: 'L3_auto_with_notify',
        p_r02_bound: false,
        p_description: `autonomy authz suite ${RUN_STAMP}`,
      });
      if (regErr || typeof regId !== 'string') {
        throw new Error(`seed upsert_action_type failed: ${regErr?.message ?? 'unknown'}`);
      }
      registryId = regId;

      // A site-scoped L3 policy for each site so execution resolves to L3.
      const { data: polIn, error: polInErr } = await admin.rpc('set_autonomy_policy', {
        p_action_type: actionType,
        p_scope: 'site',
        p_scope_ref: siteIn,
        p_tier: 'L3_auto_with_notify',
        p_effective_from: new Date(Date.now() - 60_000).toISOString(),
        p_effective_to: null,
      });
      if (polInErr || typeof polIn !== 'string') {
        throw new Error(`seed set_autonomy_policy(in) failed: ${polInErr?.message ?? 'unknown'}`);
      }
      policyIdIn = polIn;

      const { error: polOutErr } = await admin.rpc('set_autonomy_policy', {
        p_action_type: actionType,
        p_scope: 'site',
        p_scope_ref: siteOut,
        p_tier: 'L3_auto_with_notify',
        p_effective_from: new Date(Date.now() - 60_000).toISOString(),
        p_effective_to: null,
      });
      if (polOutErr) {
        throw new Error(`seed set_autonomy_policy(out) failed: ${polOutErr.message}`);
      }

      rowsIn = await seedSiteReadFixtures(siteIn);
      rowsOut = await seedSiteReadFixtures(siteOut);

      // Standing targets for the unauthorized reverse / resolve matrix on siteIn.
      const wpPass = await executeSeed(siteIn, true);
      wpReversibleLogId = wpPass.logId;
      const wpFail = await executeSeed(siteIn, false);
      wpOpenEscalationId = wpFail.escalationId as string;
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // autonomous_action_log is append-only (DB trigger); its rows are intentionally
      // left in place. Remove the escalation records (children), then the policies and
      // the registry row, then the provisioned locations / company.
      await svc.from('escalation_record').delete().eq('action_type', actionType);
      await svc.from('autonomy_policy').delete().eq('action_type', actionType);
      await svc.from('action_type_registry').delete().eq('action_type', actionType);
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompany && companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    });

    // =====================================================================
    // Property 7 (write-path): Authorization
    //   The privileged-mutation RPCs re-check the caller and reject with 42501:
    //     * upsert_action_type and global/role set_autonomy_policy require
    //       is_autonomy_admin() (admin/operations) — every other caller is rejected.
    //     * site-scoped set_autonomy_policy / execute_autonomous_action /
    //       reverse_autonomous_action / resolve_escalation require
    //       can_manage_autonomy(site): governance (admin/operations) anywhere, the
    //       in-scope branch_manager for its own site; read-only governance, the
    //       out-of-scope branch_manager, the branch_operator, and the plain
    //       principal are rejected.
    //   Req 8.1, 8.2, 8.5
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, Property 7: Write-path authorization', () => {
      // ---- admin-authority operations: is_autonomy_admin() (admin/operations) ----
      type AdminOp =
        | 'upsert_action_type'
        | 'set_autonomy_policy_global'
        | 'set_autonomy_policy_role';
      const ADMIN_OPS: readonly AdminOp[] = [
        'upsert_action_type',
        'set_autonomy_policy_global',
        'set_autonomy_policy_role',
      ];

      // Everyone lacking is_autonomy_admin(): read-only governance, both branch
      // managers, the branch_operator, and the plain principal.
      type AdminUnauthCaller =
        | 'governance'
        | 'branchManagerIn'
        | 'branchManagerOut'
        | 'branchOperator'
        | 'principal';
      const adminUnauthClientFor = (c: AdminUnauthCaller): SupabaseClient => {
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

      async function callAdminOp(client: SupabaseClient, op: AdminOp): Promise<RpcError | null> {
        const suffix = `AUT-NEG-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
        switch (op) {
          case 'upsert_action_type': {
            const { error } = await client.rpc('upsert_action_type', {
              p_action_type: suffix,
              p_risk_class: 'low',
              p_max_allowed_tier: 'L1_propose',
              p_r02_bound: false,
              p_description: `neg ${suffix}`,
            });
            return toErr(error);
          }
          case 'set_autonomy_policy_global': {
            const { error } = await client.rpc('set_autonomy_policy', {
              p_action_type: actionType,
              p_scope: 'global',
              p_scope_ref: null,
              p_tier: 'L1_propose',
              p_effective_from: new Date(Date.now() - 60_000).toISOString(),
              p_effective_to: null,
            });
            return toErr(error);
          }
          case 'set_autonomy_policy_role': {
            const { error } = await client.rpc('set_autonomy_policy', {
              p_action_type: actionType,
              p_scope: 'role',
              p_scope_ref: 'branch_manager',
              p_tier: 'L1_propose',
              p_effective_from: new Date(Date.now() - 60_000).toISOString(),
              p_effective_to: null,
            });
            return toErr(error);
          }
        }
      }

      // ---- site-authority operations: can_manage_autonomy(site) ----
      type SiteOp =
        | 'set_autonomy_policy_site'
        | 'execute_autonomous_action'
        | 'reverse_autonomous_action'
        | 'resolve_escalation';
      const SITE_OPS: readonly SiteOp[] = [
        'set_autonomy_policy_site',
        'execute_autonomous_action',
        'reverse_autonomous_action',
        'resolve_escalation',
      ];

      // Callers lacking can_manage_autonomy(siteIn): read-only governance, the
      // out-of-scope branch_manager, the in-scope branch_operator (not a manager),
      // and the plain principal. (The in-scope branch_manager IS authorized.)
      type SiteUnauthCaller = 'governance' | 'branchManagerOut' | 'branchOperator' | 'principal';
      const siteUnauthClientFor = (c: SiteUnauthCaller): SupabaseClient => {
        switch (c) {
          case 'governance':
            return governance;
          case 'branchManagerOut':
            return branchManagerOut;
          case 'branchOperator':
            return branchOperator;
          case 'principal':
            return principal;
        }
      };

      async function callSiteOp(client: SupabaseClient, op: SiteOp): Promise<RpcError | null> {
        switch (op) {
          case 'set_autonomy_policy_site': {
            const { error } = await client.rpc('set_autonomy_policy', {
              p_action_type: actionType,
              p_scope: 'site',
              p_scope_ref: siteIn,
              p_tier: 'L1_propose',
              p_effective_from: new Date(Date.now() - 60_000).toISOString(),
              p_effective_to: null,
            });
            return toErr(error);
          }
          case 'execute_autonomous_action': {
            const { error } = await client.rpc('execute_autonomous_action', {
              p_action_type: actionType,
              p_payload: { within_bounds: true },
              p_site_code: siteIn,
              p_agent_run_id: null,
            });
            return toErr(error);
          }
          case 'reverse_autonomous_action': {
            // Auth is re-checked FIRST inside the RPC, so this standing reversible
            // row is never consumed by an unauthorized attempt.
            const { error } = await client.rpc('reverse_autonomous_action', {
              p_action_log_id: wpReversibleLogId,
            });
            return toErr(error);
          }
          case 'resolve_escalation': {
            const { error } = await client.rpc('resolve_escalation', {
              p_escalation_id: wpOpenEscalationId,
            });
            return toErr(error);
          }
        }
      }

      it('callers lacking is_autonomy_admin() are rejected from the registry + global/role policy writes', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<AdminUnauthCaller>(
              'governance',
              'branchManagerIn',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.constantFrom<AdminOp>(...ADMIN_OPS),
            async (callerKind, op) => {
              const client = adminUnauthClientFor(callerKind);
              const error = await callAdminOp(client, op);
              expect(isPermissionDenied(error)).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('callers lacking can_manage_autonomy(site) are rejected from every site-scoped mutation', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SiteUnauthCaller>(
              'governance',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.constantFrom<SiteOp>(...SITE_OPS),
            async (callerKind, op) => {
              const client = siteUnauthClientFor(callerKind);
              const error = await callSiteOp(client, op);
              expect(isPermissionDenied(error)).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );

        // The standing reversible row and open escalation are untouched by any
        // unauthorized attempt (auth fails before any state change).
        const { data: logRow } = await svc
          .from('autonomous_action_log')
          .select('reversed_at')
          .eq('id', wpReversibleLogId)
          .single();
        expect((logRow as { reversed_at: string | null }).reversed_at).toBeNull();
        const { data: escRow } = await svc
          .from('escalation_record')
          .select('resolved_at')
          .eq('id', wpOpenEscalationId)
          .single();
        expect((escRow as { resolved_at: string | null }).resolved_at).toBeNull();
      });

      it('admin and operations may manage the registry and set any-scope policy', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'admin' | 'operations'>('admin', 'operations'),
            async (adminKind) => {
              const writer = adminKind === 'admin' ? admin : operations;

              // Registry upsert (is_autonomy_admin path) succeeds and is idempotent.
              const code = `AUT-POS-${adminKind}-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
              const reg = await writer.rpc('upsert_action_type', {
                p_action_type: code,
                p_risk_class: 'low',
                p_max_allowed_tier: 'L2_auto_within_guardrail',
                p_r02_bound: false,
                p_description: `pos ${code}`,
              });
              expect(toErr(reg.error)).toBeNull();
              expect(reg.data).toMatch(UUID_RE);

              // Global policy (is_autonomy_admin path) succeeds for the new action type.
              const pol = await writer.rpc('set_autonomy_policy', {
                p_action_type: code,
                p_scope: 'global',
                p_scope_ref: null,
                p_tier: 'L1_propose',
                p_effective_from: new Date(Date.now() - 60_000).toISOString(),
                p_effective_to: null,
              });
              expect(toErr(pol.error)).toBeNull();
              expect(pol.data).toMatch(UUID_RE);

              // Teardown of the per-iteration rows (service role).
              await svc.from('autonomy_policy').delete().eq('action_type', code);
              await svc.from('action_type_registry').delete().eq('action_type', code);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('the in-scope branch_manager may set site policy, execute, reverse, and resolve on its own site', async () => {
        await fc.assert(
          fc.asyncProperty(fc.boolean(), async (withinBounds) => {
            // Site policy (can_manage_autonomy path) succeeds for the in-scope site.
            const pol = await branchManagerIn.rpc('set_autonomy_policy', {
              p_action_type: actionType,
              p_scope: 'site',
              p_scope_ref: siteIn,
              p_tier: 'L3_auto_with_notify',
              p_effective_from: new Date(Date.now() - 60_000).toISOString(),
              p_effective_to: null,
            });
            expect(toErr(pol.error)).toBeNull();
            expect(pol.data).toMatch(UUID_RE);

            // Execution succeeds for the in-scope manager.
            const exec = await branchManagerIn.rpc('execute_autonomous_action', {
              p_action_type: actionType,
              p_payload: { within_bounds: withinBounds },
              p_site_code: siteIn,
              p_agent_run_id: null,
            });
            expect(toErr(exec.error)).toBeNull();
            const out = exec.data as {
              guardrail_result: string;
              log_id: string;
              escalation_id: string | null;
              reversible_until: string | null;
            };

            if (withinBounds) {
              // A guardrail pass at L3 is reversible within its window by the manager.
              expect(out.guardrail_result).toBe('pass');
              const rev = await branchManagerIn.rpc('reverse_autonomous_action', {
                p_action_log_id: out.log_id,
              });
              expect(toErr(rev.error)).toBeNull();
            } else {
              // A guardrail fail escalates; the manager may resolve it (no retroactive run).
              expect(out.guardrail_result).toBe('fail');
              expect(out.escalation_id).toMatch(UUID_RE);
              const res = await branchManagerIn.rpc('resolve_escalation', {
                p_escalation_id: out.escalation_id as string,
              });
              expect(toErr(res.error)).toBeNull();
            }
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });

    // =====================================================================
    // Property 7 (read-path): RLS read scope
    //   * action_type_registry / autonomy_policy are the governance config catalog
    //     (using(true)): readable by ANY authenticated caller.
    //   * autonomous_action_log / escalation_record are site-scoped
    //     (is_governance_role() OR has_site_access(site_code)): governance reads
    //     every site, in-scope branch roles read only their site, the out-of-scope
    //     branch_manager and the plain principal read nothing.
    //   * An unauthenticated anon client reads nothing from any table (the
    //     `to authenticated` gate), and no client uses service_role for reads.
    //   Req 8.3
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, Property 7: RLS read scope', () => {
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

      const ALL_CALLERS: readonly Caller[] = [
        'admin',
        'operations',
        'governance',
        'branchManagerIn',
        'branchOperator',
        'branchManagerOut',
        'principal',
      ];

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

      it('the registry + policy catalog is readable by every authenticated caller', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<CatalogTable>(...CATALOG_TABLES),
            async (callerKind, table) => {
              const id = table === 'action_type_registry' ? registryId : policyIdIn;
              const visible = await visibleById(clientFor(callerKind), table, id);
              expect(visible).toBe(1);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('every caller sees site-scoped log/escalation rows exactly for the sites their claims permit', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<ScopedTable>(...SCOPED_TABLES),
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

      it('an unauthenticated anon client reads nothing from any autonomy table', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<CatalogTable | ScopedTable>(
              ...CATALOG_TABLES,
              ...SCOPED_TABLES,
            ),
            async (table) => {
              const id =
                table === 'action_type_registry'
                  ? registryId
                  : table === 'autonomy_policy'
                    ? policyIdIn
                    : rowsIn[table as ScopedTable];
              const visible = await visibleById(anon, table, id);
              expect(visible).toBe(0);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });
  },
);
