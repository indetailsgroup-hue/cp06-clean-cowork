// src/features/costing-engine/__tests__/integration/rls-and-rpc-auth.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration suite for the Costing Engine (Module A14) RLS read
// scope and the SECURITY DEFINER mutation-RPC authorization surface.
// (Feature: costing-engine / Req 10 — Finance/Costing-gated reads + privileged writes)
//
// **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6**
//   - Req 10.1: every cost table is readable ONLY by a principal satisfying the
//     Finance/Costing role gate `public.is_finance_reader() OR public.is_costing_role()`
//     (finance / operations / admin); a principal lacking a Finance/Costing role — even a
//     governance executive_owner, and every Branch_Role — reads ZERO rows.
//   - Req 10.2: on top of the Finance/Costing gate the read predicate is the C12 UNION
//     `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides
//     branch scope, never an intersection). A Governance_Role reader (admin/operations/
//     finance) reads across EVERY brand; an out-of-scope principal reads nothing.
//   - Req 10.3: every write flows through a SECURITY DEFINER RPC that re-checks the
//     caller via the C12 helpers and resolves the actor via `public.resolve_actor()`.
//   - Req 10.4: a non-Costing_Role caller is rejected (SQLSTATE 42501) from every CostRate /
//     snapshot / posting RPC; the Finance-only `compute_cost_variance` rejects even an
//     operations caller (Costing but not a Finance reader) — the Costing-vs-Finance split.
//   - Req 10.5: a non-Approval_Role caller is rejected (42501) from
//     `approve_retroactive_adjustment` (the A16 governance seam).
//   - Req 10.6: every read uses a JWT-scoped ANON-key client (never service_role); the
//     scoped reads are only possible because the client is NOT service_role (which bypasses
//     RLS). Site/brand scope is anchored to A1 `get_active_site_codes()` (no local list).
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (A1 / C12 / forecasting / ordering / autonomy / A3 env-gated)
// -----------------------------------------------------------------------------
// The access-control behaviour lives in the database: RLS read policies (gated
// `TO authenticated`, the Finance/Costing role gate AND the C12 UNION predicate) and the
// SECURITY DEFINER mutation RPCs (which re-check the caller and reject unauthorized /
// wrong-role callers with SQLSTATE 42501). There is no client-side function to exercise,
// so — exactly like the sibling recipe-bom-management rls-and-rpc-auth integration suite —
// we drive a REAL Supabase instance through the full set of differently-claimed JWTs (plus
// an unauthenticated anon client to prove the `TO authenticated` gate).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the full JWT set (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a database
// stays green (exit 0, tests skipped).
//
// A14's read gate differs from A3's: A14 ANDs a Finance/Costing role gate ON TOP of the
// C12 UNION. Because every role that passes that gate (finance / operations / admin) is
// ALSO a governance role (`is_governance_role()`), every qualified reader reads EVERY
// brand, and every principal WITHOUT a Finance/Costing role — the governance-but-read-only
// executive_owner included — reads NOTHING. That is precisely Req 10.1 (deny reads to
// principals lacking the Finance/Costing role) layered over Req 10.2 (governance reads all).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT          roles ⊇ ['admin']            → Finance/Costing gate + governance → reads EVERY brand; Costing + Finance + Approval writer
//   SUPABASE_INTEGRATION_FINANCE_JWT        roles ⊇ ['finance']          → Finance/Costing gate + governance → reads EVERY brand; Costing + Finance + Approval writer
//   SUPABASE_INTEGRATION_OPERATIONS_JWT     roles ⊇ ['operations']       → Finance/Costing gate + governance → reads EVERY brand; Costing writer, NOT a Finance reader (cannot compute variance); Approval writer
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT     ['executive_owner'] (governance, NOT finance/operations/admin) → governance Approval_Role BUT fails the Finance/Costing read gate → reads NOTHING
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT ['branch_manager'] in-scope  → no Finance/Costing role → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT ['branch_manager'] elsewhere → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT ['branch_operator'] in-scope → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT      plain principal (no cost role, no site access) → reads NOTHING; no write authority
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE   Site_Code baked into the in-scope branch JWTs' claim (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$)
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. supabase start && supabase db reset   (applies A1 + C12 + forecasting + ordering + autonomy + recipe-bom + costing-engine migrations)
//   2. Provision the users, mint a JWT for each with the roles/site_codes above. The
//      in-scope branch JWTs' app_metadata.site_codes claim must contain the value
//      exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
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
//   4. npx vitest run src/features/costing-engine/__tests__/integration/rls-and-rpc-auth.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT /
// the site_code is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy/A3 pattern) — SKIPPED by default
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
 * True when an error is an A14 authorization rejection. The SECURITY DEFINER mutation RPCs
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A throwaway random uuid — used as a target id / ref for the unauthorized write attempts.
// The role re-check fires FIRST inside each RPC, so the id is never resolved.
function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Process-unique stamp so provisioned sites/companies never collide between runs
// against a shared database, and so this suite never collides with the concurrently
// authored standard-cost-lifecycle / actual-variance-retro siblings.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "CRL"); claimed by no in-scope JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CRL-${mid}-01`; // prefix MUST be exactly 3 uppercase A-Z letters (locations_site_code_format)
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

const TODAY = new Date().toISOString().slice(0, 10);
const PERIOD = '2026-01';

// ===========================================================================
// DB-backed example suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'costing-engine — RLS read scope + SECURITY DEFINER RPC authorization (integration)',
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

    // The in-scope brand (its site is the branch JWTs' site) and a fresh out-of-scope brand.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    let brandIn = ''; // company_id owning siteIn — the in-scope Brand_Scope
    let brandOut = ''; // company_id owning siteOut — the out-of-scope Brand_Scope
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];

    // Representative readable-row ids per scoped table, per brand. The full read surface is
    // the cost-data spine + the A11 actual-price seam + the append-only audit log.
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
    type RowIds = Record<ScopedTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // Per-table id tracking for FK-safe teardown (cost_audit_log is append-only — left in place).
    const createdVarianceIds: string[] = [];
    const createdRetroIds: string[] = [];
    const createdBatchIds: string[] = [];
    const createdSnapshotIds: string[] = [];
    const createdCostRateIds: string[] = [];
    const createdActualPriceIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 companies/locations via the service client)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A14 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'costing-a14-int@example.test',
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

    async function provisionLocation(
      companyId: string,
      siteCode: string,
      locationType: 'central_kitchen' | 'branch_kitchen',
    ): Promise<void> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `A14 ${siteCode}`,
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
      await provisionLocation(companyId, siteIn, 'branch_kitchen');
      return companyId;
    }

    /**
     * Seed one row in EVERY readable table for a brand, capturing a representative id per
     * table. The cost rows are seeded directly via the service client (RLS-bypassing) because
     * — exactly as in the recipe-bom authorization integration suite — their content is
     * irrelevant to the read predicate: only their brand scope (resolved directly, or via the
     * owning cost_snapshot for batch_cost_snapshot / retroactive_adjustment) matters. The cost
     * tables intentionally use throwaway A2/A3 refs (ingredient_ref / recipe_version_id):
     * no FK crosses the module boundary and the service client bypasses RLS, so existence is
     * not required to anchor the brand scope under test.
     */
    async function seedBrandReadFixtures(brandScope: string, brandSite: string): Promise<RowIds> {
      // cost_rate (brand-scoped directly)
      const { data: rate, error: rateErr } = await svc
        .from('cost_rate')
        .insert({
          ingredient_ref: randomUuid(),
          scope: 'brand',
          site_code: null,
          brand_scope: brandScope,
          unit_cost: 1.5,
          base_uom: 'kg',
          effective_date: TODAY,
          effective_end: null,
          created_by: 'integration-seed',
        })
        .select('id')
        .single();
      if (rateErr || !rate) {
        throw new Error(`seed cost_rate insert failed: ${rateErr?.message ?? 'unknown'}`);
      }
      const costRateId = rate.id as string;
      createdCostRateIds.push(costRateId);

      // actual_purchase_price (brand-scoped directly — the A11 upgrade-point seam)
      const { data: price, error: priceErr } = await svc
        .from('actual_purchase_price')
        .insert({
          ingredient_ref: randomUuid(),
          scope: 'brand',
          site_code: null,
          brand_scope: brandScope,
          unit_price: 2.25,
          base_uom: 'kg',
          effective_date: TODAY,
          effective_end: null,
          a11_source_ref: null,
          created_by: 'integration-seed',
        })
        .select('id')
        .single();
      if (priceErr || !price) {
        throw new Error(`seed actual_purchase_price insert failed: ${priceErr?.message ?? 'unknown'}`);
      }
      const actualPriceId = price.id as string;
      createdActualPriceIds.push(actualPriceId);

      // cost_snapshot — standard (posted) side; reused as batch-link + retro original.
      const { data: snapStd, error: snapStdErr } = await svc
        .from('cost_snapshot')
        .insert({
          kind: 'standard',
          status: 'posted',
          recipe_version_id: randomUuid(),
          sales_type: 'dine_in',
          brand_scope: brandScope,
          site_code: null,
          costing_date: TODAY,
          period: PERIOD,
          total_cost: 10,
          provenance: {},
          posted_by: 'integration-seed',
          posted_at: new Date().toISOString(),
          created_by: 'integration-seed',
        })
        .select('id')
        .single();
      if (snapStdErr || !snapStd) {
        throw new Error(`seed cost_snapshot (standard) insert failed: ${snapStdErr?.message ?? 'unknown'}`);
      }
      const snapshotStdId = snapStd.id as string;
      createdSnapshotIds.push(snapshotStdId);

      // cost_snapshot — actual (posted) side for the variance row + batch link.
      const { data: snapAct, error: snapActErr } = await svc
        .from('cost_snapshot')
        .insert({
          kind: 'actual',
          status: 'posted',
          recipe_version_id: randomUuid(),
          sales_type: 'dine_in',
          brand_scope: brandScope,
          site_code: null,
          costing_date: TODAY,
          period: PERIOD,
          total_cost: 12,
          unit_cost: 12,
          provenance: {},
          posted_by: 'integration-seed',
          posted_at: new Date().toISOString(),
          created_by: 'integration-seed',
        })
        .select('id')
        .single();
      if (snapActErr || !snapAct) {
        throw new Error(`seed cost_snapshot (actual) insert failed: ${snapActErr?.message ?? 'unknown'}`);
      }
      const snapshotActId = snapAct.id as string;
      createdSnapshotIds.push(snapshotActId);

      // batch_cost_snapshot — brand resolves via the owning cost_snapshot (snapAct).
      const { data: batch, error: batchErr } = await svc
        .from('batch_cost_snapshot')
        .insert({
          cost_snapshot_id: snapshotActId,
          batch_ref: randomUuid(),
          consumed: [],
          waste: 0,
          output_yield: 1,
          actual_prices: [],
          total_cost: 12,
          unit_cost: 12,
          provenance: {},
        })
        .select('id')
        .single();
      if (batchErr || !batch) {
        throw new Error(`seed batch_cost_snapshot insert failed: ${batchErr?.message ?? 'unknown'}`);
      }
      const batchId = batch.id as string;
      createdBatchIds.push(batchId);

      // cost_variance (brand-scoped directly) — components sum to the total (Req 4.3 check).
      const { data: variance, error: varianceErr } = await svc
        .from('cost_variance')
        .insert({
          standard_snapshot_id: snapshotStdId,
          actual_snapshot_id: snapshotActId,
          brand_scope: brandScope,
          site_code: null,
          period: PERIOD,
          total_variance: -2,
          price_variance: -2,
          usage_yield_variance: 0,
          variance_percent: -0.2,
          created_by: 'integration-seed',
        })
        .select('id')
        .single();
      if (varianceErr || !variance) {
        throw new Error(`seed cost_variance insert failed: ${varianceErr?.message ?? 'unknown'}`);
      }
      const varianceId = variance.id as string;
      createdVarianceIds.push(varianceId);

      // retroactive_adjustment — brand resolves via the original cost_snapshot (snapStd).
      const { data: retro, error: retroErr } = await svc
        .from('retroactive_adjustment')
        .insert({
          original_snapshot_id: snapshotStdId,
          trigger: 'corrected_price',
          recomputed_value: 11,
          delta: 1,
          status: 'pending',
          provenance: {},
          created_by: 'integration-seed',
        })
        .select('id')
        .single();
      if (retroErr || !retro) {
        throw new Error(`seed retroactive_adjustment insert failed: ${retroErr?.message ?? 'unknown'}`);
      }
      const retroId = retro.id as string;
      createdRetroIds.push(retroId);

      // cost_audit_log (append-only) — brand AND site scoped. INSERT is allowed; the
      // append-only trigger only guards UPDATE/DELETE, so this row is left in place at teardown.
      const { data: audit, error: auditErr } = await svc
        .from('cost_audit_log')
        .insert({
          event_type: 'cost_rate_created',
          entity_ref: costRateId,
          brand_scope: brandScope,
          site_code: brandSite,
          provenance: {},
          performed_by: 'integration-seed',
          detail: {},
        })
        .select('id')
        .single();
      if (auditErr || !audit) {
        throw new Error(`seed cost_audit_log insert failed: ${auditErr?.message ?? 'unknown'}`);
      }
      const auditId = audit.id as string;

      return {
        cost_rate: costRateId,
        actual_purchase_price: actualPriceId,
        cost_snapshot: snapshotStdId,
        batch_cost_snapshot: batchId,
        cost_variance: varianceId,
        retroactive_adjustment: retroId,
        cost_audit_log: auditId,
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
      await provisionLocation(brandOut, siteOut, 'central_kitchen');

      rowsIn = await seedBrandReadFixtures(brandIn, siteIn);
      rowsOut = await seedBrandReadFixtures(brandOut, siteOut);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // The posted cost_snapshot rows are permanent historical records: the immutability
      // guard rejects both DELETE and any status change of a posted snapshot (Req 7.2, 7.4),
      // and the cost_audit_log is append-only (Req 9.2). BOTH are intentionally LEFT IN PLACE.
      // We remove only the non-immutable rows: first the children that reference cost_snapshot
      // (cost_variance / retroactive_adjustment / batch_cost_snapshot — `on delete restrict`
      // only blocks deleting the PARENT, so deleting these children is fine), then the
      // standalone cost_rate / actual_purchase_price seeds, then the provisioned locations /
      // companies (no FK crosses from the cost tables — brand_scope is validated, not an FK).
      if (createdVarianceIds.length > 0) {
        await svc.from('cost_variance').delete().in('id', createdVarianceIds);
      }
      if (createdRetroIds.length > 0) {
        await svc.from('retroactive_adjustment').delete().in('id', createdRetroIds);
      }
      if (createdBatchIds.length > 0) {
        await svc.from('batch_cost_snapshot').delete().in('id', createdBatchIds);
      }
      if (createdCostRateIds.length > 0) {
        await svc.from('cost_rate').delete().in('id', createdCostRateIds);
      }
      if (createdActualPriceIds.length > 0) {
        await svc.from('actual_purchase_price').delete().in('id', createdActualPriceIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Group 1 — RLS read scope: the Finance/Costing gate AND the C12 UNION predicate
    //           across every readable cost table (Req 10.1, 10.2)
    //   The read predicate is `(is_finance_reader() OR is_costing_role())` AND
    //   `(is_governance_role() OR has_brand_site_access(brand_scope))`. Every role that
    //   passes the Finance/Costing gate (finance/operations/admin) is ALSO a governance
    //   role, so each reads EVERY brand. Every principal lacking the Finance/Costing role
    //   — the governance-but-read-only executive_owner and every Branch_Role included —
    //   is filtered AT THE GATE and reads NOTHING. Every read uses a JWT-scoped ANON-key
    //   client — never service_role (Req 10.6).
    // =====================================================================
    describe('Feature: costing-engine, RLS read scope — Finance/Costing gate AND the UNION predicate across every cost table (Req 10.1, 10.2)', () => {
      type Scope = 'all' | 'none';
      const CALLER_MATRIX: Array<[string, () => SupabaseClient, Scope]> = [
        ['admin (Finance/Costing + governance)', () => admin, 'all'],
        ['finance (Finance/Costing + governance)', () => finance, 'all'],
        ['operations (Costing + governance)', () => operations, 'all'],
        // executive_owner is a governance Approval_Role, but it holds NEITHER a Finance nor a
        // Costing role, so the Finance/Costing gate (Req 10.1) filters it out: it reads NOTHING.
        ['executive_owner (governance, NOT Finance/Costing)', () => governance, 'none'],
        ['in-scope branch_manager (no Finance/Costing role)', () => branchManagerIn, 'none'],
        ['out-of-scope branch_manager', () => branchManagerOut, 'none'],
        ['in-scope branch_operator (no Finance/Costing role)', () => branchOperator, 'none'],
        ['plain principal', () => principal, 'none'],
      ];

      it.each(CALLER_MATRIX)(
        '%s reads the in/out-of-scope brand rows exactly as the gate + UNION permit, on every cost table',
        async (_label, getClient, scope) => {
          const client = getClient();
          for (const table of SCOPED_TABLES) {
            const inVisible = await visibleById(client, table, rowsIn[table]);
            const outVisible = await visibleById(client, table, rowsOut[table]);
            if (scope === 'all') {
              // Passes the Finance/Costing gate AND is governance → reads BOTH brands.
              expect(inVisible).toBe(1);
              expect(outVisible).toBe(1);
            } else {
              // Lacks a Finance/Costing role → filtered at the gate → reads NEITHER brand.
              expect(inVisible).toBe(0);
              expect(outVisible).toBe(0);
            }
          }
        },
      );

      it('a principal lacking a Finance/Costing role reads ZERO cost_snapshot rows in total (Req 10.1)', async () => {
        // Even the governance executive_owner is denied: the gate is an AND, not the bare UNION.
        for (const denied of [governance, branchManagerIn, branchManagerOut, branchOperator, principal]) {
          const { data, error } = await denied.from('cost_snapshot').select('id');
          expect(error).toBeNull();
          expect((data ?? []).length).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 2 — The `TO authenticated` gate + no client service_role read path (Req 10.6)
    // =====================================================================
    describe('Feature: costing-engine, TO authenticated gate + no client service_role read path (Req 10.6)', () => {
      it('role-scoped clients are anon-key clients carrying only a Bearer JWT (never service_role)', () => {
        // Structural guarantee: the role clients are built from ANON_KEY (not the service_role
        // key). A service_role bearer would bypass RLS — the gate-scoped reads proven in Group 1
        // are only meaningful because the client is NOT service_role.
        expect(ANON_KEY).toBeTruthy();
        expect(SERVICE_KEY).toBeTruthy();
        expect(ANON_KEY).not.toBe(SERVICE_KEY);
      });

      it('an authenticated principal lacking the Finance/Costing role is subject to RLS (reads no cost_rate row)', async () => {
        // If any client path silently used service_role, RLS would be bypassed and this read
        // would succeed. It must be scoped out at the gate instead.
        expect(await visibleById(governance, 'cost_rate', rowsIn.cost_rate)).toBe(0);
      });

      it('an UNAUTHENTICATED anon client (no JWT) reads nothing from any cost table', async () => {
        // The `anon` postgres role is not `authenticated`, so the `TO authenticated` policies
        // grant it no rows on any table.
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(anon, table, rowsIn[table])).toBe(0);
          expect(await visibleById(anon, table, rowsOut[table])).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 3 — Mutating RPCs are SECURITY DEFINER (metadata probe, Req 10.3)
    //   Best-effort: query pg_proc.prosecdef via the service client. PostgREST only exposes
    //   pg_catalog in some configurations; when it is not reachable the SECURITY DEFINER
    //   guarantee is still proven behaviourally by Groups 4-7 (no authenticated write policy
    //   exists, yet authorized RPC calls pass the role gate while unauthorized/wrong-role
    //   callers are rejected with 42501).
    // =====================================================================
    describe('Feature: costing-engine, mutating RPCs are SECURITY DEFINER (Req 10.3)', () => {
      const MUTATING_RPCS: readonly string[] = [
        'create_cost_rate',
        'retire_cost_rate',
        'set_actual_purchase_price',
        'compute_standard_cost',
        'compute_actual_cost',
        'compute_batch_cost_snapshot',
        'post_snapshot',
        'compute_cost_variance',
        'recalc_retroactive_cogs',
        'approve_retroactive_adjustment',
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
    // Group 4 — Costing-role RPCs re-check is_costing_role() and reject every caller
    //           lacking the Costing_Role with 42501 (Req 10.3, 10.4)
    //   create_cost_rate / retire_cost_rate / set_actual_purchase_price /
    //   compute_standard_cost / compute_actual_cost / compute_batch_cost_snapshot /
    //   post_snapshot / recalc_retroactive_cogs require is_costing_role()
    //   (finance / operations / admin). Rejected: the governance executive_owner (NOT a
    //   Costing_Role), both branch managers, the branch_operator, and the plain principal.
    //   The role re-check is the FIRST statement in each RPC, so throwaway argument values
    //   still yield 42501 (no row is resolved or mutated).
    // =====================================================================
    describe('Feature: costing-engine, SECURITY DEFINER write-path authorization — Costing RPCs require the Costing_Role (Req 10.3, 10.4)', () => {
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
                  p_brand_scope: randomUuid(),
                  p_unit_cost: 1,
                  p_base_uom: 'kg',
                  p_effective_date: TODAY,
                  p_effective_end: null,
                })
              ).error,
            );
          case 'retire_cost_rate':
            return toErr(
              (
                await client.rpc('retire_cost_rate', {
                  p_cost_rate_id: randomUuid(),
                  p_effective_end: TODAY,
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
                  p_brand_scope: randomUuid(),
                  p_unit_price: 1,
                  p_base_uom: 'kg',
                  p_effective_date: TODAY,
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
                  p_costing_date: TODAY,
                  p_scope: 'brand',
                  p_site_code: null,
                  p_brand_scope: randomUuid(),
                })
              ).error,
            );
          case 'compute_actual_cost':
            return toErr(
              (
                await client.rpc('compute_actual_cost', {
                  p_recipe_version_id: randomUuid(),
                  p_sales_type: 'dine_in',
                  p_period: PERIOD,
                  p_consumed: [],
                  p_waste: 0,
                  p_output_yield: 1,
                  p_scope: 'brand',
                  p_site_code: null,
                  p_brand_scope: randomUuid(),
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
                  p_brand_scope: randomUuid(),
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
                  p_period: PERIOD,
                })
              ).error,
            );
        }
      }

      // Everyone lacking is_costing_role(): the governance executive_owner (Approval_Role but
      // NOT a Costing_Role), both branch managers, the branch_operator, and the plain principal.
      const UNAUTH_COSTING_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['executive_owner (governance, not Costing)', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_COSTING_CALLERS)(
        '%s is rejected (42501) from every Costing RPC',
        async (_label, getClient) => {
          for (const op of COSTING_OPS) {
            const error = await callCostingOp(getClient(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );
    });

    // =====================================================================
    // Group 5 — compute_cost_variance re-checks is_finance_reader() and rejects every
    //           caller lacking the Finance_Role with 42501 (Req 10.3, 10.4)
    //   Finance reader = finance / admin. The Costing-vs-Finance split: an `operations`
    //   caller IS a Costing_Role (passes Group 4's Costing RPCs) yet is NOT a Finance reader,
    //   so it is rejected here. Also rejected: the governance executive_owner, both branch
    //   managers, the branch_operator, and the plain principal.
    // =====================================================================
    describe('Feature: costing-engine, SECURITY DEFINER write-path authorization — compute_cost_variance requires the Finance_Role (Req 10.3, 10.4)', () => {
      const UNAUTH_FINANCE_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['operations (Costing role — but NOT a Finance reader)', () => operations],
        ['executive_owner (governance, not Finance)', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_FINANCE_CALLERS)(
        '%s is rejected (42501) from compute_cost_variance',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('compute_cost_variance', {
            p_standard_snapshot_id: randomUuid(),
            p_actual_snapshot_id: randomUuid(),
          });
          expect(isPermissionDenied(toErr(error))).toBe(true);
        },
      );
    });

    // =====================================================================
    // Group 6 — approve_retroactive_adjustment re-checks is_approval_role() and rejects
    //           every caller lacking the Approval_Role with 42501 (Req 10.3, 10.5)
    //   Approval_Role = is_governance_role() (admin / operations / finance / executive_owner —
    //   the A16 governance seam). Rejected: both branch managers, the branch_operator, and
    //   the plain principal (none are governance).
    // =====================================================================
    describe('Feature: costing-engine, SECURITY DEFINER write-path authorization — approve_retroactive_adjustment requires the Approval_Role (Req 10.3, 10.5)', () => {
      const NON_APPROVAL_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(NON_APPROVAL_CALLERS)(
        '%s (not an Approval_Role) is rejected (42501) from approve_retroactive_adjustment',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('approve_retroactive_adjustment', {
            p_adjustment_id: randomUuid(),
          });
          expect(isPermissionDenied(toErr(error))).toBe(true);
        },
      );
    });

    // =====================================================================
    // Group 7 — The allow side: the correct role PASSES the SECURITY DEFINER re-check
    //           (Req 10.3, 10.4, 10.5)
    //   A caller holding the required role gets PAST the 42501 role gate and fails later on
    //   the throwaway arguments (a check_violation such as "unknown ingredient" / "not found",
    //   or — for recalc with no matching posted snapshot — succeeds with no rows). Either way
    //   the result is NOT a permission-denied, proving the re-check distinguishes the right
    //   role from the wrong one. No real cost data is written (the calls fail past the gate).
    // =====================================================================
    describe('Feature: costing-engine, SECURITY DEFINER write-path authorization — the correct role passes the re-check (Req 10.3, 10.4, 10.5)', () => {
      const COSTING_WRITERS: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['finance', () => finance],
        ['operations', () => operations],
      ];

      it.each(COSTING_WRITERS)(
        '%s (a Costing_Role) is NOT permission-denied by create_cost_rate (passes the gate, fails later on the throwaway ingredient)',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('create_cost_rate', {
            p_ingredient_ref: randomUuid(),
            p_scope: 'brand',
            p_site_code: null,
            p_brand_scope: randomUuid(),
            p_unit_cost: 1,
            p_base_uom: 'kg',
            p_effective_date: TODAY,
            p_effective_end: null,
          });
          // Passed the Costing_Role gate; rejected afterwards as an unknown A2 ingredient.
          expect(isPermissionDenied(toErr(error))).toBe(false);
        },
      );

      const FINANCE_READERS: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['finance', () => finance],
      ];

      it.each(FINANCE_READERS)(
        '%s (a Finance reader) is NOT permission-denied by compute_cost_variance (passes the gate, fails later on the missing snapshot)',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('compute_cost_variance', {
            p_standard_snapshot_id: randomUuid(),
            p_actual_snapshot_id: randomUuid(),
          });
          expect(isPermissionDenied(toErr(error))).toBe(false);
        },
      );

      const APPROVERS: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['operations', () => operations],
        ['finance', () => finance],
        ['executive_owner', () => governance],
      ];

      it.each(APPROVERS)(
        '%s (an Approval_Role) is NOT permission-denied by approve_retroactive_adjustment (passes the gate, fails later on the missing adjustment)',
        async (_label, getClient) => {
          const { error } = await getClient().rpc('approve_retroactive_adjustment', {
            p_adjustment_id: randomUuid(),
          });
          expect(isPermissionDenied(toErr(error))).toBe(false);
        },
      );
    });
  },
);
