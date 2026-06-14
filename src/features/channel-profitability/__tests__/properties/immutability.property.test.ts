// src/features/channel-profitability/__tests__/properties/immutability.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Channel Profitability (A15) — posted-snapshot
// immutability, draft mutability, and append-only correction.
// (Feature: channel-profitability / Property 7 — a posted profitability_snapshot is a
//  permanent historical record: every frozen-field UPDATE and every DELETE is rejected by
//  the guard_profitability_snapshot_immutable trigger with check_violation and the row is
//  left byte-for-byte unchanged, while a no-op updated_at touch is permitted; a draft
//  snapshot is freely recomputable / replaceable / deletable; and a correction APPENDS a
//  new draft referencing the original via corrects_snapshot_id, never mutating it.)
//
// **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 5.7**
//   - Property 7: Posted-snapshot immutability, draft mutability, and append-only correction
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 7 describes DATABASE behaviour enforced below the RPC surface by the
// BEFORE UPDATE/DELETE guard public.guard_profitability_snapshot_immutable
// (migration 20260609000001):
//
//   * POSTED IMMUTABILITY (Req 5.2, 5.3, 5.6) — once a profitability_snapshot is `posted`,
//     any UPDATE that changes a frozen field (status, a14_cost_basis, a14_cost_basis_source,
//     cost_basis, gross_revenue, net_revenue, channel_fees, channel_margin,
//     contribution_margin, the three KPI percents, viability, provenance, menu_item_id,
//     recipe_version_id, base_sales_type, sub_channel, costing_date, posted_by, posted_at)
//     and any DELETE are rejected with SQLSTATE check_violation ("posted profitability
//     snapshots are immutable"). The guard is a trigger, so it fires for EVERY caller —
//     service_role bypasses RLS but never a trigger — leaving the posted row byte-for-byte
//     permanent.
//
//   * NO-OP UPDATE PERMITTED (Req 5.4) — an UPDATE of a posted snapshot that changes no
//     frozen field (e.g. a bare updated_at touch) is allowed by the guard.
//
//   * DRAFT MUTABILITY (Req 5.7) — while status is `draft` the guard returns the row
//     untouched, so UPDATE (recompute/replace) and DELETE of a draft both succeed.
//
//   * APPEND-ONLY CORRECTION (Req 5.5) — a correction to a posted snapshot is a NEW `draft`
//     row referencing the original through the corrects_snapshot_id self-FK; the original
//     posted row is never mutated and remains permanently retained.
//
// There is no client-side function to property-test, so — exactly as the sibling A14
// costing-engine (immutability-retro) / recipe-bom-management / ai-* DB suites do — we drive
// a REAL Supabase instance through differently-claimed JWTs and the service role.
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
//       roles includes 'admin' → is_costing_role() = true (used here as a costing caller
//       fallback / brand provisioning companion).
//   SUPABASE_INTEGRATION_FINANCE_JWT
//       The Finance/Costing persona: roles includes 'finance' → is_costing_role() = true, so
//       it may post a draft profitability_snapshot via post_profitability_snapshot.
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
//        npx vitest run src/features/channel-profitability/__tests__/properties/immutability.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// UPDATE/DELETE/SELECT calls. The posted-immutability matrix reuses a single shared posted
// row (never mutated) so it can use a moderate floor; per-iteration draft/correction
// scenarios that persist rows use a smaller bound.
const DB_RUNS = 25;
const DB_RUNS_HEAVY = 10;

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

/** Service-role client for provisioning, teardown, and trigger-exercising direct writes. */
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
 * True when an error is the posted-snapshot immutability rejection. The guard raises with
 * SQLSTATE check_violation (23514) and a "posted profitability snapshots are immutable"
 * message.
 */
function isImmutabilityViolation(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '23514' ||
    code === 'check_violation' ||
    msg.includes('posted profitability snapshots are immutable')
  );
}

// Process-unique stamp so provisioned companies/sites never collide between runs against a
// shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid site_code (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$). */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CIM-${mid}-01`;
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

// Round to 4 decimals so generated money values fit numeric(16,4) cleanly.
function money4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

// Fixed costing date used by the seeded snapshots.
const COSTING_DATE = '2026-05-15';

// A3 sales_type enum (dine_in | delivery | takeaway).
type SalesType = 'dine_in' | 'delivery' | 'takeaway';
const SALES_TYPES: readonly SalesType[] = ['dine_in', 'delivery', 'takeaway'];

// A15 sub_channel enum.
type SubChannel = 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party';
const SUB_CHANNELS: readonly SubChannel[] = [
  'grabfood',
  'lineman',
  'robinhood',
  'line_oa',
  'first_party',
];

// The posted-snapshot frozen fields the immutability guard rejects mutating (Req 5.2).
type FrozenField =
  | 'status'
  | 'a14_cost_basis'
  | 'a14_cost_basis_source'
  | 'cost_basis'
  | 'gross_revenue'
  | 'net_revenue'
  | 'channel_fees'
  | 'channel_margin'
  | 'contribution_margin'
  | 'channel_food_cost_percent'
  | 'profit_percent'
  | 'contribution_percent'
  | 'viability'
  | 'provenance'
  | 'menu_item_id'
  | 'recipe_version_id'
  | 'base_sales_type'
  | 'sub_channel'
  | 'costing_date'
  | 'posted_by'
  | 'posted_at';

const FROZEN_FIELDS: readonly FrozenField[] = [
  'status',
  'a14_cost_basis',
  'a14_cost_basis_source',
  'cost_basis',
  'gross_revenue',
  'net_revenue',
  'channel_fees',
  'channel_margin',
  'contribution_margin',
  'channel_food_cost_percent',
  'profit_percent',
  'contribution_percent',
  'viability',
  'provenance',
  'menu_item_id',
  'recipe_version_id',
  'base_sales_type',
  'sub_channel',
  'costing_date',
  'posted_by',
  'posted_at',
];

// A distinct value per frozen field, used to attempt a (rejected) mutation. Each value is a
// well-typed change that — absent the guard — would otherwise succeed, isolating the guard
// as the sole reason the mutation is rejected.
function mutationPatch(field: FrozenField): Record<string, unknown> {
  switch (field) {
    case 'status':
      return { status: 'draft' };
    case 'a14_cost_basis':
      return { a14_cost_basis: 999.99 };
    case 'a14_cost_basis_source':
      return { a14_cost_basis_source: { tampered: true } };
    case 'cost_basis':
      return { cost_basis: 'actual' };
    case 'gross_revenue':
      return { gross_revenue: 1234.56 };
    case 'net_revenue':
      return { net_revenue: 1111.11 };
    case 'channel_fees':
      return { channel_fees: 77.77 };
    case 'channel_margin':
      return { channel_margin: -5.0 };
    case 'contribution_margin':
      return { contribution_margin: 5.0 };
    case 'channel_food_cost_percent':
      return { channel_food_cost_percent: 42.42 };
    case 'profit_percent':
      return { profit_percent: 13.13 };
    case 'contribution_percent':
      return { contribution_percent: 24.24 };
    case 'viability':
      return { viability: true };
    case 'provenance':
      return { provenance: { tampered: true } };
    case 'menu_item_id':
      return { menu_item_id: randomUuid() };
    case 'recipe_version_id':
      return { recipe_version_id: randomUuid() };
    case 'base_sales_type':
      return { base_sales_type: 'takeaway' };
    case 'sub_channel':
      return { sub_channel: 'robinhood' };
    case 'costing_date':
      return { costing_date: '2099-12-31' };
    case 'posted_by':
      return { posted_by: `tampered-${RUN_STAMP}` };
    case 'posted_at':
      return { posted_at: '2099-12-31T00:00:00Z' };
  }
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'channel-profitability — posted immutability, draft mutability, append-only correction (DB properties)',
  () => {
    const admin = DB_READY
      ? makeJwtClient(ADMIN_JWT as string)
      : (null as unknown as SupabaseClient);
    const finance = DB_READY
      ? makeJwtClient(FINANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // The in-scope brand (company) provisioned for this suite.
    let brand = '';

    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    // Posted snapshots are permanent (the immutability guard rejects their DELETE), so they
    // are intentionally left in place at teardown; we only track them to clean their
    // appended draft corrections.
    const createdPostedSnapshotIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A15 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'channel-a15-imm@example.test',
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

    /**
     * Insert a DRAFT profitability_snapshot directly (service role bypasses RLS; a draft
     * insert is legal and the immutability guard leaves drafts untouched). The values satisfy
     * the table checks: a14_cost_basis/gross_revenue/channel_fees >= 0 and the
     * profitability_margin_order check (channel_margin <= contribution_margin). Posting is a
     * separate explicit step via the RPC.
     */
    async function insertDraftSnapshot(opts: {
      salesType: SalesType;
      subChannel: SubChannel | null;
      correctsSnapshotId?: string | null;
    }): Promise<string> {
      const { data, error } = await svc
        .from('profitability_snapshot')
        .insert({
          status: 'draft',
          menu_item_id: randomUuid(),
          recipe_version_id: randomUuid(),
          base_sales_type: opts.salesType,
          sub_channel: opts.subChannel,
          brand_scope: brand,
          site_code: null,
          costing_date: COSTING_DATE,
          cost_basis: 'standard',
          a14_cost_basis_source: { rpc: 'get_menu_cost', basis: 'standard' },
          a14_cost_basis: 10,
          gross_revenue: 100,
          net_revenue: 100,
          channel_fees: 20,
          // channel_margin <= contribution_margin (PlatformFee = contribution - channel >= 0).
          channel_margin: 70,
          contribution_margin: 80,
          channel_food_cost_percent: 10,
          profit_percent: 70,
          contribution_percent: 80,
          viability: false,
          provenance: { seeded: true },
          corrects_snapshot_id: opts.correctsSnapshotId ?? null,
          created_by: 'a15-imm-test',
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`insert draft snapshot failed: ${error?.message ?? 'unknown'}`);
      }
      return data.id as string;
    }

    /** Insert a draft snapshot then post it via the Costing_Role RPC; returns the posted id. */
    async function seedPostedSnapshot(
      salesType: SalesType,
      subChannel: SubChannel | null,
    ): Promise<string> {
      const id = await insertDraftSnapshot({ salesType, subChannel });
      const { error } = await finance.rpc('post_profitability_snapshot', { p_snapshot_id: id });
      if (error) {
        throw new Error(`post_profitability_snapshot failed: ${error.message}`);
      }
      createdPostedSnapshotIds.push(id);
      return id;
    }

    async function snapshotRow(id: string): Promise<Record<string, unknown>> {
      const { data, error } = await svc
        .from('profitability_snapshot')
        .select('*')
        .eq('id', id)
        .single();
      if (error || !data) {
        throw new Error(`snapshot read failed: ${error?.message ?? 'unknown'}`);
      }
      return data as Record<string, unknown>;
    }

    // A shared posted snapshot for the Property 7 posted-immutability matrix (every attempt
    // is rejected, so the row is never mutated and is safe to reuse across iterations).
    let sharedPostedId = '';

    beforeAll(async () => {
      if (!DB_READY) return;

      brand = await provisionCompany();
      await provisionLocation(brand, nextSiteCode());

      sharedPostedId = await seedPostedSnapshot('dine_in', 'grabfood');
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Posted profitability_snapshots are permanent historical records — the immutability
      // guard rejects their DELETE — so they are intentionally left in place. Remove the
      // appended draft corrections and any draft snapshots first (FK on corrects_snapshot_id
      // is ON DELETE RESTRICT, so draft correctors must be deleted before their posted
      // originals would be — but the posted originals are deliberately retained, so we just
      // delete all drafts for this brand). Then drop the provisioned location/company.
      if (brand) {
        await svc
          .from('profitability_snapshot')
          .delete()
          .eq('brand_scope', brand)
          .eq('status', 'draft');
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Property 7: Posted-snapshot immutability, draft mutability, and append-only correction
    //   A posted profitability_snapshot cannot be UPDATEd (any frozen field) or DELETEd — the
    //   guard trigger raises check_violation "posted profitability snapshots are immutable"
    //   and the row is left byte-for-byte unchanged; a no-op updated_at touch is permitted; a
    //   draft snapshot remains freely recomputable/replaceable/deletable; and a correction
    //   APPENDS a new draft referencing the original via corrects_snapshot_id.
    //   Req 5.2, 5.3, 5.4, 5.5, 5.6, 5.7.
    // =====================================================================
    describe('Feature: channel-profitability, Property 7: Posted-snapshot immutability, draft mutability, and append-only correction', () => {
      it('rejects every frozen-field UPDATE of a posted snapshot with check_violation, leaving it byte-for-byte unchanged (Req 5.2)', async () => {
        const before = await snapshotRow(sharedPostedId);
        await fc.assert(
          fc.asyncProperty(fc.constantFrom<FrozenField>(...FROZEN_FIELDS), async (field) => {
            const { error } = await svc
              .from('profitability_snapshot')
              .update(mutationPatch(field))
              .eq('id', sharedPostedId);
            expect(isImmutabilityViolation(toErr(error))).toBe(true);
            // The rejected UPDATE rolled back — the posted row is unchanged.
            expect(await snapshotRow(sharedPostedId)).toEqual(before);
          }),
          { numRuns: DB_RUNS },
        );
      });

      it('rejects DELETE of a posted snapshot with check_violation, leaving it permanently retained (Req 5.3, 5.6)', async () => {
        const before = await snapshotRow(sharedPostedId);
        await fc.assert(
          fc.asyncProperty(fc.constant(0), async () => {
            const { error } = await svc
              .from('profitability_snapshot')
              .delete()
              .eq('id', sharedPostedId);
            expect(isImmutabilityViolation(toErr(error))).toBe(true);
            expect(await snapshotRow(sharedPostedId)).toEqual(before);
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('permits a no-op updated_at touch of a posted snapshot that changes no frozen field (Req 5.4)', async () => {
        await fc.assert(
          fc.asyncProperty(fc.constant(0), async () => {
            const before = await snapshotRow(sharedPostedId);
            // A bare updated_at touch mutates no frozen field — the guard allows it.
            const touchAt = new Date().toISOString();
            const { error } = await svc
              .from('profitability_snapshot')
              .update({ updated_at: touchAt })
              .eq('id', sharedPostedId);
            expect(toErr(error)).toBeNull();
            // Every frozen field is unchanged; status stays posted.
            const after = await snapshotRow(sharedPostedId);
            for (const field of FROZEN_FIELDS) {
              expect(after[field]).toEqual(before[field]);
            }
            expect(after.status).toBe('posted');
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('allows a draft snapshot to be recomputed/replaced (UPDATE) and deleted freely (Req 5.7)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SalesType>(...SALES_TYPES),
            fc.constantFrom<SubChannel>(...SUB_CHANNELS),
            fc.double({ min: 0, max: 1000, noNaN: true, noDefaultInfinity: true }),
            async (salesType, subChannel, newNet) => {
              const draftId = await insertDraftSnapshot({ salesType, subChannel });
              // A draft may be recomputed/replaced in place — even frozen-like fields are
              // freely mutable while draft (the guard only freezes posted rows).
              const net = money4(newNet);
              const upd = await svc
                .from('profitability_snapshot')
                .update({
                  net_revenue: net,
                  // keep channel_margin <= contribution_margin to satisfy the table check
                  channel_margin: money4(net - 30),
                  contribution_margin: money4(net - 20),
                  provenance: { recomputed: true },
                })
                .eq('id', draftId);
              expect(toErr(upd.error)).toBeNull();
              expect((await snapshotRow(draftId)).status).toBe('draft');
              // And a draft may be deleted freely.
              const del = await svc
                .from('profitability_snapshot')
                .delete()
                .eq('id', draftId);
              expect(toErr(del.error)).toBeNull();
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('records a correction as a NEW draft referencing the original via corrects_snapshot_id, never mutating the original posted row (Req 5.5)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SalesType>(...SALES_TYPES),
            fc.constantFrom<SubChannel>(...SUB_CHANNELS),
            async (salesType, subChannel) => {
              // A fresh isolated posted original to correct.
              const originalId = await seedPostedSnapshot(salesType, subChannel);
              const before = await snapshotRow(originalId);

              // The correction APPENDS a new draft pointing back at the original; the original
              // is NEVER modified in place (Req 5.5).
              const correctionId = await insertDraftSnapshot({
                salesType,
                subChannel,
                correctsSnapshotId: originalId,
              });

              const correction = await snapshotRow(correctionId);
              // The correction is a draft.
              expect(correction.status).toBe('draft');
              // It references the original via the self-FK.
              expect(correction.corrects_snapshot_id).toBe(originalId);
              // It is a distinct row, not an in-place edit.
              expect(correction.id).not.toBe(originalId);

              // The original posted snapshot is byte-for-byte unchanged and still posted
              // (Req 5.5, 5.6).
              const afterOriginal = await snapshotRow(originalId);
              expect(afterOriginal).toEqual(before);
              expect(afterOriginal.status).toBe('posted');

              // Clean the appended correction so the ON DELETE RESTRICT self-FK never blocks
              // teardown of unrelated drafts.
              await svc.from('profitability_snapshot').delete().eq('id', correctionId);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });
  },
);
