// src/features/recipe-bom-management/__tests__/integration/recipe-lifecycle.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the Recipe / BOM Management (A3) recipe-version lifecycle,
// exercised against a REAL Supabase instance with the recipe-bom-management
// migration surface applied (20260607000000-13), layered on A1 + C12 + the A2
// ingredient master surface (public.ingredient).
// (Feature: recipe-bom-management / Recipe_BOM_Manager — Module A3)
//
// **Validates: Requirements 2.1, 2.3, 2.5, 2.6, 3.1, 3.2, 3.5, 3.6, 9.1, 9.4**
//   - create_recipe ⇒ initial draft version 1                         (Req 2.1)
//   - draft edit allowed only while draft (edit_draft_version)         (Req 2.2/2.3)
//   - create_draft_revision ⇒ new draft, version = max+1, BOM copied   (Req 2.5)
//   - the one-open-draft constraint (a second draft is rejected)       (Req 2.6)
//   - publish: readiness gate + single-active window + effective dating
//     + archival of the superseded version                            (Req 3.1, 3.2, 3.5, 3.6, 9.1)
//   - R-02 readiness is READ, never recomputed (seam reads r02_ready)  (Req 9.4)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These assertions describe DATABASE behaviour that can only be evaluated against a
// real Postgres/Supabase instance with the A3 migration surface applied:
//
//   * public.create_recipe inserts the recipe plus its initial draft version 1 with
//     yield + created_by (resolve_actor()) (Req 2.1).
//   * public.edit_draft_version edits yield/metadata ONLY while the version is draft;
//     the guard_recipe_version_immutable() trigger rejects edits to a published /
//     archived version with a check_violation ("published versions are immutable")
//     (Req 2.2/2.3).
//   * public.create_draft_revision creates a new draft (version_number = max + 1)
//     copying the chosen source version's BOM lines, and is rejected (unique_violation
//     via the recipe_version_one_open_draft partial unique index, surfaced as a
//     check) when an open draft already exists (Req 2.5, 2.6).
//   * public.publish_recipe_version evaluates the Recipe_Readiness_Gate (R-02 +
//     allergen completeness — Req 9.1) by READING recipe_version.r02_ready through the
//     R-02 seam resolver (never recomputing the HACCP model — Req 9.4), enforces the
//     half-open [effective_date, effective_end) single-active window (Req 3.1),
//     forward-supersedes + archives the prior active version (Req 3.2, 3.6), and
//     rejects an at-or-behind (overlapping) effective date (Req 3.5).
//
// There is no client-side function to integration-test, so — exactly as the sibling
// recipe-bom-management DB property suites and the A1/C12/forecasting/ordering/
// autonomy-ladder suites do — we drive a REAL Supabase instance through the admin
// (author + publisher + governance) JWT.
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
//       caller is both an Authoring_Role (create recipes, edit drafts, add BOM lines,
//       revise) and a Publishing_Role (publish / archive versions) and a
//       Governance_Role that reads across every brand/site — sufficient to exercise the
//       full recipe-version lifecycle. (The full multi-JWT RLS/authorization matrix is
//       exercised by the sibling rls-and-rpc-auth.integration.test.ts, task 21.3.)
//
// The suite provisions its OWN company + active A1 location (so create_recipe's brand
// scope check against public.get_active_site_codes() passes) and its own A2 ingredient
// row, and tears them down afterwards. Append-only recipe_audit_log rows are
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
//        npx vitest run src/features/recipe-bom-management/__tests__/integration/recipe-lifecycle.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or the admin
// JWT / connection env is missing, the whole suite is skipped — it will not fail the
// build.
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

/** True when an error is a DB-level validation rejection (check / unique violation). */
function isViolation(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === 'check_violation' ||
    code === '23514' ||
    code === 'unique_violation' ||
    code === '23505' ||
    msg.includes('check_violation') ||
    msg.includes('unique_violation') ||
    msg.includes('already exists') ||
    msg.includes('overlapping') ||
    msg.includes('out-of-order') ||
    msg.includes('immutable')
  );
}

// Process-unique stamp so provisioned companies/locations/ingredients/recipes never
// collide between runs against a shared database.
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

describe.skipIf(!DB_READY)('recipe-bom-management — recipe-version lifecycle (integration)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Brand scope = the company_id of a provisioned, A1-active location (validated by
  // create_recipe against public.get_active_site_codes()).
  let companyId = '';
  let createdCompany = false;
  // A1 location format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$: leading segment MUST be
  // EXACTLY three uppercase A–Z letters (no digits); stamp lives in the middle segment.
  const siteIn = `AXL-${RUN_STAMP}-01`;
  const createdLocationIds: string[] = [];

  // An A2 ingredient (with its base_unit) for identity-UOM BOM lines.
  let ingredientId = '';
  let ingredientBaseUnit = 'kg';

  // Recipes provisioned by this run; removed on teardown (cascades to versions / lines).
  const createdRecipeIds: string[] = [];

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
        company_name: `A3L Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'recipe-bom-a3l@example.test',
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
        location_name: `A3L ${siteIn}`,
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

  async function provisionIngredient(): Promise<void> {
    const { data, error } = await svc
      .from('ingredient')
      .insert({
        ingredient_code: `A3L-ING-${RUN_STAMP}`,
        name: `A3L ingredient ${RUN_STAMP}`,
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

  // -----------------------------------------------------------------------
  // RPC + service helpers
  // -----------------------------------------------------------------------

  /** create_recipe → recipe id (admin = Authoring_Role). Tracks the id for teardown. */
  async function createRecipe(yieldQty: number, yieldUom: string): Promise<string> {
    const { data, error } = await admin.rpc('create_recipe', {
      p_brand_scope: companyId,
      p_name: `A3L recipe ${nextSuffix()}`,
      p_yield_qty: yieldQty,
      p_yield_uom: yieldUom,
    });
    if (error || typeof data !== 'string') {
      throw new Error(`create_recipe failed: ${error?.message ?? 'no id'}`);
    }
    createdRecipeIds.push(data);
    return data;
  }

  interface VersionRow {
    id: string;
    recipe_id: string;
    status: 'draft' | 'published' | 'archived';
    version_number: number;
    yield_qty: number;
    yield_uom: string;
    effective_date: string | null;
    effective_end: string | null;
    r02_ready: boolean;
    allergen_complete: boolean;
    created_by: string | null;
  }

  const VERSION_COLS =
    'id, recipe_id, status, version_number, yield_qty, yield_uom, effective_date, effective_end, r02_ready, allergen_complete, created_by';

  /** All versions of a recipe (RLS-bypassing service read for invariant checking). */
  async function versionsOf(recipeId: string): Promise<VersionRow[]> {
    const { data, error } = await svc
      .from('recipe_version')
      .select(VERSION_COLS)
      .eq('recipe_id', recipeId);
    if (error) throw new Error(`versionsOf failed: ${error.message}`);
    return (data ?? []) as VersionRow[];
  }

  /** A single version row by id (service read). */
  async function versionRow(versionId: string): Promise<VersionRow> {
    const { data, error } = await svc
      .from('recipe_version')
      .select(VERSION_COLS)
      .eq('id', versionId)
      .single();
    if (error || !data) throw new Error(`versionRow failed: ${error?.message ?? 'none'}`);
    return data as VersionRow;
  }

  /** The recipe's current draft version id (there is at most one open draft). */
  async function draftVersionId(recipeId: string): Promise<string> {
    const { data, error } = await svc
      .from('recipe_version')
      .select('id')
      .eq('recipe_id', recipeId)
      .eq('status', 'draft')
      .maybeSingle();
    if (error || !data) throw new Error(`draft version lookup failed: ${error?.message ?? 'none'}`);
    return data.id as string;
  }

  /** create_draft_revision → returns the RPC result (new draft id) or the error. */
  async function createDraftRevision(
    recipeId: string,
    sourceVersionId: string,
  ): Promise<{ id: string | null; error: RpcError | null }> {
    const { data, error } = await admin.rpc('create_draft_revision', {
      p_recipe_id: recipeId,
      p_source_version_id: sourceVersionId,
    });
    return { id: typeof data === 'string' ? data : null, error: toErr(error) };
  }

  /** add_bom_line (admin = Authoring_Role). Returns the RPC error (if any). */
  async function addBomLine(
    versionId: string,
    ref: string,
    quantity: number,
    uom: string,
  ): Promise<RpcError | null> {
    const { error } = await admin.rpc('add_bom_line', {
      p_recipe_version_id: versionId,
      p_kind: 'ingredient',
      p_ref: ref,
      p_quantity: quantity,
      p_uom: uom,
      p_sales_type: null,
      p_is_packaging: false,
    });
    return toErr(error);
  }

  /** edit_draft_version → returns the RPC error (if any). */
  async function editDraft(
    versionId: string,
    yieldQty: number,
    yieldUom: string,
    metadata: Record<string, unknown>,
  ): Promise<RpcError | null> {
    const { error } = await admin.rpc('edit_draft_version', {
      p_recipe_version_id: versionId,
      p_yield_qty: yieldQty,
      p_yield_uom: yieldUom,
      p_metadata: metadata,
    });
    return toErr(error);
  }

  /**
   * The publish readiness gate READS recipe_version.r02_ready + .allergen_complete via
   * its seam resolvers (get_r02_readiness / compute_allergen_completeness — Req 9.4).
   * Set them out-of-band (operator-set, exactly as the seam resolvers document) so the
   * publish under test is gated only on the flags + the dating / single-active logic.
   */
  async function setReadiness(versionId: string, r02: boolean, allergen: boolean): Promise<void> {
    const { error } = await svc
      .from('recipe_version')
      .update({ r02_ready: r02, allergen_complete: allergen })
      .eq('id', versionId);
    if (error) throw new Error(`setReadiness failed: ${error.message}`);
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

  /** get_recipe_version → bom_lines (canonical JSON for copy / unchanged comparisons). */
  async function bomLinesJson(versionId: string): Promise<string> {
    const { data, error } = await admin.rpc('get_recipe_version', {
      p_recipe_version_id: versionId,
    });
    if (error || !data) throw new Error(`get_recipe_version failed: ${error?.message ?? 'none'}`);
    const lines = ((data as { bom_lines?: unknown[] }).bom_lines ?? []) as Array<
      Record<string, unknown>
    >;
    // Compare only the ingredient/quantity/uom shape — ids differ between versions.
    const shape = lines
      .map((l) => ({
        component_kind: l.component_kind,
        ingredient_ref: l.ingredient_ref,
        sub_recipe_id: l.sub_recipe_id,
        quantity: l.quantity,
        uom: l.uom,
        sales_type: l.sales_type,
        is_packaging: l.is_packaging,
      }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return JSON.stringify(shape);
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await ensureCompanyAndSite();
    await provisionIngredient();
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // recipe_audit_log is append-only (the prevent_recipe_audit_mutation trigger rejects
    // DELETE), so audit rows are intentionally left. Delete recipes in reverse creation
    // order so any residual sub_recipe FK is never RESTRICTed, then the ingredient /
    // location / company.
    for (const id of [...createdRecipeIds].reverse()) {
      await svc.from('recipe').delete().eq('id', id);
    }
    if (ingredientId) {
      await svc.from('ingredient').delete().eq('id', ingredientId);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (createdCompany && companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =====================================================================
  // create_recipe ⇒ initial draft version 1 (Req 2.1)
  // =====================================================================
  describe('create_recipe ⇒ initial draft version 1 (Req 2.1)', () => {
    it('creates the recipe together with a single draft version 1 carrying yield + created_by', async () => {
      const recipeId = await createRecipe(10, 'kg');

      const versions = await versionsOf(recipeId);
      expect(versions.length).toBe(1);

      const v1 = versions[0];
      expect(v1.status).toBe('draft');
      expect(v1.version_number).toBe(1);
      expect(Number(v1.yield_qty)).toBe(10);
      expect(v1.yield_uom).toBe('kg');
      // The actor is resolved from the JWT via resolve_actor() (Req 2.1).
      expect(nonEmpty(v1.created_by)).toBe(true);
      // A fresh draft has no effective dating (the draft window is open-ended/null).
      expect(v1.effective_date).toBeNull();
    });
  });

  // =====================================================================
  // Draft edit allowed only while draft; published versions are immutable (Req 2.3)
  // =====================================================================
  describe('edit_draft_version is allowed only while draft (Req 2.3)', () => {
    it('edits yield/metadata while draft, then rejects the same edit once published (immutable)', async () => {
      const recipeId = await createRecipe(8, 'kg');
      const v1 = await draftVersionId(recipeId);

      // While draft: the edit succeeds and the new yield is persisted.
      const editErr = await editDraft(v1, 12.5, 'kg', { note: 'tuned yield' });
      expect(editErr).toBeNull();
      expect(Number((await versionRow(v1)).yield_qty)).toBe(12.5);

      // Publish v1 (gate satisfied out-of-band).
      await setReadiness(v1, true, true);
      expect(await publish(v1, TODAY())).toBeNull();
      expect((await versionRow(v1)).status).toBe('published');

      // Once published the version is immutable: the same edit is rejected and the
      // yield is unchanged (Req 2.3 — the immutability guard backstops non-draft edits).
      const blocked = await editDraft(v1, 99, 'kg', { note: 'should not apply' });
      expect(isViolation(blocked)).toBe(true);
      expect(Number((await versionRow(v1)).yield_qty)).toBe(12.5);
    });
  });

  // =====================================================================
  // create_draft_revision ⇒ new draft, version = max+1, BOM lines copied (Req 2.5)
  // =====================================================================
  describe('create_draft_revision ⇒ new draft (max+1) copying source BOM lines (Req 2.5)', () => {
    it('opens a new draft one greater than the highest version with the source BOM lines copied', async () => {
      const recipeId = await createRecipe(10, 'kg');
      const v1 = await draftVersionId(recipeId);

      // Give v1 a BOM line so the copy is observable, then publish it so an open draft
      // no longer exists (revision is allowed only when there is no open draft).
      expect(await addBomLine(v1, ingredientId, 3, ingredientBaseUnit)).toBeNull();
      const v1Lines = await bomLinesJson(v1);
      expect(v1Lines).not.toBe('[]');

      await setReadiness(v1, true, true);
      expect(await publish(v1, TODAY())).toBeNull();

      // Revise from the published v1 → a new draft, version_number = max + 1 = 2.
      const { id: v2, error: revErr } = await createDraftRevision(recipeId, v1);
      expect(revErr).toBeNull();
      expect(v2).not.toBeNull();

      const v2Row = await versionRow(v2 as string);
      expect(v2Row.status).toBe('draft');
      expect(v2Row.version_number).toBe(2);

      // The source version's BOM lines are copied into the new draft (Req 2.5).
      expect(await bomLinesJson(v2 as string)).toBe(v1Lines);
    });
  });

  // =====================================================================
  // The one-open-draft constraint — a second draft is rejected (Req 2.6)
  // =====================================================================
  describe('one-open-draft constraint — a second draft is rejected (Req 2.6)', () => {
    it('rejects create_draft_revision while an open draft already exists', async () => {
      const recipeId = await createRecipe(10, 'kg');
      const v1 = await draftVersionId(recipeId); // the initial open draft

      // Requesting a second draft while v1 is still an open draft is rejected
      // (the recipe_version_one_open_draft partial unique index backstops). (Req 2.6)
      const { id, error } = await createDraftRevision(recipeId, v1);
      expect(id).toBeNull();
      expect(isViolation(error)).toBe(true);

      // The recipe still has exactly one draft.
      const drafts = (await versionsOf(recipeId)).filter((r) => r.status === 'draft');
      expect(drafts.length).toBe(1);
    });
  });

  // =====================================================================
  // Publish: readiness gate + R-02 read-never-recomputed (Req 9.1, 9.4)
  // =====================================================================
  describe('publish readiness gate reads R-02, never recomputes (Req 9.1, 9.4)', () => {
    it('rejects publish when r02_ready is false, then succeeds once the persisted flag is true', async () => {
      const recipeId = await createRecipe(10, 'kg');
      const v1 = await draftVersionId(recipeId);

      // Allergen complete but R-02 NOT ready → the gate rejects, referencing the R-02
      // gate. The determination is the persisted r02_ready flag READ by the seam
      // resolver, not a recomputation of the HACCP model (Req 9.1, 9.2, 9.4).
      await setReadiness(v1, false, true);
      const rejected = await publish(v1, TODAY());
      expect(rejected).not.toBeNull();
      expect((rejected as RpcError).message).toMatch(/R-02/i);
      expect((await versionRow(v1)).status).toBe('draft'); // no partial publish

      // Flip ONLY the persisted r02_ready flag to true; nothing about the recipe content
      // changed. Publish now succeeds — proving the gate READS the flag (Req 9.4).
      await setReadiness(v1, true, true);
      expect(await publish(v1, TODAY())).toBeNull();
      expect((await versionRow(v1)).status).toBe('published');
    });

    it('rejects publish when allergen completeness is unresolved (Req 9.1)', async () => {
      const recipeId = await createRecipe(10, 'kg');
      const v1 = await draftVersionId(recipeId);

      // R-02 ready but allergen completeness unresolved → rejected listing the gap.
      await setReadiness(v1, true, false);
      const rejected = await publish(v1, TODAY());
      expect(rejected).not.toBeNull();
      expect((rejected as RpcError).message).toMatch(/allergen/i);
      expect((await versionRow(v1)).status).toBe('draft');
    });
  });

  // =====================================================================
  // Publish: single-active window + effective dating + archival of superseded
  // (Req 3.1, 3.2, 3.5, 3.6)
  // =====================================================================
  describe('publish — single-active window, effective dating, archival of superseded (Req 3.1, 3.2, 3.5, 3.6)', () => {
    it('forward-supersede closes + archives the prior active version, leaving exactly one active', async () => {
      const recipeId = await createRecipe(10, 'kg');
      const today = TODAY();

      // ---- v1: publish effective today, then simulate it took effect yesterday so it is
      // a clean PAST-active prior with an OPEN window (Req 3.1). ----
      const v1 = await draftVersionId(recipeId);
      await setReadiness(v1, true, true);
      expect(await publish(v1, today)).toBeNull();
      await backdate(v1, 1); // effective_date := yesterday, window still open

      let versions = await versionsOf(recipeId);
      expect(coveringToday(versions, today).length).toBe(1);
      expect(activeVersion(versions, today)?.id).toBe(v1);

      // ---- v2: forward supersede NOW (Req 3.2, 3.6). Publishing effective today is
      // allowed (yesterday < today) and must close + archive v1, leaving v2 the single
      // active version. ----
      const { id: v2, error: revErr } = await createDraftRevision(recipeId, v1);
      expect(revErr).toBeNull();
      await setReadiness(v2 as string, true, true);
      expect(await publish(v2 as string, today)).toBeNull();

      versions = await versionsOf(recipeId);
      const v1Row = versions.find((r) => r.id === v1)!;
      expect(v1Row.status).toBe('archived'); // superseded prior archived (Req 3.6)
      expect(v1Row.effective_end).toBe(today); // window closed at the hand-off moment (Req 3.2)

      // Single-active invariant: exactly one version covers today, and it is v2 (Req 3.1, 3.3).
      expect(coveringToday(versions, today).length).toBe(1);
      expect(activeVersion(versions, today)?.id).toBe(v2);
    });

    it('rejects an at-or-behind (overlapping) effective date and leaves the active version unchanged (Req 3.5)', async () => {
      const recipeId = await createRecipe(10, 'kg');
      const today = TODAY();

      // Publish v1 effective today (it stays the active version).
      const v1 = await draftVersionId(recipeId);
      await setReadiness(v1, true, true);
      expect(await publish(v1, today)).toBeNull();

      // A new revision attempting to publish at the SAME effective date would make two
      // versions simultaneously active → rejected with an overlapping-window violation
      // (Req 3.5). v1 remains the single active version and the bad draft stays draft.
      const { id: bad, error: revErr } = await createDraftRevision(recipeId, v1);
      expect(revErr).toBeNull();
      await setReadiness(bad as string, true, true);
      const overlap = await publish(bad as string, today);
      expect(isViolation(overlap)).toBe(true);

      const versions = await versionsOf(recipeId);
      expect(coveringToday(versions, today).length).toBe(1);
      expect(activeVersion(versions, today)?.id).toBe(v1);
      expect(versions.find((r) => r.id === bad)!.status).toBe('draft');
    });
  });

  // -----------------------------------------------------------------------
  // Single-active oracle helpers (mirror get_recipe's Active_Published_Version rule)
  // -----------------------------------------------------------------------

  /** Published versions whose half-open window [effective_date, effective_end) covers `today`. */
  function coveringToday(rows: VersionRow[], today: string): VersionRow[] {
    return rows.filter(
      (r) =>
        r.status === 'published' &&
        r.effective_date !== null &&
        r.effective_date <= today &&
        (r.effective_end === null || r.effective_end > today),
    );
  }

  /** Active_Published_Version: published, effective_date <= today, latest effective_date then version. */
  function activeVersion(rows: VersionRow[], today: string): VersionRow | null {
    const candidates = rows
      .filter(
        (r) => r.status === 'published' && r.effective_date !== null && r.effective_date <= today,
      )
      .sort((a, b) => {
        if (a.effective_date! < b.effective_date!) return 1;
        if (a.effective_date! > b.effective_date!) return -1;
        return b.version_number - a.version_number;
      });
    return candidates[0] ?? null;
  }
});
