// src/features/recipe-bom-management/__tests__/integration/explosion.integration.test.ts
// -----------------------------------------------------------------------------
// Env-gated INTEGRATION tests for the Recipe / BOM Management (A3) explosion read
// surface, exercised against a REAL Supabase instance with the A3 migration surface
// (20260607000000-13) applied on top of A1 + C12 + forecasting + ordering + autonomy.
// (Feature: recipe-bom-management — task 21.2)
//
// **Validates: Requirements 6.3, 6.5, 6.6, 6.7, 8.2, 10.5, 11.1, 11.4, 11.5, 14.6**
//   - explode_recipe_version / explode_recipe resolve each Sub_Recipe to its CURRENT
//     Active_Published_Version (Req 10.5, 11.1).
//   - multi-level roll-up with identity UOM conversion sums a leaf's contributions
//     across EVERY path into a single base-UOM total (Req 6.3).
//   - the explosion traverses the FULL BOM and accumulates ALL missing-conversion
//     errors into a SINGLE explosion_failed with NO leaves / NO partial result
//     (Req 6.5, 6.6).
//   - the Explosion_Contract exposes leaf quantities (ingredient_ref + quantity +
//     base_uom + allergen rollup) sufficient to supersede the minimal
//     `recipe_ingredient` seam AI Predictive Ordering / A14 previously relied on
//     (Req 8.2, 11.5), and persists / emits NO monetary cost (Req 6.7, 11.4).
//   - on an A2-unresolvable leaf the explosion FAILS CLOSED without fabricating A2
//     master data (Req 14.6) — consistent with the a2-outage property test.
//
// -----------------------------------------------------------------------------
// INTEGRATION-SEAM REALITY (what is OBSERVABLE in this database)
// -----------------------------------------------------------------------------
// Per the shipped explosion RPC (20260607000010_recipe_rpc_explode.sql) and the
// design's "A2 / A1 / R-02 / C7 Boundary in Tests" note, this DB carries a MINIMAL A2
// surface: public.ingredient (id, ingredient_code, name, base_unit, is_ccp). There is
// NO A2 ConversionRule registry (a leaf UOM is provably convertible ONLY as an IDENTITY
// match to the ingredient base_unit), NO A2 allergen declaration source (every reached
// leaf's allergens are [] and allergen_complete = false), and NO standalone C7
// read-model cache service — the A2 surface IS the local public.ingredient table read
// directly under the caller's RLS. The "serve-from-C7" branch of the outage fallback is
// therefore an upgrade point; the half of Req 14.6 observable here is the FAIL-CLOSED,
// never-fabricate behaviour: an A2-unresolvable leaf yields explosion_failed with only
// missing_conversion errors and the A2 ingredient row count is unchanged.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// This file mirrors the sibling DB suites (single-active-propagation.property.test.ts,
// a2-outage.property.test.ts): it drives a REAL Supabase instance through a privileged
// admin (governance) JWT, provisions its OWN company + active A1 location + A2
// ingredient rows, and tears them down afterwards. The A2-unresolvable BOM lines that
// drive the fail-closed path cannot be created through add_bom_line (the conjunctive
// validity guard rejects a non-convertible UOM / unknown ingredient at write time), so
// they are SEEDED DIRECTLY via the service-role client (RLS-bypassing fixture writes),
// exactly as a2-outage does.
//
// The suite is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the admin JWT are present, so the
// default `npm test` / CI run without a database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT (required — the suite skips unless present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_recipe_author() = true AND
//       is_recipe_publisher() = true AND is_governance_role() = true. A single admin
//       caller can create recipes + BOM lines, publish / archive versions, and read +
//       explode every brand under RLS — which is all these integration scenarios need.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations:
//        supabase start
//        supabase db reset
//   2. Mint an admin JWT (app_metadata.roles=['admin']).
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//   4. Run just this file (no watch):
//        npx vitest run src/features/recipe-bom-management/__tests__/integration/explosion.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or the admin
// JWT / connection env is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The admin JWT plus the connection env are required — partial configuration skips the
// whole suite (clean skip, exit 0).
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture writes. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type SalesType = 'dine_in' | 'delivery' | 'takeaway';

// Process-unique stamp so provisioned sites/companies/recipes never collide between runs
// against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

let nameSeq = 0;
/** A process-unique suffix for recipe / ingredient names + codes. */
function nextSuffix(): string {
  nameSeq += 1;
  return `${RUN_STAMP}-${String(nameSeq).padStart(5, '0')}`;
}

/** UTC midnight + offsetDays, formatted as a Postgres `date` literal (YYYY-MM-DD). */
function dateStr(offsetDays: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const TODAY = (): string => dateStr(0);

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

// The Explosion_Contract jsonb shape returned by explode_recipe_version / explode_recipe.
interface ExplosionLeaf {
  ingredient_ref: string;
  quantity: number;
  base_uom: string;
  allergens: string[];
  source_paths: string[][];
}
interface ExplosionResult {
  outcome: 'explosion_ok' | 'explosion_failed';
  recipe_version_id: string | null;
  sales_type: SalesType;
  leaves?: ExplosionLeaf[];
  allergen_rollup?: string[];
  allergen_complete?: boolean;
  unresolved_ingredients?: string[];
  errors?: Array<{ kind: string; detail?: { ingredientRef?: string }; subRecipeId?: string }>;
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'recipe-bom-management — explosion + error-accumulation (DB integration)',
  () => {
    const admin = DB_READY
      ? makeJwtClient(ADMIN_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // Company owning the provisioned active location; its company_id is the Brand_Scope
    // passed to create_recipe (validated against public.get_active_site_codes()).
    let companyId = '';
    let createdCompany = false;
    // A1 location format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$: the leading segment MUST be
    // EXACTLY three uppercase A–Z letters (no digits), so the prefix is "AXX" — the
    // run-unique stamp lives in the alphanumeric middle segment.
    const siteIn = `AXX-${RUN_STAMP}-01`;
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    // Recipes seeded directly via service (fail-closed scenarios), cleaned up on teardown.
    const seededRecipeIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (verbatim pattern from the sibling DB suites)
    // -----------------------------------------------------------------------

    async function ensureCompanyAndSite(): Promise<void> {
      const { data: existing, error: findErr } = await svc
        .from('locations')
        .select('id, company_id')
        .eq('site_code', siteIn)
        .maybeSingle();
      if (findErr) throw new Error(`lookup location failed: ${findErr.message}`);
      if (existing) {
        companyId = existing.company_id as string;
        return;
      }
      const { data: companyData, error: companyErr } = await svc
        .from('companies')
        .insert({
          company_name: `A3X Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'recipe-bom-a3x@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;
      createdCompany = true;

      const { data: locData, error: locErr } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `A3X ${siteIn}`,
          site_code: siteIn,
          location_type: 'central_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (locErr || !locData) {
        throw new Error(`failed to provision location: ${locErr?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(locData.id as string);
    }

    /** Create an A2 ingredient with a given base unit; returns its id (tracked for teardown). */
    async function createIngredient(baseUnit: string): Promise<string> {
      const suffix = nextSuffix();
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: `A3X-ING-${suffix}`,
          name: `A3X ingredient ${suffix}`,
          base_unit: baseUnit,
          is_ccp: false,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to create ingredient: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      createdIngredientIds.push(id);
      return id;
    }

    // -----------------------------------------------------------------------
    // RPC + service helpers
    // -----------------------------------------------------------------------

    /** create_recipe → recipe id (admin = Authoring_Role). */
    async function createRecipe(yieldQty: number, yieldUom: string): Promise<string> {
      const { data, error } = await admin.rpc('create_recipe', {
        p_brand_scope: companyId,
        p_name: `A3X recipe ${nextSuffix()}`,
        p_yield_qty: yieldQty,
        p_yield_uom: yieldUom,
      });
      if (error || typeof data !== 'string') {
        throw new Error(`create_recipe failed: ${error?.message ?? 'no id'}`);
      }
      return data;
    }

    /** The recipe's current draft version id (there is at most one open draft). */
    async function draftVersionId(recipeId: string): Promise<string> {
      const { data, error } = await svc
        .from('recipe_version')
        .select('id')
        .eq('recipe_id', recipeId)
        .eq('status', 'draft')
        .maybeSingle();
      if (error || !data) {
        throw new Error(`draft version lookup failed: ${error?.message ?? 'none'}`);
      }
      return data.id as string;
    }

    /** create_draft_revision → new draft version id. */
    async function createDraftRevision(recipeId: string, sourceVersionId: string): Promise<string> {
      const { data, error } = await admin.rpc('create_draft_revision', {
        p_recipe_id: recipeId,
        p_source_version_id: sourceVersionId,
      });
      if (error || typeof data !== 'string') {
        throw new Error(`create_draft_revision failed: ${error?.message ?? 'no id'}`);
      }
      return data;
    }

    /** add_bom_line (admin = Authoring_Role). */
    async function addBomLine(
      versionId: string,
      kind: 'ingredient' | 'sub_recipe',
      ref: string,
      quantity: number,
      uom: string,
      salesType: SalesType | null,
    ): Promise<void> {
      const { error } = await admin.rpc('add_bom_line', {
        p_recipe_version_id: versionId,
        p_kind: kind,
        p_ref: ref,
        p_quantity: quantity,
        p_uom: uom,
        p_sales_type: salesType,
        p_is_packaging: false,
      });
      if (error) throw new Error(`add_bom_line failed: ${error.message}`);
    }

    /**
     * The publish readiness gate reads recipe_version.r02_ready + .allergen_complete via
     * its seam resolvers. Set both true out-of-band (operator-set, exactly as the seam
     * resolvers document) so the publish under test is gated only on dating logic.
     */
    async function markReady(versionId: string): Promise<void> {
      const { error } = await svc
        .from('recipe_version')
        .update({ r02_ready: true, allergen_complete: true })
        .eq('id', versionId);
      if (error) throw new Error(`markReady failed: ${error.message}`);
    }

    /** publish_recipe_version with an effective date; returns the RPC error (if any). */
    async function publish(versionId: string, effectiveDate: string): Promise<RpcError | null> {
      const { error } = await admin.rpc('publish_recipe_version', {
        p_recipe_version_id: versionId,
        p_effective_date: effectiveDate,
      });
      return toErr(error);
    }

    /** Simulate that a published version took effect `daysAgo` ago (window stays open). */
    async function backdate(versionId: string, daysAgo: number): Promise<void> {
      const { error } = await svc
        .from('recipe_version')
        .update({ effective_date: dateStr(-daysAgo) })
        .eq('id', versionId);
      if (error) throw new Error(`backdate failed: ${error.message}`);
    }

    /** explode_recipe_version → parsed Explosion_Contract. */
    async function explodeVersion(versionId: string, salesType: SalesType): Promise<ExplosionResult> {
      const { data, error } = await admin.rpc('explode_recipe_version', {
        p_recipe_version_id: versionId,
        p_sales_type: salesType,
      });
      if (error || !data) throw new Error(`explode_recipe_version failed: ${error?.message ?? 'none'}`);
      return data as ExplosionResult;
    }

    /** explode_recipe (convenience: resolves the recipe's Active_Published_Version). */
    async function explodeRecipe(recipeId: string, salesType: SalesType): Promise<ExplosionResult> {
      const { data, error } = await admin.rpc('explode_recipe', {
        p_recipe_id: recipeId,
        p_sales_type: salesType,
      });
      if (error || !data) throw new Error(`explode_recipe failed: ${error?.message ?? 'none'}`);
      return data as ExplosionResult;
    }

    /** Flatten the set of recipe_version ids appearing in any leaf source path. */
    function pathVersionIds(result: ExplosionResult): Set<string> {
      const ids = new Set<string>();
      for (const leaf of result.leaves ?? []) {
        for (const path of leaf.source_paths ?? []) {
          for (const vid of path) ids.add(vid);
        }
      }
      return ids;
    }

    /** Current row count of the A2 ingredient master (the A2 surface in this DB). */
    async function countIngredients(): Promise<number> {
      const { count, error } = await svc
        .from('ingredient')
        .select('id', { count: 'exact', head: true });
      if (error) throw new Error(`count ingredient failed: ${error.message}`);
      return count ?? 0;
    }

    /** Seed a recipe + one draft recipe_version directly (bypassing the RPC flow). */
    async function seedDraftVersion(tag: string): Promise<string> {
      const { data: recipe, error: rErr } = await svc
        .from('recipe')
        .insert({
          brand_scope: companyId,
          name: `A3X-SEED-${RUN_STAMP}-${tag}`,
          created_by: 'explosion-integration-test',
        })
        .select('id')
        .single();
      if (rErr || !recipe) throw new Error(`seed recipe failed: ${rErr?.message ?? 'unknown'}`);
      seededRecipeIds.push(recipe.id as string);

      const { data: version, error: vErr } = await svc
        .from('recipe_version')
        .insert({
          recipe_id: recipe.id,
          version_number: 1,
          status: 'draft',
          yield_qty: 1,
          yield_uom: 'unit',
          created_by: 'explosion-integration-test',
        })
        .select('id')
        .single();
      if (vErr || !version) throw new Error(`seed recipe_version failed: ${vErr?.message ?? 'unknown'}`);
      return version.id as string;
    }

    /** Seed A2-unresolvable ingredient BOM lines directly (bypassing add_bom_line's guard). */
    async function seedBadLines(
      versionId: string,
      lines: Array<{ ingredientRef: string; uom: string; quantity: number }>,
    ): Promise<void> {
      const rows = lines.map((l) => ({
        recipe_version_id: versionId,
        component_kind: 'ingredient' as const,
        ingredient_ref: l.ingredientRef,
        sub_recipe_id: null,
        quantity: l.quantity,
        uom: l.uom,
        sales_type: null,
        is_packaging: false,
      }));
      const { error } = await svc.from('bom_line').insert(rows);
      if (error) throw new Error(`seed bom_line failed: ${error.message}`);
    }

    /** Delete recipes in reverse creation order so sub_recipe FKs are never RESTRICTed. */
    async function deleteRecipes(recipeIdsInCreationOrder: string[]): Promise<void> {
      for (const id of [...recipeIdsInCreationOrder].reverse()) {
        const { error } = await svc.from('recipe').delete().eq('id', id);
        if (error) throw new Error(`delete recipe ${id} failed: ${error.message}`);
      }
    }

    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureCompanyAndSite();
    }, 60_000);

    afterAll(async () => {
      if (!DB_READY) return;
      // recipe_audit_log is append-only (DB trigger) — its rows are intentionally left.
      if (seededRecipeIds.length > 0) {
        await svc.from('recipe').delete().in('id', seededRecipeIds);
      }
      if (createdIngredientIds.length > 0) {
        await svc.from('ingredient').delete().in('id', createdIngredientIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompany && companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    }, 60_000);

    // =====================================================================
    // 1. explode_recipe_version / explode_recipe resolve each sub-recipe to its
    //    CURRENT Active_Published_Version (Req 10.5, 11.1).
    // =====================================================================
    it('resolves each sub-recipe to its current Active_Published_Version (version + recipe RPC)', async () => {
      const salesType: SalesType = 'dine_in';
      const today = TODAY();
      const ing = await createIngredient('kg');
      // Creation order matters for FK-safe teardown: S (leaf sub) → M (mid) → T (top).
      const created: string[] = [];
      try {
        // S: leaf sub-recipe; publish v1, backdate so it is active with an open window.
        const sRecipe = await createRecipe(1, 'kg');
        created.push(sRecipe);
        const sV1 = await draftVersionId(sRecipe);
        await addBomLine(sV1, 'ingredient', ing, 2, 'kg', null);
        await markReady(sV1);
        expect(await publish(sV1, today)).toBeNull();
        await backdate(sV1, 1);

        // M: references S (direct dependent of S).
        const mRecipe = await createRecipe(1, 'kg');
        created.push(mRecipe);
        const mV1 = await draftVersionId(mRecipe);
        await addBomLine(mV1, 'sub_recipe', sRecipe, 1, 'kg', null);
        await markReady(mV1);
        expect(await publish(mV1, today)).toBeNull();

        // T: references M (transitive dependent of S).
        const tRecipe = await createRecipe(1, 'kg');
        created.push(tRecipe);
        const tV1 = await draftVersionId(tRecipe);
        await addBomLine(tV1, 'sub_recipe', mRecipe, 1, 'kg', null);
        await markReady(tV1);
        expect(await publish(tV1, today)).toBeNull();

        // Publish a NEW active version of S (forward supersede today).
        const sV2 = await createDraftRevision(sRecipe, sV1);
        await markReady(sV2);
        expect(await publish(sV2, today)).toBeNull();

        // (Req 10.5) A fresh explosion of T resolves S to its CURRENT active S_v2,
        // not the archived S_v1, traversing T → M → S.
        const byVersion = await explodeVersion(tV1, salesType);
        expect(byVersion.outcome).toBe('explosion_ok');
        const vIds = pathVersionIds(byVersion);
        expect(vIds.has(sV2)).toBe(true);
        expect(vIds.has(sV1)).toBe(false);
        expect(vIds.has(tV1)).toBe(true);
        expect(vIds.has(mV1)).toBe(true);

        // (Req 11.1) explode_recipe resolves T's own Active_Published_Version and
        // delegates to the same traversal, producing the same resolution.
        const byRecipe = await explodeRecipe(tRecipe, salesType);
        expect(byRecipe.outcome).toBe('explosion_ok');
        expect(byRecipe.recipe_version_id).toBe(tV1);
        const rIds = pathVersionIds(byRecipe);
        expect(rIds.has(sV2)).toBe(true);
        expect(rIds.has(sV1)).toBe(false);
      } finally {
        await deleteRecipes(created);
        await svc.from('ingredient').delete().eq('id', ing);
      }
    }, 120_000);

    // =====================================================================
    // 2. multi-level roll-up with identity UOM conversion sums a leaf's contributions
    //    across EVERY path (Req 6.3); the contract exposes leaf quantities sufficient
    //    to supersede the recipe_ingredient seam (Req 8.2, 11.5) and persists NO
    //    monetary cost (Req 6.7, 11.4).
    // =====================================================================
    it('rolls a diamond-reached leaf up across paths and emits a cost-free, seam-superseding contract', async () => {
      const salesType: SalesType = 'dine_in';
      const today = TODAY();
      const ing = await createIngredient('kg');
      const before = await countIngredients();
      // Diamond: T → M → S and T → N → S, so `ing` is reached via two distinct paths.
      // Creation order for FK-safe teardown: S → M → N → T.
      const created: string[] = [];
      const sQty = 2; // ing per S
      const mQty = 3; // S per M
      const nQty = 4; // S per N
      try {
        const sRecipe = await createRecipe(1, 'kg');
        created.push(sRecipe);
        const sV1 = await draftVersionId(sRecipe);
        await addBomLine(sV1, 'ingredient', ing, sQty, 'kg', null);
        await markReady(sV1);
        expect(await publish(sV1, today)).toBeNull();
        await backdate(sV1, 1);

        const mRecipe = await createRecipe(1, 'kg');
        created.push(mRecipe);
        const mV1 = await draftVersionId(mRecipe);
        await addBomLine(mV1, 'sub_recipe', sRecipe, mQty, 'kg', null);
        await markReady(mV1);
        expect(await publish(mV1, today)).toBeNull();
        await backdate(mV1, 1);

        const nRecipe = await createRecipe(1, 'kg');
        created.push(nRecipe);
        const nV1 = await draftVersionId(nRecipe);
        await addBomLine(nV1, 'sub_recipe', sRecipe, nQty, 'kg', null);
        await markReady(nV1);
        expect(await publish(nV1, today)).toBeNull();
        await backdate(nV1, 1);

        const tRecipe = await createRecipe(1, 'kg');
        created.push(tRecipe);
        const tV1 = await draftVersionId(tRecipe);
        await addBomLine(tV1, 'sub_recipe', mRecipe, 1, 'kg', null);
        await addBomLine(tV1, 'sub_recipe', nRecipe, 1, 'kg', null);
        await markReady(tV1);
        expect(await publish(tV1, today)).toBeNull();

        const result = await explodeVersion(tV1, salesType);
        expect(result.outcome).toBe('explosion_ok');
        const leaves = result.leaves ?? [];
        // Exactly one leaf (the shared ingredient), reached via both M and N paths.
        expect(leaves.length).toBe(1);
        const leaf = leaves[0];
        expect(leaf.ingredient_ref).toBe(ing);

        // (Req 6.3) Quantity_Rollup: contributions across EVERY path sum into a single
        // base-UOM total. T→M→S contributes sQty*mQty; T→N→S contributes sQty*nQty.
        expect(leaf.quantity).toBeCloseTo(sQty * (mQty + nQty), 9);
        expect(leaf.base_uom).toBe('kg');
        // The leaf really was reached through two distinct source paths.
        expect(leaf.source_paths.length).toBe(2);

        // (Req 8.2, 11.5) The contract carries the ingredient identifier, the rolled-up
        // quantity, the base UOM, and an allergen rollup — sufficient leaf demand to
        // supersede the minimal recipe_ingredient seam.
        expect(typeof leaf.ingredient_ref).toBe('string');
        expect(typeof leaf.quantity).toBe('number');
        expect(typeof leaf.base_uom).toBe('string');
        expect(Array.isArray(leaf.allergens)).toBe(true);
        expect(Array.isArray(result.allergen_rollup)).toBe(true);

        // (Req 6.7, 11.4) NO monetary cost anywhere in the contract or its leaves.
        expect(leaf).not.toHaveProperty('cost');
        expect(leaf).not.toHaveProperty('price');
        expect(leaf).not.toHaveProperty('supplier');
        expect(result).not.toHaveProperty('cost');
        expect(result).not.toHaveProperty('total_cost');
        expect(JSON.stringify(result).toLowerCase()).not.toContain('"cost"');
        expect(JSON.stringify(result).toLowerCase()).not.toContain('"price"');

        // (Req 6.6 / 11.4) The explosion persists nothing: A2 master row count unchanged.
        expect(await countIngredients()).toBe(before);
      } finally {
        await deleteRecipes(created);
        await svc.from('ingredient').delete().eq('id', ing);
      }
    }, 120_000);

    // =====================================================================
    // 3. The explosion traverses the FULL BOM and accumulates ALL missing-conversion
    //    errors into a SINGLE explosion_failed with NO leaves / NO partial result
    //    (Req 6.5, 6.6). The non-convertible lines are seeded via the service role
    //    because add_bom_line rejects them at write time.
    // =====================================================================
    it('accumulates ALL missing-conversion errors into one explosion_failed with no partial result', async () => {
      const salesType: SalesType = 'dine_in';
      // A real ingredient whose base unit is a token disjoint from every seeded UOM, so
      // an identity match (the only provable conversion in this DB) can never happen.
      const realIng = await createIngredient('kgbase');
      const versionId = await seedDraftVersion('multi-bad');

      // Several distinct non-convertible lines: the real ingredient under three distinct
      // non-identity UOMs. conv_err is DISTINCT on (ingredient_ref, uom, base_unit,
      // version_id), so three distinct UOMs ⇒ three distinct accumulated errors.
      const badUoms = ['g', 'l', 'ml'];
      await seedBadLines(
        versionId,
        badUoms.map((uom, i) => ({ ingredientRef: realIng, uom, quantity: i + 1 })),
      );

      const result = await explodeVersion(versionId, salesType);

      // (Req 6.6) FAIL HARD: explosion_failed, never a partial explosion_ok.
      expect(result.outcome).toBe('explosion_failed');
      // (Req 6.6) NO partial result: a failed explosion carries no leaves.
      expect(result.leaves).toBeUndefined();
      expect(result).not.toHaveProperty('leaves');

      // (Req 6.5) The FULL BOM was traversed and EVERY conversion error accumulated into
      // a single response — one missing_conversion per distinct non-convertible leaf.
      expect(Array.isArray(result.errors)).toBe(true);
      const errors = result.errors ?? [];
      for (const e of errors) expect(e.kind).toBe('missing_conversion');
      expect(errors.filter((e) => e.kind === 'missing_conversion').length).toBe(badUoms.length);
    }, 120_000);

    // =====================================================================
    // 4. On an A2-unresolvable leaf (ingredient ABSENT from public.ingredient) the
    //    explosion FAILS CLOSED with only missing_conversion errors and NEVER
    //    fabricates A2 master data (Req 14.6) — consistent with the a2-outage property.
    // =====================================================================
    it('fails closed on an A2-unresolvable leaf without fabricating A2 master data', async () => {
      const salesType: SalesType = 'dine_in';
      const versionId = await seedDraftVersion('a2-absent');
      // An ingredient_ref that is NOT present in public.ingredient (A2 cannot satisfy it).
      const absentRef = crypto.randomUUID();
      await seedBadLines(versionId, [{ ingredientRef: absentRef, uom: 'kg', quantity: 5 }]);

      const before = await countIngredients();
      const result = await explodeVersion(versionId, salesType);
      const after = await countIngredients();

      // FAIL CLOSED: explosion_failed, only missing_conversion errors, no partial leaves.
      expect(result.outcome).toBe('explosion_failed');
      expect(result.leaves).toBeUndefined();
      const errors = result.errors ?? [];
      expect(errors.length).toBeGreaterThanOrEqual(1);
      for (const e of errors) expect(e.kind).toBe('missing_conversion');

      // NEVER FABRICATE / COPY A2 master data: the ingredient row count is unchanged.
      expect(after).toBe(before);
    }, 120_000);
  },
);
