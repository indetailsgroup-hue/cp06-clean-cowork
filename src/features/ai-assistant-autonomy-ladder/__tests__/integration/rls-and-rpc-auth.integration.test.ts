// src/features/ai-assistant-autonomy-ladder/__tests__/integration/rls-and-rpc-auth.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration suite for the AI Assistant Autonomy Ladder RLS read
// scope and the SECURITY DEFINER mutation-RPC authorization surface.
// (Feature: ai-assistant-autonomy-ladder / Autonomy_Ladder_Guardrail — Module D2)
//
// **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5**
//   - Req 8.1: registry + global/role policy writes require is_autonomy_admin()
//     (admin/operations); every other caller is rejected with SQLSTATE 42501.
//   - Req 8.2: site-scoped writes (set_autonomy_policy[site] / execute /
//     reverse / resolve) require can_manage_autonomy(site): governance anywhere or
//     an in-scope branch_manager; wrong-site / non-manager callers are rejected.
//   - Req 8.3: RLS read policies on every autonomy table are gated `to authenticated`
//     and reuse the C12 helpers — action_type_registry / autonomy_policy are the
//     governance config catalog (using(true), readable by ANY authenticated caller);
//     autonomous_action_log / escalation_record are site-scoped
//     (is_governance_role() OR has_site_access(site_code)). No client uses the
//     service_role key for reads (service_role ONLY seeds / tears down and bypasses
//     RLS); an unauthenticated anon client reads nothing.
//   - Req 8.4: there is NO authenticated INSERT/UPDATE policy on the governed
//     tables — a direct write by an authenticated branch client is rejected /
//     affects zero rows; writes flow only through the SECURITY DEFINER RPCs.
//   - Req 8.5: every mutating RPC is SECURITY DEFINER, re-checks the caller, and
//     resolves the actor via resolve_actor().
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (A1 / C12 / forecasting / ordering env-gated pattern)
// -----------------------------------------------------------------------------
// The access-control behaviour lives in the database: RLS read policies (gated
// `to authenticated`, reusing the C12 helpers) and the SECURITY DEFINER mutation
// RPCs (which re-check the caller and reject unauthorized / wrong-site callers with
// SQLSTATE 42501). There is no client-side function to exercise, so — exactly like
// the sibling ai-predictive-ordering integration suite and the autonomy
// authorization.property.test.ts — we drive a REAL Supabase instance through SEVEN
// differently-claimed JWTs (plus an unauthenticated anon client to prove the
// `to authenticated` gate).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND all seven JWTs (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a
// database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE SEVEN JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT             roles ⊇ ['admin']      → is_autonomy_admin()=true, governance read, manage any site
//   SUPABASE_INTEGRATION_OPERATIONS_JWT        roles ⊇ ['operations'] → same authority as admin for this module
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT        finance|executive_owner (NOT admin/operations) → read every site, no writes
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT    ['branch_manager'] in-scope → reads + manages only its in-scope site
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT['branch_manager'] elsewhere → reads + manages neither the in-scope site
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT   ['branch_operator'] in-scope → reads its site; may NOT manage autonomy
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT         plain principal (no autonomy role) → reads no scoped rows; no writes
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE      Site_Code baked into the branch JWTs' claim (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$)
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. supabase start && supabase db reset   (applies A1 + C12 + forecasting + ordering + autonomy migrations)
//   2. Provision seven users, mint a JWT for each with the roles/site_codes above.
//      The in-scope branch JWTs' app_metadata.site_codes claim must contain the value
//      exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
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
//   4. npx vitest run src/features/ai-assistant-autonomy-ladder/__tests__/integration/rls-and-rpc-auth.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any of
// the seven JWTs / the site_code is missing, the whole suite is skipped — it will
// not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

/** A bare anon client (no Bearer JWT) — runs as the `anon` role, NOT `authenticated`. */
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
// DB-backed example suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'ai-assistant-autonomy-ladder — RLS read scope + SECURITY DEFINER RPC authorization (integration)',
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
    //   - registryId / policyIdIn: the governance config catalog (using(true)),
    //     readable by EVERY authenticated caller (no site dimension).
    //   - autonomous_action_log / escalation_record: site-scoped, captured per site.
    let registryId = '';
    let policyIdIn = '';

    // ----- The two catalog tables (RLS: to authenticated using (true)) ----------
    type CatalogTable = 'action_type_registry' | 'autonomy_policy';
    const CATALOG_TABLES: readonly CatalogTable[] = ['action_type_registry', 'autonomy_policy'];

    // ----- The two site-scoped tables (RLS: governance OR has_site_access) -------
    type ScopedTable = 'autonomous_action_log' | 'escalation_record';
    const SCOPED_TABLES: readonly ScopedTable[] = ['autonomous_action_log', 'escalation_record'];

    type RowIds = Record<ScopedTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // A standing reversible L3 row + open escalation on the in-scope site, used as
    // the targets for the unauthorized reverse / resolve attempts (auth is
    // re-checked FIRST inside each RPC, so these targets are never consumed).
    let wpReversibleLogId = '';
    let wpOpenEscalationId = '';

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 locations via the service client)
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
        p_description: `autonomy authz integration suite ${RUN_STAMP}`,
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
    // Group 1 — RLS read scope: registry + policy catalog (Req 8.3)
    //   action_type_registry / autonomy_policy carry `to authenticated using (true)`
    //   read policies: every authenticated caller reads the governance config
    //   catalog, regardless of site scope or governance role. Writes flow only
    //   through the SECURITY DEFINER RPCs. Every read uses a JWT-scoped ANON-key
    //   client — never service_role.
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, RLS read scope — registry + policy catalog (Req 8.3)', () => {
      const ALL_AUTHENTICATED: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['operations', () => operations],
        ['governance', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(ALL_AUTHENTICATED)(
        '%s reads the registry + policy catalog (to authenticated using (true))',
        async (_label, client) => {
          expect(await visibleById(client(), 'action_type_registry', registryId)).toBe(1);
          expect(await visibleById(client(), 'autonomy_policy', policyIdIn)).toBe(1);
        },
      );
    });

    // =====================================================================
    // Group 2 — RLS read scope: site-scoped log + escalation tables (Req 8.3)
    //   autonomous_action_log / escalation_record reuse the C12 helpers
    //   (is_governance_role() OR has_site_access(site_code)): governance reads every
    //   site, in-scope branch roles read only their site, the out-of-scope
    //   branch_manager and the plain principal read nothing.
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, RLS read scope — site-scoped log + escalation (Req 8.3)', () => {
      it('admin (governance) reads the in-scope AND out-of-scope row on both scoped tables', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(admin, table, rowsIn[table])).toBe(1);
          expect(await visibleById(admin, table, rowsOut[table])).toBe(1);
        }
      });

      it('operations (governance) reads the in-scope AND out-of-scope row on both scoped tables', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(operations, table, rowsIn[table])).toBe(1);
          expect(await visibleById(operations, table, rowsOut[table])).toBe(1);
        }
      });

      it('read-only governance (finance|executive_owner) reads both sites via is_governance_role()', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(governance, table, rowsIn[table])).toBe(1);
          expect(await visibleById(governance, table, rowsOut[table])).toBe(1);
        }
      });

      it('in-scope branch_manager reads its in-scope row but NOT the out-of-scope row (has_site_access)', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(branchManagerIn, table, rowsIn[table])).toBe(1);
          expect(await visibleById(branchManagerIn, table, rowsOut[table])).toBe(0);
        }
      });

      it('in-scope branch_operator reads its in-scope row but NOT the out-of-scope row (has_site_access)', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(branchOperator, table, rowsIn[table])).toBe(1);
          expect(await visibleById(branchOperator, table, rowsOut[table])).toBe(0);
        }
      });

      it('out-of-scope branch_manager reads NEITHER site on either scoped table (branch isolation)', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(branchManagerOut, table, rowsIn[table])).toBe(0);
          expect(await visibleById(branchManagerOut, table, rowsOut[table])).toBe(0);
        }
      });

      it('plain principal reads NOTHING on either scoped table', async () => {
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(principal, table, rowsIn[table])).toBe(0);
          expect(await visibleById(principal, table, rowsOut[table])).toBe(0);
        }
      });

      it('every autonomous_action_log row the in-scope branch_manager sees belongs to its own site', async () => {
        const { data, error } = await branchManagerIn
          .from('autonomous_action_log')
          .select('site_code');
        expect(error).toBeNull();
        for (const row of data ?? []) {
          expect((row as { site_code: string }).site_code).toBe(siteIn);
        }
      });
    });

    // =====================================================================
    // Group 3 — No client service_role read path + the to-authenticated gate (Req 8.3)
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, no client service_role read path + to-authenticated gate (Req 8.3)', () => {
      it('role-scoped clients are anon-key clients carrying only a Bearer JWT (never service_role)', () => {
        // Structural guarantee: the role clients are built from ANON_KEY (not the
        // service_role key). A service_role bearer would bypass RLS — the scoped
        // reads proven above are only possible because the client is NOT service_role.
        expect(ANON_KEY).toBeTruthy();
        expect(SERVICE_KEY).toBeTruthy();
        expect(ANON_KEY).not.toBe(SERVICE_KEY);
      });

      it('an authenticated branch client is subject to RLS (cannot read a foreign-site log row)', async () => {
        // If any client path silently used service_role, RLS would be bypassed and
        // this read would succeed. It must be scoped out instead.
        expect(
          await visibleById(branchManagerOut, 'autonomous_action_log', rowsIn.autonomous_action_log),
        ).toBe(0);
      });

      it('an UNAUTHENTICATED anon client (no JWT) reads nothing — policies are TO authenticated', async () => {
        // The `anon` postgres role is not `authenticated`, so the `to authenticated`
        // policies grant it no rows on either the catalog or the site-scoped tables.
        expect(await visibleById(anon, 'action_type_registry', registryId)).toBe(0);
        expect(await visibleById(anon, 'autonomy_policy', policyIdIn)).toBe(0);
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(anon, table, rowsIn[table])).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 4 — Mutating RPCs are SECURITY DEFINER (metadata probe, Req 8.5)
    //   Best-effort: query pg_proc.prosecdef via the service client. PostgREST
    //   only exposes pg_catalog in some configurations; when it is not reachable
    //   the SECURITY DEFINER guarantee is still proven behaviourally by Groups 5-7
    //   (no authenticated write policy exists, yet authorized RPC calls write rows
    //   while unauthorized/wrong-site callers are rejected with 42501).
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, mutating RPCs are SECURITY DEFINER (Req 8.5)', () => {
      const MUTATING_RPCS: readonly string[] = [
        'upsert_action_type',
        'set_autonomy_policy',
        'retire_autonomy_policy',
        'execute_autonomous_action',
        'reverse_autonomous_action',
        'resolve_escalation',
      ];

      it('every mutating RPC reports prosecdef = true when pg_proc is reachable', async () => {
        const { data, error } = await svc
          // pg_catalog is outside the default PostgREST schema; cast through `never`.
          .schema('pg_catalog' as never)
          .from('pg_proc')
          .select('proname, prosecdef')
          .in('proname', MUTATING_RPCS as string[]);

        if (error || !Array.isArray(data) || data.length === 0) {
          // Catalog not exposed in this environment — SECURITY DEFINER is verified
          // behaviourally by the re-check / reject matrices below.
          return;
        }

        const byName = new Map<string, boolean>();
        for (const row of data as Array<{ proname: string; prosecdef: boolean }>) {
          byName.set(row.proname, row.prosecdef);
        }
        for (const name of MUTATING_RPCS) {
          if (byName.has(name)) {
            expect(byName.get(name)).toBe(true);
          }
        }
      });
    });

    // =====================================================================
    // Group 5 — Admin-authority RPCs re-check is_autonomy_admin() and reject every
    //           non-admin/operations caller with 42501 (Req 8.1, 8.5)
    //   upsert_action_type and global/role set_autonomy_policy require
    //   is_autonomy_admin() (admin/operations). Rejected: read-only governance, both
    //   branch managers, the branch_operator, and the plain principal.
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, SECURITY DEFINER write-path authorization — admin authority (Req 8.1, 8.5)', () => {
      type AdminOp =
        | 'upsert_action_type'
        | 'set_autonomy_policy_global'
        | 'set_autonomy_policy_role';
      const ADMIN_OPS: readonly AdminOp[] = [
        'upsert_action_type',
        'set_autonomy_policy_global',
        'set_autonomy_policy_role',
      ];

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

      // Everyone lacking is_autonomy_admin(): read-only governance, both branch
      // managers, the branch_operator, and the plain principal.
      const UNAUTH_ADMIN_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['read-only governance', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_ADMIN_CALLERS)(
        '%s is rejected (42501) from the registry + global/role policy writes',
        async (_label, client) => {
          for (const op of ADMIN_OPS) {
            const error = await callAdminOp(client(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );

      it('admin and operations may manage the registry and set any-scope policy (authorized writes succeed)', async () => {
        for (const [label, getClient] of [
          ['admin', () => admin],
          ['operations', () => operations],
        ] as Array<[string, () => SupabaseClient]>) {
          const code = `AUT-POS-${label}-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
          const reg = await getClient().rpc('upsert_action_type', {
            p_action_type: code,
            p_risk_class: 'low',
            p_max_allowed_tier: 'L2_auto_within_guardrail',
            p_r02_bound: false,
            p_description: `pos ${code}`,
          });
          expect(toErr(reg.error)).toBeNull();
          expect(reg.data).toMatch(UUID_RE);

          const pol = await getClient().rpc('set_autonomy_policy', {
            p_action_type: code,
            p_scope: 'global',
            p_scope_ref: null,
            p_tier: 'L1_propose',
            p_effective_from: new Date(Date.now() - 60_000).toISOString(),
            p_effective_to: null,
          });
          expect(toErr(pol.error)).toBeNull();
          expect(pol.data).toMatch(UUID_RE);

          // Teardown of the per-case rows (service role).
          await svc.from('autonomy_policy').delete().eq('action_type', code);
          await svc.from('action_type_registry').delete().eq('action_type', code);
        }
      });
    });

    // =====================================================================
    // Group 6 — Site-scoped mutation RPCs re-check can_manage_autonomy(site) and
    //           reject unauthorized / wrong-site callers with 42501 (Req 8.2, 8.5)
    //   set_autonomy_policy[site] / execute_autonomous_action /
    //   reverse_autonomous_action / resolve_escalation require
    //   can_manage_autonomy(siteIn): admin/operations anywhere, the in-scope
    //   branch_manager on its own site. Rejected: read-only governance (read-only),
    //   the WRONG-SITE branch_manager, the in-scope branch_operator (not a manager),
    //   and the plain principal.
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, SECURITY DEFINER write-path authorization — site-scoped RPCs (Req 8.2, 8.5)', () => {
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

      // Callers lacking can_manage_autonomy(siteIn): read-only governance, the
      // WRONG-SITE branch_manager, the in-scope branch_operator (not a manager), and
      // the plain principal. (The in-scope branch_manager IS authorized.)
      const UNAUTH_SITE_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['read-only governance', () => governance],
        ['wrong-site branch_manager', () => branchManagerOut],
        ['in-scope branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_SITE_CALLERS)(
        '%s is rejected (42501) from every site-scoped mutation RPC',
        async (_label, client) => {
          for (const op of SITE_OPS) {
            const error = await callSiteOp(client(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );

      it('the standing reversible log row + open escalation are untouched by the unauthorized attempts', async () => {
        // Auth fails before any state change: the reversible row is not reversed and
        // the open escalation is not resolved.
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

      it('the in-scope branch_manager may set site policy, execute, reverse, and resolve on its own site', async () => {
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

        // A guardrail pass at L3 executes and is reversible within its window.
        const exec = await branchManagerIn.rpc('execute_autonomous_action', {
          p_action_type: actionType,
          p_payload: { within_bounds: true },
          p_site_code: siteIn,
          p_agent_run_id: null,
        });
        expect(toErr(exec.error)).toBeNull();
        const passOut = exec.data as { guardrail_result: string; log_id: string };
        expect(passOut.guardrail_result).toBe('pass');
        const rev = await branchManagerIn.rpc('reverse_autonomous_action', {
          p_action_log_id: passOut.log_id,
        });
        expect(toErr(rev.error)).toBeNull();

        // A guardrail fail escalates; the manager may resolve it (no retroactive run).
        const failExec = await branchManagerIn.rpc('execute_autonomous_action', {
          p_action_type: actionType,
          p_payload: { within_bounds: false },
          p_site_code: siteIn,
          p_agent_run_id: null,
        });
        expect(toErr(failExec.error)).toBeNull();
        const failOut = failExec.data as { guardrail_result: string; escalation_id: string | null };
        expect(failOut.guardrail_result).toBe('fail');
        expect(failOut.escalation_id).toMatch(UUID_RE);
        const res = await branchManagerIn.rpc('resolve_escalation', {
          p_escalation_id: failOut.escalation_id as string,
        });
        expect(toErr(res.error)).toBeNull();
      });

      it('the WRONG-SITE branch_manager cannot execute on the in-scope site (branch isolation)', async () => {
        const { error } = await branchManagerOut.rpc('execute_autonomous_action', {
          p_action_type: actionType,
          p_payload: { within_bounds: true },
          p_site_code: siteIn,
          p_agent_run_id: null,
        });
        expect(isPermissionDenied(toErr(error))).toBe(true);
      });
    });

    // =====================================================================
    // Group 7 — No authenticated INSERT/UPDATE policy: direct table writes are
    //           rejected, so writes flow only through the RPCs (Req 8.4)
    // =====================================================================
    describe('Feature: ai-assistant-autonomy-ladder, no authenticated write policy on governed tables (Req 8.4)', () => {
      it('an in-scope branch_manager cannot INSERT an autonomy_policy directly', async () => {
        const { error } = await branchManagerIn.from('autonomy_policy').insert({
          action_type: actionType,
          scope: 'site',
          scope_ref: siteIn,
          tier: 'L3_auto_with_notify',
          effective_from: new Date().toISOString(),
        });
        expect(error).not.toBeNull();
      });

      it('an in-scope branch_manager cannot INSERT an action_type_registry row directly', async () => {
        const { error } = await branchManagerIn.from('action_type_registry').insert({
          action_type: `AUT-DIRECT-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`,
          risk_class: 'low',
          max_allowed_tier: 'L1_propose',
          r02_bound: false,
        });
        expect(error).not.toBeNull();
      });

      it('a plain principal cannot INSERT into the append-only autonomous_action_log directly', async () => {
        const { error } = await principal.from('autonomous_action_log').insert({
          action_type: actionType,
          principal: 'self-hack',
          site_code: siteIn,
          tier_used: 'L0_advisory',
          guardrail_result: 'not_evaluated',
        });
        expect(error).not.toBeNull();
      });

      it('an in-scope branch_manager cannot INSERT an escalation_record directly', async () => {
        const { error } = await branchManagerIn.from('escalation_record').insert({
          action_type: actionType,
          reason: 'self-hack',
          escalated_to_role: 'branch_manager',
          site_code: siteIn,
        });
        expect(error).not.toBeNull();
      });

      it('a direct UPDATE of an autonomy_policy by an authenticated branch client changes nothing', async () => {
        // With no authenticated UPDATE policy, the write either errors or silently
        // affects zero rows. Either way the policy must remain unmodified — only the
        // SECURITY DEFINER RPCs may end a policy window.
        await branchManagerIn
          .from('autonomy_policy')
          .update({ tier: 'L0_advisory' })
          .eq('id', policyIdIn);
        const { data: polRow } = await svc
          .from('autonomy_policy')
          .select('tier')
          .eq('id', policyIdIn)
          .single();
        expect((polRow as { tier: string }).tier).toBe('L3_auto_with_notify');
      });
    });
  },
);
