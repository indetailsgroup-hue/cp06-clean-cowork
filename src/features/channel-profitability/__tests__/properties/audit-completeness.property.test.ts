// src/features/channel-profitability/__tests__/properties/audit-completeness.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Channel Profitability (A15) — append-only audit
// completeness, immutability, and A14-basis traceability.
// (Feature: channel-profitability / Property 8 — every privileged channel-profitability
//  mutation writes exactly one provenance-carrying audit row carrying the A14 basis
//  source; the log rejects UPDATE/DELETE; audit reads are RLS-scoped.)
//
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 7.6**
//   - Property 8: Append-only audit completeness, immutability, and A14-basis traceability
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 8 describes DATABASE behaviour evaluated against the persisted
// `public.channel_profitability_audit_log` after each privileged SECURITY DEFINER
// mutation:
//
//   * COMPLETENESS (Req 6.1) — every one of the four privileged channel-profitability
//       mutations
//         create_channel_input        -> channel_input_created
//         retire_channel_input         -> channel_input_retired
//         compute_channel_profitability-> profitability_computed
//         post_profitability_snapshot  -> snapshot_posted
//     appends EXACTLY ONE `channel_profitability_audit_log` row carrying the correct
//     `event_type`, the affected entity reference (`entity_ref`), the `brand_scope` and
//     any `site_code`, the canonical `channel`, the `provenance`, `performed_by`
//     (via `public.resolve_actor()`), and `performed_at`.
//   * A14-BASIS TRACEABILITY (Req 6.3, 6.4) — the cost-consuming events
//     (profitability_computed, snapshot_posted) additionally carry the
//     `a14_basis_source` identifying which A14 read RPC / snapshot + basis supplied the
//     A14_Cost_Basis, so a posted channel margin figure is traceable through the log
//     back to the A14 basis, the resolved revenue inputs, and the actor.
//   * IMMUTABILITY (Req 6.2, 7.6) — the append-only `prevent_channel_profitability_audit_mutation`
//     trigger rejects every UPDATE and DELETE against a persisted entry; the row is left
//     byte-for-byte unchanged.
//   * RLS-SCOPED READS (Req 6.1) — `get_channel_profitability_audit` returns only the
//     entries the caller may see; the Finance/Costing-gated principal reads its own
//     brand's entries.
//
// There is no client-side function to property-test — the behaviour lives entirely in the
// SECURITY DEFINER RPCs and the append-only trigger — so, exactly as the sibling
// costing-engine / recipe-bom-management / ai-* suites do, we drive a REAL Supabase
// instance through differently-claimed JWTs and read the audit log back via the service
// role (which bypasses RLS for fixture inspection).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the JWT set (admin + finance/costing)
// are present, so the default `npm test` / CI run without a database stays green
// (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       roles includes 'admin' → is_recipe_author() (seeds the A3 menu/recipe/version),
//       is_recipe_publisher() (publishes the recipe version), is_costing_role() and
//       is_finance_reader() (may run every cost + channel mutation).
//   SUPABASE_INTEGRATION_FINANCE_JWT
//       The Finance/Costing persona: roles includes 'finance' → is_costing_role() and
//       is_finance_reader() = true. It performs the A14 cost mutations (rate, standard
//       cost, posting) and every A15 channel mutation (inputs, computation, posting).
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering +
//      autonomy + recipe-bom + costing-engine + channel-profitability):
//        supabase start
//        supabase db reset
//
//   2. Provision the users and mint a JWT for each (admin and a finance principal) and
//      export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_FINANCE_JWT=<finance JWT>
//
//   3. Run just this file (no watch):
//        npx vitest run src/features/channel-profitability/__tests__/properties/audit-completeness.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive. The full-lifecycle property seeds an A14 posted menu cost
// and performs ~20 RPC/SELECT calls per run, so it uses a small run floor; the lighter
// immutability property uses a larger one.
const DB_RUNS_LIFECYCLE = 3;
const DB_RUNS_IMMUTABLE = 12;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy/recipe/costing pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const FINANCE_JWT = process.env.SUPABASE_INTEGRATION_FINANCE_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The connection env plus the admin + finance/costing JWTs are all required — partial
// configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(FINANCE_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing audit-row reads. */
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

// The four privileged channel-profitability mutations, in channel_event_type enum order.
type ChannelEventType =
  | 'channel_input_created'
  | 'channel_input_retired'
  | 'profitability_computed'
  | 'snapshot_posted';

const ALL_EVENT_TYPES: readonly ChannelEventType[] = [
  'channel_input_created',
  'channel_input_retired',
  'profitability_computed',
  'snapshot_posted',
];

// The cost-consuming events whose audit row MUST carry a non-empty a14_basis_source
// (Req 6.3, 6.4).
const A14_TRACED_EVENT_TYPES: ReadonlySet<ChannelEventType> = new Set<ChannelEventType>([
  'profitability_computed',
  'snapshot_posted',
]);

// A persisted channel_profitability_audit_log row (loose shape — repo tsconfig has `strict` off).
interface AuditRow {
  id: string;
  event_type: ChannelEventType;
  entity_ref: string;
  brand_scope: string;
  site_code: string | null;
  channel: string;
  provenance: Record<string, unknown> | null;
  a14_basis_source: Record<string, unknown> | null;
  performed_by: string;
  performed_at: string;
}

// Process-unique stamp so provisioned sites/companies/ingredients never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$) site_code. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CAD-${mid}-01`;
}

let ingSeq = 0;
/** A unique ingredient_code for the A2 master fixtures. */
function nextIngredientCode(): string {
  ingSeq += 1;
  return `A15-ING-${RUN_STAMP}-${String(ingSeq).padStart(4, '0')}`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// Round to 4 decimals so generated money values fit numeric(14,4) cleanly.
function money4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

// publish_recipe_version rejects an effective_date before current_date, so publish (and the
// costing dates resolved against the Active_Published_Version) must be today or later.
function isoDatePlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const PUBLISH_EFFECTIVE_DATE = isoDatePlus(0);

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'channel-profitability — append-only audit completeness, immutability, and A14-basis traceability (DB properties)',
  () => {
    const admin = DB_READY
      ? makeJwtClient(ADMIN_JWT as string)
      : (null as unknown as SupabaseClient);
    const finance = DB_READY
      ? makeJwtClient(FINANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // The in-scope brand (company) + one active site provisioned for this suite.
    let brandIn = '';
    let siteIn = '';

    // Fixtures created across runs — torn down in afterAll (audit rows are LEFT in place).
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    const createdRecipeIds: string[] = [];
    const createdMenuIds: string[] = [];
    const createdMenuItemIds: string[] = [];
    const createdCostSnapshotIds: string[] = [];

    // A known append-only audit row the immutability property repeatedly attacks.
    let immutableAuditId = '';
    let immutableAuditPerformedBy = '';

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 brand/site, A2 ingredient, A3 recipe/menu, A14 cost)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15@example.test',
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

    /** Seed one A2 ingredient (base_unit 'kg') and return its id. */
    async function provisionIngredient(): Promise<string> {
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: nextIngredientCode(),
          name: `A15 ingredient ${RUN_STAMP}-${createdIngredientIds.length}`,
          base_unit: 'kg',
          is_ccp: false,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision ingredient: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      createdIngredientIds.push(id);
      return id;
    }

    /** create_cost_rate (A14) for an ingredient, brand-scoped with an open window. */
    async function provisionCostRate(ingredientRef: string, unitCost: number): Promise<void> {
      const { error } = await finance.rpc('create_cost_rate', {
        p_ingredient_ref: ingredientRef,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brandIn,
        p_unit_cost: unitCost,
        p_base_uom: 'kg',
        p_effective_date: '2000-01-01',
        p_effective_end: null,
      });
      if (error) throw new Error(`seed create_cost_rate failed: ${error.message}`);
    }

    /**
     * Seed an A3 recipe (admin authoring) with its initial draft version 1, a single
     * ingredient BOM line (uom matches the ingredient base_unit so explosion_ok), set the
     * readiness flags, publish the version effective in the past, and create a menu +
     * menu_item referencing the recipe. Returns the published recipe_version id and the
     * menu_item id so get_menu_cost can resolve a posted snapshot.
     */
    async function provisionPublishedMenuItem(
      ingredientRef: string,
    ): Promise<{ versionId: string; menuItemId: string }> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;

      const recipe = await admin.rpc('create_recipe', {
        p_brand_scope: brandIn,
        p_name: `A15 recipe ${tag}`,
        p_yield_qty: 1,
        p_yield_uom: 'kg',
      });
      if (recipe.error || typeof recipe.data !== 'string') {
        throw new Error(`seed create_recipe failed: ${recipe.error?.message ?? 'unknown'}`);
      }
      const recipeId = recipe.data as string;
      createdRecipeIds.push(recipeId);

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

      const { error: lineErr } = await svc.from('bom_line').insert({
        recipe_version_id: versionId,
        component_kind: 'ingredient',
        ingredient_ref: ingredientRef,
        quantity: 1,
        uom: 'kg', // identity-conversion to the ingredient base_unit -> explosion_ok
        sales_type: null,
        is_packaging: false,
      });
      if (lineErr) throw new Error(`seed bom_line insert failed: ${lineErr.message}`);

      // The publish readiness gate READS the persisted r02_ready + allergen_complete flags
      // (the seam resolvers); set them out-of-band so publish is gated only on dating.
      const { error: readyErr } = await svc
        .from('recipe_version')
        .update({ r02_ready: true, allergen_complete: true })
        .eq('id', versionId);
      if (readyErr) throw new Error(`seed setReadiness failed: ${readyErr.message}`);

      // Publish the version effective in the distant past so it is the Active_Published_Version
      // for every costing date used below.
      const pub = await admin.rpc('publish_recipe_version', {
        p_recipe_version_id: versionId,
        p_effective_date: PUBLISH_EFFECTIVE_DATE,
      });
      if (pub.error) throw new Error(`seed publish_recipe_version failed: ${pub.error.message}`);

      // Create the A3 menu + menu_item that resolves to this recipe (get_menu_cost reads
      // menu_item.recipe_id -> Active_Published_Version).
      const menu = await admin.rpc('create_menu', {
        p_name: `A15 menu ${tag}`,
        p_brand_scope: brandIn,
      });
      if (menu.error || typeof menu.data !== 'string') {
        throw new Error(`seed create_menu failed: ${menu.error?.message ?? 'unknown'}`);
      }
      const menuId = menu.data as string;
      createdMenuIds.push(menuId);

      const { data: item, error: itemErr } = await svc
        .from('menu_item')
        .insert({ menu_id: menuId, name: `A15 item ${tag}`, recipe_id: recipeId })
        .select('id')
        .single();
      if (itemErr || !item) {
        throw new Error(`seed menu_item insert failed: ${itemErr?.message ?? 'unknown'}`);
      }
      const menuItemId = item.id as string;
      createdMenuItemIds.push(menuItemId);

      return { versionId, menuItemId };
    }

    /**
     * Compute and POST an A14 standard cost snapshot for the recipe version + sales type so
     * get_menu_cost(..., 'standard') returns { available: true, status: 'posted' } and
     * compute_channel_profitability can consume the A14 basis verbatim.
     */
    async function provisionPostedStandardCost(
      versionId: string,
      salesType: string,
      costingDate: string,
    ): Promise<void> {
      const std = await finance.rpc('compute_standard_cost', {
        p_recipe_version_id: versionId,
        p_sales_type: salesType,
        p_costing_date: costingDate,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brandIn,
      });
      if (std.error || typeof std.data !== 'string') {
        throw new Error(`seed compute_standard_cost failed: ${std.error?.message ?? 'unknown'}`);
      }
      const stdSnapId = std.data as string;
      createdCostSnapshotIds.push(stdSnapId);

      const post = await finance.rpc('post_snapshot', { p_snapshot_id: stdSnapId });
      if (post.error) throw new Error(`seed post_snapshot failed: ${post.error.message}`);
    }

    /** create_channel_input → the new input id. */
    async function createChannelInput(args: {
      kind: 'channel_price' | 'aggregator_commission' | 'platform_fee';
      menuItemId: string;
      baseSalesType: string;
      subChannel: string | null;
      value: number;
      vatHandling: 'inclusive' | 'exclusive' | null;
      effectiveDate: string;
      effectiveEnd: string | null;
    }): Promise<string> {
      const { data, error } = await finance.rpc('create_channel_input', {
        p_kind: args.kind,
        p_menu_item_id: args.menuItemId,
        p_base_sales_type: args.baseSalesType,
        p_sub_channel: args.subChannel,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brandIn,
        p_value: args.value,
        p_vat_handling: args.vatHandling,
        p_effective_date: args.effectiveDate,
        p_effective_end: args.effectiveEnd,
      });
      if (error || typeof data !== 'string') {
        throw new Error(`create_channel_input failed: ${error?.message ?? 'no id'}`);
      }
      return data as string;
    }

    /** Read every audit row for a specific (event_type, entity_ref) pair (RLS-bypassed). */
    async function auditRowsFor(
      eventType: ChannelEventType,
      entityRef: string,
    ): Promise<AuditRow[]> {
      const { data, error } = await svc
        .from('channel_profitability_audit_log')
        .select('*')
        .eq('event_type', eventType)
        .eq('entity_ref', entityRef);
      if (error) throw new Error(`channel_profitability_audit_log read failed: ${error.message}`);
      return (data ?? []) as AuditRow[];
    }

    /** Canonical channel id used by the RPCs: `base_sales_type:sub_channel` (sub blank when null). */
    function channelId(baseSalesType: string, subChannel: string | null): string {
      return `${baseSalesType}:${subChannel ?? ''}`;
    }

    /**
     * Assert that a mutation appended EXACTLY ONE audit row of `eventType` for `entityRef`
     * (Req 6.1) carrying the correct brand/site/channel/provenance/actor, and return it for
     * any further (a14_basis_source / traceability) assertions.
     */
    async function expectExactlyOneAudit(
      eventType: ChannelEventType,
      entityRef: string,
      expectedChannel: string,
    ): Promise<AuditRow> {
      const rows = await auditRowsFor(eventType, entityRef);
      expect(rows.length).toBe(1);
      const row = rows[0];
      // brand_scope is always present and matches the in-scope brand (Req 6.1).
      expect(row.brand_scope).toBe(brandIn);
      // Every mutation in this suite is brand-scoped, so site_code is null (Req 6.1).
      expect(row.site_code).toBeNull();
      // The canonical channel id travels with the entry (Req 6.1).
      expect(row.channel).toBe(expectedChannel);
      // performed_by is resolved via public.resolve_actor() — a non-empty actor (Req 6.1).
      expect(typeof row.performed_by).toBe('string');
      expect((row.performed_by ?? '').length).toBeGreaterThan(0);
      // The figure's full provenance travels with the entry (Req 6.1).
      expect(row.provenance !== null && typeof row.provenance === 'object').toBe(true);
      // performed_at is a UTC timestamp (Req 6.1).
      expect(typeof row.performed_at).toBe('string');
      expect((row.performed_at ?? '').length).toBeGreaterThan(0);
      // a14_basis_source is ALWAYS present as a jsonb object; for the cost-consuming events
      // it must be non-empty and identify the A14 basis (Req 6.3, 6.4).
      expect(row.a14_basis_source !== null && typeof row.a14_basis_source === 'object').toBe(true);
      if (A14_TRACED_EVENT_TYPES.has(eventType)) {
        const src = (row.a14_basis_source ?? {}) as Record<string, unknown>;
        expect(Object.keys(src).length).toBeGreaterThan(0);
        // Traceable to the A14 read RPC + basis that produced the figure (Req 6.3).
        expect(src.rpc).toBe('get_menu_cost');
        expect(src.basis).toBe('standard');
      }
      return row;
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      // Provision the in-scope brand + one active site so brand_scope validates against
      // public.get_active_site_codes() inside the write RPCs.
      brandIn = await provisionCompany();
      siteIn = nextSiteCode();
      await provisionLocation(brandIn, siteIn);

      // Seed one fixed append-only audit row (a channel_input_created entry) for the
      // immutability property to attack repeatedly without mutating any business state.
      const ingredientRef = await provisionIngredient();
      const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);
      const inputId = await createChannelInput({
        kind: 'platform_fee',
        menuItemId,
        baseSalesType: 'delivery',
        subChannel: 'first_party',
        value: 5,
        vatHandling: null,
        effectiveDate: '2000-01-01',
        effectiveEnd: null,
      });
      const rows = await auditRowsFor('channel_input_created', inputId);
      if (rows.length !== 1) {
        throw new Error(`expected one seed audit row, found ${rows.length}`);
      }
      immutableAuditId = rows[0].id;
      immutableAuditPerformedBy = rows[0].performed_by;
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // channel_profitability_audit_log is append-only (DB trigger) — its rows are
      // intentionally LEFT in place. Remove only the seeded business rows. Note: a POSTED
      // profitability_snapshot is immutable (the guard rejects DELETE), so those rows remain;
      // draft snapshots and the channel-revenue inputs delete cleanly. Best-effort, in
      // FK-dependency-safe order.
      if (brandIn) {
        await svc.from('profitability_snapshot').delete().eq('brand_scope', brandIn).eq('status', 'draft');
        await svc.from('channel_revenue_input').delete().eq('brand_scope', brandIn);
      }
      if (createdCostSnapshotIds.length > 0) {
        await svc.from('cost_snapshot').delete().in('id', createdCostSnapshotIds);
      }
      if (createdMenuItemIds.length > 0) {
        await svc.from('menu_item').delete().in('id', createdMenuItemIds);
      }
      if (createdMenuIds.length > 0) {
        await svc.from('menu').delete().in('id', createdMenuIds);
      }
      if (brandIn) {
        await svc.from('cost_rate').delete().eq('brand_scope', brandIn);
      }
      if (createdRecipeIds.length > 0) {
        await svc.from('recipe').delete().in('id', createdRecipeIds);
      }
      if (createdIngredientIds.length > 0) {
        await svc.from('ingredient').delete().in('id', createdIngredientIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Property 8 (completeness + A14-basis traceability): every privileged mutation appends
    // exactly one correct, provenance-carrying audit entry; the cost-consuming events carry
    // the a14_basis_source; a posted channel margin figure is traceable through the log to
    // the A14 basis and the actor. Audit reads are RLS-scoped.
    //   Req 6.1, 6.3, 6.4
    // =====================================================================
    describe('Feature: channel-profitability, Property 8: Append-only audit completeness, immutability, and A14-basis traceability (every privileged mutation writes exactly one correct entry)', () => {
      it('every one of the four privileged channel-profitability mutations appends exactly one correct channel_profitability_audit_log entry (cost-consuming events carry the a14_basis_source; posted figures are traceable)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.record({
              price: fc.double({ min: 1, max: 500, noNaN: true }),
              commission: fc.double({ min: 0, max: 100, noNaN: true }),
              fee: fc.double({ min: 0, max: 50, noNaN: true }),
              unitCost: fc.double({ min: 0.5, max: 100, noNaN: true }),
              promoDiscount: fc.double({ min: 0, max: 50, noNaN: true }),
              vatHandling: fc.constantFrom<'inclusive' | 'exclusive'>('inclusive', 'exclusive'),
              salesType: fc.constantFrom<'dine_in' | 'delivery' | 'takeaway'>(
                'dine_in',
                'delivery',
                'takeaway',
              ),
              subChannel: fc.constantFrom<'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party'>(
                'grabfood',
                'lineman',
                'robinhood',
                'line_oa',
                'first_party',
              ),
              monthIdx: fc.integer({ min: 1, max: 12 }),
            }),
            async (g) => {
              const price = money4(g.price);
              const commission = money4(g.commission);
              const fee = money4(g.fee);
              const unitCost = money4(g.unitCost);
              const promo = money4(g.promoDiscount);
              const costingDate = PUBLISH_EFFECTIVE_DATE;
              const salesType = g.salesType;
              const subChannel = g.subChannel;
              const channel = channelId(salesType, subChannel);
              const observed = new Set<ChannelEventType>();

              // Fresh A2 ingredient + A14 cost rate + A3 published menu item + posted A14
              // standard cost per run → no cross-run interference and an AVAILABLE, POSTED
              // A14 basis for compute_channel_profitability to consume verbatim.
              const ingredientRef = await provisionIngredient();
              await provisionCostRate(ingredientRef, unitCost);
              const { versionId, menuItemId } = await provisionPublishedMenuItem(ingredientRef);
              await provisionPostedStandardCost(versionId, salesType, costingDate);

              // 1) create_channel_input — the three inputs compute requires, plus assert each
              //    audits channel_input_created exactly once.
              const priceId = await createChannelInput({
                kind: 'channel_price',
                menuItemId,
                baseSalesType: salesType,
                subChannel,
                value: price,
                vatHandling: g.vatHandling,
                effectiveDate: '2000-01-01',
                effectiveEnd: null,
              });
              await expectExactlyOneAudit('channel_input_created', priceId, channel);
              observed.add('channel_input_created');

              const commissionId = await createChannelInput({
                kind: 'aggregator_commission',
                menuItemId,
                baseSalesType: salesType,
                subChannel,
                value: commission,
                vatHandling: null,
                effectiveDate: '2000-01-01',
                effectiveEnd: null,
              });
              await expectExactlyOneAudit('channel_input_created', commissionId, channel);

              const feeId = await createChannelInput({
                kind: 'platform_fee',
                menuItemId,
                baseSalesType: salesType,
                subChannel,
                value: fee,
                vatHandling: null,
                effectiveDate: '2000-01-01',
                effectiveEnd: null,
              });
              await expectExactlyOneAudit('channel_input_created', feeId, channel);

              // 2) retire_channel_input — close the price window in the distant future (append
              //    style; the input still covers the costing date), audits channel_input_retired.
              const retire = await finance.rpc('retire_channel_input', {
                p_input_id: priceId,
                p_effective_end: '2099-12-31',
              });
              expect(toErr(retire.error)).toBeNull();
              await expectExactlyOneAudit('channel_input_retired', priceId, channel);
              observed.add('channel_input_retired');

              // 3) compute_channel_profitability — consumes the POSTED A14 basis verbatim,
              //    writes a DRAFT snapshot, audits profitability_computed carrying the
              //    a14_basis_source (Req 6.1, 6.3).
              const compute = await finance.rpc('compute_channel_profitability', {
                p_menu_item_id: menuItemId,
                p_recipe_version_id: versionId,
                p_base_sales_type: salesType,
                p_sub_channel: subChannel,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
                p_costing_date: costingDate,
                p_cost_basis: 'standard',
                p_food_cost_denominator: 'net_revenue',
                p_promo_discount: promo,
                p_vat_rate: 0.07,
                p_viability_threshold: 0,
              });
              expect(toErr(compute.error)).toBeNull();
              const snapshotId = compute.data as string;
              expect(typeof snapshotId).toBe('string');
              const computedAudit = await expectExactlyOneAudit(
                'profitability_computed',
                snapshotId,
                channel,
              );
              observed.add('profitability_computed');

              // 4) post_profitability_snapshot — draft -> posted, audits snapshot_posted
              //    carrying the SAME a14_basis_source (Req 5.1, 6.1, 6.3).
              const post = await finance.rpc('post_profitability_snapshot', {
                p_snapshot_id: snapshotId,
              });
              expect(toErr(post.error)).toBeNull();
              const postedAudit = await expectExactlyOneAudit('snapshot_posted', snapshotId, channel);
              observed.add('snapshot_posted');

              // Traceability (Req 6.4): the posted figure is traceable through the log back to
              // the A14 basis — the snapshot_posted entry carries the same A14 basis source the
              // profitability_computed entry recorded (same rpc + basis), tying the posted
              // margin to the A14_Cost_Basis that produced it.
              const computedSrc = (computedAudit.a14_basis_source ?? {}) as Record<string, unknown>;
              const postedSrc = (postedAudit.a14_basis_source ?? {}) as Record<string, unknown>;
              expect(postedSrc.rpc).toBe(computedSrc.rpc);
              expect(postedSrc.basis).toBe(computedSrc.basis);

              // RLS-scoped read (Req 6.1): the Finance/Costing principal reads back the
              // entity's audit trail via the read RPC, and every privileged event is present.
              const auditRead = await finance.rpc('get_channel_profitability_audit', {
                p_event_type: null,
                p_entity_ref: snapshotId,
                p_brand_scope: brandIn,
                p_site_code: null,
                p_channel: null,
                p_performed_by: null,
                p_from: null,
                p_to: null,
              });
              expect(toErr(auditRead.error)).toBeNull();
              const visible = (auditRead.data ?? []) as AuditRow[];
              // The snapshot entity carries both profitability_computed and snapshot_posted.
              const visibleEvents = new Set(visible.map((r) => r.event_type));
              expect(visibleEvents.has('profitability_computed')).toBe(true);
              expect(visibleEvents.has('snapshot_posted')).toBe(true);
              for (const r of visible) {
                expect(r.brand_scope).toBe(brandIn);
              }

              // Completeness: this run exercised — and audited — every privileged event type.
              for (const ev of ALL_EVENT_TYPES) {
                expect(observed.has(ev)).toBe(true);
              }
              expect(A14_TRACED_EVENT_TYPES.size).toBe(2); // (keeps the traced-set referenced)
            },
          ),
          { numRuns: DB_RUNS_LIFECYCLE },
        );
      });
    });

    // =====================================================================
    // Property 8 (immutability): the append-only prevent_channel_profitability_audit_mutation
    // trigger rejects every UPDATE and DELETE; the persisted entry is unchanged.
    //   Req 6.2, 7.6
    // =====================================================================
    describe('Feature: channel-profitability, Property 8: Append-only audit completeness, immutability, and A14-basis traceability (the log rejects UPDATE/DELETE)', () => {
      it('every UPDATE or DELETE against a persisted channel_profitability_audit_log entry is rejected and the row is left unchanged', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'update' | 'delete'>('update', 'delete'),
            fc.string({ minLength: 1, maxLength: 24 }),
            async (op, mutatedActor) => {
              if (op === 'update') {
                // The before update trigger raises before any column is written.
                const { error } = await svc
                  .from('channel_profitability_audit_log')
                  .update({ performed_by: mutatedActor })
                  .eq('id', immutableAuditId);
                expect(toErr(error)).not.toBeNull();
              } else {
                const { error } = await svc
                  .from('channel_profitability_audit_log')
                  .delete()
                  .eq('id', immutableAuditId);
                expect(toErr(error)).not.toBeNull();
              }

              // The row remains present and byte-for-byte unchanged (Req 6.2, 7.6).
              const { data, error: readErr } = await svc
                .from('channel_profitability_audit_log')
                .select('id, performed_by')
                .eq('id', immutableAuditId)
                .single();
              expect(toErr(readErr)).toBeNull();
              expect((data as { id: string }).id).toBe(immutableAuditId);
              expect((data as { performed_by: string }).performed_by).toBe(
                immutableAuditPerformedBy,
              );
            },
          ),
          { numRuns: DB_RUNS_IMMUTABLE },
        );
      });
    });
  },
);
