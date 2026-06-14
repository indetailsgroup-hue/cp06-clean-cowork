// src/features/channel-profitability/__tests__/properties/fail-closed.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Channel Profitability (A15) — FAIL CLOSED on an
// unavailable A14 cost basis.
// (Feature: channel-profitability / Property 3 — when the required A14_Cost_Basis is
//  missing, unposted, or otherwise unavailable, compute_channel_profitability emits a
//  channel_cost_unavailable outcome, produces NO result, writes NO profitability_snapshot
//  row, and substitutes NO default/zero cost.)
//
// **Validates: Requirements 2.7**
//   - Property 3: Fail-closed — an unavailable A14 cost basis yields no result and no snapshot
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 3 describes DATABASE behaviour evaluated against the SECURITY DEFINER RPC
// `public.compute_channel_profitability` (migration 20260609000004). That RPC obtains the
// A14_Cost_Basis VERBATIM via `public.get_menu_cost` and FAILS CLOSED — raising a
// `check_violation` carrying a `channel_cost_unavailable` message — BEFORE it resolves any
// channel input or writes a snapshot, whenever the basis is unavailable or not posted.
//
// The fail-closed guarantee is the COMPLETE absence of side effects on the unavailable
// path, so each generated run:
//
//   1. Provisions a FRESH A1 brand/site, A2 ingredient, A14 cost rate, and A3
//      published menu item, then drives the A14 basis into one of three UNAVAILABLE
//      states (generated):
//        * no_posted_basis    — never compute/post a standard cost → get_menu_cost
//                               reports the basis unavailable (no posted snapshot).
//        * draft_only_basis   — compute a standard cost but DO NOT post it → the basis
//                               is either unavailable or not `posted`.
//        * wrong_basis_actual — post a STANDARD cost but request cost_basis = 'actual'
//                               → no posted actual snapshot exists for the subject.
//   2. Seeds the three channel inputs (ChannelPrice / AggregatorCommission / PlatformFee)
//      that a SUCCESSFUL computation needs, so that if the RPC ever substituted a default
//      or zero cost it WOULD succeed and write a snapshot. The fact that it does not is
//      the fail-closed proof.
//   3. Calls compute_channel_profitability and asserts it RAISES a channel_cost_unavailable
//      error (no result), and that NO profitability_snapshot row exists for the subject
//      (no snapshot, no default/zero cost substituted).
//
// There is no client-side function to property-test — the behaviour lives entirely in the
// SECURITY DEFINER RPC — so, exactly as the sibling costing-engine / recipe-bom-management /
// ai-* DB suites do, we drive a REAL Supabase instance through differently-claimed JWTs and
// read the snapshot table back via the service role (which bypasses RLS for inspection).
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
//       is_finance_reader() = true. It performs the A14 cost mutations and every A15
//       channel mutation.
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
//        npx vitest run src/features/channel-profitability/__tests__/properties/fail-closed.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive. Each run seeds an A1/A2/A3/A14 fixture stack and performs
// ~8-10 RPC/SELECT calls, so — matching the sibling DB-backed property convention
// (audit-completeness / authorization) — this uses a small run floor rather than the
// in-memory 100+.
const DB_RUNS_FAIL_CLOSED = 9;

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

/** Service-role client for provisioning, teardown, and RLS-bypassing snapshot reads. */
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

// Process-unique stamp so provisioned sites/companies/ingredients never collide between
// runs against a shared database.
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
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CST-${mid}-01`;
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

// The three ways the A14 cost basis is driven UNAVAILABLE for a real, published menu item.
type UnavailableMode = 'no_posted_basis' | 'draft_only_basis' | 'wrong_basis_actual';

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'channel-profitability — fail closed on an unavailable A14 cost basis (DB property)',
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

    // Fixtures created across runs — torn down in afterAll.
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    const createdRecipeIds: string[] = [];
    const createdMenuIds: string[] = [];
    const createdMenuItemIds: string[] = [];
    const createdCostSnapshotIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 brand/site, A2 ingredient, A3 recipe/menu, A14 cost)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15-fc@example.test',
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
     * menu_item id so get_menu_cost can resolve the Active_Published_Version.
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
     * Compute a DRAFT A14 standard cost snapshot for the recipe version + sales type. When
     * `post` is true the snapshot is also posted (a valid posted basis); when false it is
     * left DRAFT (an unposted basis — still fail-closed). Used to build the draft_only and
     * wrong_basis_actual modes.
     */
    async function provisionStandardCost(
      versionId: string,
      salesType: string,
      costingDate: string,
      post: boolean,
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

      if (post) {
        const postRes = await finance.rpc('post_snapshot', { p_snapshot_id: stdSnapId });
        if (postRes.error) throw new Error(`seed post_snapshot failed: ${postRes.error.message}`);
      }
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

    /** Count persisted profitability_snapshot rows for a menu_item (RLS-bypassed). */
    async function snapshotCountFor(menuItemId: string): Promise<number> {
      const { count, error } = await svc
        .from('profitability_snapshot')
        .select('id', { count: 'exact', head: true })
        .eq('menu_item_id', menuItemId);
      if (error) throw new Error(`profitability_snapshot read failed: ${error.message}`);
      return count ?? 0;
    }

    beforeAll(async () => {
      if (!DB_READY) return;
      // Provision the in-scope brand + one active site so brand_scope validates against
      // public.get_active_site_codes() inside the write RPCs.
      brandIn = await provisionCompany();
      siteIn = nextSiteCode();
      await provisionLocation(brandIn, siteIn);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // No profitability_snapshot rows should have been written on the fail-closed path; any
      // draft rows that somehow exist plus all seeded inputs delete cleanly. Best-effort, in
      // FK-dependency-safe order.
      if (brandIn) {
        await svc.from('profitability_snapshot').delete().eq('brand_scope', brandIn);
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
    // Property 3: Fail-closed — an unavailable A14 cost basis yields no result and no
    // snapshot. For ANY generated compute request whose A14 basis is unavailable (no posted
    // basis / draft-only / wrong basis) — even with the channel inputs fully in place —
    // compute_channel_profitability RAISES channel_cost_unavailable, returns no result, and
    // writes NO profitability_snapshot, substituting no default/zero cost (Req 2.7).
    // =====================================================================
    describe('Feature: channel-profitability, Property 3: Fail-closed — an unavailable A14 cost basis yields no result and no snapshot', () => {
      it('emits channel_cost_unavailable and writes no profitability_snapshot when the A14 basis is unavailable, for any unavailable mode and any in-place channel inputs', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.record({
              mode: fc.constantFrom<UnavailableMode>(
                'no_posted_basis',
                'draft_only_basis',
                'wrong_basis_actual',
              ),
              price: fc.double({ min: 1, max: 500, noNaN: true }),
              commission: fc.double({ min: 0, max: 100, noNaN: true }),
              fee: fc.double({ min: 0, max: 50, noNaN: true }),
              unitCost: fc.double({ min: 0.5, max: 100, noNaN: true }),
              promoDiscount: fc.double({ min: 0, max: 50, noNaN: true }),
              vatRate: fc.double({ min: 0, max: 0.2, noNaN: true }),
              vatHandling: fc.constantFrom<'inclusive' | 'exclusive'>('inclusive', 'exclusive'),
              salesType: fc.constantFrom<'dine_in' | 'delivery' | 'takeaway'>(
                'dine_in',
                'delivery',
                'takeaway',
              ),
              subChannel: fc.constantFrom<
                'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party'
              >('grabfood', 'lineman', 'robinhood', 'line_oa', 'first_party'),
              monthIdx: fc.integer({ min: 1, max: 12 }),
              denominator: fc.constantFrom<'channel_price' | 'net_revenue'>(
                'channel_price',
                'net_revenue',
              ),
            }),
            async (g) => {
              const price = money4(g.price);
              const commission = money4(g.commission);
              const fee = money4(g.fee);
              const unitCost = money4(g.unitCost);
              const promo = money4(g.promoDiscount);
              const vatRate = money4(g.vatRate);
              const costingDate = PUBLISH_EFFECTIVE_DATE;
              const salesType = g.salesType;
              const subChannel = g.subChannel;

              // Fresh A2 ingredient + A14 cost rate + A3 published menu item per run → an
              // isolated subject with a resolvable recipe but a DELIBERATELY unavailable basis.
              const ingredientRef = await provisionIngredient();
              await provisionCostRate(ingredientRef, unitCost);
              const { versionId, menuItemId } = await provisionPublishedMenuItem(ingredientRef);

              // Drive the A14 basis into the generated UNAVAILABLE state, and pick the basis
              // the compute call will request.
              let costBasis: 'standard' | 'actual' = 'standard';
              if (g.mode === 'no_posted_basis') {
                // Never compute/post a standard cost → no posted standard snapshot.
                costBasis = 'standard';
              } else if (g.mode === 'draft_only_basis') {
                // Compute a standard cost but DO NOT post it → unposted basis.
                await provisionStandardCost(versionId, salesType, costingDate, false);
                costBasis = 'standard';
              } else {
                // Post a STANDARD cost, then request the ACTUAL basis → no posted actual snapshot.
                await provisionStandardCost(versionId, salesType, costingDate, true);
                costBasis = 'actual';
              }

              // Seed the three channel inputs a SUCCESSFUL computation needs, so the ONLY thing
              // missing is the A14 basis. If the RPC ever substituted a default/zero cost it
              // would succeed here — it must not.
              await createChannelInput({
                kind: 'channel_price',
                menuItemId,
                baseSalesType: salesType,
                subChannel,
                value: price,
                vatHandling: g.vatHandling,
                effectiveDate: '2000-01-01',
                effectiveEnd: null,
              });
              await createChannelInput({
                kind: 'aggregator_commission',
                menuItemId,
                baseSalesType: salesType,
                subChannel,
                value: commission,
                vatHandling: null,
                effectiveDate: '2000-01-01',
                effectiveEnd: null,
              });
              await createChannelInput({
                kind: 'platform_fee',
                menuItemId,
                baseSalesType: salesType,
                subChannel,
                value: fee,
                vatHandling: null,
                effectiveDate: '2000-01-01',
                effectiveEnd: null,
              });

              // Act: compute against the unavailable basis.
              const res = await finance.rpc('compute_channel_profitability', {
                p_menu_item_id: menuItemId,
                p_recipe_version_id: versionId,
                p_base_sales_type: salesType,
                p_sub_channel: subChannel,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
                p_costing_date: costingDate,
                p_cost_basis: costBasis,
                p_food_cost_denominator: g.denominator,
                p_promo_discount: promo,
                p_vat_rate: vatRate,
                p_viability_threshold: 0,
              });

              // FAIL CLOSED (Req 2.7): the call RAISES — no result is produced — and the error
              // is the explicit channel_cost_unavailable outcome (a check_violation).
              const err = toErr(res.error);
              expect(err).not.toBeNull();
              expect(res.data ?? null).toBeNull();
              expect((err?.message ?? '').toLowerCase()).toContain('channel_cost_unavailable');
              if (err?.code) {
                // The fail-closed guard raises SQLSTATE 23514 (check_violation).
                expect(['23514']).toContain(err.code);
              }

              // No snapshot, no default/zero cost: NOT ONE profitability_snapshot row was
              // written for the subject (Req 2.7).
              expect(await snapshotCountFor(menuItemId)).toBe(0);
            },
          ),
          { numRuns: DB_RUNS_FAIL_CLOSED },
        );
      });
    });
  },
);
