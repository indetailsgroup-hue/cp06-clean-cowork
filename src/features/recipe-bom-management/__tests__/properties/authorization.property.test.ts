// src/features/recipe-bom-management/__tests__/properties/authorization.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Recipe / BOM Management (A3) authorization + RLS scope.
// (Feature: recipe-bom-management / Property 9 — privileged writes + RLS read scope)
//
// **Validates: Requirements 13.1, 13.3, 13.4, 13.6**
//   - Property 9: Authorization — privileged writes and RLS read scope
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 9 describes DATABASE access-control behaviour evaluated against the
// *authenticated caller's JWT claims*, in two layers:
//
//   * Write-path authorization lives inside the SECURITY DEFINER mutation RPCs,
//     which re-check the caller FIRST (before any not-found / validation work) and
//     reject with SQLSTATE 42501 (Req 13.1, 13.3, 13.6):
//       - Authoring ops require public.is_recipe_author()
//         = has_any_app_role(['admin','operations','chef','rnd']):
//           create_menu, add_menu_item, create_recipe, create_draft_revision,
//           edit_draft_version, add_bom_line, remove_bom_line,
//           define_sales_type_variant, define_packaging_spec.
//       - Publishing ops require public.is_recipe_publisher()
//         = is_governance_role() OR has_any_app_role(['admin']):
//           publish_menu, publish_recipe_version, archive_recipe_version.
//       - review_dependent requires is_recipe_author() OR is_recipe_publisher().
//     Because the role re-check is the FIRST statement in every RPC, an unauthorized
//     caller is rejected with 42501 even when called with throwaway argument values —
//     no row is ever read or mutated.
//
//   * RLS read scope lives at the RLS layer (migration 20260607000002), all gated
//     `to authenticated`, using the UNION predicate
//       public.is_governance_role() OR public.has_brand_site_access(brand_scope)
//     on menu / recipe / recipe_version / bom_line (via owning version->recipe) /
//     sales_type_variant / packaging_spec / allergen_map_cache / recipe_dependency,
//     and `is_governance_role() OR (site_code is not null AND has_site_access(site_code))
//     OR has_brand_site_access(brand_scope)` on recipe_audit_log. This is a UNION:
//     a Governance_Role reads EVERY brand regardless of branch scope; an in-scope
//     branch role reads only the brands whose active sites it can access; an
//     out-of-scope branch role and a plain principal read nothing. governance
//     OVERRIDES branch scope — it is never an intersection. There is NO authenticated
//     INSERT/UPDATE/DELETE policy on any table — every write flows through a
//     SECURITY DEFINER RPC — and no client ever uses service_role for reads
//     (service_role only seeds + tears down). An unauthenticated anon client reads
//     nothing (the `to authenticated` gate).
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-assistant-autonomy-ladder / ai-predictive-ordering authorization suites do — we
// drive a REAL Supabase instance through differently-claimed JWTs.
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
//       roles includes 'admin' → is_recipe_author() = true, is_recipe_publisher() = true,
//       is_governance_role() = true (reads every brand).
//   SUPABASE_INTEGRATION_OPERATIONS_JWT
//       roles includes 'operations' → is_recipe_author() = true, is_recipe_publisher()
//       = true (operations is a governance role), is_governance_role() = true.
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       READ-ONLY-authoring governance: roles includes 'finance' or 'executive_owner'
//       (and NOT admin/operations/chef/rnd) → is_governance_role() = true (reads every
//       brand) and is_recipe_publisher() = true, but is_recipe_author() = FALSE
//       (governance may publish/archive, but may NOT author drafts).
//   SUPABASE_INTEGRATION_AUTHOR_JWT
//       Chef / R&D authoring persona: roles includes 'chef' or 'rnd' (and NOT
//       admin/operations and NOT a governance role) → is_recipe_author() = true but
//       is_recipe_publisher() = FALSE (an Authoring_Role alone may not publish).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       → not an author, not a publisher; reads only the brand(s) whose active sites it
//       can access (the in-scope brand).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT
//       roles: ['branch_manager'], site_codes does NOT include the in-scope test site
//       nor the out-of-scope test brand's site → reads neither test brand; no write authority.
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT
//       roles: ['branch_operator'], site_codes includes the in-scope test site → reads
//       only the in-scope brand; no write authority.
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A "plain" principal: roles empty / no recipe role and no site access → reads
//       nothing and performs no mutation.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the branch_manager / branch_operator (in-scope) JWTs'
//       app_metadata.site_codes claim. Must match the A1 Location format
//       ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g. "BKK-PILOT01-01"). The Location +
//       owning Company for that site are found-or-created by the suite; that Company is
//       the in-scope Brand_Scope.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering +
//      autonomy + recipe-bom):
//        supabase start
//        supabase db reset
//
//   2. Provision the users and mint a JWT for each with the roles/site_codes described
//      above. The in-scope branch JWTs' site_codes claim must contain the value exported
//      as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//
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
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/recipe-bom-management/__tests__/properties/authorization.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT /
// the site_code is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// RPC/SELECT calls. Lightweight caller-matrix scenarios use the 100-run floor; heavy
// per-iteration mutation scenarios use a smaller bound.
const DB_RUNS = 100;
const DB_RUNS_HEAVY = 20;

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
// so Property 9's author-only negative publish/archive assertions need a real chef|rnd
// caller.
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
/** A fresh, valid, out-of-scope site_code (prefix "AXO"); claimed by no in-scope JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  // Leading segment MUST be EXACTLY three uppercase A–Z letters (no digits) per
  // ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$.
  return `AXO-${mid}-01`;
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
  'recipe-bom-management — authorization + RLS read scope (DB properties)',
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

    // Representative readable-row ids per scoped table, per brand.
    type ScopedTable = 'menu' | 'recipe' | 'recipe_version' | 'bom_line' | 'recipe_audit_log';
    const SCOPED_TABLES: readonly ScopedTable[] = [
      'menu',
      'recipe',
      'recipe_version',
      'bom_line',
      'recipe_audit_log',
    ];
    type RowIds = Record<ScopedTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // -----------------------------------------------------------------------
    // Provisioning helpers
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A3 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'recipe-a3@example.test',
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
     * Seed one menu + one recipe (with its initial draft version 1) + one bom_line for a
     * brand, as admin (an Authoring_Role), then capture representative row ids per table.
     * create_recipe / create_menu append recipe_audit_log entries carrying brand_scope, so
     * the audit fixture exists naturally.
     */
    async function seedBrandReadFixtures(brandScope: string): Promise<RowIds> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;

      const menu = await admin.rpc('create_menu', {
        p_name: `A3 menu ${tag}`,
        p_brand_scope: brandScope,
      });
      if (menu.error || typeof menu.data !== 'string') {
        throw new Error(`seed create_menu failed: ${menu.error?.message ?? 'unknown'}`);
      }
      const menuId = menu.data as string;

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

      // The initial draft version 1 created alongside the recipe.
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

      // A single ingredient BOM line on the draft version (service-role seed; the line's
      // content is irrelevant — only its brand scope, via the owning version->recipe, matters).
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

      // A representative audit row for this brand (recipe_created / version_created etc.).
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
        recipe: recipeId,
        recipe_version: versionId,
        bom_line: bomLineId,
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
      // recipe_version / bom_line / menu_item. Then drop the provisioned locations/companies.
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
    // Property 9 (write-path): Authorization
    //   The privileged-mutation RPCs re-check the caller FIRST and reject with 42501:
    //     * Authoring ops require is_recipe_author() (admin/operations/chef/rnd) —
    //       a governance read-only role, both branch roles, and the plain principal
    //       are rejected.
    //     * Publishing ops require is_recipe_publisher() (governance OR admin) — the
    //       chef/rnd author, both branch roles, and the plain principal are rejected.
    //     * review_dependent requires author OR publisher — only the branch roles and
    //       the plain principal are rejected.
    //   Req 13.1, 13.3, 13.6
    // =====================================================================
    describe('Feature: recipe-bom-management, Property 9: Write-path authorization (privileged writes require Authoring_Role / Publishing_Role, else 42501)', () => {
      // ---- authoring operations: require is_recipe_author() ----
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

      // ---- publishing operations: require is_recipe_publisher() ----
      type PublishingOp = 'publish_menu' | 'publish_recipe_version' | 'archive_recipe_version';
      const PUBLISHING_OPS: readonly PublishingOp[] = [
        'publish_menu',
        'publish_recipe_version',
        'archive_recipe_version',
      ];

      // The role re-check is the FIRST statement in every RPC, so throwaway argument
      // values still yield a 42501 for an unauthorized caller (no row is resolved).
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
                  p_menu_item_id: randomUuid(),
                  p_sales_type: 'dine_in',
                })
              ).error,
            );
          case 'define_packaging_spec':
            return toErr(
              (
                await client.rpc('define_packaging_spec', {
                  p_recipe_version_id: rowsIn.recipe_version,
                  p_sales_type: 'dine_in',
                  p_packaging_ref: randomUuid(),
                  p_quantity: 1,
                  p_uom: 'kg',
                })
              ).error,
            );
        }
      }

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

      // Callers lacking is_recipe_author(): governance read-only, both branch managers,
      // the branch operator, and the plain principal. (admin/operations/chef-rnd ARE authors.)
      type NonAuthorCaller =
        | 'governance'
        | 'branchManagerIn'
        | 'branchManagerOut'
        | 'branchOperator'
        | 'principal';
      const nonAuthorClientFor = (c: NonAuthorCaller): SupabaseClient => {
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

      // Callers lacking is_recipe_publisher(): the chef/rnd author, both branch managers,
      // the branch operator, and the plain principal. (admin/operations/governance ARE publishers.)
      type NonPublisherCaller =
        | 'author'
        | 'branchManagerIn'
        | 'branchManagerOut'
        | 'branchOperator'
        | 'principal';
      const nonPublisherClientFor = (c: NonPublisherCaller): SupabaseClient => {
        switch (c) {
          case 'author':
            return author;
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

      // Callers lacking BOTH author and publisher (review_dependent gate): branch roles + principal.
      type NeitherCaller = 'branchManagerIn' | 'branchManagerOut' | 'branchOperator' | 'principal';
      const neitherClientFor = (c: NeitherCaller): SupabaseClient => {
        switch (c) {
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

      it('every authoring RPC rejects a caller lacking the Authoring_Role with 42501', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<NonAuthorCaller>(
              'governance',
              'branchManagerIn',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.constantFrom<AuthoringOp>(...AUTHORING_OPS),
            async (callerKind, op) => {
              const error = await callAuthoringOp(nonAuthorClientFor(callerKind), op);
              expect(isPermissionDenied(error)).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('every publishing RPC rejects a caller lacking the Publishing_Role with 42501', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<NonPublisherCaller>(
              'author',
              'branchManagerIn',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.constantFrom<PublishingOp>(...PUBLISHING_OPS),
            async (callerKind, op) => {
              const error = await callPublishingOp(nonPublisherClientFor(callerKind), op);
              expect(isPermissionDenied(error)).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('review_dependent rejects a caller holding neither the Authoring_Role nor the Publishing_Role with 42501', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<NeitherCaller>(
              'branchManagerIn',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.boolean(),
            async (callerKind, createDraft) => {
              const { error } = await neitherClientFor(callerKind).rpc('review_dependent', {
                p_recipe_version_id: rowsIn.recipe_version,
                p_create_draft: createDraft,
              });
              expect(isPermissionDenied(toErr(error))).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('an Authoring_Role (admin / operations / chef-rnd) may create drafts (the allow side of 13.1)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'admin' | 'operations' | 'author'>('admin', 'operations', 'author'),
            async (authorKind) => {
              const writer =
                authorKind === 'admin' ? admin : authorKind === 'operations' ? operations : author;
              const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
              const res = await writer.rpc('create_recipe', {
                p_brand_scope: brandIn,
                p_name: `A3 pos ${authorKind} ${tag}`,
                p_yield_qty: 1,
                p_yield_uom: 'kg',
              });
              expect(toErr(res.error)).toBeNull();
              expect(res.data).toMatch(UUID_RE);
              // Teardown the per-iteration recipe (service role; cascades clear its version).
              await svc.from('recipe').delete().eq('id', res.data as string);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });

    // =====================================================================
    // Property 9 (read-path): RLS read scope (UNION — governance overrides branch scope)
    //   menu / recipe / recipe_version / bom_line / recipe_audit_log are brand-scoped
    //   via the UNION predicate is_governance_role() OR has_brand_site_access(brand_scope):
    //     * Governance (admin/operations/finance-or-exec) reads EVERY brand.
    //     * In-scope branch roles (branch_manager / branch_operator) read only the brand
    //       whose active sites they can access (the in-scope brand) — never the other.
    //     * The out-of-scope branch_manager and the plain principal read NOTHING.
    //   An unauthenticated anon client reads NOTHING (the `to authenticated` gate), and no
    //   client uses service_role for reads.
    //   Req 13.4
    // =====================================================================
    describe('Feature: recipe-bom-management, Property 9: RLS read scope (reads returned only where governance OR has_brand_site_access — a UNION, never an intersection)', () => {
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

      // Governance roles (admin/operations/finance/executive_owner) read all brands.
      const GOVERNANCE_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
        'admin',
        'operations',
        'governance',
      ]);
      // Callers scoped to the in-scope test brand (branch_manager / branch_operator with
      // site access to the in-scope site).
      const IN_SCOPE_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
        'branchManagerIn',
        'branchOperator',
      ]);

      it('every caller sees brand-scoped menu/recipe/version/bom/audit rows exactly for the brands their claims permit (governance UNION branch-site access)', async () => {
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

              // Governance reads BOTH the in-scope and out-of-scope brand rows (override).
              if (isGovernance) {
                expect(inVisible).toBe(1);
                expect(outVisible).toBe(1);
                return;
              }
              // In-scope branch roles read the in-scope brand only; never the other brand.
              if (isInScope) {
                expect(inVisible).toBe(1);
                expect(outVisible).toBe(0);
                return;
              }
              // Out-of-scope branch_manager and the plain principal read neither brand.
              expect(inVisible).toBe(0);
              expect(outVisible).toBe(0);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('an unauthenticated anon client reads nothing from any recipe-BOM table', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<ScopedTable>(...SCOPED_TABLES),
            async (table) => {
              expect(await visibleById(anon, table, rowsIn[table])).toBe(0);
              expect(await visibleById(anon, table, rowsOut[table])).toBe(0);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });
  },
);
