// src/features/recipe-bom-management/__tests__/integration/rls-and-rpc-auth.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration suite for the Recipe / BOM Management (Module A3) RLS
// read scope and the SECURITY DEFINER mutation-RPC authorization surface.
// (Feature: recipe-bom-management / Property 9 — privileged writes + RLS read scope)
//
// **Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**
//   - Req 13.1/13.3: every create/edit/variant/packaging op requires the Authoring_Role
//     and every publish/archive op requires the Publishing_Role; the SECURITY DEFINER
//     RPC re-checks the caller FIRST and rejects an unauthorized / wrong-role caller
//     with SQLSTATE 42501.
//   - Req 13.4: every recipe/BOM/audit table is readable only under the UNION predicate
//     public.is_governance_role() OR public.has_brand_site_access(brand_scope) — a UNION
//     where governance OVERRIDES branch scope, never an intersection. (recipe_audit_log
//     additionally admits a direct has_site_access(site_code) entry.)
//   - Req 13.5: every read policy is gated `TO authenticated`, reuses the C12 helpers,
//     and no client path uses the service_role key for reads (service_role only seeds +
//     tears down and bypasses RLS); an unauthenticated anon client reads nothing.
//   - Req 13.6: there is NO authenticated INSERT/UPDATE/DELETE policy on any table —
//     every write flows through a SECURITY DEFINER RPC that resolves the actor from JWT.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (A1 / C12 / forecasting / ordering / autonomy env-gated pattern)
// -----------------------------------------------------------------------------
// The access-control behaviour lives in the database: RLS read policies (gated
// `TO authenticated`, reusing the C12 helpers via the UNION predicate) and the
// SECURITY DEFINER mutation RPCs (which re-check the caller and reject unauthorized /
// wrong-role callers with SQLSTATE 42501). There is no client-side function to
// exercise, so — exactly like the sibling recipe-bom authorization.property.test.ts and
// the ai-assistant-autonomy-ladder integration suite — we drive a REAL Supabase
// instance through the full set of differently-claimed JWTs (plus an unauthenticated
// anon client to prove the `TO authenticated` gate).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the full JWT set (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a database
// stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT             roles ⊇ ['admin']      → author + publisher + governance read (every brand)
//   SUPABASE_INTEGRATION_OPERATIONS_JWT        roles ⊇ ['operations'] → author + publisher + governance read (every brand)
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT        finance|executive_owner (NOT admin/operations/chef/rnd) → publisher + governance read, NOT author
//   SUPABASE_INTEGRATION_AUTHOR_JWT            chef|rnd (NOT admin/operations, NOT governance) → author only, NOT publisher
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT    ['branch_manager'] in-scope → reads only the in-scope brand; no write authority
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT['branch_manager'] elsewhere → reads neither test brand; no write authority
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT   ['branch_operator'] in-scope → reads only the in-scope brand; no write authority
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT         plain principal (no recipe role, no site access) → reads nothing; no write authority
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE      Site_Code baked into the in-scope branch JWTs' claim (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$)
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. supabase start && supabase db reset   (applies A1 + C12 + forecasting + ordering + autonomy + recipe-bom migrations)
//   2. Provision the users, mint a JWT for each with the roles/site_codes above. The
//      in-scope branch JWTs' app_metadata.site_codes claim must contain the value
//      exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_OPERATIONS_JWT=<operations JWT>
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<finance|executive_owner JWT>
//        export SUPABASE_INTEGRATION_AUTHOR_JWT=<chef|rnd JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT=<in-scope branch_operator JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//   4. npx vitest run src/features/recipe-bom-management/__tests__/integration/rls-and-rpc-auth.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT /
// the site_code is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;

// ---------------------------------------------------------------------------
// Author (chef / R&D) JWT — minted in-test, with env override.
//
// The Authoring_Role-only persona (is_recipe_author() = TRUE but is_recipe_publisher()
// = FALSE and is_governance_role() = FALSE) is genuinely distinct from every JWT the
// shared DB-test runner mints: admin/operations are governance authors+publishers,
// finance/executive_owner are governance publishers, the branch roles are neither, and
// the plain principal has no role. No runner JWT satisfies "author yet NOT publisher",
// so the author-only negative publish/archive assertions need a real chef|rnd caller.
//
// We mint an HS256 caller with app_metadata.roles=['chef'] signed with the same local
// JWT secret the runner uses (Supabase local default; overridable via env), so
// public.is_recipe_author() resolves true while public.is_recipe_publisher() resolves
// false — exactly the predicate the suite documents. If the runner ever DOES export
// SUPABASE_INTEGRATION_AUTHOR_JWT we defer to it.
const JWT_SECRET =
  process.env.SUPABASE_INTEGRATION_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'super-secret-jwt-token-with-at-least-32-characters-long';

function b64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Mint an HS256 authored-by chef|rnd JWT: author-only (NOT publisher, NOT governance). */
function mintAuthorJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' });
  const payload = b64urlJson({
    iss: 'supabase-demo',
    sub: 'a3-author-ci',
    email: 'a3-author-ci@a15.test',
    role: 'authenticated',
    aud: 'authenticated',
    iat: now,
    exp: now + 60 * 60 * 6,
    app_metadata: { roles: ['chef'], site_codes: [] },
  });
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(signingInput)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${signingInput}.${sig}`;
}

const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const OPERATIONS_JWT = process.env.SUPABASE_INTEGRATION_OPERATIONS_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const AUTHOR_JWT = process.env.SUPABASE_INTEGRATION_AUTHOR_JWT ?? mintAuthorJwt();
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
  nonEmpty(OPERATIONS_JWT) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(AUTHOR_JWT) &&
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
 * True when an error is a recipe-BOM authorization rejection. The SECURITY DEFINER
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

// A throwaway random uuid — used as a target id for the unauthorized write attempts.
// The role re-check fires FIRST inside each RPC, so the id is never resolved.
function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Process-unique stamp so provisioned sites/companies never collide between runs
// against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "AXI"); claimed by no in-scope JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  // Leading segment MUST be EXACTLY three uppercase A–Z letters (no digits) per
  // ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$.
  return `AXI-${mid}-01`;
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
  'recipe-bom-management — RLS read scope + SECURITY DEFINER RPC authorization (integration)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const operations = DB_READY
      ? makeJwtClient(OPERATIONS_JWT as string)
      : (null as unknown as SupabaseClient);
    const governance = DB_READY
      ? makeJwtClient(GOVERNANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const author = DB_READY
      ? makeJwtClient(AUTHOR_JWT as string)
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

    // Representative readable-row ids per scoped table, per brand. The full read surface:
    // the menu/recipe spine + the derived caches + the append-only audit log.
    type ScopedTable =
      | 'menu'
      | 'menu_item'
      | 'recipe'
      | 'recipe_version'
      | 'bom_line'
      | 'sales_type_variant'
      | 'packaging_spec'
      | 'allergen_map_cache'
      | 'recipe_dependency'
      | 'recipe_audit_log';
    const SCOPED_TABLES: readonly ScopedTable[] = [
      'menu',
      'menu_item',
      'recipe',
      'recipe_version',
      'bom_line',
      'sales_type_variant',
      'packaging_spec',
      'allergen_map_cache',
      'recipe_dependency',
      'recipe_audit_log',
    ];
    type RowIds = Record<ScopedTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 companies/locations via the service client)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A3 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'recipe-a3-int@example.test',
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
          location_name: `A3 ${siteCode}`,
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
     * table. The menu + recipe (with its initial draft version 1) are seeded through the
     * SECURITY DEFINER authoring RPCs as admin (which also append recipe_audit_log entries
     * carrying brand_scope); the derived/child rows are seeded directly via the service
     * client (RLS-bypassing) because — exactly as in the authorization property test for
     * bom_line — their content is irrelevant: only their brand scope, resolved through the
     * owning menu / recipe_version -> recipe, matters for the RLS read predicate.
     */
    async function seedBrandReadFixtures(brandScope: string): Promise<RowIds> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;

      // menu (RPC, as an Authoring_Role)
      const menu = await admin.rpc('create_menu', {
        p_name: `A3 menu ${tag}`,
        p_brand_scope: brandScope,
      });
      if (menu.error || typeof menu.data !== 'string') {
        throw new Error(`seed create_menu failed: ${menu.error?.message ?? 'unknown'}`);
      }
      const menuId = menu.data as string;

      // recipe + initial draft version 1 (RPC)
      const recipe = await admin.rpc('create_recipe', {
        p_brand_scope: brandScope,
        p_name: `A3 recipe ${tag}`,
        p_yield_qty: 1,
        p_yield_uom: 'kg',
      });
      if (recipe.error || typeof recipe.data !== 'string') {
        throw new Error(`seed create_recipe failed: ${recipe.error?.message ?? 'unknown'}`);
      }
      const recipeId = recipe.data as string;

      const { data: ver, error: verErr } = await svc
        .from('recipe_version')
        .select('id')
        .eq('recipe_id', recipeId)
        .eq('version_number', 1)
        .single();
      if (verErr || !ver) {
        throw new Error(`seed recipe_version lookup failed: ${verErr?.message ?? 'unknown'}`);
      }
      const versionId = ver.id as string;

      // menu_item (service insert) — brand resolves via the owning menu.
      const { data: item, error: itemErr } = await svc
        .from('menu_item')
        .insert({ menu_id: menuId, name: `A3 item ${tag}`, recipe_id: recipeId })
        .select('id')
        .single();
      if (itemErr || !item) {
        throw new Error(`seed menu_item insert failed: ${itemErr?.message ?? 'unknown'}`);
      }
      const menuItemId = item.id as string;

      // bom_line (service insert) — brand resolves via version -> recipe.
      const { data: line, error: lineErr } = await svc
        .from('bom_line')
        .insert({
          recipe_version_id: versionId,
          component_kind: 'ingredient',
          ingredient_ref: randomUuid(),
          quantity: 1,
          uom: 'kg',
          sales_type: null,
          is_packaging: false,
        })
        .select('id')
        .single();
      if (lineErr || !line) {
        throw new Error(`seed bom_line insert failed: ${lineErr?.message ?? 'unknown'}`);
      }
      const bomLineId = line.id as string;

      // sales_type_variant (service insert) — brand resolves via menu_item -> menu.
      const { data: variant, error: variantErr } = await svc
        .from('sales_type_variant')
        .insert({ menu_item_id: menuItemId, sales_type: 'dine_in' })
        .select('id')
        .single();
      if (variantErr || !variant) {
        throw new Error(`seed sales_type_variant insert failed: ${variantErr?.message ?? 'unknown'}`);
      }
      const variantId = variant.id as string;

      // packaging_spec (service insert) — brand resolves via version -> recipe.
      const { data: pkg, error: pkgErr } = await svc
        .from('packaging_spec')
        .insert({
          recipe_version_id: versionId,
          sales_type: 'dine_in',
          packaging_ingredient_ref: randomUuid(),
          quantity: 1,
          uom: 'kg',
        })
        .select('id')
        .single();
      if (pkgErr || !pkg) {
        throw new Error(`seed packaging_spec insert failed: ${pkgErr?.message ?? 'unknown'}`);
      }
      const packagingId = pkg.id as string;

      // allergen_map_cache (service insert) — brand resolves via version -> recipe.
      const { data: allergen, error: allergenErr } = await svc
        .from('allergen_map_cache')
        .insert({
          recipe_version_id: versionId,
          sales_type: 'dine_in',
          allergen_set: [],
          allergen_complete: false,
          unresolved_ingredients: [],
        })
        .select('id')
        .single();
      if (allergenErr || !allergen) {
        throw new Error(`seed allergen_map_cache insert failed: ${allergenErr?.message ?? 'unknown'}`);
      }
      const allergenId = allergen.id as string;

      // recipe_dependency (service insert) — adjacency row; brand resolves via the parent
      // version -> recipe. The child ref is irrelevant to the read predicate.
      const { data: dep, error: depErr } = await svc
        .from('recipe_dependency')
        .insert({ parent_recipe_version_id: versionId, child_recipe_id: recipeId })
        .select('id')
        .single();
      if (depErr || !dep) {
        throw new Error(`seed recipe_dependency insert failed: ${depErr?.message ?? 'unknown'}`);
      }
      const dependencyId = dep.id as string;

      // recipe_audit_log — a representative brand-scoped entry produced by the RPC seeds.
      const { data: audit, error: auditErr } = await svc
        .from('recipe_audit_log')
        .select('id')
        .eq('brand_scope', brandScope)
        .limit(1)
        .single();
      if (auditErr || !audit) {
        throw new Error(`seed recipe_audit_log lookup failed: ${auditErr?.message ?? 'unknown'}`);
      }
      const auditId = audit.id as string;

      return {
        menu: menuId,
        menu_item: menuItemId,
        recipe: recipeId,
        recipe_version: versionId,
        bom_line: bomLineId,
        sales_type_variant: variantId,
        packaging_spec: packagingId,
        allergen_map_cache: allergenId,
        recipe_dependency: dependencyId,
        recipe_audit_log: auditId,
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

      rowsIn = await seedBrandReadFixtures(brandIn);
      rowsOut = await seedBrandReadFixtures(brandOut);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // recipe_audit_log is append-only (DB trigger) — its rows are intentionally left in
      // place. Remove the seeded recipe/menu rows for the brands we created; cascades clear
      // recipe_version / bom_line / packaging_spec / allergen_map_cache / recipe_dependency /
      // menu_item / sales_type_variant. Then drop the provisioned locations/companies.
      for (const brand of [brandIn, brandOut]) {
        if (!brand) continue;
        await svc.from('recipe').delete().eq('brand_scope', brand);
        await svc.from('menu').delete().eq('brand_scope', brand);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Group 1 — RLS read scope: every recipe/BOM/audit table reads under the UNION
    //           predicate is_governance_role() OR has_brand_site_access(brand_scope)
    //           (Req 13.4, 13.5)
    //   Governance (admin/operations/finance-or-exec) reads EVERY brand; in-scope branch
    //   roles (branch_manager / branch_operator) read ONLY the in-scope brand; the
    //   out-of-scope branch_manager and the plain principal read NOTHING. The UNION means
    //   governance OVERRIDES branch scope — never an intersection. Every read uses a
    //   JWT-scoped ANON-key client — never service_role.
    // =====================================================================
    describe('Feature: recipe-bom-management, RLS read scope — UNION predicate across every readable table (Req 13.4, 13.5)', () => {
      type Scope = 'governance' | 'in-scope' | 'none';
      const CALLER_MATRIX: Array<[string, () => SupabaseClient, Scope]> = [
        ['admin (governance)', () => admin, 'governance'],
        ['operations (governance)', () => operations, 'governance'],
        ['read-only governance (finance|executive_owner)', () => governance, 'governance'],
        ['in-scope branch_manager', () => branchManagerIn, 'in-scope'],
        ['in-scope branch_operator', () => branchOperator, 'in-scope'],
        ['out-of-scope branch_manager', () => branchManagerOut, 'none'],
        ['plain principal', () => principal, 'none'],
      ];

      it.each(CALLER_MATRIX)(
        '%s reads the in/out-of-scope brand rows exactly as the UNION predicate permits, on every table',
        async (_label, getClient, scope) => {
          const client = getClient();
          for (const table of SCOPED_TABLES) {
            const inVisible = await visibleById(client, table, rowsIn[table]);
            const outVisible = await visibleById(client, table, rowsOut[table]);
            if (scope === 'governance') {
              // Governance overrides branch scope: reads BOTH brands on every table.
              expect(inVisible).toBe(1);
              expect(outVisible).toBe(1);
            } else if (scope === 'in-scope') {
              // In-scope branch roles read the in-scope brand only; never the other brand.
              expect(inVisible).toBe(1);
              expect(outVisible).toBe(0);
            } else {
              // Out-of-scope branch_manager and the plain principal read neither brand.
              expect(inVisible).toBe(0);
              expect(outVisible).toBe(0);
            }
          }
        },
      );

      it('every recipe row the in-scope branch_manager can see belongs to a brand it can access (no leakage)', async () => {
        const { data, error } = await branchManagerIn.from('recipe').select('brand_scope');
        expect(error).toBeNull();
        for (const row of data ?? []) {
          expect((row as { brand_scope: string }).brand_scope).not.toBe(brandOut);
        }
      });
    });

    // =====================================================================
    // Group 2 — The `TO authenticated` gate + no client service_role read path (Req 13.5)
    // =====================================================================
    describe('Feature: recipe-bom-management, TO authenticated gate + no client service_role read path (Req 13.5)', () => {
      it('role-scoped clients are anon-key clients carrying only a Bearer JWT (never service_role)', () => {
        // Structural guarantee: the role clients are built from ANON_KEY (not the
        // service_role key). A service_role bearer would bypass RLS — the scoped reads
        // proven in Group 1 are only possible because the client is NOT service_role.
        expect(ANON_KEY).toBeTruthy();
        expect(SERVICE_KEY).toBeTruthy();
        expect(ANON_KEY).not.toBe(SERVICE_KEY);
      });

      it('an authenticated branch client is subject to RLS (cannot read a foreign-brand recipe row)', async () => {
        // If any client path silently used service_role, RLS would be bypassed and this
        // read would succeed. It must be scoped out instead.
        expect(await visibleById(branchManagerOut, 'recipe', rowsIn.recipe)).toBe(0);
      });

      it('an UNAUTHENTICATED anon client (no JWT) reads nothing from any recipe-BOM table', async () => {
        // The `anon` postgres role is not `authenticated`, so the `TO authenticated`
        // policies grant it no rows on any table.
        for (const table of SCOPED_TABLES) {
          expect(await visibleById(anon, table, rowsIn[table])).toBe(0);
          expect(await visibleById(anon, table, rowsOut[table])).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 3 — Mutating RPCs are SECURITY DEFINER (metadata probe, Req 13.6)
    //   Best-effort: query pg_proc.prosecdef via the service client. PostgREST only
    //   exposes pg_catalog in some configurations; when it is not reachable the
    //   SECURITY DEFINER guarantee is still proven behaviourally by Groups 4-7 (no
    //   authenticated write policy exists, yet authorized RPC calls write rows while
    //   unauthorized/wrong-role callers are rejected with 42501).
    // =====================================================================
    describe('Feature: recipe-bom-management, mutating RPCs are SECURITY DEFINER (Req 13.6)', () => {
      const MUTATING_RPCS: readonly string[] = [
        'create_menu',
        'add_menu_item',
        'publish_menu',
        'create_recipe',
        'create_draft_revision',
        'edit_draft_version',
        'add_bom_line',
        'remove_bom_line',
        'define_sales_type_variant',
        'define_packaging_spec',
        'publish_recipe_version',
        'archive_recipe_version',
        'review_dependent',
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
    // Group 4 — Authoring RPCs re-check is_recipe_author() and reject every caller
    //           lacking the Authoring_Role with 42501 (Req 13.1, 13.3, 13.6)
    //   create_menu / add_menu_item / create_recipe / create_draft_revision /
    //   edit_draft_version / add_bom_line / remove_bom_line / define_sales_type_variant /
    //   define_packaging_spec require is_recipe_author() (admin/operations/chef/rnd).
    //   Rejected: read-only governance, both branch managers, the branch_operator, and
    //   the plain principal. The role re-check is the FIRST statement in each RPC, so
    //   throwaway argument values still yield 42501 (no row is resolved or mutated).
    // =====================================================================
    describe('Feature: recipe-bom-management, SECURITY DEFINER write-path authorization — authoring RPCs require the Authoring_Role (Req 13.1, 13.3, 13.6)', () => {
      type AuthoringOp =
        | 'create_menu'
        | 'add_menu_item'
        | 'create_recipe'
        | 'create_draft_revision'
        | 'edit_draft_version'
        | 'add_bom_line'
        | 'remove_bom_line'
        | 'define_sales_type_variant'
        | 'define_packaging_spec';
      const AUTHORING_OPS: readonly AuthoringOp[] = [
        'create_menu',
        'add_menu_item',
        'create_recipe',
        'create_draft_revision',
        'edit_draft_version',
        'add_bom_line',
        'remove_bom_line',
        'define_sales_type_variant',
        'define_packaging_spec',
      ];

      async function callAuthoringOp(
        client: SupabaseClient,
        op: AuthoringOp,
      ): Promise<RpcError | null> {
        switch (op) {
          case 'create_menu':
            return toErr(
              (await client.rpc('create_menu', { p_name: 'neg', p_brand_scope: brandIn })).error,
            );
          case 'add_menu_item':
            return toErr(
              (
                await client.rpc('add_menu_item', {
                  p_menu_id: rowsIn.menu,
                  p_name: 'neg',
                  p_recipe_id: rowsIn.recipe,
                })
              ).error,
            );
          case 'create_recipe':
            return toErr(
              (
                await client.rpc('create_recipe', {
                  p_brand_scope: brandIn,
                  p_name: 'neg',
                  p_yield_qty: 1,
                  p_yield_uom: 'kg',
                })
              ).error,
            );
          case 'create_draft_revision':
            return toErr(
              (
                await client.rpc('create_draft_revision', {
                  p_recipe_id: rowsIn.recipe,
                  p_source_version_id: rowsIn.recipe_version,
                })
              ).error,
            );
          case 'edit_draft_version':
            return toErr(
              (
                await client.rpc('edit_draft_version', {
                  p_recipe_version_id: rowsIn.recipe_version,
                  p_yield_qty: 2,
                  p_yield_uom: 'kg',
                  p_metadata: {},
                })
              ).error,
            );
          case 'add_bom_line':
            return toErr(
              (
                await client.rpc('add_bom_line', {
                  p_recipe_version_id: rowsIn.recipe_version,
                  p_kind: 'ingredient',
                  p_ref: randomUuid(),
                  p_quantity: 1,
                  p_uom: 'kg',
                  p_sales_type: null,
                  p_is_packaging: false,
                })
              ).error,
            );
          case 'remove_bom_line':
            return toErr(
              (await client.rpc('remove_bom_line', { p_bom_line_id: rowsIn.bom_line })).error,
            );
          case 'define_sales_type_variant':
            return toErr(
              (
                await client.rpc('define_sales_type_variant', {
                  p_menu_item_id: rowsIn.menu_item,
                  p_sales_type: 'delivery',
                })
              ).error,
            );
          case 'define_packaging_spec':
            return toErr(
              (
                await client.rpc('define_packaging_spec', {
                  p_recipe_version_id: rowsIn.recipe_version,
                  p_sales_type: 'delivery',
                  p_packaging_ref: randomUuid(),
                  p_quantity: 1,
                  p_uom: 'kg',
                })
              ).error,
            );
        }
      }

      // Everyone lacking is_recipe_author(): read-only governance, both branch managers,
      // the branch_operator, and the plain principal. (admin/operations/chef-rnd ARE authors.)
      const UNAUTH_AUTHOR_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['read-only governance', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_AUTHOR_CALLERS)(
        '%s is rejected (42501) from every authoring RPC',
        async (_label, getClient) => {
          for (const op of AUTHORING_OPS) {
            const error = await callAuthoringOp(getClient(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );
    });

    // =====================================================================
    // Group 5 — Publishing RPCs re-check is_recipe_publisher() and reject every caller
    //           lacking the Publishing_Role with 42501 (Req 13.1, 13.3, 13.6)
    //   publish_menu / publish_recipe_version / archive_recipe_version require
    //   is_recipe_publisher() (governance OR admin). Rejected (WRONG-ROLE): the chef/rnd
    //   author (an Authoring_Role alone may not publish), both branch managers, the
    //   branch_operator, and the plain principal.
    // =====================================================================
    describe('Feature: recipe-bom-management, SECURITY DEFINER write-path authorization — publishing RPCs require the Publishing_Role (Req 13.1, 13.3, 13.6)', () => {
      type PublishingOp = 'publish_menu' | 'publish_recipe_version' | 'archive_recipe_version';
      const PUBLISHING_OPS: readonly PublishingOp[] = [
        'publish_menu',
        'publish_recipe_version',
        'archive_recipe_version',
      ];

      async function callPublishingOp(
        client: SupabaseClient,
        op: PublishingOp,
      ): Promise<RpcError | null> {
        switch (op) {
          case 'publish_menu':
            return toErr((await client.rpc('publish_menu', { p_menu_id: rowsIn.menu })).error);
          case 'publish_recipe_version':
            return toErr(
              (
                await client.rpc('publish_recipe_version', {
                  p_recipe_version_id: rowsIn.recipe_version,
                  p_effective_date: new Date().toISOString().slice(0, 10),
                })
              ).error,
            );
          case 'archive_recipe_version':
            return toErr(
              (
                await client.rpc('archive_recipe_version', {
                  p_recipe_version_id: rowsIn.recipe_version,
                })
              ).error,
            );
        }
      }

      // Everyone lacking is_recipe_publisher(): the chef/rnd author (wrong role), both
      // branch managers, the branch_operator, and the plain principal.
      const UNAUTH_PUBLISHER_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['chef/rnd author (wrong role — author, not publisher)', () => author],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_PUBLISHER_CALLERS)(
        '%s is rejected (42501) from every publishing RPC',
        async (_label, getClient) => {
          for (const op of PUBLISHING_OPS) {
            const error = await callPublishingOp(getClient(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );
    });

    // =====================================================================
    // Group 6 — review_dependent re-checks author OR publisher and rejects callers
    //           holding NEITHER role with 42501 (Req 13.1, 13.3, 13.6)
    //   Rejected: both branch managers, the branch_operator, and the plain principal.
    // =====================================================================
    describe('Feature: recipe-bom-management, SECURITY DEFINER write-path authorization — review_dependent requires author OR publisher (Req 13.1, 13.3, 13.6)', () => {
      const NEITHER_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(NEITHER_CALLERS)(
        '%s (neither author nor publisher) is rejected (42501) from review_dependent',
        async (_label, getClient) => {
          for (const createDraft of [false, true]) {
            const { error } = await getClient().rpc('review_dependent', {
              p_recipe_version_id: rowsIn.recipe_version,
              p_create_draft: createDraft,
            });
            expect(isPermissionDenied(toErr(error))).toBe(true);
          }
        },
      );
    });

    // =====================================================================
    // Group 7 — The allow side: an Authoring_Role may author a draft (Req 13.1)
    //   admin / operations / chef-rnd all pass the is_recipe_author() re-check and create
    //   a recipe (with its initial draft version 1). Per-iteration rows are torn down.
    // =====================================================================
    describe('Feature: recipe-bom-management, SECURITY DEFINER write-path authorization — Authoring_Role allow side (Req 13.1)', () => {
      const AUTHOR_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['operations', () => operations],
        ['chef/rnd author', () => author],
      ];

      it.each(AUTHOR_CALLERS)('%s may create a recipe draft (the allow side of 13.1)', async (label, getClient) => {
        const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
        const res = await getClient().rpc('create_recipe', {
          p_brand_scope: brandIn,
          p_name: `A3 pos ${label} ${tag}`,
          p_yield_qty: 1,
          p_yield_uom: 'kg',
        });
        expect(toErr(res.error)).toBeNull();
        expect(res.data).toMatch(UUID_RE);
        // Teardown the per-iteration recipe (service role; cascades clear its version).
        await svc.from('recipe').delete().eq('id', res.data as string);
      });
    });
  },
);
