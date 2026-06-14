// src/features/channel-profitability/__tests__/properties/authorization.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Channel Profitability (A15) authorization, the
// Finance/Costing RLS read gate, the C12 governance UNION scope, and the role-gated
// SECURITY DEFINER write path.
// (Feature: channel-profitability / Property 9)
//
// **Validates: Requirements 4.7, 7.1, 7.2, 7.3, 7.4**
//   - Property 9: Authorization — Finance/Costing read gate, UNION scope, role-gated writes
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 9 describes DATABASE access-control behaviour evaluated against the
// *authenticated caller's JWT claims*, in two layers:
//
//   * RLS read scope lives at the RLS layer (migration 20260609000002_channel_rls), all
//     gated `to authenticated`, using the Finance/Costing role gate AND the UNION predicate
//       (public.is_finance_reader() OR public.is_costing_role())
//       AND (public.is_governance_role() OR public.has_brand_site_access(brand_scope))
//     on channel_revenue_input and profitability_snapshot (both brand-scoped directly), and a
//     site-or-brand variant on channel_profitability_audit_log. This is a UNION: governance
//     OVERRIDES branch scope — never an intersection.
//
//     A subtlety this suite pins down precisely (reused verbatim from the A14 model A15's
//     gate is identical to): EVERY C12 role that satisfies the Finance/Costing gate is ALSO a
//     Governance_Role —
//       is_finance_reader() = has_any_app_role(['finance','admin'])
//       is_costing_role()   = has_any_app_role(['finance','operations','admin'])
//     and {finance, operations, admin} ⊂ the Governance_Role set. So any principal that passes
//     the Finance/Costing gate automatically satisfies is_governance_role() and reads EVERY
//     brand. Conversely a Governance_Role that lacks a Finance/Costing role (e.g.
//     `executive_owner`) is GATED OUT entirely by the first clause and reads ZERO rows
//     (Req 7.1) — being governance is necessary but NOT sufficient for channel reads. A branch
//     role and a plain principal hold neither a Finance/Costing role nor governance, so they
//     read nothing too. An unauthenticated anon client reads nothing (the `to authenticated`
//     gate), and no client ever uses service_role for reads (service_role only seeds + tears
//     down).
//
//   * Write-path authorization lives inside the SECURITY DEFINER mutation RPCs, which re-check
//     the caller FIRST (before any not-found / validation work) and reject with SQLSTATE 42501
//     (Req 7.3, 7.4). EVERY A15 mutating RPC requires is_costing_role():
//       create_channel_input, retire_channel_input, compute_channel_profitability,
//       post_profitability_snapshot.
//     Because the role re-check is the FIRST statement in every RPC, an unauthorized caller is
//     rejected with 42501 even when called with throwaway argument values — no row is ever read
//     or mutated. The matrix uses a deliberately-invalid (random) brand / id set so an
//     AUTHORIZED caller fails the *subsequent* validation with a check_violation (never 42501)
//     and writes nothing — which is exactly the allow-side evidence that the role gate passed.
//
//   * get_channel_ranking (SECURITY INVOKER) scopes its result to the profitability_snapshot
//     rows the caller's RLS view permits — i.e. the principal's accessible brands (Req 4.7). A
//     gated-out caller sees an empty ranking.
//
// There is no client-side function to property-test, so — exactly as the sibling A1 / C12 /
// forecasting / ordering / autonomy / recipe-bom / costing-engine DB suites do — we drive a
// REAL Supabase instance through differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the full JWT set (and the in-scope branch
// site_code) are present, so the default `npm test` / CI run without a database stays green
// (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT       roles ⊇ {admin}            → Finance/Costing gate ✓, governance ✓ → reads every brand
//   SUPABASE_INTEGRATION_FINANCE_JWT     roles ⊇ {finance}          → Finance/Costing gate ✓, governance ✓ → reads every brand
//   SUPABASE_INTEGRATION_OPERATIONS_JWT  roles ⊇ {operations}       → Costing gate ✓ (NOT finance_reader), governance ✓ → reads every brand
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT  roles ⊇ {executive_owner}  → governance ✓ but Finance/Costing gate ✗ → reads ZERO rows (Req 7.1)
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT      roles {branch_manager}, in-scope site  → no role, not governance → reads nothing
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT  roles {branch_manager}, out-of-scope    → reads nothing
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT     roles {branch_operator}, in-scope site  → reads nothing
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT           plain principal, no role/site           → reads nothing
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the branch (in-scope) JWTs' app_metadata.site_codes claim.
//       Must match the A1 Location format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g.
//       "BKK-PILOT01-01"). The Location + owning Company for that site are found-or-created by
//       the suite; that Company is the in-scope Brand_Scope.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + A3 + A14 + A15):
//        supabase start
//        supabase db reset
//   2. Provision the users and mint a JWT for each with the roles/site_codes above. The
//      in-scope branch JWTs' site_codes claim must contain the value exported as
//      SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_FINANCE_JWT=<finance JWT>
//        export SUPABASE_INTEGRATION_OPERATIONS_JWT=<operations JWT>
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<executive_owner JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT=<in-scope branch_operator JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//   4. Run just this file (no watch):
//        npx vitest run src/features/channel-profitability/__tests__/properties/authorization.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT / the
// site_code is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// RPC/SELECT calls. The caller-matrix scenarios use the 100-run floor.
const DB_RUNS = 100;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy/recipe/costing pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const FINANCE_JWT = process.env.SUPABASE_INTEGRATION_FINANCE_JWT;
const OPERATIONS_JWT = process.env.SUPABASE_INTEGRATION_OPERATIONS_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_MANAGER_OUT_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT;
const BRANCH_OPERATOR_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The full JWT set (plus connection env and the in-scope site_code) is required —
// partial configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(FINANCE_JWT) &&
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
 * True when an error is an A15 authorization rejection. The SECURITY DEFINER mutation RPCs
 * raise with SQLSTATE 42501 and a "permission denied[: ...]" message. Direct table writes
 * blocked by RLS also surface 42501 / "row-level security".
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

// A throwaway random uuid — used as a target id / brand for the unauthorized write attempts.
// The role re-check fires FIRST inside each RPC, so the id/brand is never resolved.
function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Process-unique stamp so provisioned sites/companies never collide between runs against a
// shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "A4O"); claimed by no in-scope JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CAU-${mid}-01`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// Fixed costing date for the seeded snapshots.
const COSTING_DATE = '2026-05-15';

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'channel-profitability — authorization + RLS read scope + write gating (DB properties)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const finance = DB_READY
      ? makeJwtClient(FINANCE_JWT as string)
      : (null as unknown as SupabaseClient);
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

    // ---- the caller matrix ----
    type Caller =
      | 'admin'
      | 'finance'
      | 'operations'
      | 'governance'
      | 'branchManagerIn'
      | 'branchManagerOut'
      | 'branchOperator'
      | 'principal';

    const ALL_CALLERS: readonly Caller[] = [
      'admin',
      'finance',
      'operations',
      'governance',
      'branchManagerIn',
      'branchManagerOut',
      'branchOperator',
      'principal',
    ];

    const clientFor = (c: Caller): SupabaseClient => {
      switch (c) {
        case 'admin':
          return admin;
        case 'finance':
          return finance;
        case 'operations':
          return operations;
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

    // Role capability sets (derived from the A14-shipped helper composition A15 reuses):
    //   is_costing_role()   = finance | operations | admin   (the A15 write gate)
    //   is_finance_reader() = finance | admin
    // and any caller passing the Finance/Costing read gate is ALSO governance, so reads ALL
    // brands. `governance` (executive_owner) holds neither a Finance nor a Costing role.
    const COSTING_ROLE_CALLERS: ReadonlySet<Caller> = new Set<Caller>(['admin', 'finance', 'operations']);
    // Callers that satisfy the Finance/Costing READ gate (and are therefore also governance,
    // reading every brand). `governance` (executive_owner) is intentionally NOT here.
    const FULL_READ_CALLERS: ReadonlySet<Caller> = COSTING_ROLE_CALLERS;

    // The in-scope brand (its site is the in-scope branch JWTs' site) and a fresh out-of-scope
    // brand. Both seeded with representative rows in every channel-profitability table.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    let brandIn = ''; // company_id owning siteIn — the in-scope Brand_Scope
    let brandOut = ''; // company_id owning siteOut — the out-of-scope Brand_Scope
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];

    // Representative readable-row ids per scoped table, per brand, plus the seeded ranking key.
    type ScopedTable = 'channel_revenue_input' | 'profitability_snapshot' | 'channel_profitability_audit_log';
    const SCOPED_TABLES: readonly ScopedTable[] = [
      'channel_revenue_input',
      'profitability_snapshot',
      'channel_profitability_audit_log',
    ];
    interface BrandFixture {
      ids: Record<ScopedTable, string>;
      menuItemId: string; // the subject of the seeded snapshot + price input — drives get_channel_ranking
      channel: string; // canonical channel id of the seeded snapshot, e.g. "dine_in:"
    }
    let fxIn = {} as BrandFixture;
    let fxOut = {} as BrandFixture;

    // -----------------------------------------------------------------------
    // Provisioning helpers
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15-auth@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision company: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      createdCompanyIds.push(id);
      return id;
    }

    async function provisionLocation(companyId: string, siteCode: string): Promise<void> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `A15 ${siteCode}`,
          site_code: siteCode,
          location_type: 'central_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
    }

    /** Find-or-create the in-scope location and return its owning company_id (brandIn). */
    async function ensureInScopeBrand(): Promise<string> {
      const { data: existing, error: findErr } = await svc
        .from('locations')
        .select('id, company_id')
        .eq('site_code', siteIn)
        .maybeSingle();
      if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);
      if (existing) {
        return existing.company_id as string; // shared fixture — do NOT track for teardown.
      }
      const companyId = await provisionCompany();
      await provisionLocation(companyId, siteIn);
      return companyId;
    }

    // Track seeded ids for ordered teardown.
    const seededInputIds: string[] = [];
    const seededSnapshotIds: string[] = [];

    /**
     * Seed one representative row in EVERY scoped A15 table for a brand, via the service role
     * (which bypasses RLS — direct seeding, never a privileged RPC). Both the channel input and
     * the profitability snapshot share a MenuItem + base Sales_Type so the seeded snapshot
     * surfaces in get_channel_ranking for the brand. Visibility of each row is governed only by
     * the brand_scope (directly, or via the site-or-brand audit predicate).
     */
    async function seedBrandFixtures(brandScope: string): Promise<BrandFixture> {
      const menuItemId = randomUuid();
      const channel = 'dine_in:'; // base Sales_Type only (no sub_channel)

      // channel_revenue_input — a brand-wide ChannelPrice in an open window.
      const priceInput = await svc
        .from('channel_revenue_input')
        .insert({
          kind: 'channel_price',
          menu_item_id: menuItemId,
          base_sales_type: 'dine_in',
          sub_channel: null,
          scope: 'brand',
          site_code: null,
          brand_scope: brandScope,
          value: 100,
          vat_handling: 'inclusive',
          effective_date: '2000-01-01',
          effective_end: null,
          created_by: 'a15-auth-test',
        })
        .select('id')
        .single();
      if (priceInput.error || !priceInput.data) {
        throw new Error(`seed channel_revenue_input failed: ${priceInput.error?.message ?? 'unknown'}`);
      }
      seededInputIds.push(priceInput.data.id as string);

      // profitability_snapshot — a draft result for the same MenuItem + Channel. channel_margin
      // <= contribution_margin satisfies profitability_margin_order (equal is permitted).
      const snapshot = await svc
        .from('profitability_snapshot')
        .insert({
          status: 'draft',
          menu_item_id: menuItemId,
          recipe_version_id: randomUuid(),
          base_sales_type: 'dine_in',
          sub_channel: null,
          brand_scope: brandScope,
          site_code: null,
          costing_date: COSTING_DATE,
          cost_basis: 'standard',
          a14_cost_basis_source: { rpc: 'get_menu_cost', basis: 'standard' },
          a14_cost_basis: 40,
          gross_revenue: 100,
          net_revenue: 93.46,
          channel_fees: 30,
          channel_margin: 23.46,
          contribution_margin: 23.46,
          channel_food_cost_percent: 42.8,
          profit_percent: 25.1,
          contribution_percent: 25.1,
          viability: false,
          provenance: { channel, sales_type: 'dine_in' },
          created_by: 'a15-auth-test',
        })
        .select('id')
        .single();
      if (snapshot.error || !snapshot.data) {
        throw new Error(`seed profitability_snapshot failed: ${snapshot.error?.message ?? 'unknown'}`);
      }
      seededSnapshotIds.push(snapshot.data.id as string);

      // channel_profitability_audit_log — a brand-scoped (site_code null) computed event.
      const audit = await svc
        .from('channel_profitability_audit_log')
        .insert({
          event_type: 'profitability_computed',
          entity_ref: snapshot.data.id as string,
          brand_scope: brandScope,
          site_code: null,
          channel,
          provenance: { costing_date: COSTING_DATE, cost_basis: 'standard' },
          a14_basis_source: { rpc: 'get_menu_cost', basis: 'standard' },
          performed_by: 'a15-auth-test',
        })
        .select('id')
        .single();
      if (audit.error || !audit.data) {
        throw new Error(`seed channel_profitability_audit_log failed: ${audit.error?.message ?? 'unknown'}`);
      }

      return {
        ids: {
          channel_revenue_input: priceInput.data.id as string,
          profitability_snapshot: snapshot.data.id as string,
          channel_profitability_audit_log: audit.data.id as string,
        },
        menuItemId,
        channel,
      };
    }

    /** Count visible rows for a given id under a caller's RLS view (0 or 1). */
    async function visibleById(
      client: SupabaseClient,
      table: ScopedTable,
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

      brandIn = await ensureInScopeBrand();

      // A fresh out-of-scope brand with its own site (claimed by no in-scope JWT).
      brandOut = await provisionCompany();
      siteOut = nextSiteCode();
      await provisionLocation(brandOut, siteOut);

      fxIn = await seedBrandFixtures(brandIn);
      fxOut = await seedBrandFixtures(brandOut);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // channel_profitability_audit_log is append-only (DB trigger) — its rows are intentionally
      // left in place. Remove the seeded snapshots (all draft) and inputs, then the provisioned
      // locations/companies.
      if (seededSnapshotIds.length > 0) {
        await svc.from('profitability_snapshot').delete().in('id', seededSnapshotIds);
      }
      if (seededInputIds.length > 0) {
        await svc.from('channel_revenue_input').delete().in('id', seededInputIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Property 9 (write-path): role-gated SECURITY DEFINER RPCs
    //   Every privileged-mutation RPC re-checks the caller via is_costing_role() FIRST and
    //   rejects with 42501. A deliberately-invalid (random) brand / id set is used so an
    //   AUTHORIZED caller instead fails the *subsequent* validation with a check_violation
    //   (never 42501) and writes nothing — the allow-side evidence that the role gate passed.
    //   Req 7.3, 7.4.
    // =====================================================================

    // The role check is the FIRST statement in every RPC, so throwaway argument values still
    // yield a 42501 for an unauthorized caller (no row is ever resolved/mutated).
    const NEG_BRAND = randomUuid(); // not an Active_Site_Code brand → authorized callers get check_violation

    type WriteOp =
      | 'create_channel_input'
      | 'retire_channel_input'
      | 'compute_channel_profitability'
      | 'post_profitability_snapshot';
    const WRITE_OPS: readonly WriteOp[] = [
      'create_channel_input',
      'retire_channel_input',
      'compute_channel_profitability',
      'post_profitability_snapshot',
    ];

    async function callWriteOp(client: SupabaseClient, op: WriteOp): Promise<RpcError | null> {
      switch (op) {
        case 'create_channel_input':
          return toErr(
            (
              await client.rpc('create_channel_input', {
                p_kind: 'channel_price',
                p_menu_item_id: randomUuid(),
                p_base_sales_type: 'dine_in',
                p_sub_channel: null,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
                p_value: 100,
                p_vat_handling: 'inclusive',
                p_effective_date: '2026-01-01',
                p_effective_end: null,
              })
            ).error,
          );
        case 'retire_channel_input':
          return toErr(
            (
              await client.rpc('retire_channel_input', {
                p_input_id: randomUuid(),
                p_effective_end: '2026-12-31',
              })
            ).error,
          );
        case 'compute_channel_profitability':
          return toErr(
            (
              await client.rpc('compute_channel_profitability', {
                p_menu_item_id: randomUuid(),
                p_recipe_version_id: randomUuid(),
                p_base_sales_type: 'dine_in',
                p_sub_channel: null,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
                p_costing_date: COSTING_DATE,
                p_cost_basis: 'standard',
                p_food_cost_denominator: 'net_revenue',
                p_promo_discount: 0,
                p_vat_rate: 0.07,
                p_viability_threshold: 0,
              })
            ).error,
          );
        case 'post_profitability_snapshot':
          return toErr(
            (await client.rpc('post_profitability_snapshot', { p_snapshot_id: randomUuid() })).error,
          );
      }
    }

    describe('Feature: channel-profitability, Property 9: Write-path authorization (every mutating RPC requires is_costing_role(), else 42501)', () => {
      it('rejects every mutating RPC for a caller lacking is_costing_role() with 42501, and never 42501 for a Costing_Role', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<WriteOp>(...WRITE_OPS),
            async (callerKind, op) => {
              const error = await callWriteOp(clientFor(callerKind), op);
              if (COSTING_ROLE_CALLERS.has(callerKind)) {
                // The role gate passed; any failure is a downstream check_violation, never 42501.
                expect(isPermissionDenied(error)).toBe(false);
              } else {
                expect(isPermissionDenied(error)).toBe(true);
              }
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });

    // =====================================================================
    // Property 9 (read-path): RLS read scope (Finance/Costing gate AND the UNION)
    //   Every A15 table is gated by (is_finance_reader() OR is_costing_role()) AND
    //   (is_governance_role() OR has_brand_site_access(brand_scope)). Because every
    //   Finance/Costing role is also a Governance_Role, a caller that passes the gate reads
    //   EVERY brand; a Governance_Role lacking Finance/Costing (executive_owner), a branch role,
    //   and a plain principal are gated out and read NOTHING. An unauthenticated anon client
    //   reads NOTHING, and no client uses service_role for reads. Req 7.1, 7.2.
    // =====================================================================
    describe('Feature: channel-profitability, Property 9: RLS read scope (Finance/Costing gate AND governance-UNION-branch — a governance role without a Finance/Costing role still reads zero)', () => {
      it('returns brand-scoped rows for every A15 table exactly when the caller passes the Finance/Costing gate (which implies governance → all brands), and zero rows otherwise', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<ScopedTable>(...SCOPED_TABLES),
            async (callerKind, table) => {
              const client = clientFor(callerKind);
              const inVisible = await visibleById(client, table, fxIn.ids[table]);
              const outVisible = await visibleById(client, table, fxOut.ids[table]);

              if (FULL_READ_CALLERS.has(callerKind)) {
                // Passes the Finance/Costing gate AND is governance → reads every brand.
                expect(inVisible).toBe(1);
                expect(outVisible).toBe(1);
              } else {
                // Fails the Finance/Costing gate (governance-only, branch, or plain) → reads nothing.
                expect(inVisible).toBe(0);
                expect(outVisible).toBe(0);
              }
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('an unauthenticated anon client reads nothing from any A15 table', async () => {
        await fc.assert(
          fc.asyncProperty(fc.constantFrom<ScopedTable>(...SCOPED_TABLES), async (table) => {
            expect(await visibleById(anon, table, fxIn.ids[table])).toBe(0);
            expect(await visibleById(anon, table, fxOut.ids[table])).toBe(0);
          }),
          { numRuns: DB_RUNS },
        );
      });
    });

    // =====================================================================
    // Property 9 (ranking scope): get_channel_ranking is RLS-scoped to accessible brands/sites
    //   The SECURITY INVOKER read ranks only the profitability_snapshot rows the caller's RLS
    //   view permits. A full reader sees the seeded snapshot's Channel in the ranking; a
    //   gated-out caller sees an empty ranking. Req 4.7, 7.1, 7.2.
    // =====================================================================
    describe('Feature: channel-profitability, Property 9: get_channel_ranking scopes to the accessible brands/Site_Codes (Req 4.7)', () => {
      it('includes the seeded Channel for a full reader and returns an empty ranking for a gated-out caller', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<'in' | 'out'>('in', 'out'),
            async (callerKind, brandKind) => {
              const fx = brandKind === 'in' ? fxIn : fxOut;
              const brand = brandKind === 'in' ? brandIn : brandOut;
              const { data, error } = await clientFor(callerKind).rpc('get_channel_ranking', {
                p_menu_item_id: fx.menuItemId,
                p_brand_scope: brand,
                p_site_code: null,
                p_costing_date: COSTING_DATE,
                p_viability_threshold: 0,
              });
              // The read itself never errors regardless of caller (RLS scopes rows, not access).
              expect(toErr(error)).toBeNull();
              const result = (data as Record<string, unknown> | null) ?? {};
              const ranking = (result.ranking as Array<Record<string, unknown>> | undefined) ?? [];
              const seenChannels = ranking.map((row) => row.channel as string);

              if (FULL_READ_CALLERS.has(callerKind)) {
                // The seeded snapshot's Channel is visible and ranked.
                expect(seenChannels).toContain(fx.channel);
              } else {
                // Gated out by the Finance/Costing read gate → empty ranking.
                expect(ranking.length).toBe(0);
              }
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });
  },
);
