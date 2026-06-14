// src/features/channel-profitability/__tests__/integration/channel-profitability-lifecycle.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the Channel Profitability (A15) CHANNEL-INPUT / PROFITABILITY
// lifecycle, exercised against a REAL Supabase instance with the channel-profitability
// migration surface applied (20260609000000-06), layered on A1 + C12 + the A2 ingredient
// master + the A3 recipe/BOM/menu contract + the A14 costing-engine cost read RPCs and
// posted cost snapshots.
// (Feature: channel-profitability / Costing_Role — Module A15 — task 16.1)
//
// **Validates: Requirements 1.2, 1.3, 1.6, 2.1, 2.7, 2.8, 2.9, 5.1, 5.2, 5.5, 8.1**
//   - create_channel_input rejects an OVERLAPPING effective window for the same kind +
//     MenuItem + Channel + exact scope (the channel_input_no_overlap gist exclusion /
//     explicit pre-check), validates the Site_Code / Brand_Scope against
//     public.get_active_site_codes() (A1), and rejects scope-coherence / window-order /
//     per-kind value-range violations                          (Req 1.2, 1.3, 1.6)
//   - resolve_channel_input selects the single input whose half-open window covers the
//     computation date, preferring a Site_Code-scoped input OVER a brand-wide input, and
//     returns an explicit no_input_in_effect error (never a default / zero value) when none
//     applies                                                            (Req 1.9, 1.8)
//   - compute_channel_profitability actually CALLS public.get_menu_cost (consume the A14
//     basis, never recompute cost) and stores the returned A14 cost figure VERBATIM with
//     its a14_cost_basis_source + provenance when an AVAILABLE, POSTED basis exists
//                                                              (Req 2.1, 2.8, 2.9, 8.1)
//   - compute_channel_profitability FAILS CLOSED on a seeded unavailable A14 basis — it
//     raises channel_cost_unavailable, writes NO profitability_snapshot, and substitutes
//     no default / zero cost (Property 3)                                (Req 2.7, 8.1)
//   - the draft -> post_profitability_snapshot -> posted-immutability path: a posted
//     snapshot's frozen-field UPDATE and its DELETE are both rejected as immutable
//     (check_violation), and a correction APPENDS a new draft referencing the original via
//     corrects_snapshot_id, never mutating the posted original    (Req 5.1, 5.2, 5.5)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These assertions describe DATABASE behaviour that can only be evaluated against a real
// Postgres/Supabase instance with the full A1 -> C12 -> A2 -> A3 -> A14 -> A15 migration
// surface applied:
//
//   * public.create_channel_input (20260609000003) re-checks is_costing_role() FIRST,
//     validates the Site_Code / Brand_Scope against public.get_active_site_codes(),
//     enforces scope coherence, window order, the per-kind value range, and an explicit
//     overlap pre-check (the channel_input_no_overlap gist exclusion backstops), inserts
//     with created_by = resolve_actor(), and audits channel_input_created (Req 1.2-1.6).
//   * public.resolve_channel_input (20260609000006) wraps the shared
//     resolve_channel_input_row twin: it returns the single input in effect, preferring a
//     site-scoped input over a brand-wide one (Req 1.9), and returns
//     { error: 'no_input_in_effect', ... } — never a default/zero — when none applies
//     (Req 1.8).
//   * public.compute_channel_profitability (20260609000004) obtains the A14_Cost_Basis
//     VERBATIM via public.get_menu_cost (never recomputing cost — Req 2.1, 2.8, 8.1),
//     FAILS CLOSED (writing no snapshot) when the basis is unavailable or not posted
//     (Req 2.7), and otherwise writes a DRAFT profitability_snapshot carrying the A14 cost
//     figure verbatim plus its a14_cost_basis_source + provenance (Req 2.9).
//   * public.post_profitability_snapshot (20260609000005) transitions a draft to posted;
//     the guard_profitability_snapshot_immutable trigger (20260609000001) then rejects any
//     frozen-field UPDATE and any DELETE of the posted snapshot (Req 5.1, 5.2). A
//     correction appends a new draft referencing the original via corrects_snapshot_id,
//     never mutating it (Req 5.5).
//
// There is no client-side function to integration-test, so — exactly as the sibling A14
// costing-engine standard-cost-lifecycle DB suite and the A15 audit-completeness /
// fail-closed property suites do — we drive a REAL Supabase instance through
// differently-claimed JWTs and the service role.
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
//       is_finance_reader().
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
//        npx vitest run src/features/channel-profitability/__tests__/integration/channel-profitability-lifecycle.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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
// configuration skips the whole suite (clean skip, exit 0).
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

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture reads/writes. */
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
 * True when an error is a DB-level validation rejection raised `using errcode =
 * 'check_violation'` (SQLSTATE 23514). When `needle` is supplied, the message must also
 * contain it (case-insensitive) so the assertion pins the SPECIFIC rejection path.
 */
function isCheckViolation(error: RpcError | null, needle?: string): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  const isCheck = code === '23514' || code === 'check_violation' || msg.includes('check_violation');
  if (!isCheck) return false;
  return needle ? msg.includes(needle.toLowerCase()) : true;
}

// Process-unique stamp so provisioned companies/sites/ingredients never collide between
// runs against a shared database. `L`-prefixed namespace (lifecycle) distinguishes it from
// the sibling A15 audit-completeness / fail-closed property suites.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

// publish_recipe_version rejects an effective_date before current_date, so publish (and the
// costing dates resolved against the Active_Published_Version) must be today or later.
function isoDatePlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const PUBLISH_EFFECTIVE_DATE = isoDatePlus(0);

let siteSeq = 0;
/** A fresh, valid (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$) site_code. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `L${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum, L-prefixed
  return `CLF-${mid}-01`;
}

let ingSeq = 0;
/** A unique ingredient_code for the A2 master fixtures. */
function nextIngredientCode(): string {
  ingSeq += 1;
  return `A15-LIFE-${RUN_STAMP}-${String(ingSeq).padStart(4, '0')}`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// A1-valid but deliberately UNPROVISIONED site_code (never in get_active_site_codes()).
const UNKNOWN_SITE_CODE = 'CLF-LNOPE99999-99';

type SalesType = 'dine_in' | 'delivery' | 'takeaway';
type SubChannel = 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party';

// A14 cost basis figure shape returned by get_menu_cost (loose — repo tsconfig has strict off).
interface MenuCostResult {
  available?: boolean;
  status?: string;
  menu_cost?: number | string;
  snapshot_id?: string;
  reason?: string;
  error?: string;
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'channel-profitability — channel-input / profitability lifecycle (integration)',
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

    // Fixtures created across the suite — torn down in afterAll.
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    const createdRecipeIds: string[] = [];
    const createdMenuIds: string[] = [];
    const createdMenuItemIds: string[] = [];
    const createdCostSnapshotIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 brand/site, A2 ingredient, A3 recipe/menu, A14 cost) —
    // verbatim pattern from the sibling A15 audit-completeness / fail-closed property suites.
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15-life@example.test',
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
     * Seed an A3 recipe (admin authoring) + its initial draft version 1, a single
     * identity-UOM ingredient BOM line (explosion_ok), set the readiness flags, publish the
     * version effective in the distant past, and create a menu + menu_item referencing the
     * recipe. Returns the published recipe_version id + the menu_item id so get_menu_cost
     * resolves the Active_Published_Version.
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

      // The publish readiness gate READS the persisted r02_ready + allergen_complete flags;
      // set them out-of-band so publish is gated only on dating.
      const { error: readyErr } = await svc
        .from('recipe_version')
        .update({ r02_ready: true, allergen_complete: true })
        .eq('id', versionId);
      if (readyErr) throw new Error(`seed setReadiness failed: ${readyErr.message}`);

      const pub = await admin.rpc('publish_recipe_version', {
        p_recipe_version_id: versionId,
        p_effective_date: PUBLISH_EFFECTIVE_DATE,
      });
      if (pub.error) throw new Error(`seed publish_recipe_version failed: ${pub.error.message}`);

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
     * Compute + POST an A14 standard cost snapshot for the recipe version + sales type so
     * get_menu_cost(..., 'standard') returns { available: true, status: 'posted' } and
     * compute_channel_profitability can consume the A14 basis verbatim.
     */
    async function provisionPostedStandardCost(
      versionId: string,
      salesType: SalesType,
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

    // -----------------------------------------------------------------------
    // RPC + service helpers
    // -----------------------------------------------------------------------

    /** create_channel_input (Costing_Role) → { id, error }. */
    async function createChannelInput(args: {
      kind: 'channel_price' | 'aggregator_commission' | 'platform_fee';
      menuItemId: string;
      baseSalesType: SalesType;
      subChannel: SubChannel | null;
      scope?: 'brand' | 'site';
      siteCode?: string | null;
      brandScope?: string;
      value: number;
      vatHandling?: 'inclusive' | 'exclusive' | null;
      effectiveDate?: string;
      effectiveEnd?: string | null;
    }): Promise<{ id: string | null; error: RpcError | null }> {
      const { data, error } = await finance.rpc('create_channel_input', {
        p_kind: args.kind,
        p_menu_item_id: args.menuItemId,
        p_base_sales_type: args.baseSalesType,
        p_sub_channel: args.subChannel,
        p_scope: args.scope ?? 'brand',
        p_site_code: args.siteCode ?? null,
        p_brand_scope: args.brandScope ?? brandIn,
        p_value: args.value,
        p_vat_handling: args.vatHandling ?? null,
        p_effective_date: args.effectiveDate ?? '2000-01-01',
        p_effective_end: args.effectiveEnd ?? null,
      });
      return { id: typeof data === 'string' ? data : null, error: toErr(error) };
    }

    /** Must-succeed create_channel_input → returns the new input id (throws otherwise). */
    async function seedChannelInput(args: Parameters<typeof createChannelInput>[0]): Promise<string> {
      const { id, error } = await createChannelInput(args);
      if (error || !id) {
        throw new Error(`seed create_channel_input (${args.kind}) failed: ${error?.message ?? 'no id'}`);
      }
      return id;
    }

    /** resolve_channel_input (read RPC) → parsed jsonb (a resolved input OR a no-input error). */
    async function resolveChannelInput(args: {
      kind: 'channel_price' | 'aggregator_commission' | 'platform_fee';
      menuItemId: string;
      baseSalesType: SalesType;
      subChannel: SubChannel | null;
      scope: 'brand' | 'site';
      siteCode?: string | null;
      computationDate: string;
    }): Promise<Record<string, unknown>> {
      const { data, error } = await finance.rpc('resolve_channel_input', {
        p_kind: args.kind,
        p_menu_item_id: args.menuItemId,
        p_base_sales_type: args.baseSalesType,
        p_sub_channel: args.subChannel,
        p_scope: args.scope,
        p_site_code: args.siteCode ?? null,
        p_brand_scope: brandIn,
        p_computation_date: args.computationDate,
      });
      if (error) throw new Error(`resolve_channel_input failed: ${error.message}`);
      return (data ?? {}) as Record<string, unknown>;
    }

    /** get_menu_cost (A14 read RPC) → parsed A14 cost basis figure. */
    async function getMenuCost(
      menuItemId: string,
      salesType: SalesType,
      costingDate: string,
      basis: 'standard' | 'actual',
    ): Promise<MenuCostResult> {
      const { data, error } = await finance.rpc('get_menu_cost', {
        p_menu_item_id: menuItemId,
        p_sales_type: salesType,
        p_costing_date: costingDate,
        p_basis: basis,
      });
      if (error) throw new Error(`get_menu_cost failed: ${error.message}`);
      return (data ?? {}) as MenuCostResult;
    }

    /** compute_channel_profitability (Costing_Role) → { id, error }. */
    async function computeProfitability(args: {
      menuItemId: string;
      versionId: string;
      baseSalesType: SalesType;
      subChannel: SubChannel | null;
      costingDate: string;
      costBasis?: 'standard' | 'actual';
      foodCostDenominator?: 'channel_price' | 'net_revenue';
      promoDiscount?: number;
      vatRate?: number;
      viabilityThreshold?: number;
    }): Promise<{ id: string | null; error: RpcError | null }> {
      const { data, error } = await finance.rpc('compute_channel_profitability', {
        p_menu_item_id: args.menuItemId,
        p_recipe_version_id: args.versionId,
        p_base_sales_type: args.baseSalesType,
        p_sub_channel: args.subChannel,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brandIn,
        p_costing_date: args.costingDate,
        p_cost_basis: args.costBasis ?? 'standard',
        p_food_cost_denominator: args.foodCostDenominator ?? 'net_revenue',
        p_promo_discount: args.promoDiscount ?? 0,
        p_vat_rate: args.vatRate ?? 0.07,
        p_viability_threshold: args.viabilityThreshold ?? 0,
      });
      return { id: typeof data === 'string' ? data : null, error: toErr(error) };
    }

    async function snapshotRow(id: string): Promise<Record<string, unknown>> {
      const { data, error } = await svc
        .from('profitability_snapshot')
        .select('*')
        .eq('id', id)
        .single();
      if (error || !data) {
        throw new Error(`profitability_snapshot read failed: ${error?.message ?? 'unknown'}`);
      }
      return data as Record<string, unknown>;
    }

    async function snapshotCountFor(menuItemId: string): Promise<number> {
      const { count, error } = await svc
        .from('profitability_snapshot')
        .select('id', { count: 'exact', head: true })
        .eq('menu_item_id', menuItemId);
      if (error) throw new Error(`profitability_snapshot count failed: ${error.message}`);
      return count ?? 0;
    }

    /**
     * Seed a fully computable subject: a fresh A2 ingredient + A14 cost rate + A3 published
     * menu item + a POSTED A14 standard cost, plus the three channel inputs a successful
     * computation needs. Returns the subject identifiers.
     */
    async function seedComputableSubject(opts?: {
      salesType?: SalesType;
      subChannel?: SubChannel | null;
      unitCost?: number;
      costingDate?: string;
    }): Promise<{
      versionId: string;
      menuItemId: string;
      salesType: SalesType;
      subChannel: SubChannel | null;
      costingDate: string;
    }> {
      const salesType = opts?.salesType ?? 'delivery';
      const subChannel = opts?.subChannel ?? 'grabfood';
      const unitCost = opts?.unitCost ?? 12;
      const costingDate = opts?.costingDate ?? PUBLISH_EFFECTIVE_DATE;

      const ingredientRef = await provisionIngredient();
      await provisionCostRate(ingredientRef, unitCost);
      const { versionId, menuItemId } = await provisionPublishedMenuItem(ingredientRef);
      await provisionPostedStandardCost(versionId, salesType, costingDate);

      await seedChannelInput({
        kind: 'channel_price',
        menuItemId,
        baseSalesType: salesType,
        subChannel,
        value: 200,
        vatHandling: 'inclusive',
      });
      await seedChannelInput({
        kind: 'aggregator_commission',
        menuItemId,
        baseSalesType: salesType,
        subChannel,
        value: 30,
      });
      await seedChannelInput({
        kind: 'platform_fee',
        menuItemId,
        baseSalesType: salesType,
        subChannel,
        value: 5,
      });

      return { versionId, menuItemId, salesType, subChannel, costingDate };
    }

    beforeAll(async () => {
      if (!DB_READY) return;
      // Provision the in-scope brand + one active site so brand_scope / site_code validate
      // against public.get_active_site_codes() inside the write RPCs.
      brandIn = await provisionCompany();
      siteIn = nextSiteCode();
      await provisionLocation(brandIn, siteIn);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Posted profitability_snapshots are permanent (the immutability guard rejects their
      // DELETE) — intentionally left in place. Remove, in FK-dependency-safe order: draft
      // snapshots (incl. appended corrections, whose corrects_snapshot_id self-FK is ON
      // DELETE RESTRICT but points at retained posted rows), the channel-revenue inputs, the
      // A14 cost snapshots / rates, the A3 menu items / menus / recipes, the A2 ingredients,
      // and the provisioned location / company. Best-effort.
      if (brandIn) {
        await svc
          .from('profitability_snapshot')
          .delete()
          .eq('brand_scope', brandIn)
          .eq('status', 'draft');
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
    // create_channel_input — overlap rejection + A1 site/brand validation + scope /
    // window / value rejects (Req 1.2, 1.3, 1.6)
    // =====================================================================
    describe('create_channel_input — overlap / A1 site-brand validation / scope-window-value rejects (Req 1.2, 1.3, 1.6)', () => {
      it('rejects an input whose effective window overlaps an existing input of the same kind + MenuItem + Channel + scope (Req 1.3)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);

        // First open-ended brand-wide ChannelPrice succeeds.
        const first = await createChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'grabfood',
          value: 150,
          vatHandling: 'inclusive',
        });
        expect(first.error).toBeNull();
        expect(first.id).not.toBeNull();

        // A second ChannelPrice whose window ([2010-01-01, ∞)) overlaps the first
        // ([2000-01-01, ∞)) for the SAME kind + MenuItem + Channel + exact (brand) scope is
        // rejected (Req 1.3).
        const overlap = await createChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'grabfood',
          value: 160,
          vatHandling: 'inclusive',
          effectiveDate: '2010-01-01',
        });
        expect(isCheckViolation(overlap.error, 'overlapping')).toBe(true);

        // A NON-overlapping window for the same kind + channel + scope is still accepted:
        // close the first window, then a later disjoint window inserts cleanly (the guard
        // targets only the simultaneously-in-effect case).
        const { data: firstRow } = await svc
          .from('channel_revenue_input')
          .select('id')
          .eq('id', first.id as string)
          .single();
        const retire = await finance.rpc('retire_channel_input', {
          p_input_id: (firstRow as Record<string, unknown>).id as string,
          p_effective_end: '2010-01-01',
        });
        expect(toErr(retire.error)).toBeNull();

        const disjoint = await createChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'grabfood',
          value: 160,
          vatHandling: 'inclusive',
          effectiveDate: '2010-01-01',
        });
        expect(disjoint.error).toBeNull();
        expect(disjoint.id).not.toBeNull();
      });

      it('rejects a site-scoped input whose Site_Code is not an active A1 location, and a brand-scoped input for an unknown brand (Req 1.2)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);

        // A syntactically valid but unprovisioned Site_Code → not in get_active_site_codes().
        const badSite = await createChannelInput({
          kind: 'platform_fee',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'grabfood',
          scope: 'site',
          siteCode: UNKNOWN_SITE_CODE,
          value: 5,
        });
        expect(isCheckViolation(badSite.error, 'site_code')).toBe(true);

        // A brand_scope (company_id) absent from get_active_site_codes() is likewise rejected.
        const badBrand = await createChannelInput({
          kind: 'platform_fee',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'grabfood',
          scope: 'brand',
          brandScope: randomUuid(),
          value: 5,
        });
        expect(isCheckViolation(badBrand.error, 'site_code')).toBe(true);
      });

      it('rejects scope-incoherent inputs: a site scope without a Site_Code and a brand scope carrying one (Req 1.6)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);

        const siteNoCode = await createChannelInput({
          kind: 'platform_fee',
          menuItemId,
          baseSalesType: 'takeaway',
          subChannel: 'first_party',
          scope: 'site',
          siteCode: null,
          value: 5,
        });
        expect(isCheckViolation(siteNoCode.error, 'site scope requires a site_code')).toBe(true);

        const brandWithCode = await createChannelInput({
          kind: 'platform_fee',
          menuItemId,
          baseSalesType: 'takeaway',
          subChannel: 'first_party',
          scope: 'brand',
          siteCode: siteIn,
          value: 5,
        });
        expect(
          isCheckViolation(brandWithCode.error, 'brand scope must not carry a site_code'),
        ).toBe(true);
      });

      it('rejects an ill-ordered effective window (effective_end on or before effective_date) (Req 1.4)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);

        const illOrdered = await createChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: 'dine_in',
          subChannel: 'first_party',
          value: 100,
          vatHandling: 'inclusive',
          effectiveDate: '2026-01-01',
          effectiveEnd: '2026-01-01', // half-open window: end must be strictly after start
        });
        expect(isCheckViolation(illOrdered.error, 'effective_end must be after effective_date')).toBe(
          true,
        );
      });

      it('rejects out-of-range per-kind values: a negative ChannelPrice and a commission outside 0..100 percent (Req 1.5)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);

        const negativePrice = await createChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'lineman',
          value: -1,
          vatHandling: 'inclusive',
        });
        expect(isCheckViolation(negativePrice.error)).toBe(true);

        const overCommission = await createChannelInput({
          kind: 'aggregator_commission',
          menuItemId,
          baseSalesType: 'delivery',
          subChannel: 'lineman',
          value: 150, // > 100 percent
        });
        expect(
          isCheckViolation(overCommission.error, 'aggregator_commission must be between 0 and 100'),
        ).toBe(true);
      });
    });

    // =====================================================================
    // resolve_channel_input — site-over-brand precedence + no-input error (never default/zero)
    // (Req 1.9, 1.8)
    // =====================================================================
    describe('resolve_channel_input — site-over-brand precedence + no-input error (Req 1.9, 1.8)', () => {
      it('prefers a Site_Code-scoped input over a brand-wide input when both cover the computation date (Req 1.9)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);
        const salesType: SalesType = 'delivery';
        const subChannel: SubChannel = 'robinhood';

        // Both a brand-wide ChannelPrice (150) and a site-scoped ChannelPrice (130) are in
        // effect for the same MenuItem + Channel → the site input WINS at site scope.
        await seedChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          scope: 'brand',
          value: 150,
          vatHandling: 'inclusive',
        });
        await seedChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          scope: 'site',
          siteCode: siteIn,
          value: 130,
          vatHandling: 'inclusive',
        });

        // Site scope: the site-scoped input (130) wins over the brand-wide input (150).
        const site = await resolveChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          scope: 'site',
          siteCode: siteIn,
          computationDate: '2026-05-15',
        });
        expect(site.error).toBeUndefined();
        expect(site.scope).toBe('site');
        expect(site.site_code).toBe(siteIn);
        expect(Number(site.value)).toBe(130);

        // Brand scope: only the brand-wide input (150) applies.
        const brand = await resolveChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          scope: 'brand',
          computationDate: '2026-05-15',
        });
        expect(brand.error).toBeUndefined();
        expect(brand.scope).toBe('brand');
        expect(Number(brand.value)).toBe(150);
      });

      it('returns an explicit no_input_in_effect error (never a default / zero value) when no input applies (Req 1.8)', async () => {
        const ingredientRef = await provisionIngredient();
        const { menuItemId } = await provisionPublishedMenuItem(ingredientRef);
        const salesType: SalesType = 'delivery';
        const subChannel: SubChannel = 'grabfood';

        // No input of ANY kind seeded for this subject → resolution returns the explicit
        // no_input_in_effect error, never a default / zero.
        const res = await resolveChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          scope: 'brand',
          computationDate: '2026-05-15',
        });
        expect(res.error).toBe('no_input_in_effect');
        expect(res.kind).toBe('channel_price');
        expect(res).not.toHaveProperty('value');
        expect(res.value).toBeUndefined();

        // A ChannelPrice that exists but is OUTSIDE the computation date's window also
        // resolves to no input (never a default / zero): a date before the open window start.
        await seedChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          value: 120,
          vatHandling: 'inclusive',
          effectiveDate: '2026-01-01',
        });
        const beforeWindow = await resolveChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          scope: 'brand',
          computationDate: '2025-12-31',
        });
        expect(beforeWindow.error).toBe('no_input_in_effect');
        expect(beforeWindow.value).toBeUndefined();
      });
    });

    // =====================================================================
    // compute_channel_profitability — consume get_menu_cost (never recompute), store the
    // A14 cost VERBATIM with a14_cost_basis_source + provenance (Req 2.1, 2.8, 2.9, 8.1)
    // =====================================================================
    describe('compute_channel_profitability — consumes get_menu_cost, stores the A14 cost verbatim (Req 2.1, 2.8, 2.9, 8.1)', () => {
      it('obtains the A14_Cost_Basis via get_menu_cost and stores it VERBATIM with its source + provenance into a DRAFT snapshot (Req 2.1, 2.8, 2.9)', async () => {
        const subject = await seedComputableSubject({
          salesType: 'delivery',
          subChannel: 'grabfood',
          unitCost: 12,
        });

        // The A14 basis this computation MUST consume verbatim (obtained independently via the
        // SAME read RPC compute_channel_profitability uses internally).
        const basis = await getMenuCost(
          subject.menuItemId,
          subject.salesType,
          subject.costingDate,
          'standard',
        );
        expect(basis.available).toBe(true);
        expect(basis.status).toBe('posted');
        expect(basis.menu_cost).not.toBeUndefined();
        const a14MenuCost = Number(basis.menu_cost);

        // Compute consumes the posted A14 basis and writes a DRAFT snapshot.
        const { id, error } = await computeProfitability({
          menuItemId: subject.menuItemId,
          versionId: subject.versionId,
          baseSalesType: subject.salesType,
          subChannel: subject.subChannel,
          costingDate: subject.costingDate,
          costBasis: 'standard',
        });
        expect(error).toBeNull();
        expect(id).not.toBeNull();

        const snap = await snapshotRow(id as string);
        expect(snap.status).toBe('draft');
        expect(snap.menu_item_id).toBe(subject.menuItemId);
        expect(snap.recipe_version_id).toBe(subject.versionId);

        // VERBATIM (Req 2.8): the stored a14_cost_basis equals the get_menu_cost figure
        // EXACTLY — A15 neither alters nor re-derives the A14 cost.
        expect(Number(snap.a14_cost_basis)).toBe(a14MenuCost);

        // a14_cost_basis_source identifies the A14 read RPC + basis that supplied the figure
        // and embeds the get_menu_cost response (Req 2.1, 2.9) — proving consume, not recompute.
        const source = snap.a14_cost_basis_source as {
          rpc?: string;
          basis?: string;
          source?: MenuCostResult;
        };
        expect(source.rpc).toBe('get_menu_cost');
        expect(source.basis).toBe('standard');
        expect(source.source?.snapshot_id).toBe(basis.snapshot_id);
        expect(Number(source.source?.menu_cost)).toBe(a14MenuCost);

        // Provenance carries the channel + sales type + the resolved input effective dates
        // (Req 2.9).
        const prov = snap.provenance as {
          channel?: string;
          sales_type?: string;
          price_effective_date?: string;
        };
        expect(prov.sales_type).toBe(subject.salesType);
        expect(nonEmpty(prov.channel)).toBe(true);
        expect(nonEmpty(prov.price_effective_date)).toBe(true);
      });
    });

    // =====================================================================
    // compute_channel_profitability — FAIL CLOSED on an unavailable A14 basis (Property 3)
    // (Req 2.7, 8.1)
    // =====================================================================
    describe('compute_channel_profitability — fails closed on an unavailable A14 basis, writing no snapshot (Req 2.7, 8.1)', () => {
      it('emits channel_cost_unavailable and writes NO profitability_snapshot when no posted A14 basis exists, even with all channel inputs in place (Req 2.7)', async () => {
        const salesType: SalesType = 'delivery';
        const subChannel: SubChannel = 'grabfood';
        const costingDate = PUBLISH_EFFECTIVE_DATE;

        // A published menu item with a cost RATE but NO computed/posted standard cost → the
        // A14 basis is unavailable (get_menu_cost reports no posted snapshot).
        const ingredientRef = await provisionIngredient();
        await provisionCostRate(ingredientRef, 12);
        const { versionId, menuItemId } = await provisionPublishedMenuItem(ingredientRef);

        // Sanity: the A14 basis really is unavailable for this subject.
        const basis = await getMenuCost(menuItemId, salesType, costingDate, 'standard');
        expect(basis.available ?? false).toBe(false);

        // Seed the three channel inputs a SUCCESSFUL computation needs, so the ONLY thing
        // missing is the A14 basis. If compute ever substituted a default/zero cost it would
        // succeed and write a snapshot — it must not.
        await seedChannelInput({
          kind: 'channel_price',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          value: 200,
          vatHandling: 'inclusive',
        });
        await seedChannelInput({
          kind: 'aggregator_commission',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          value: 30,
        });
        await seedChannelInput({
          kind: 'platform_fee',
          menuItemId,
          baseSalesType: salesType,
          subChannel,
          value: 5,
        });

        const before = await snapshotCountFor(menuItemId);
        const { id, error } = await computeProfitability({
          menuItemId,
          versionId,
          baseSalesType: salesType,
          subChannel,
          costingDate,
          costBasis: 'standard',
        });

        // FAIL CLOSED (Req 2.7, 8.1): no result id, an explicit channel_cost_unavailable
        // check_violation, and NO snapshot written (no default/zero cost substituted).
        expect(id).toBeNull();
        expect(isCheckViolation(error, 'channel_cost_unavailable')).toBe(true);
        expect(await snapshotCountFor(menuItemId)).toBe(before);
        expect(await snapshotCountFor(menuItemId)).toBe(0);
      });
    });

    // =====================================================================
    // draft → post_profitability_snapshot → posted-immutability + append-correction
    // (Req 5.1, 5.2, 5.5)
    // =====================================================================
    describe('draft → post → posted-immutability + append-correction (Req 5.1, 5.2, 5.5)', () => {
      it('posts a draft snapshot, then rejects a frozen-field UPDATE and the DELETE of the posted snapshot, and appends a correction as a new draft (Req 5.1, 5.2, 5.5)', async () => {
        const subject = await seedComputableSubject({
          salesType: 'takeaway',
          subChannel: 'line_oa',
          unitCost: 8,
        });

        // Produce a fresh DRAFT snapshot, then POST it (draft → posted, Req 5.1).
        const computed = await computeProfitability({
          menuItemId: subject.menuItemId,
          versionId: subject.versionId,
          baseSalesType: subject.salesType,
          subChannel: subject.subChannel,
          costingDate: subject.costingDate,
          costBasis: 'standard',
        });
        expect(computed.error).toBeNull();
        expect(computed.id).not.toBeNull();
        const snapshotId = computed.id as string;

        const draft = await snapshotRow(snapshotId);
        expect(draft.status).toBe('draft');

        const post = await finance.rpc('post_profitability_snapshot', {
          p_snapshot_id: snapshotId,
        });
        expect(toErr(post.error)).toBeNull();

        const posted = await snapshotRow(snapshotId);
        expect(posted.status).toBe('posted');
        expect(nonEmpty(posted.posted_by)).toBe(true);
        expect(posted.posted_at).not.toBeNull();
        const frozen = { ...posted };

        // A frozen-field UPDATE of the POSTED snapshot is rejected as immutable (Req 5.2).
        const { error: updErr } = await svc
          .from('profitability_snapshot')
          .update({ channel_margin: 999.99 })
          .eq('id', snapshotId);
        expect(isCheckViolation(toErr(updErr), 'immutable')).toBe(true);

        // The DELETE of the POSTED snapshot is rejected as immutable (Req 5.2).
        const { error: delErr } = await svc
          .from('profitability_snapshot')
          .delete()
          .eq('id', snapshotId);
        expect(isCheckViolation(toErr(delErr), 'immutable')).toBe(true);

        // The posted snapshot stands byte-for-byte unchanged — a permanent historical record.
        expect(await snapshotRow(snapshotId)).toEqual(frozen);

        // APPEND-ONLY CORRECTION (Req 5.5): a correction is a NEW draft referencing the
        // original posted snapshot via corrects_snapshot_id. Recomputing yields a fresh draft
        // (a draft is freely mutable), which we link back to the posted original — the
        // original is NEVER modified in place.
        const recompute = await computeProfitability({
          menuItemId: subject.menuItemId,
          versionId: subject.versionId,
          baseSalesType: subject.salesType,
          subChannel: subject.subChannel,
          costingDate: subject.costingDate,
          costBasis: 'standard',
        });
        expect(recompute.error).toBeNull();
        const correctionId = recompute.id as string;
        expect(correctionId).not.toBe(snapshotId);

        // Link the new draft to the posted original (a draft UPDATE is permitted by the guard).
        const { error: linkErr } = await svc
          .from('profitability_snapshot')
          .update({ corrects_snapshot_id: snapshotId })
          .eq('id', correctionId);
        expect(toErr(linkErr)).toBeNull();

        const correction = await snapshotRow(correctionId);
        expect(correction.status).toBe('draft');
        expect(correction.corrects_snapshot_id).toBe(snapshotId);

        // The original posted snapshot remains byte-for-byte unchanged and still posted.
        const afterOriginal = await snapshotRow(snapshotId);
        expect(afterOriginal).toEqual(frozen);
        expect(afterOriginal.status).toBe('posted');
      });
    });
  },
);
