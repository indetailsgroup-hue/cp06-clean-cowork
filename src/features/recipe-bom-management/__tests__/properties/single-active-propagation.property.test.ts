// src/features/recipe-bom-management/__tests__/properties/single-active-propagation.property.test.ts
// -----------------------------------------------------------------------------
// DB-backed property-based tests for Recipe / BOM Management (A3):
//   * Property 2 : At most one Active_Published_Version per recipe at any instant
//                  (Req 3.1, 3.2, 3.3, 3.4, 3.5, 3.6)
//   * Property 10: Auto-propagation flags dependents without rewriting, explosion
//                  resolves current active (Req 10.1, 10.2, 10.3, 10.5)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour that can only be evaluated against a
// real Postgres/Supabase instance with the A3 migration surface (20260607000000-13)
// applied on top of A1 + C12 + forecasting + ordering:
//
//   * Property 2 is the publish-lifecycle invariant of public.publish_recipe_version:
//     half-open [effective_date, effective_end) windows + the append-only-dating reject
//     guarantee that at most one published version of a recipe covers the current
//     instant, that a forward supersede closes + archives the prior window, and that a
//     future-dated publish leaves the current active version untouched (Req 3.1-3.6).
//
//   * Property 10 is the auto-propagation fan-out of public.flag_dependents_for_review
//     (driven by publish_recipe_version) plus the explosion resolution of
//     public.explode_recipe_version: publishing a new Active_Published_Version of a
//     sub-recipe flags EXACTLY its direct + transitive dependents review_required,
//     never mutates a published dependent's BOM lines, and a fresh explosion resolves
//     each sub-recipe to its CURRENT Active_Published_Version (Req 10.1, 10.2, 10.3, 10.5).
//
// There is no client-side pure function for these properties (the equivalent in-memory
// pure-core properties are P4/P5/P12 over utils/explosion); so — exactly as the sibling
// ai-assistant-autonomy-ladder / ai-predictive-ordering DB property suites and the
// A1/C12 suites do — we drive a REAL Supabase instance through a privileged JWT.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the admin JWT are present, so the
// default `npm test` / CI run without a database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT (required — the suite skips unless present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_recipe_author() = true AND
//       is_recipe_publisher() = true AND is_governance_role() = true. A single admin
//       caller can therefore create recipes + BOM lines (Authoring_Role), publish /
//       archive versions (Publishing_Role), and read every brand under RLS — which is
//       all Properties 2 and 10 require. (The full multi-JWT RLS matrix is exercised by
//       the sibling authorization.property.test.ts, task 19.3.)
//
// The suite provisions its OWN company + active A1 location (so create_recipe's brand
// scope check against public.get_active_site_codes() passes) and its own A2 ingredient
// rows, and tears them down afterwards. Append-only recipe_audit_log rows are
// intentionally left in place (the DB trigger rejects deletes).
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting +
//      ordering + autonomy + recipe-bom):
//        supabase start
//        supabase db reset
//
//   2. Mint an admin JWT (app_metadata.roles=['admin']).
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/recipe-bom-management/__tests__/properties/single-active-propagation.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or the admin
// JWT / connection env is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a bounded set of RPC/SELECT
// calls. The shipped DB-test iteration convention (A1/C12/autonomy) uses a 100-run floor
// for lightweight scenarios and a smaller bound for heavy per-iteration mutation. Both
// Properties here build + publish multiple recipe versions per iteration (heavy
// mutation), so they use the heavy bound — matching the sibling suites' DB_RUNS_HEAVY.
const DB_RUNS_HEAVY = 20; // heavy per-iteration mutation bound (publish + fan-out chains)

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

/** True when an error is a publish-time validation rejection (check_violation). */
function isCheckViolation(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === 'check_violation' ||
    code === '23514' ||
    msg.includes('overlapping or out-of-order') ||
    msg.includes('check_violation')
  );
}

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

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'recipe-bom-management — single-active dating + auto-propagation (DB properties)',
  () => {
    const admin = DB_READY
      ? makeJwtClient(ADMIN_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // Company owning the provisioned active location; its company_id is the Brand_Scope
    // passed to create_recipe (validated against public.get_active_site_codes()).
    let companyId = '';
    let createdCompany = false;
    // A1 location format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$: leading segment MUST be
    // EXACTLY three uppercase A–Z letters (no digits); stamp lives in the middle segment.
    const siteIn = `AXP-${RUN_STAMP}-01`;
    const createdLocationIds: string[] = [];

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
          company_name: `A3P Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'recipe-bom-a3p@example.test',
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
          location_name: `A3P ${siteIn}`,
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
    const createdIngredientIds: string[] = [];
    async function createIngredient(baseUnit: string): Promise<string> {
      const suffix = nextSuffix();
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: `A3P-ING-${suffix}`,
          name: `A3P ingredient ${suffix}`,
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
        p_name: `A3P recipe ${nextSuffix()}`,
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

    /** add_bom_line → line id (admin = Authoring_Role). */
    async function addBomLine(
      versionId: string,
      kind: 'ingredient' | 'sub_recipe',
      ref: string,
      quantity: number,
      uom: string,
      salesType: 'dine_in' | 'delivery' | 'takeaway' | null,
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
     * its seam resolvers (get_r02_readiness / compute_allergen_completeness). Set both
     * true out-of-band (operator-set, exactly as the seam resolvers document) so the
     * publish under test is gated only on the dating / single-active logic.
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

    interface VersionRow {
      id: string;
      status: 'draft' | 'published' | 'archived';
      effective_date: string | null;
      effective_end: string | null;
      version_number: number;
      propagation_status: 'current' | 'review_required' | 'reviewed';
    }

    /** All versions of a recipe (RLS-bypassing service read for invariant checking). */
    async function versionsOf(recipeId: string): Promise<VersionRow[]> {
      const { data, error } = await svc
        .from('recipe_version')
        .select('id, status, effective_date, effective_end, version_number, propagation_status')
        .eq('recipe_id', recipeId);
      if (error) throw new Error(`versionsOf failed: ${error.message}`);
      return (data ?? []) as VersionRow[];
    }

    /**
     * The set of published versions whose half-open window [effective_date, effective_end)
     * covers `today`. The P2 invariant: this set has size <= 1 at every instant.
     */
    function coveringToday(rows: VersionRow[], today: string): VersionRow[] {
      return rows.filter(
        (r) =>
          r.status === 'published' &&
          r.effective_date !== null &&
          r.effective_date <= today &&
          (r.effective_end === null || r.effective_end > today),
      );
    }

    /**
     * The Active_Published_Version by the design rule: published, effective_date <= today,
     * latest effective_date (then latest version_number). Mirrors get_recipe's pointer.
     */
    function activeVersion(rows: VersionRow[], today: string): VersionRow | null {
      const candidates = rows
        .filter((r) => r.status === 'published' && r.effective_date !== null && r.effective_date <= today)
        .sort((a, b) => {
          if (a.effective_date! < b.effective_date!) return 1;
          if (a.effective_date! > b.effective_date!) return -1;
          return b.version_number - a.version_number;
        });
      return candidates[0] ?? null;
    }

    /** Simulate that a published version took effect `daysAgo` ago (window stays open). */
    async function backdate(versionId: string, daysAgo: number): Promise<void> {
      const { error } = await svc
        .from('recipe_version')
        .update({ effective_date: dateStr(-daysAgo) })
        .eq('id', versionId);
      if (error) throw new Error(`backdate failed: ${error.message}`);
    }

    /** propagation_status of a single version (service read). */
    async function propagationStatus(versionId: string): Promise<string> {
      const { data, error } = await svc
        .from('recipe_version')
        .select('propagation_status')
        .eq('id', versionId)
        .single();
      if (error || !data) throw new Error(`propagationStatus failed: ${error?.message ?? 'none'}`);
      return data.propagation_status as string;
    }

    /** get_recipe_version → bom_lines (canonical JSON used for byte-for-byte comparison). */
    async function bomLinesJson(versionId: string): Promise<string> {
      const { data, error } = await admin.rpc('get_recipe_version', {
        p_recipe_version_id: versionId,
      });
      if (error || !data) throw new Error(`get_recipe_version failed: ${error?.message ?? 'none'}`);
      const lines = (data as { bom_lines: unknown[] }).bom_lines ?? [];
      return JSON.stringify(lines);
    }

    /** get_dependents → set of dependent recipe_version ids + their propagation_status. */
    async function dependentsOf(
      recipeId: string,
    ): Promise<Array<{ recipe_version_id: string; propagation_status: string }>> {
      const { data, error } = await admin.rpc('get_dependents', { p_recipe_id: recipeId });
      if (error) throw new Error(`get_dependents failed: ${error.message}`);
      return (data ?? []) as Array<{ recipe_version_id: string; propagation_status: string }>;
    }

    /** explode_recipe_version → flattened set of recipe_version ids appearing in any leaf source path. */
    async function explosionPathVersionIds(
      versionId: string,
      salesType: 'dine_in' | 'delivery' | 'takeaway',
    ): Promise<{ outcome: string; pathVersionIds: Set<string> }> {
      const { data, error } = await admin.rpc('explode_recipe_version', {
        p_recipe_version_id: versionId,
        p_sales_type: salesType,
      });
      if (error || !data) throw new Error(`explode_recipe_version failed: ${error?.message ?? 'none'}`);
      const result = data as {
        outcome: string;
        leaves?: Array<{ source_paths: string[][] }>;
      };
      const ids = new Set<string>();
      for (const leaf of result.leaves ?? []) {
        for (const path of leaf.source_paths ?? []) {
          for (const vid of path) ids.add(vid);
        }
      }
      return { outcome: result.outcome, pathVersionIds: ids };
    }

    /** Delete recipes in reverse creation order so sub_recipe FKs are never RESTRICTed. */
    async function deleteRecipes(recipeIdsInCreationOrder: string[]): Promise<void> {
      for (const id of [...recipeIdsInCreationOrder].reverse()) {
        const { error } = await svc.from('recipe').delete().eq('id', id);
        // A residual sub_recipe FK would surface here; ordering avoids it. Surface real errors.
        if (error) throw new Error(`delete recipe ${id} failed: ${error.message}`);
      }
    }

    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureCompanyAndSite();
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // recipe_audit_log is append-only (DB trigger) — its rows are intentionally left.
      if (createdIngredientIds.length > 0) {
        await svc.from('ingredient').delete().in('id', createdIngredientIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompany && companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    });

    // =====================================================================
    // Feature: recipe-bom-management, Property 2: At most one Active_Published_Version
    //   per recipe at any instant.
    //   For any sequence of publish operations with their Effective_Dates, at every
    //   instant at most one RecipeVersion is the Active_Published_Version (the published
    //   version whose half-open [effective_date, effective_end) covers that instant with
    //   the latest effective_date); a publish that would make two versions simultaneously
    //   active is rejected, and a forward supersede closes the prior window and archives it.
    //   Req 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
    // =====================================================================
    describe('Feature: recipe-bom-management, Property 2: at most one Active_Published_Version per recipe', () => {
      it('half-open windows + append-only dating keep at most one version active at every instant', async () => {
        await fc.assert(
          fc.asyncProperty(
            // A strictly-increasing set of FUTURE day offsets (>= 1) for future-dated publishes.
            fc
              .uniqueArray(fc.integer({ min: 1, max: 60 }), { minLength: 1, maxLength: 4 })
              .map((xs) => [...xs].sort((a, b) => a - b)),
            async (futureOffsets) => {
              const today = TODAY();
              const recipeId = await createRecipe(10, 'kg');
              try {
                // ---- v1: publish effective today, then simulate it took effect yesterday
                // so it is a clean PAST-active prior with an OPEN window (Req 3.1). ----
                const v1 = await draftVersionId(recipeId);
                await markReady(v1);
                expect(await publish(v1, today)).toBeNull();
                await backdate(v1, 1); // effective_date := yesterday, window still open

                // Exactly one version covers today: v1.
                let rows = await versionsOf(recipeId);
                expect(coveringToday(rows, today).length).toBe(1);
                expect(activeVersion(rows, today)?.id).toBe(v1);

                // ---- v2: forward supersede NOW (Req 3.2, 3.6). Publishing effective today
                // is allowed (yesterday < today) and must close + archive v1, leaving v2 the
                // single active version. ----
                const v2 = await createDraftRevision(recipeId, v1);
                await markReady(v2);
                expect(await publish(v2, today)).toBeNull();

                rows = await versionsOf(recipeId);
                const v1Row = rows.find((r) => r.id === v1)!;
                expect(v1Row.status).toBe('archived'); // superseded prior archived (Req 3.6)
                expect(v1Row.effective_end).toBe(today); // window closed at the hand-off (Req 3.2)
                // Single-active invariant holds: only v2 covers today.
                expect(coveringToday(rows, today).length).toBe(1);
                expect(activeVersion(rows, today)?.id).toBe(v2);

                // ---- future-dated publishes (Req 3.4): each leaves v2 the current active
                // version until its future date arrives; never two simultaneously active. ----
                let latestPublishedDate = today;
                let activeId = v2;
                for (const off of futureOffsets) {
                  const src = await draftVersionId(recipeId).catch(() => activeId);
                  // No open draft exists (the prior publish converted it), so revise from the active one.
                  const draft = await createDraftRevision(recipeId, src);
                  await markReady(draft);
                  const eff = dateStr(off);
                  expect(await publish(draft, eff)).toBeNull(); // strictly-increasing → allowed (Req 3.5)
                  latestPublishedDate = eff;

                  rows = await versionsOf(recipeId);
                  // The future version does NOT cover today; v2 stays the lone active version.
                  expect(coveringToday(rows, today).length).toBe(1);
                  expect(activeVersion(rows, today)?.id).toBe(activeId);
                }

                // ---- append-only / overlap rejection (Req 3.5, 3.3): a publish at or behind
                // an existing published effective_date (out-of-order OR duplicate) is rejected,
                // and the single-active invariant is unchanged. ----
                const badDraft = await createDraftRevision(recipeId, activeId);
                await markReady(badDraft);
                // (a) same-day as an existing published date (today == v2's date) → rejected.
                expect(isCheckViolation(await publish(badDraft, today))).toBe(true);
                // (b) duplicate of the latest future published date → rejected (out-of-order).
                expect(isCheckViolation(await publish(badDraft, latestPublishedDate))).toBe(true);

                rows = await versionsOf(recipeId);
                expect(coveringToday(rows, today).length).toBe(1);
                expect(activeVersion(rows, today)?.id).toBe(activeId);
                // The rejected publishes never mutated the bad draft into published.
                expect(rows.find((r) => r.id === badDraft)!.status).toBe('draft');
              } finally {
                await deleteRecipes([recipeId]);
              }
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });

    // =====================================================================
    // Feature: recipe-bom-management, Property 10: Auto-propagation flags dependents
    //   without rewriting; explosion resolves the current active version.
    //   Publishing a new Active_Published_Version of a sub-recipe sets
    //   propagation_status = review_required on EXACTLY the direct + transitive dependent
    //   versions, leaves every published dependent's BOM lines byte-for-byte unchanged,
    //   and a subsequent explosion resolves each sub-recipe to its CURRENT
    //   Active_Published_Version. Req 10.1, 10.2, 10.3, 10.5
    // =====================================================================
    describe('Feature: recipe-bom-management, Property 10: auto-propagation flags dependents without rewriting; explosion resolves current active', () => {
      it('publishing a new sub-recipe active version flags exactly the dependents, never rewrites them, and explosion resolves the current active', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.integer({ min: 1, max: 9 }), // leaf quantity (kg, identity-convertible)
            fc.integer({ min: 1, max: 5 }), // sub-recipe line quantity
            fc.constantFrom<'dine_in' | 'delivery' | 'takeaway'>('dine_in', 'delivery', 'takeaway'),
            async (leafQty, subQty, salesType) => {
              const today = TODAY();
              const ing = await createIngredient('kg');
              // Creation order matters for FK-safe teardown: S (leaf sub) → M (mid) → T (top) → U (unrelated).
              const createdRecipes: string[] = [];
              try {
                // ---- S: leaf sub-recipe with one untagged ingredient line; publish + backdate
                // so it is the current active version with an OPEN window. ----
                const sRecipe = await createRecipe(10, 'kg');
                createdRecipes.push(sRecipe);
                const sV1 = await draftVersionId(sRecipe);
                await addBomLine(sV1, 'ingredient', ing, leafQty, 'kg', null);
                await markReady(sV1);
                expect(await publish(sV1, today)).toBeNull();
                await backdate(sV1, 1); // active since yesterday, open window

                // ---- M: mid recipe referencing S as a sub-recipe (direct dependent of S). ----
                const mRecipe = await createRecipe(5, 'kg');
                createdRecipes.push(mRecipe);
                const mV1 = await draftVersionId(mRecipe);
                await addBomLine(mV1, 'sub_recipe', sRecipe, subQty, 'kg', null);
                await markReady(mV1);
                expect(await publish(mV1, today)).toBeNull();

                // ---- T: top recipe referencing M (transitive dependent of S). ----
                const tRecipe = await createRecipe(2, 'kg');
                createdRecipes.push(tRecipe);
                const tV1 = await draftVersionId(tRecipe);
                await addBomLine(tV1, 'sub_recipe', mRecipe, 1, 'kg', null);
                await markReady(tV1);
                expect(await publish(tV1, today)).toBeNull();

                // ---- U: unrelated recipe (does NOT depend on S); must never be flagged. ----
                const uRecipe = await createRecipe(3, 'kg');
                createdRecipes.push(uRecipe);
                const uV1 = await draftVersionId(uRecipe);
                await addBomLine(uV1, 'ingredient', ing, 1, 'kg', null);
                await markReady(uV1);
                expect(await publish(uV1, today)).toBeNull();

                // BEFORE state: published dependents' BOM lines + propagation_status.
                const mBefore = await bomLinesJson(mV1);
                const tBefore = await bomLinesJson(tV1);
                expect(await propagationStatus(mV1)).toBe('current');
                expect(await propagationStatus(tV1)).toBe('current');
                expect(await propagationStatus(uV1)).toBe('current');

                // ---- Publish a NEW active version of S (forward supersede today). ----
                const sV2 = await createDraftRevision(sRecipe, sV1);
                await markReady(sV2);
                expect(await publish(sV2, today)).toBeNull();
                // S_v1 archived, S_v2 is now S's current Active_Published_Version.
                const sRows = await versionsOf(sRecipe);
                expect(sRows.find((r) => r.id === sV1)!.status).toBe('archived');
                expect(activeVersion(sRows, today)?.id).toBe(sV2);

                // (Req 10.1, 10.2, 10.3) EXACTLY the direct + transitive dependents are flagged.
                const deps = await dependentsOf(sRecipe);
                const depIds = new Set(deps.map((d) => d.recipe_version_id));
                expect(depIds).toEqual(new Set([mV1, tV1]));
                for (const d of deps) expect(d.propagation_status).toBe('review_required');
                expect(await propagationStatus(mV1)).toBe('review_required');
                expect(await propagationStatus(tV1)).toBe('review_required');
                // The unrelated recipe is never flagged.
                expect(await propagationStatus(uV1)).toBe('current');
                expect(depIds.has(uV1)).toBe(false);

                // (Req 10.2) No published dependent's BOM lines were rewritten.
                expect(await bomLinesJson(mV1)).toBe(mBefore);
                expect(await bomLinesJson(tV1)).toBe(tBefore);

                // (Req 10.5) A fresh explosion of T resolves each sub-recipe to its CURRENT
                // Active_Published_Version: S resolves to S_v2 (not the archived S_v1).
                const { outcome, pathVersionIds } = await explosionPathVersionIds(tV1, salesType);
                expect(outcome).toBe('explosion_ok');
                expect(pathVersionIds.has(sV2)).toBe(true);
                expect(pathVersionIds.has(sV1)).toBe(false);
                // The traversal really went T → M → S.
                expect(pathVersionIds.has(tV1)).toBe(true);
                expect(pathVersionIds.has(mV1)).toBe(true);
              } finally {
                await deleteRecipes(createdRecipes);
                await svc.from('ingredient').delete().eq('id', ing);
              }
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });
  },
);
