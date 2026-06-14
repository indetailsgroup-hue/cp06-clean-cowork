// src/features/channel-profitability/__tests__/integration/channel-ranking.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the Channel Profitability (A15) CHANNEL-RANKING + VIABILITY
// read path (public.get_channel_ranking — migration 20260609000006), exercised against a
// REAL Supabase instance with the A15 migration surface applied (20260609000000-06),
// layered on A1 + C12 + A3 + A14.
// (Feature: channel-profitability / Finance_Role — Module A15 — task 16.2)
//
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7**
//   - get_channel_ranking returns a MenuItem's Channels ASCENDING by ChannelMargin (least
//     to most profitable) with the canonical channel-identifier tie-break               (4.1, 4.2)
//   - it identifies the least- and most-profitable Channel and carries, for every ranked
//     Channel, ChannelMargin / ContributionMargin / Profit_% / Channel_Food_Cost_%        (4.3)
//   - it sets the viability flag on the STRICT thresholds (ChannelMargin < 0 strictly OR
//     Profit_% < the configured threshold strictly), false otherwise; a null Profit_%
//     never trips the threshold clause                                                    (4.4)
//   - an OFFERED Channel (a ChannelPrice input is in effect) with no computed snapshot is
//     returned with an explicit channel_cost_unavailable marker and NO rank position, and
//     is never ranked with a default / zero cost                                          (4.5)
//   - a MenuItem offering no Channels yields an EMPTY ranking, not an error               (4.6)
//   - the ranking is RLS-scoped to the principal's accessible Site_Codes — a principal
//     lacking a Finance/Costing role reads an empty ranking                               (4.7)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These assertions describe DATABASE behaviour that can only be evaluated against a real
// Postgres/Supabase instance with the A15 migration surface applied. get_channel_ranking is a
// SECURITY INVOKER, STABLE read RPC that derives the ranking from the persisted
// profitability_snapshot rows (A15 does NO cost math here and never recomputes the A14 basis)
// and detects "unavailable" Channels from the channel_revenue_input channel_price rows that
// lack a matching snapshot. Visibility of every source row is governed by the A15 RLS read
// policies (Finance/Costing gate over the C12 governance UNION), so a gated-out caller sees an
// empty ranking.
//
// There is no client-side function to integration-test, so — exactly as the sibling A14
// costing-engine DB suites and the A15 authorization / audit property suites do — we drive a
// REAL Supabase instance through differently-claimed JWTs, seeding fixtures via the service
// role (which bypasses RLS) consistent with the A15 property-test seeding pattern.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the JWT set (a Finance/Costing reader and
// a plain principal) are present, so the default `npm test` / CI run without a database stays
// green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_FINANCE_JWT
//       The Finance/Costing reader: roles includes 'finance' → is_finance_reader() and
//       is_costing_role() = true, and {finance} ⊂ the Governance_Role set, so it reads the
//       seeded brand's snapshots and inputs and drives every ranking assertion.
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A plain principal holding NO Finance/Costing role (and not governance) → it is gated
//       OUT by the A15 read policies and reads ZERO rows, so its ranking is empty (Req 4.7).
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering +
//      autonomy + recipe-bom + costing-engine + channel-profitability):
//        supabase start
//        supabase db reset
//   2. Provision the users and mint a JWT for each (a finance principal and a plain
//      principal) and export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_FINANCE_JWT=<finance JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//   3. Run just this file (no watch):
//        npx vitest run src/features/channel-profitability/__tests__/integration/channel-ranking.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT /
// connection env is missing, the whole suite is skipped — it will not fail the build.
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
const FINANCE_JWT = process.env.SUPABASE_INTEGRATION_FINANCE_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The connection env plus the finance/costing reader and the plain-principal JWTs are all
// required — partial configuration skips the whole suite (clean skip, exit 0).
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(FINANCE_JWT) &&
  nonEmpty(PRINCIPAL_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture seeding. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Process-unique stamp so provisioned companies/sites never collide between runs against a
// shared database. `A15R`-prefixed namespace, distinct from the sibling A15 auth/audit suites.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid site_code (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$). */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `R${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CRK-${mid}-01`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

/** A throwaway uuid for the empty-ranking MenuItem (never seeded). */
function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Fixed costing date for every seeded snapshot / input.
const COSTING_DATE = '2026-05-15';

type SalesType = 'dine_in' | 'delivery' | 'takeaway';
type SubChannel = 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party' | null;

/** Canonical channel id used by the RPC: `base_sales_type:sub_channel` (sub blank when null). */
function channelId(baseSalesType: SalesType, subChannel: SubChannel): string {
  return `${baseSalesType}:${subChannel ?? ''}`;
}

// A seeded Channel snapshot fixture for the ranked MenuItem. channel_margin <= contribution_margin
// satisfies the profitability_margin_order check (contribution = margin + a non-negative fee).
interface ChannelSeed {
  baseSalesType: SalesType;
  subChannel: SubChannel;
  channelMargin: number;
  contributionMargin: number;
  profitPercent: number | null; // null models an undefined KPI (zero/absent denominator)
  foodCostPercent: number | null;
}

// The ranked MenuItem's five Channels (all brand-wide, same costing date). Distinct margins
// drive the ascending order; delivery:lineman and delivery:robinhood TIE at 10 to exercise the
// canonical channel-identifier tie-break; delivery:grabfood is negative; takeaway: carries a
// null Profit_% to prove the viability threshold clause is skipped when Profit_% is undefined.
const RANKED_CHANNELS: readonly ChannelSeed[] = [
  { baseSalesType: 'delivery', subChannel: 'grabfood', channelMargin: -5, contributionMargin: -4, profitPercent: -10, foodCostPercent: 120 },
  { baseSalesType: 'delivery', subChannel: 'lineman', channelMargin: 10, contributionMargin: 12, profitPercent: 5, foodCostPercent: 42.8 },
  { baseSalesType: 'delivery', subChannel: 'robinhood', channelMargin: 10, contributionMargin: 12, profitPercent: 6, foodCostPercent: 42.0 },
  { baseSalesType: 'takeaway', subChannel: null, channelMargin: 15, contributionMargin: 16, profitPercent: null, foodCostPercent: null },
  { baseSalesType: 'dine_in', subChannel: null, channelMargin: 25, contributionMargin: 27, profitPercent: 30, foodCostPercent: 35 },
];

// Expected ascending order (channel_margin asc, then canonical channel id asc).
const EXPECTED_ORDER: readonly string[] = [
  'delivery:grabfood', // -5
  'delivery:lineman', //  10  (lineman < robinhood)
  'delivery:robinhood', // 10
  'takeaway:', //          15
  'dine_in:', //           25
];

// An OFFERED Channel (a ChannelPrice input in effect) that has NO computed snapshot →
// channel_cost_unavailable, no rank (Req 4.5).
const UNAVAILABLE_CHANNEL: { baseSalesType: SalesType; subChannel: SubChannel; channel: string } = {
  baseSalesType: 'delivery',
  subChannel: 'line_oa',
  channel: 'delivery:line_oa',
};

// ===========================================================================
// The get_channel_ranking jsonb result shape (loose — repo tsconfig has `strict` off).
// ===========================================================================
interface RankedEntry {
  rank: number;
  channel: string;
  base_sales_type: string;
  sub_channel: string | null;
  channel_margin: number;
  contribution_margin: number;
  profit_percent: number | null;
  channel_food_cost_percent: number | null;
  viability: boolean;
}
interface UnavailableEntry {
  channel: string;
  base_sales_type: string;
  sub_channel: string | null;
  marker: string;
}
interface RankingResult {
  menu_item_id: string;
  brand_scope: string;
  site_code: string | null;
  costing_date: string | null;
  viability_threshold: number;
  ranking: RankedEntry[];
  unavailable: UnavailableEntry[];
  least_profitable: string | null;
  most_profitable: string | null;
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'channel-profitability — channel ranking + viability (integration)',
  () => {
    const finance = DB_READY
      ? makeJwtClient(FINANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const principal = DB_READY
      ? makeJwtClient(PRINCIPAL_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    let brandIn = ''; // company_id — the in-scope Brand_Scope
    let siteIn = ''; // an active Site_Code under brandIn
    const rankedMenuItemId = randomUuid(); // the MenuItem with five ranked Channels + one unavailable
    const emptyMenuItemId = randomUuid(); // a MenuItem that offers no Channels (Req 4.6)

    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const seededSnapshotIds: string[] = [];
    const seededInputIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (verbatim pattern from the A15 property suites)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15R Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15-ranking@example.test',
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
          location_name: `A15R ${siteCode}`,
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

    /**
     * Seed one DRAFT profitability_snapshot row for a Channel via the service role (bypasses
     * RLS — direct seeding, never a privileged RPC), consistent with the A15 property-test
     * seeding pattern. The stored `viability` column is irrelevant to get_channel_ranking,
     * which derives viability itself from channel_margin / profit_percent — so it is set false.
     */
    async function seedSnapshot(menuItemId: string, c: ChannelSeed): Promise<void> {
      const { data, error } = await svc
        .from('profitability_snapshot')
        .insert({
          status: 'draft',
          menu_item_id: menuItemId,
          recipe_version_id: randomUuid(),
          base_sales_type: c.baseSalesType,
          sub_channel: c.subChannel,
          brand_scope: brandIn,
          site_code: null,
          costing_date: COSTING_DATE,
          cost_basis: 'standard',
          a14_cost_basis_source: { rpc: 'get_menu_cost', basis: 'standard' },
          a14_cost_basis: 40,
          gross_revenue: 100,
          net_revenue: 93.46,
          channel_fees: 30,
          channel_margin: c.channelMargin,
          contribution_margin: c.contributionMargin,
          channel_food_cost_percent: c.foodCostPercent,
          profit_percent: c.profitPercent,
          contribution_percent: c.profitPercent,
          viability: false,
          provenance: { channel: channelId(c.baseSalesType, c.subChannel), sales_type: c.baseSalesType },
          created_by: 'a15-ranking-test',
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`seed profitability_snapshot failed: ${error?.message ?? 'unknown'}`);
      }
      seededSnapshotIds.push(data.id as string);
    }

    /** Seed a brand-wide channel_price input in an open window for a Channel (an OFFERED Channel). */
    async function seedChannelPriceInput(
      menuItemId: string,
      baseSalesType: SalesType,
      subChannel: SubChannel,
    ): Promise<void> {
      const { data, error } = await svc
        .from('channel_revenue_input')
        .insert({
          kind: 'channel_price',
          menu_item_id: menuItemId,
          base_sales_type: baseSalesType,
          sub_channel: subChannel,
          scope: 'brand',
          site_code: null,
          brand_scope: brandIn,
          value: 100,
          vat_handling: 'inclusive',
          effective_date: '2000-01-01',
          effective_end: null,
          created_by: 'a15-ranking-test',
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`seed channel_revenue_input failed: ${error?.message ?? 'unknown'}`);
      }
      seededInputIds.push(data.id as string);
    }

    /** Call get_channel_ranking as a given caller and return the parsed jsonb result. */
    async function getRanking(
      client: SupabaseClient,
      menuItemId: string,
      viabilityThreshold = 0,
    ): Promise<RankingResult> {
      const { data, error } = await client.rpc('get_channel_ranking', {
        p_menu_item_id: menuItemId,
        p_brand_scope: brandIn,
        p_site_code: null,
        p_costing_date: COSTING_DATE,
        p_viability_threshold: viabilityThreshold,
      });
      if (error) throw new Error(`get_channel_ranking failed: ${error.message}`);
      return (data ?? {}) as RankingResult;
    }

    /** Find a ranked entry by canonical channel id. */
    function entryFor(result: RankingResult, channel: string): RankedEntry | undefined {
      return result.ranking.find((r) => r.channel === channel);
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      // An in-scope brand + one active site. A finance (governance) caller reads every brand,
      // so the seeded rows are visible; the gated-out principal reads none of them.
      brandIn = await provisionCompany();
      siteIn = nextSiteCode();
      await provisionLocation(brandIn, siteIn);

      // Seed the five ranked Channels for the MenuItem.
      for (const c of RANKED_CHANNELS) {
        await seedSnapshot(rankedMenuItemId, c);
      }

      // Seed one OFFERED Channel (a ChannelPrice input) that has NO snapshot → it must surface
      // as channel_cost_unavailable with no rank (Req 4.5).
      await seedChannelPriceInput(
        rankedMenuItemId,
        UNAVAILABLE_CHANNEL.baseSalesType,
        UNAVAILABLE_CHANNEL.subChannel,
      );
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // All seeded snapshots are draft (deletable); inputs delete cleanly. Then the provisioned
      // location + company. No audit rows are created (we seed directly, never via an RPC).
      if (seededSnapshotIds.length > 0) {
        await svc.from('profitability_snapshot').delete().in('id', seededSnapshotIds);
      }
      if (seededInputIds.length > 0) {
        await svc.from('channel_revenue_input').delete().in('id', seededInputIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Req 4.1, 4.2, 4.3 — ascending order, canonical tie-break, least/most + per-Channel KPIs
    // =====================================================================
    describe('get_channel_ranking — ascending order + tie-break + least/most + KPIs (Req 4.1, 4.2, 4.3)', () => {
      it('returns the Channels ascending by ChannelMargin with the canonical channel-identifier tie-break (Req 4.1, 4.2)', async () => {
        const result = await getRanking(finance, rankedMenuItemId);

        // One ranked entry per seeded snapshot Channel (the unavailable Channel is NOT ranked).
        expect(result.ranking.map((r) => r.channel)).toEqual([...EXPECTED_ORDER]);

        // rank is a dense, ascending 1..N sequence in the returned order.
        expect(result.ranking.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);

        // ChannelMargin is non-decreasing across the ranking (least → most profitable).
        for (let i = 1; i < result.ranking.length; i += 1) {
          expect(result.ranking[i].channel_margin).toBeGreaterThanOrEqual(
            result.ranking[i - 1].channel_margin,
          );
        }

        // The TIE at channel_margin = 10 is broken by ascending canonical channel id:
        // delivery:lineman precedes delivery:robinhood.
        const lineman = result.ranking.findIndex((r) => r.channel === 'delivery:lineman');
        const robinhood = result.ranking.findIndex((r) => r.channel === 'delivery:robinhood');
        expect(result.ranking[lineman].channel_margin).toBe(result.ranking[robinhood].channel_margin);
        expect(lineman).toBeLessThan(robinhood);
      });

      it('identifies the least- and most-profitable Channel and carries the four per-Channel KPIs (Req 4.3)', async () => {
        const result = await getRanking(finance, rankedMenuItemId);

        expect(result.least_profitable).toBe('delivery:grabfood'); // ChannelMargin -5
        expect(result.most_profitable).toBe('dine_in:'); //            ChannelMargin 25

        // Every ranked Channel carries ChannelMargin, ContributionMargin, Profit_%, and
        // Channel_Food_Cost_% (Profit_% / Food_Cost_% may be null — an undefined KPI).
        for (const entry of result.ranking) {
          expect(entry).toHaveProperty('channel_margin');
          expect(entry).toHaveProperty('contribution_margin');
          expect(entry).toHaveProperty('profit_percent');
          expect(entry).toHaveProperty('channel_food_cost_percent');
          expect(typeof entry.channel_margin).toBe('number');
          expect(typeof entry.contribution_margin).toBe('number');
          // ChannelMargin <= ContributionMargin always holds (PlatformFee >= 0).
          expect(entry.channel_margin).toBeLessThanOrEqual(entry.contribution_margin);
        }

        // The undefined-KPI Channel surfaces its KPIs as null (not 0 / NaN).
        const takeaway = entryFor(result, 'takeaway:');
        expect(takeaway).toBeDefined();
        expect(takeaway?.profit_percent).toBeNull();
        expect(takeaway?.channel_food_cost_percent).toBeNull();
      });
    });

    // =====================================================================
    // Req 4.4 — viability flag on the STRICT thresholds
    // =====================================================================
    describe('get_channel_ranking — viability flag on the strict thresholds (Req 4.4)', () => {
      it('flags a Channel viable=true when ChannelMargin < 0 strictly, regardless of the threshold (Req 4.4)', async () => {
        const result = await getRanking(finance, rankedMenuItemId, 0);
        const grabfood = entryFor(result, 'delivery:grabfood'); // ChannelMargin -5
        expect(grabfood?.viability).toBe(true);
      });

      it('with threshold 0, flags only the negative-margin Channel (Req 4.4)', async () => {
        const result = await getRanking(finance, rankedMenuItemId, 0);
        expect(entryFor(result, 'delivery:grabfood')?.viability).toBe(true); //  margin -5 < 0
        expect(entryFor(result, 'delivery:lineman')?.viability).toBe(false); //  margin 10, profit 5
        expect(entryFor(result, 'delivery:robinhood')?.viability).toBe(false); // margin 10, profit 6
        expect(entryFor(result, 'takeaway:')?.viability).toBe(false); //         margin 15, profit null
        expect(entryFor(result, 'dine_in:')?.viability).toBe(false); //          margin 25, profit 30
      });

      it('with threshold 8, ALSO flags Channels whose Profit_% < 8 strictly, but never a null Profit_% (Req 4.4)', async () => {
        const result = await getRanking(finance, rankedMenuItemId, 8);
        expect(entryFor(result, 'delivery:grabfood')?.viability).toBe(true); //  margin -5 < 0
        expect(entryFor(result, 'delivery:lineman')?.viability).toBe(true); //   profit 5 < 8
        expect(entryFor(result, 'delivery:robinhood')?.viability).toBe(true); // profit 6 < 8
        // takeaway: has a null Profit_% (undefined KPI) and a non-negative margin → the threshold
        // clause is skipped; it stays viable=false.
        expect(entryFor(result, 'takeaway:')?.viability).toBe(false);
        expect(entryFor(result, 'dine_in:')?.viability).toBe(false); //          profit 30 >= 8
      });

      it('applies the Profit_% threshold STRICTLY (a Profit_% equal to the threshold is NOT flagged) (Req 4.4)', async () => {
        // delivery:lineman has Profit_% exactly 5; at threshold 5, `5 < 5` is false → not flagged
        // by the Profit_% clause, and its margin (10) is non-negative → viability=false.
        const result = await getRanking(finance, rankedMenuItemId, 5);
        expect(entryFor(result, 'delivery:lineman')?.viability).toBe(false);
        // delivery:robinhood Profit_% 6 > 5 → also false.
        expect(entryFor(result, 'delivery:robinhood')?.viability).toBe(false);
        // grabfood is still flagged by the negative-margin clause.
        expect(entryFor(result, 'delivery:grabfood')?.viability).toBe(true);
      });
    });

    // =====================================================================
    // Req 4.5 — an offered Channel with an unavailable A14 basis: marker, no rank
    // =====================================================================
    describe('get_channel_ranking — unavailable Channel marker with no rank position (Req 4.5)', () => {
      it('returns an OFFERED Channel with no computed snapshot as channel_cost_unavailable and never ranks it (Req 4.5)', async () => {
        const result = await getRanking(finance, rankedMenuItemId);

        // The offered-but-uncomputed Channel surfaces in `unavailable` with the explicit marker.
        const unavailable = result.unavailable.find((u) => u.channel === UNAVAILABLE_CHANNEL.channel);
        expect(unavailable).toBeDefined();
        expect(unavailable?.marker).toBe('channel_cost_unavailable');

        // It is NEVER ranked (no default/zero cost), so it carries no rank position.
        expect(result.ranking.some((r) => r.channel === UNAVAILABLE_CHANNEL.channel)).toBe(false);

        // It is not the least- or most-profitable Channel either (the rank extremes come from
        // the ranked set only).
        expect(result.least_profitable).not.toBe(UNAVAILABLE_CHANNEL.channel);
        expect(result.most_profitable).not.toBe(UNAVAILABLE_CHANNEL.channel);
      });
    });

    // =====================================================================
    // Req 4.6 — a MenuItem offering no Channels yields an EMPTY ranking, not an error
    // =====================================================================
    describe('get_channel_ranking — empty ranking for a MenuItem offering no Channels (Req 4.6)', () => {
      it('returns an empty ranking (no error) for a MenuItem with no snapshots and no inputs (Req 4.6)', async () => {
        const result = await getRanking(finance, emptyMenuItemId);
        expect(result.ranking).toEqual([]);
        expect(result.unavailable).toEqual([]);
        expect(result.least_profitable).toBeNull();
        expect(result.most_profitable).toBeNull();
      });
    });

    // =====================================================================
    // Req 4.7 — RLS-scoped to the principal's accessible Site_Codes
    // =====================================================================
    describe('get_channel_ranking — RLS-scoped to the principal accessible Site_Codes (Req 4.7)', () => {
      it('returns the full ranking to a Finance/Costing principal but an EMPTY ranking to a gated-out principal (Req 4.7)', async () => {
        // The Finance/Costing (governance) caller sees the seeded brand's ranking.
        const financeResult = await getRanking(finance, rankedMenuItemId);
        expect(financeResult.ranking.length).toBe(RANKED_CHANNELS.length);
        expect(financeResult.unavailable.length).toBe(1);

        // A plain principal lacking a Finance/Costing role is gated out by the A15 read
        // policies: every source row is invisible, so the ranking (and the unavailable list)
        // is empty — the result is still a well-formed object, not an error.
        const principalResult = await getRanking(principal, rankedMenuItemId);
        expect(principalResult.ranking).toEqual([]);
        expect(principalResult.unavailable).toEqual([]);
        expect(principalResult.least_profitable).toBeNull();
        expect(principalResult.most_profitable).toBeNull();
      });
    });
  },
);
