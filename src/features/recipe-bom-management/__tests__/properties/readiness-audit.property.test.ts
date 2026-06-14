// src/features/recipe-bom-management/__tests__/properties/readiness-audit.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Recipe / BOM Management (A3) DB behaviour:
//   * Property 7  — Recipe-readiness gate blocks publish        (Req 9.1, 9.2, 9.3, 9.5)
//   * Property 8  — Append-only audit completeness & immutability (Req 10.6, 12.1, 12.2, 12.3, 12.4)
//   * Property 16 — Audit filter correctness                     (Req 12.5)
// (Feature: recipe-bom-management / Recipe_BOM_Manager — Module A3)
//
// **Validates: Requirements 9.1, 9.2, 9.3, 9.5, 10.6, 12.1, 12.2, 12.3, 12.4, 12.5**
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All three properties describe DATABASE behaviour that can only be evaluated
// against a real Postgres/Supabase instance with the recipe-bom-management
// migration surface applied (20260607000000-13), layered on A1 + C12 + the A2
// ingredient master surface (public.ingredient):
//
//   * Property 7 is enforced by public.publish_recipe_version: the publish
//     succeeds only when BOTH the R-02 seam resolver public.get_r02_readiness
//     (which READS recipe_version.r02_ready — the HACCP / R-02 gate, never
//     recomputed) AND public.compute_allergen_completeness resolve true. An
//     unresolved R-02 readiness rejects referencing the R-02 gate; an unresolved
//     allergen completeness rejects listing the unresolved ingredients. Both
//     raise SQLSTATE check_violation and the version stays draft (no partial
//     publish).
//   * Property 8 is enforced by every SECURITY DEFINER write RPC appending
//     EXACTLY ONE recipe_audit_log row carrying event_type, the affected entity
//     reference, brand_scope, any site_code, performed_by (resolve_actor()), and
//     performed_at; a version_published row additionally carries the version
//     number, effective date, and the readiness determination (recorded only at
//     publish); draft-edit rows carry before/after JSON; and the
//     prevent_recipe_audit_mutation() trigger rejects every UPDATE/DELETE.
//   * Property 16 is enforced by public.get_recipe_audit: for any combination of
//     event_type / recipe (entity_ref) / brand_scope / site_code / performed_by /
//     performed_at-range filters it returns exactly the subset of recipe_audit_log
//     entries matching ALL supplied filters, within the caller's RLS visibility.
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-assistant-autonomy-ladder / ai-predictive-ordering audit DB suites and the
// A1/C12/forecasting suites do — we drive a REAL Supabase instance through a
// governance (admin) JWT.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the admin JWT are present, so
// the default `npm test` / CI run without a database stays green (exit 0, tests
// skipped).
//
// -----------------------------------------------------------------------------
// THE JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_recipe_author() = true AND
//       is_recipe_publisher() = true AND is_governance_role() = true. The admin is
//       both an Authoring_Role (create recipes, edit drafts, add BOM lines) and a
//       Publishing_Role (publish / archive versions), and a Governance_Role that
//       reads the audit trail across every brand/site — sufficient to exercise the
//       full recipe lifecycle and read back every emitted audit row.
//
// The chef/rnd authoring, governance read-only, and branch JWTs of the full A3
// matrix are exercised by the authorization suite (Property 9, task 19.3); this
// readiness/audit suite needs only the admin (author + publisher + governance) JWT.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + ordering A2 surface
//      + recipe-bom-management):
//        supabase start
//        supabase db reset
//
//   2. Provision an admin user and mint its JWT (roles includes 'admin').
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/recipe-bom-management/__tests__/properties/readiness-audit.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or the
// admin JWT / connection env is missing, the whole suite is skipped — it will not
// fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RecipeEventType } from '../../types/recipe';

// DB round-trips are expensive. Lifecycle/readiness scenarios create fresh rows per
// fast-check run, so they use a smaller bound; the audit-filter property queries a
// pre-built corpus and uses the 100-run floor.
const DB_RUNS = 25;
const DB_RUNS_FILTER = 100;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The admin JWT (plus connection env) is required — partial config skips the suite.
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

// Process-unique stamp so provisioned companies/locations/ingredients never collide
// between runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

let recipeSeq = 0;
/** A unique recipe name (1–200 chars). */
function nextRecipeName(tag: string): string {
  recipeSeq += 1;
  return `A3 ${tag} ${RUN_STAMP}-${recipeSeq}`;
}

/** Today as a date string (YYYY-MM-DD) for effective_date params. */
function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

// A recipe_audit_log row shape (the columns the properties assert on).
interface AuditRow {
  id: string;
  event_type: RecipeEventType;
  entity_ref: string;
  brand_scope: string;
  site_code: string | null;
  performed_by: string;
  performed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
}

const AUDIT_COLS =
  'id, event_type, entity_ref, brand_scope, site_code, performed_by, performed_at, before_state, after_state, detail';

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)('recipe-bom-management — readiness gate & audit (DB properties)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Brand scope = the company_id of a provisioned, A1-active location.
  let brandScope = '';
  let companyId = '';
  // An A2 ingredient (with its base_unit) for identity-UOM BOM lines.
  let ingredientId = '';
  let ingredientBaseUnit = 'kg';
  // The resolved actor recorded as performed_by on admin-driven writes.
  let adminActor = '';

  const createdRecipeIds: string[] = [];
  const createdLocationIds: string[] = [];
  const createdIngredientIds: string[] = [];

  // -----------------------------------------------------------------------
  // Provisioning helpers (verbatim pattern from the sibling DB suites)
  // -----------------------------------------------------------------------

  async function provisionCompanyAndLocation(): Promise<void> {
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `A3 Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'recipe-a3@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;
    brandScope = companyId;

    const siteCode = `BKK-A3${RUN_STAMP}-01`;
    const { data: locData, error: locErr } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `A3 ${siteCode}`,
        site_code: siteCode,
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

  async function provisionIngredient(): Promise<void> {
    const { data, error } = await svc
      .from('ingredient')
      .insert({
        ingredient_code: `A3-ING-${RUN_STAMP}`,
        name: `A3 ingredient ${RUN_STAMP}`,
        base_unit: ingredientBaseUnit,
        is_ccp: false,
      })
      .select('id, base_unit')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision ingredient: ${error?.message ?? 'unknown'}`);
    }
    ingredientId = data.id as string;
    ingredientBaseUnit = data.base_unit as string;
  }

  /** Create a recipe (admin) and return the recipe id + its initial draft version id. */
  async function createDraftRecipe(tag: string): Promise<{ recipeId: string; versionId: string }> {
    const { data: recipeId, error } = await admin.rpc('create_recipe', {
      p_brand_scope: brandScope,
      p_name: nextRecipeName(tag),
      p_yield_qty: 10,
      p_yield_uom: 'kg',
    });
    if (error || !recipeId) {
      throw new Error(`create_recipe failed: ${error?.message ?? 'no data'}`);
    }
    createdRecipeIds.push(recipeId as string);

    const { data: rv, error: rvErr } = await svc
      .from('recipe_version')
      .select('id')
      .eq('recipe_id', recipeId as string)
      .eq('status', 'draft')
      .single();
    if (rvErr || !rv) {
      throw new Error(`could not resolve draft version: ${rvErr?.message ?? 'none'}`);
    }
    return { recipeId: recipeId as string, versionId: rv.id as string };
  }

  /** Set the R-02 / allergen readiness flags on a draft version (the out-of-band
   *  HACCP / quality determination the seam resolvers READ — never fabricated here). */
  async function setReadiness(versionId: string, r02: boolean, allergen: boolean): Promise<void> {
    const { error } = await svc
      .from('recipe_version')
      .update({ r02_ready: r02, allergen_complete: allergen })
      .eq('id', versionId);
    if (error) throw new Error(`setReadiness failed: ${error.message}`);
  }

  /** All audit rows for an entity_ref (RLS-bypassing service read). */
  async function auditRowsFor(entityRef: string): Promise<AuditRow[]> {
    const { data, error } = await svc
      .from('recipe_audit_log')
      .select(AUDIT_COLS)
      .eq('entity_ref', entityRef);
    if (error) throw new Error(`auditRowsFor failed: ${error.message}`);
    return (data ?? []) as AuditRow[];
  }

  function rowsOfType(rows: AuditRow[], t: RecipeEventType): AuditRow[] {
    return rows.filter((r) => r.event_type === t);
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await provisionCompanyAndLocation();
    await provisionIngredient();

    // Capture the admin's resolved actor (performed_by) from a throwaway recipe's
    // recipe_created audit row, so the filter property can target it precisely.
    const { recipeId } = await createDraftRecipe('actor-probe');
    const probeRows = await auditRowsFor(recipeId);
    const created = rowsOfType(probeRows, 'recipe_created')[0];
    adminActor = created ? created.performed_by : '';
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // recipe_audit_log is append-only (the prevent_recipe_audit_mutation trigger
    // rejects DELETE), so audit rows are intentionally left. Remove only the
    // recipes (cascades to versions / bom_line / packaging / dependency), the
    // provisioned ingredient, location, and company.
    if (createdRecipeIds.length > 0) {
      await svc.from('recipe').delete().in('id', createdRecipeIds);
    }
    if (createdIngredientIds.length > 0) {
      await svc.from('ingredient').delete().in('id', createdIngredientIds);
    }
    if (ingredientId) {
      await svc.from('ingredient').delete().eq('id', ingredientId);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =====================================================================
  // Feature: recipe-bom-management, Property 7: Recipe-readiness gate blocks publish
  //   For any publish request, publish SUCCEEDS only when BOTH the R-02 readiness
  //   (the seam resolver reading recipe_version.r02_ready) and allergen
  //   completeness are resolved; unresolved R-02 => reject referencing the R-02
  //   gate; unresolved allergen completeness => reject listing unresolved
  //   ingredients. (Req 9.1, 9.2, 9.3, 9.5)
  // =====================================================================
  describe('Feature: recipe-bom-management, Property 7: Recipe-readiness gate blocks publish', () => {
    it('publish succeeds iff R-02 readiness AND allergen completeness are both resolved', async () => {
      await fc.assert(
        fc.asyncProperty(fc.boolean(), fc.boolean(), async (r02, allergen) => {
          // A fresh draft per run (a successful publish consumes the draft).
          const { versionId } = await createDraftRecipe('gate');
          await setReadiness(versionId, r02, allergen);

          const { data, error } = await admin.rpc('publish_recipe_version', {
            p_recipe_version_id: versionId,
            p_effective_date: todayDate(),
          });

          if (!r02) {
            // R-02 is evaluated first: unresolved food-safety readiness is rejected,
            // referencing the R-02 gate (Req 9.2). No publish occurs.
            expect(toErr(error)).not.toBeNull();
            expect((error as RpcError).message).toMatch(/R-02/i);
            const { data: row } = await svc
              .from('recipe_version')
              .select('status')
              .eq('id', versionId)
              .single();
            expect((row as { status: string }).status).toBe('draft');
          } else if (!allergen) {
            // R-02 resolved but allergen completeness unresolved: rejected, listing
            // the unresolved ingredients (Req 9.3). No publish occurs.
            expect(toErr(error)).not.toBeNull();
            expect((error as RpcError).message).toMatch(/allergen/i);
            const { data: row } = await svc
              .from('recipe_version')
              .select('status')
              .eq('id', versionId)
              .single();
            expect((row as { status: string }).status).toBe('draft');
          } else {
            // Both resolved: the gate passes and the version is published (Req 9.5).
            expect(toErr(error)).toBeNull();
            expect(data).toBe(versionId);
            const { data: row } = await svc
              .from('recipe_version')
              .select('status, r02_ready, allergen_complete')
              .eq('id', versionId)
              .single();
            const v = row as { status: string; r02_ready: boolean; allergen_complete: boolean };
            expect(v.status).toBe('published');
            expect(v.r02_ready).toBe(true);
            expect(v.allergen_complete).toBe(true);
          }
        }),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =====================================================================
  // Feature: recipe-bom-management, Property 8: Append-only audit completeness & immutability
  //   Each create / draft-edit / publish / archive writes EXACTLY ONE
  //   recipe_audit_log row with the required fields; the publish entry carries the
  //   version number, effective date, and readiness determination; draft-edit
  //   entries carry before/after JSON; and UPDATE/DELETE on the audit log are
  //   rejected by the append-only trigger. (Req 10.6, 12.1, 12.2, 12.3, 12.4)
  // =====================================================================
  describe('Feature: recipe-bom-management, Property 8: Append-only audit completeness & immutability', () => {
    it('every lifecycle write appends exactly one well-formed audit row (publish carries the determination)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.double({ min: 1, max: 999, noNaN: true, noDefaultInfinity: true }),
          fc.string({ maxLength: 16 }),
          async (newYield, note) => {
            // --- create: exactly one recipe_created on the recipe + one version_created on v1 ---
            const { recipeId, versionId } = await createDraftRecipe('audit');

            const recipeRows = await auditRowsFor(recipeId);
            const createdRows = rowsOfType(recipeRows, 'recipe_created');
            expect(createdRows.length).toBe(1);
            // Required fields present (Req 12.1).
            const c = createdRows[0];
            expect(c.entity_ref).toBe(recipeId);
            expect(c.brand_scope).toBe(brandScope);
            expect(nonEmpty(c.performed_by)).toBe(true);
            expect(nonEmpty(c.performed_at)).toBe(true);

            let versionRows = await auditRowsFor(versionId);
            expect(rowsOfType(versionRows, 'version_created').length).toBe(1);

            // --- draft edit: exactly one draft_edited on the version, with before/after JSON (Req 12.4) ---
            const editYield = Math.round(newYield * 100) / 100;
            const { error: editErr } = await admin.rpc('edit_draft_version', {
              p_recipe_version_id: versionId,
              p_yield_qty: editYield,
              p_yield_uom: 'kg',
              p_metadata: { note },
            });
            expect(toErr(editErr)).toBeNull();

            versionRows = await auditRowsFor(versionId);
            const editRows = rowsOfType(versionRows, 'draft_edited');
            expect(editRows.length).toBe(1);
            expect(editRows[0].before_state).not.toBeNull();
            expect(editRows[0].after_state).not.toBeNull();
            expect((editRows[0].after_state as { yield_qty: number }).yield_qty).toBe(editYield);

            // --- add a BOM line: exactly one draft_edited on the new line entity ---
            const { data: lineId, error: lineErr } = await admin.rpc('add_bom_line', {
              p_recipe_version_id: versionId,
              p_kind: 'ingredient',
              p_ref: ingredientId,
              p_quantity: 2,
              p_uom: ingredientBaseUnit,
              p_sales_type: null,
              p_is_packaging: false,
            });
            expect(toErr(lineErr)).toBeNull();
            const lineRows = await auditRowsFor(lineId as string);
            expect(rowsOfType(lineRows, 'draft_edited').length).toBe(1);

            // --- publish: exactly one version_published carrying the determination (Req 12.3, 9.5) ---
            await setReadiness(versionId, true, true);
            const { error: pubErr } = await admin.rpc('publish_recipe_version', {
              p_recipe_version_id: versionId,
              p_effective_date: todayDate(),
            });
            expect(toErr(pubErr)).toBeNull();

            versionRows = await auditRowsFor(versionId);
            const pubRows = rowsOfType(versionRows, 'version_published');
            expect(pubRows.length).toBe(1);
            const detail = (pubRows[0].detail ?? {}) as Record<string, unknown>;
            expect(detail.version_number).toBe(1);
            expect(detail.effective_date).toBe(todayDate());
            expect(detail.r02_ready).toBe(true);
            expect(detail.allergen_complete).toBe(true);

            // --- archive: exactly one version_archived on the version ---
            const { error: arcErr } = await admin.rpc('archive_recipe_version', {
              p_recipe_version_id: versionId,
            });
            expect(toErr(arcErr)).toBeNull();
            versionRows = await auditRowsFor(versionId);
            expect(rowsOfType(versionRows, 'version_archived').length).toBe(1);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('UPDATE and DELETE on a persisted recipe_audit_log row are rejected (append-only)', async () => {
      const { recipeId } = await createDraftRecipe('immutable');
      const rows = await auditRowsFor(recipeId);
      expect(rows.length).toBeGreaterThan(0);
      const target = rows[0];

      // The service client has no RLS restriction; the rejection comes from the
      // prevent_recipe_audit_mutation() trigger, not from RLS (Req 12.2).
      const upd = await svc
        .from('recipe_audit_log')
        .update({ performed_by: 'tamper' })
        .eq('id', target.id);
      expect(toErr(upd.error)).not.toBeNull();

      const del = await svc.from('recipe_audit_log').delete().eq('id', target.id);
      expect(toErr(del.error)).not.toBeNull();

      // The row survives untouched.
      const after = await auditRowsFor(recipeId);
      const survivor = after.find((r) => r.id === target.id);
      expect(survivor).toBeDefined();
      expect((survivor as AuditRow).performed_by).not.toBe('tamper');
    });
  });

  // =====================================================================
  // Feature: recipe-bom-management, Property 16: Audit filter correctness
  //   For any combination of event_type / recipe (entity_ref) / brand_scope /
  //   performed_by / performed_at-range filters, get_recipe_audit returns exactly
  //   the subset of entries matching ALL supplied filters, within RLS visibility.
  //   The admin is a Governance_Role, so its RLS visibility spans every brand/site;
  //   we always scope the query to this run's brand_scope and compare against the
  //   service-read corpus for that brand (the oracle). (Req 12.5)
  // =====================================================================
  describe('Feature: recipe-bom-management, Property 16: Audit filter correctness', () => {
    // A corpus of audit rows for this run's brand_scope, built once.
    let corpus: AuditRow[] = [];
    let corpusEntityRefs: string[] = [];
    const corpusEventTypes: RecipeEventType[] = [];

    beforeAll(async () => {
      if (!DB_READY) return;
      // Build a varied corpus: two full lifecycles produce recipe_created,
      // version_created, draft_edited, version_published, and version_archived rows.
      for (let i = 0; i < 2; i += 1) {
        const { versionId } = await createDraftRecipe('filter');
        await admin.rpc('edit_draft_version', {
          p_recipe_version_id: versionId,
          p_yield_qty: 5 + i,
          p_yield_uom: 'kg',
          p_metadata: { round: i },
        });
        await setReadiness(versionId, true, true);
        await admin.rpc('publish_recipe_version', {
          p_recipe_version_id: versionId,
          p_effective_date: todayDate(),
        });
        await admin.rpc('archive_recipe_version', { p_recipe_version_id: versionId });
      }

      const { data, error } = await svc
        .from('recipe_audit_log')
        .select(AUDIT_COLS)
        .eq('brand_scope', brandScope);
      if (error) throw new Error(`corpus read failed: ${error.message}`);
      corpus = (data ?? []) as AuditRow[];
      corpusEntityRefs = Array.from(new Set(corpus.map((r) => r.entity_ref)));
      for (const t of Array.from(new Set(corpus.map((r) => r.event_type)))) {
        corpusEventTypes.push(t);
      }
    });

    it('returns exactly the entries matching every supplied filter (oracle = brand-scoped corpus)', async () => {
      // Guard: the corpus must be non-trivial for the comparison to be meaningful.
      expect(corpus.length).toBeGreaterThan(0);

      await fc.assert(
        fc.asyncProperty(
          fc.option(fc.constantFrom(...corpusEventTypes), { nil: undefined }),
          fc.option(fc.constantFrom(...corpusEntityRefs), { nil: undefined }),
          fc.boolean(), // filter on the admin actor (performed_by)?
          fc.boolean(), // apply a wide performed_at lower bound?
          async (eventType, entityRef, byActor, withFrom) => {
            // A wide lower bound that still admits the whole corpus (created within
            // this process), exercising the date-range filter without flakiness.
            const from = withFrom ? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() : undefined;
            const performedBy = byActor ? adminActor : undefined;

            const { data, error } = await admin.rpc('get_recipe_audit', {
              p_event_type: eventType ?? null,
              p_recipe_ref: entityRef ?? null,
              p_brand_scope: brandScope,
              p_site_code: null,
              p_performed_by: performedBy ?? null,
              p_from: from ?? null,
              p_to: null,
            });
            expect(toErr(error)).toBeNull();

            const returned = (data ?? []) as AuditRow[];
            const returnedIds = new Set(returned.map((r) => r.id));

            // Oracle: apply the identical predicate to the brand-scoped corpus.
            const fromMs = from ? Date.parse(from) : -Infinity;
            const expected = corpus.filter(
              (r) =>
                (eventType === undefined || r.event_type === eventType) &&
                (entityRef === undefined || r.entity_ref === entityRef) &&
                (performedBy === undefined || r.performed_by === performedBy) &&
                Date.parse(r.performed_at) >= fromMs,
            );
            const expectedIds = new Set(expected.map((r) => r.id));

            // Exact set equality: every matching entry, and ONLY matching entries.
            expect(returnedIds.size).toBe(expectedIds.size);
            for (const id of expectedIds) expect(returnedIds.has(id)).toBe(true);
            for (const id of returnedIds) expect(expectedIds.has(id)).toBe(true);
          },
        ),
        { numRuns: DB_RUNS_FILTER },
      );
    });
  });
});
