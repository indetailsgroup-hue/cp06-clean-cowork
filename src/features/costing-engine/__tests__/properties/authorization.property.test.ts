// src/features/costing-engine/__tests__/properties/authorization.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Costing Engine (A14) authorization, RLS read scope, and
// the A16 approval gate.
// (Feature: costing-engine / Property 9)
//
// **Validates: Requirements 5.5, 8.6, 10.1, 10.2, 10.3, 10.4, 10.5**
//   - Property 9: Authorization — Finance/Costing read gate, UNION scope, role-gated
//                 writes and approvals
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 9 describes DATABASE access-control behaviour evaluated against the
// *authenticated caller's JWT claims*, in two layers:
//
//   * RLS read scope lives at the RLS layer (migration 20260608000003), all gated
//     `to authenticated`, using the Finance/Costing role gate AND the UNION predicate
//       (public.is_finance_reader() OR public.is_costing_role())
//       AND (public.is_governance_role() OR public.has_brand_site_access(brand_scope))
//     on cost_rate / actual_purchase_price / cost_snapshot / cost_variance (brand-scoped
//     directly), on batch_cost_snapshot / retroactive_adjustment (brand resolved via the
//     owning / original cost_snapshot), and a site-or-brand variant on cost_audit_log.
//     This is a UNION: governance OVERRIDES branch scope — never an intersection.
//
//     A subtlety that this suite pins down precisely: EVERY C12 role that satisfies the
//     Finance/Costing gate is ALSO a Governance_Role —
//       is_finance_reader() = has_any_app_role(['finance','admin'])
//       is_costing_role()   = has_any_app_role(['finance','operations','admin'])
//     and {finance, operations, admin} ⊂ the Governance_Role set. So any principal that
//     passes the Finance/Costing gate automatically satisfies is_governance_role() and
//     reads EVERY brand. Conversely a Governance_Role that lacks a Finance/Costing role
//     (e.g. `executive_owner`) is GATED OUT entirely by the first clause and reads ZERO
//     rows (Req 10.1) — being governance is necessary but NOT sufficient for cost reads.
//     A branch role and a plain principal hold neither a Finance/Costing role nor
//     governance, so they read nothing too. An unauthenticated anon client reads nothing
//     (the `to authenticated` gate), and no client ever uses service_role for reads
//     (service_role only seeds + tears down).
//
//   * Write-path authorization lives inside the SECURITY DEFINER mutation RPCs, which
//     re-check the caller FIRST (before any not-found / validation work) and reject with
//     SQLSTATE 42501 (Req 10.3, 10.4, 10.5):
//       - is_costing_role() (finance/operations/admin): create_cost_rate, retire_cost_rate,
//         set_actual_purchase_price, compute_standard_cost, compute_actual_cost,
//         compute_batch_cost_snapshot, post_snapshot, recalc_retroactive_cogs.
//       - is_finance_reader() (finance/admin): compute_cost_variance.
//       - is_approval_role() = is_governance_role() (admin/operations/finance/executive_owner):
//         approve_retroactive_adjustment — the A16 governance seam (Req 8.6, 10.5).
//     Because the role re-check is the FIRST statement in every RPC, an unauthorized
//     caller is rejected with 42501 even when called with throwaway argument values — no
//     row is ever read or mutated. The matrix uses a deliberately-invalid (random) brand /
//     id set so an AUTHORIZED caller fails the *subsequent* validation with a
//     check_violation (never 42501) and writes nothing — which is exactly the allow-side
//     evidence that the role gate passed.
//
//   * get_top_drift_items (SECURITY INVOKER) scopes its result to the cost_variance rows
//     the caller's RLS view permits — i.e. the principal's accessible Site_Codes / brands
//     (Req 5.5). A gated-out caller sees an empty ranking.
//
// There is no client-side function to property-test, so — exactly as the sibling A1 / C12 /
// forecasting / ordering / autonomy / recipe-bom DB suites do — we drive a REAL Supabase
// instance through differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the full JWT set (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a database
// stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       roles includes 'admin' → is_finance_reader() = true, is_costing_role() = true,
//       is_governance_role() = is_approval_role() = true → reads every brand.
//   SUPABASE_INTEGRATION_FINANCE_JWT
//       roles includes 'finance' → is_finance_reader() = true, is_costing_role() = true,
//       is_governance_role() = is_approval_role() = true → reads every brand.
//   SUPABASE_INTEGRATION_OPERATIONS_JWT
//       roles includes 'operations' → is_costing_role() = true (Finance/Costing gate ✓) but
//       is_finance_reader() = FALSE; is_governance_role() = is_approval_role() = true →
//       reads every brand, may post/compute, but may NOT compute_cost_variance.
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       Governance READ-ONLY persona: roles includes 'executive_owner' (and NOT
//       admin/finance/operations) → is_governance_role() = is_approval_role() = true, but
//       is_finance_reader() = is_costing_role() = FALSE. The Finance/Costing read gate
//       therefore REJECTS it: it reads ZERO cost rows (Req 10.1). It may approve a
//       Retroactive_Adjustment (A16 seam).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       → no Finance/Costing role and not governance → reads nothing; no write authority.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT
//       roles: ['branch_manager'], site_codes excludes the in-scope test site → reads
//       nothing; no write authority.
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT
//       roles: ['branch_operator'], site_codes includes the in-scope test site → reads
//       nothing; no write authority.
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A "plain" principal: no Finance/Costing role and no site access → reads nothing and
//       performs no mutation.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the branch (in-scope) JWTs' app_metadata.site_codes claim.
//       Must match the A1 Location format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g.
//       "BKK-PILOT01-01"). The Location + owning Company for that site are found-or-created
//       by the suite; that Company is the in-scope Brand_Scope.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering +
//      autonomy + recipe-bom + costing-engine):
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
//        npx vitest run src/features/costing-engine/__tests__/properties/authorization.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT /
// the site_code is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// RPC/SELECT calls. The caller-matrix scenarios use the 100-run floor.
const DB_RUNS = 100;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy/recipe pattern) — SKIPPED by default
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
 * True when an error is a costing authorization rejection. The SECURITY DEFINER mutation
 * RPCs raise with SQLSTATE 42501 and a "permission denied[: ...]" message. Direct table
 * writes blocked by RLS also surface 42501 / "row-level security".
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
/** A fresh, valid, out-of-scope site_code (prefix "CAU"); claimed by no in-scope JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CAU-${mid}-01`; // prefix MUST be exactly 3 uppercase A-Z letters (locations_site_code_format)
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

let periodSeq = 0;
/** A unique Costing_Period label so each brand's seeded variance row is queried in isolation. */
function nextPeriod(): string {
  periodSeq += 1;
  return `A${RUN_STAMP}-${periodSeq}`;
}

// Fixed costing date for the seeded snapshots.
const COSTING_DATE = '2026-05-15';
type SalesType = 'dine_in' | 'delivery' | 'takeaway';

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'costing-engine — authorization + RLS read scope + approval gate (DB properties)',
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

    // Role capability sets (derived from the C12 helper composition — see header):
    //   is_costing_role()   = finance | operations | admin
    //   is_finance_reader() = finance | admin
    //   is_approval_role()  = is_governance_role() = admin | operations | finance | executive_owner
    // and any caller passing the Finance/Costing gate is ALSO governance, so reads ALL brands.
    const COSTING_ROLE_CALLERS: ReadonlySet<Caller> = new Set<Caller>(['admin', 'finance', 'operations']);
    const FINANCE_READER_CALLERS: ReadonlySet<Caller> = new Set<Caller>(['admin', 'finance']);
    const APPROVAL_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
      'admin',
      'finance',
      'operations',
      'governance',
    ]);
    // Callers that satisfy the Finance/Costing READ gate (and are therefore also governance,
    // reading every brand). `governance` (executive_owner) is intentionally NOT here.
    const FULL_READ_CALLERS: ReadonlySet<Caller> = COSTING_ROLE_CALLERS;

    // The in-scope brand (its site is the in-scope branch JWTs' site) and a fresh
    // out-of-scope brand. Both seeded with representative rows in every cost table.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    let brandIn = ''; // company_id owning siteIn — the in-scope Brand_Scope
    let brandOut = ''; // company_id owning siteOut — the out-of-scope Brand_Scope
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];

    // Representative readable-row ids per scoped table, per brand, plus the seeded period.
    type ScopedTable =
      | 'cost_rate'
      | 'actual_purchase_price'
      | 'cost_snapshot'
      | 'batch_cost_snapshot'
      | 'cost_variance'
      | 'retroactive_adjustment'
      | 'cost_audit_log';
    const SCOPED_TABLES: readonly ScopedTable[] = [
      'cost_rate',
      'actual_purchase_price',
      'cost_snapshot',
      'batch_cost_snapshot',
      'cost_variance',
      'retroactive_adjustment',
      'cost_audit_log',
    ];
    interface BrandFixture {
      ids: Record<ScopedTable, string>;
      standardSnapshotId: string;
      actualSnapshotId: string;
      period: string;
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
          company_name: `A14 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'costing-a14-auth@example.test',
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
          location_name: `A14 ${siteCode}`,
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

    // Track seeded snapshot ids so the cascade-restricted children can be removed in order.
    const seededStandardIds: string[] = [];
    const seededActualIds: string[] = [];

    /**
     * Seed one representative row in EVERY scoped cost table for a brand, via the service
     * role (which bypasses RLS — direct seeding, never a privileged RPC). Captures a
     * representative row id per table; the visibility of each is governed only by the
     * brand_scope (directly, or via the owning / original cost_snapshot).
     */
    async function seedBrandFixtures(brandScope: string): Promise<BrandFixture> {
      const period = nextPeriod();

      const costRate = await svc
        .from('cost_rate')
        .insert({
          ingredient_ref: randomUuid(),
          scope: 'brand',
          site_code: null,
          brand_scope: brandScope,
          unit_cost: 5,
          base_uom: 'kg',
          effective_date: '2000-01-01',
          effective_end: null,
          created_by: 'a14-auth-test',
        })
        .select('id')
        .single();
      if (costRate.error || !costRate.data) {
        throw new Error(`seed cost_rate failed: ${costRate.error?.message ?? 'unknown'}`);
      }

      const actualPrice = await svc
        .from('actual_purchase_price')
        .insert({
          ingredient_ref: randomUuid(),
          scope: 'brand',
          site_code: null,
          brand_scope: brandScope,
          unit_price: 4,
          base_uom: 'kg',
          effective_date: '2000-01-01',
          effective_end: null,
          a11_source_ref: null,
          created_by: 'a14-auth-test',
        })
        .select('id')
        .single();
      if (actualPrice.error || !actualPrice.data) {
        throw new Error(`seed actual_purchase_price failed: ${actualPrice.error?.message ?? 'unknown'}`);
      }

      const standard = await svc
        .from('cost_snapshot')
        .insert({
          kind: 'standard',
          status: 'draft',
          recipe_version_id: randomUuid(),
          sales_type: 'dine_in',
          brand_scope: brandScope,
          site_code: null,
          costing_date: COSTING_DATE,
          period,
          total_cost: 10,
          provenance: {},
          created_by: 'a14-auth-test',
        })
        .select('id')
        .single();
      if (standard.error || !standard.data) {
        throw new Error(`seed standard cost_snapshot failed: ${standard.error?.message ?? 'unknown'}`);
      }
      const standardId = standard.data.id as string;
      seededStandardIds.push(standardId);

      const actual = await svc
        .from('cost_snapshot')
        .insert({
          kind: 'actual',
          status: 'draft',
          recipe_version_id: randomUuid(),
          sales_type: 'dine_in',
          brand_scope: brandScope,
          site_code: null,
          costing_date: COSTING_DATE,
          period,
          total_cost: 8,
          unit_cost: 8,
          provenance: {},
          created_by: 'a14-auth-test',
        })
        .select('id')
        .single();
      if (actual.error || !actual.data) {
        throw new Error(`seed actual cost_snapshot failed: ${actual.error?.message ?? 'unknown'}`);
      }
      const actualId = actual.data.id as string;
      seededActualIds.push(actualId);

      const batch = await svc
        .from('batch_cost_snapshot')
        .insert({
          cost_snapshot_id: actualId,
          batch_ref: randomUuid(),
          consumed: [],
          waste: 0,
          output_yield: 1,
          actual_prices: [],
          total_cost: 8,
          unit_cost: 8,
          provenance: {},
        })
        .select('id')
        .single();
      if (batch.error || !batch.data) {
        throw new Error(`seed batch_cost_snapshot failed: ${batch.error?.message ?? 'unknown'}`);
      }

      // components sum exactly: price(1) + usage_yield(1) = total(2) (the check backstops).
      const variance = await svc
        .from('cost_variance')
        .insert({
          standard_snapshot_id: standardId,
          actual_snapshot_id: actualId,
          brand_scope: brandScope,
          site_code: null,
          period,
          total_variance: 2,
          price_variance: 1,
          usage_yield_variance: 1,
          variance_percent: null,
          created_by: 'a14-auth-test',
        })
        .select('id')
        .single();
      if (variance.error || !variance.data) {
        throw new Error(`seed cost_variance failed: ${variance.error?.message ?? 'unknown'}`);
      }

      const retro = await svc
        .from('retroactive_adjustment')
        .insert({
          original_snapshot_id: standardId,
          trigger: 'corrected_price',
          recomputed_value: 10,
          delta: 0,
          status: 'pending',
          provenance: {},
          created_by: 'a14-auth-test',
        })
        .select('id')
        .single();
      if (retro.error || !retro.data) {
        throw new Error(`seed retroactive_adjustment failed: ${retro.error?.message ?? 'unknown'}`);
      }

      const audit = await svc
        .from('cost_audit_log')
        .insert({
          event_type: 'standard_cost_computed',
          entity_ref: standardId,
          brand_scope: brandScope,
          site_code: null,
          provenance: {},
          performed_by: 'a14-auth-test',
          detail: {},
        })
        .select('id')
        .single();
      if (audit.error || !audit.data) {
        throw new Error(`seed cost_audit_log failed: ${audit.error?.message ?? 'unknown'}`);
      }

      return {
        ids: {
          cost_rate: costRate.data.id as string,
          actual_purchase_price: actualPrice.data.id as string,
          cost_snapshot: standardId,
          batch_cost_snapshot: batch.data.id as string,
          cost_variance: variance.data.id as string,
          retroactive_adjustment: retro.data.id as string,
          cost_audit_log: audit.data.id as string,
        },
        standardSnapshotId: standardId,
        actualSnapshotId: actualId,
        period,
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
      // cost_audit_log is append-only (DB trigger) — its rows are intentionally left in
      // place. Remove the cascade-restricted children first, then the snapshots, the
      // rates/prices, and finally the provisioned locations/companies.
      if (seededStandardIds.length > 0) {
        await svc.from('retroactive_adjustment').delete().in('original_snapshot_id', seededStandardIds);
        await svc.from('cost_variance').delete().in('standard_snapshot_id', seededStandardIds);
      }
      if (seededActualIds.length > 0) {
        await svc.from('batch_cost_snapshot').delete().in('cost_snapshot_id', seededActualIds);
      }
      for (const brand of [brandIn, brandOut]) {
        if (!brand) continue;
        // Seeded snapshots are draft (the immutability guard only protects `posted`).
        await svc.from('cost_snapshot').delete().eq('brand_scope', brand).eq('status', 'draft');
        await svc.from('cost_rate').delete().eq('brand_scope', brand);
        await svc.from('actual_purchase_price').delete().eq('brand_scope', brand);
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
    //   Every privileged-mutation RPC re-checks the caller FIRST and rejects with 42501.
    //   A deliberately-invalid (random) brand / id set is used so an AUTHORIZED caller
    //   instead fails the *subsequent* validation with a check_violation (never 42501) and
    //   writes nothing — the allow-side evidence that the role gate passed.
    //   Req 10.3, 10.4, 10.5, 8.6.
    // =====================================================================

    // The role check is the FIRST statement in every RPC, so throwaway argument values
    // still yield a 42501 for an unauthorized caller (no row is ever resolved/mutated).
    const NEG_BRAND = randomUuid(); // not an Active_Site_Code brand → authorized callers get check_violation

    // ---- RPCs requiring is_costing_role() ----
    type CostingOp =
      | 'create_cost_rate'
      | 'retire_cost_rate'
      | 'set_actual_purchase_price'
      | 'compute_standard_cost'
      | 'compute_actual_cost'
      | 'compute_batch_cost_snapshot'
      | 'post_snapshot'
      | 'recalc_retroactive_cogs';
    const COSTING_OPS: readonly CostingOp[] = [
      'create_cost_rate',
      'retire_cost_rate',
      'set_actual_purchase_price',
      'compute_standard_cost',
      'compute_actual_cost',
      'compute_batch_cost_snapshot',
      'post_snapshot',
      'recalc_retroactive_cogs',
    ];

    async function callCostingOp(client: SupabaseClient, op: CostingOp): Promise<RpcError | null> {
      switch (op) {
        case 'create_cost_rate':
          return toErr(
            (
              await client.rpc('create_cost_rate', {
                p_ingredient_ref: randomUuid(),
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
                p_unit_cost: 1,
                p_base_uom: 'kg',
                p_effective_date: '2026-01-01',
                p_effective_end: null,
              })
            ).error,
          );
        case 'retire_cost_rate':
          return toErr(
            (
              await client.rpc('retire_cost_rate', {
                p_cost_rate_id: randomUuid(),
                p_effective_end: '2026-12-31',
              })
            ).error,
          );
        case 'set_actual_purchase_price':
          return toErr(
            (
              await client.rpc('set_actual_purchase_price', {
                p_ingredient_ref: randomUuid(),
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
                p_unit_price: 1,
                p_base_uom: 'kg',
                p_effective_date: '2026-01-01',
                p_effective_end: null,
                p_a11_source_ref: null,
              })
            ).error,
          );
        case 'compute_standard_cost':
          return toErr(
            (
              await client.rpc('compute_standard_cost', {
                p_recipe_version_id: randomUuid(),
                p_sales_type: 'dine_in',
                p_costing_date: COSTING_DATE,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
              })
            ).error,
          );
        case 'compute_actual_cost':
          return toErr(
            (
              await client.rpc('compute_actual_cost', {
                p_recipe_version_id: randomUuid(),
                p_sales_type: 'dine_in',
                p_period: '2026-05',
                p_consumed: [],
                p_waste: 0,
                p_output_yield: 1,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
              })
            ).error,
          );
        case 'compute_batch_cost_snapshot':
          return toErr(
            (
              await client.rpc('compute_batch_cost_snapshot', {
                p_batch_ref: randomUuid(),
                p_recipe_version_id: randomUuid(),
                p_sales_type: 'dine_in',
                p_consumed: [],
                p_waste: 0,
                p_output_yield: 1,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: NEG_BRAND,
              })
            ).error,
          );
        case 'post_snapshot':
          return toErr((await client.rpc('post_snapshot', { p_snapshot_id: randomUuid() })).error);
        case 'recalc_retroactive_cogs':
          return toErr(
            (
              await client.rpc('recalc_retroactive_cogs', {
                p_trigger: 'corrected_price',
                p_recipe_version_id: randomUuid(),
                p_sales_type: 'dine_in',
                p_period: '2026-05',
              })
            ).error,
          );
      }
    }

    describe('Feature: costing-engine, Property 9: Write-path authorization (Costing_Role RPCs require is_costing_role(), else 42501)', () => {
      it('rejects every Costing_Role RPC for a caller lacking is_costing_role() with 42501, and never 42501 for a Costing_Role', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<CostingOp>(...COSTING_OPS),
            async (callerKind, op) => {
              const error = await callCostingOp(clientFor(callerKind), op);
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

    describe('Feature: costing-engine, Property 9: Write-path authorization (compute_cost_variance requires is_finance_reader(), else 42501)', () => {
      it('rejects compute_cost_variance for a caller lacking is_finance_reader() with 42501 (incl. operations), and never 42501 for a Finance reader', async () => {
        await fc.assert(
          fc.asyncProperty(fc.constantFrom<Caller>(...ALL_CALLERS), async (callerKind) => {
            const { error } = await clientFor(callerKind).rpc('compute_cost_variance', {
              p_standard_snapshot_id: randomUuid(),
              p_actual_snapshot_id: randomUuid(),
            });
            if (FINANCE_READER_CALLERS.has(callerKind)) {
              expect(isPermissionDenied(toErr(error))).toBe(false);
            } else {
              expect(isPermissionDenied(toErr(error))).toBe(true);
            }
          }),
          { numRuns: DB_RUNS },
        );
      });
    });

    describe('Feature: costing-engine, Property 9: Approval gate (approve_retroactive_adjustment requires is_approval_role()/governance, else 42501)', () => {
      it('rejects approve_retroactive_adjustment for a caller lacking the Approval_Role with 42501, and never 42501 for an Approval_Role (A16 seam, Req 8.6/10.5)', async () => {
        await fc.assert(
          fc.asyncProperty(fc.constantFrom<Caller>(...ALL_CALLERS), async (callerKind) => {
            const { error } = await clientFor(callerKind).rpc('approve_retroactive_adjustment', {
              p_adjustment_id: randomUuid(),
            });
            if (APPROVAL_CALLERS.has(callerKind)) {
              expect(isPermissionDenied(toErr(error))).toBe(false);
            } else {
              expect(isPermissionDenied(toErr(error))).toBe(true);
            }
          }),
          { numRuns: DB_RUNS },
        );
      });
    });

    // =====================================================================
    // Property 9 (read-path): RLS read scope (Finance/Costing gate AND the UNION)
    //   Every cost table is gated by (is_finance_reader() OR is_costing_role()) AND
    //   (is_governance_role() OR has_brand_site_access(brand_scope)). Because every
    //   Finance/Costing role is also a Governance_Role, a caller that passes the gate reads
    //   EVERY brand; a Governance_Role lacking Finance/Costing (executive_owner), a branch
    //   role, and a plain principal are gated out and read NOTHING. An unauthenticated anon
    //   client reads NOTHING, and no client uses service_role for reads. Req 10.1, 10.2.
    // =====================================================================
    describe('Feature: costing-engine, Property 9: RLS read scope (Finance/Costing gate AND governance-UNION-branch — a governance role without a Finance/Costing role still reads zero)', () => {
      it('returns brand-scoped cost rows for every cost table exactly when the caller passes the Finance/Costing gate (which implies governance → all brands), and zero rows otherwise', async () => {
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

      it('an unauthenticated anon client reads nothing from any cost table', async () => {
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
    // Property 9 (drift scope): get_top_drift_items is RLS-scoped to accessible brands/sites
    //   The SECURITY INVOKER read returns only the cost_variance rows the caller's RLS view
    //   permits. A full reader sees the seeded variance for the queried brand+period; a
    //   gated-out caller sees an empty ranking. Req 5.5, 10.1, 10.2.
    // =====================================================================
    describe('Feature: costing-engine, Property 9: get_top_drift_items scopes to the accessible Site_Codes/brands (Req 5.5)', () => {
      it('includes the seeded variance for a full reader and returns an empty ranking for a gated-out caller', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(...ALL_CALLERS),
            fc.constantFrom<'in' | 'out'>('in', 'out'),
            async (callerKind, brandKind) => {
              const fx = brandKind === 'in' ? fxIn : fxOut;
              const brand = brandKind === 'in' ? brandIn : brandOut;
              const { data, error } = await clientFor(callerKind).rpc('get_top_drift_items', {
                p_brand_scope: brand,
                p_site_code: null,
                p_period: fx.period,
                p_threshold: 0,
                p_limit: 50,
              });
              // The read itself never errors regardless of caller (RLS scopes rows, not access).
              expect(toErr(error)).toBeNull();
              const items = (data as Array<Record<string, unknown>> | null) ?? [];
              const seenIds = items.map((row) => row.id as string);

              if (FULL_READ_CALLERS.has(callerKind)) {
                // The seeded variance row for this brand+period is visible and ranked.
                expect(seenIds).toContain(fx.ids.cost_variance);
              } else {
                // Gated out by the Finance/Costing read gate → empty ranking.
                expect(items.length).toBe(0);
              }
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });
  },
);
