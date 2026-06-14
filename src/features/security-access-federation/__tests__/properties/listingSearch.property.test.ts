// src/features/security-access-federation/__tests__/properties/listingSearch.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for grant listing & search (Module C12).
//
// **Validates: Requirements 10.1, 10.2, 10.3**
//   - Property 35: Grant list filter correctness
//   - Property 36: Case-insensitive email search
//   - Property 37: Pagination bounds and total count
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Properties 35, 36 and 37 describe the PURE listing/search/pagination logic of
// `public.list_grants` (migration 20260603000019_federation_rpc_listing_search.sql):
//   - conjunctive filters over (principal_id, role_key, role_category, site_code,
//     status),
//   - a case-insensitive partial email match (SQL `ilike '%' || q || '%'`),
//   - offset pagination with page_size defaulting to 20 and clamped to a maximum
//     of 100, and a `count(*) over ()` window total that is independent of the
//     returned page.
// Per the tasks.md note ("pure-computation properties 35, 36, 37 may run their
// helper layer in-memory") the primary suite is a deterministic in-memory model
// of `list_grants` that mirrors the SQL exactly, plus the real page_size clamp
// helper `clampPageSize` from utils/grantUniqueness.ts. These PURE describes run
// UNCONDITIONALLY with fast-check numRuns 200 (matching topologyHelpers).
//
// An OPTIONAL DB cross-check describe exercises the live `list_grants` RPC and
// compares it to the same in-memory model. It follows the A1 opt-in pattern and
// is SKIPPED by default (see siteValidation.property.test.ts for the same
// conventions). To RUN it against a real database:
//   export ENTERPRISE_DB_TESTS=1
//   export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//   export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//   export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>   # provisioning + teardown
//   export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                  # privileged list_grants
//   # optional — falls back to ADMIN_JWT when unset:
//   export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>
//   npx vitest run src/features/security-access-federation/__tests__/properties/listingSearch.property.test.ts
//
// NOTE ON CLAMPING: both the SQL (`least(greatest(coalesce(p_page_size,20),1),100)`)
// and `clampPageSize` map a NULL/absent page_size to the default 20, an in-range
// value through unchanged, a value > 100 down to 100, and a value < 1 (incl. 0
// and negatives) UP to 1. The design's "default 20, maximum 100" wording is the
// "at most page_size" bound; the precise lower clamp to 1 is asserted here.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { clampPageSize } from '../../utils/grantUniqueness';
import type {
  GrantStatus,
  RoleCategory,
  RoleKey,
} from '../../types/federation';

// ===========================================================================
// Shared in-memory model of public.list_grants (mirrors the SQL exactly)
// ===========================================================================

/** Role -> category map, matching the seven seeded app_roles (migration 0). */
const ROLE_CATEGORY: Record<RoleKey, RoleCategory> = {
  admin: 'governance',
  operations: 'governance',
  finance: 'governance',
  executive_owner: 'governance',
  branch_manager: 'branch',
  branch_operator: 'branch',
  security_admin: 'security',
};

const ALL_ROLE_KEYS = Object.keys(ROLE_CATEGORY) as RoleKey[];
const ALL_CATEGORIES: RoleCategory[] = ['governance', 'branch', 'security'];
const ALL_STATUSES: GrantStatus[] = ['active', 'revoked'];

/** A grant row as seen by list_grants after joining app_roles + auth.users. */
interface GrantRow {
  id: string;
  principal_id: string;
  role_key: RoleKey;
  site_code: string | null;
  status: GrantStatus;
  granted_at: string;
  email: string;
}

/** Filter arguments accepted by list_grants. `null` means "no filter". */
interface GrantFilters {
  principal_id?: string | null;
  role_key?: RoleKey | null;
  role_category?: RoleCategory | null;
  site_code?: string | null;
  status?: GrantStatus | null;
  email_search?: string | null;
}

/** Result shape of the model: a single page plus the full filtered total. */
interface ListResult {
  rows: GrantRow[];
  total_count: number;
}

/**
 * Order rows the way the SQL does: `order by g.granted_at desc, g.id`.
 * granted_at descending, then id ascending as a stable tiebreaker.
 */
function sortRows(rows: readonly GrantRow[]): GrantRow[] {
  return [...rows].sort((a, b) => {
    if (a.granted_at !== b.granted_at) return a.granted_at < b.granted_at ? 1 : -1;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return 0;
  });
}

/**
 * In-memory equivalent of public.list_grants. Filters conjunctively, performs a
 * case-insensitive partial email match, orders by (granted_at desc, id), clamps
 * page (>= 1) and page_size (via clampPageSize), and offset-paginates. The
 * total_count is the FULL filtered count, independent of the page slice.
 */
function listGrantsModel(
  all: readonly GrantRow[],
  filters: GrantFilters,
  page: number | null | undefined,
  pageSize: number | null | undefined,
): ListResult {
  const filtered = all.filter((row) => {
    if (filters.principal_id != null && row.principal_id !== filters.principal_id) return false;
    if (filters.role_key != null && row.role_key !== filters.role_key) return false;
    if (
      filters.role_category != null &&
      ROLE_CATEGORY[row.role_key] !== filters.role_category
    ) {
      return false;
    }
    if (filters.site_code != null && row.site_code !== filters.site_code) return false;
    if (filters.status != null && row.status !== filters.status) return false;
    if (
      filters.email_search != null &&
      !row.email.toLowerCase().includes(filters.email_search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const ordered = sortRows(filtered);
  const total_count = ordered.length;

  // page is 1-based and clamped to >= 1 (SQL: greatest(coalesce(p_page,1),1)).
  const vPage = Math.max(Math.floor(page ?? 1), 1);
  const vSize = clampPageSize(pageSize);
  const offset = (vPage - 1) * vSize;

  return { rows: ordered.slice(offset, offset + vSize), total_count };
}

// ===========================================================================
// fast-check generators for the PURE describes
// ===========================================================================

const PRINCIPALS = ['p-1', 'p-2', 'p-3', 'p-4'];
const SITES = ['BKK-AONE-01', 'CNX-BTWO-02', 'HKT-CTRE-03'];
const TIMESTAMPS = [
  '2026-01-01T00:00:00.000Z',
  '2026-02-01T00:00:00.000Z',
  '2026-03-01T00:00:00.000Z',
];
// Emails with deliberately mixed case so case-insensitivity is meaningful.
const EMAILS = [
  'Alice@Example.com',
  'bob@test.IO',
  'CAROL@foo.org',
  'dave@Example.com',
  'EVE@bar.net',
];

const grantSpecArb = fc.record({
  principal_id: fc.constantFrom(...PRINCIPALS),
  role_key: fc.constantFrom<RoleKey>(...ALL_ROLE_KEYS),
  site_code: fc.constantFrom<string | null>(null, ...SITES),
  status: fc.constantFrom<GrantStatus>(...ALL_STATUSES),
  granted_at: fc.constantFrom(...TIMESTAMPS),
  email: fc.constantFrom(...EMAILS),
});

/** A dataset of grant rows with unique ids (<= 100 so no clamp surprises). */
const datasetArb: fc.Arbitrary<GrantRow[]> = fc
  .array(grantSpecArb, { minLength: 0, maxLength: 60 })
  .map((specs) =>
    specs.map((spec, i) => ({ ...spec, id: `g-${String(i).padStart(3, '0')}` })),
  );

/** Arbitrary structured filters; `null` for any field means "no filter". */
const filtersArb: fc.Arbitrary<GrantFilters> = fc.record({
  principal_id: fc.option(fc.constantFrom(...PRINCIPALS), { nil: null }),
  role_key: fc.option(fc.constantFrom<RoleKey>(...ALL_ROLE_KEYS), { nil: null }),
  role_category: fc.option(fc.constantFrom<RoleCategory>(...ALL_CATEGORIES), { nil: null }),
  // site_code filter is always a concrete code (null = "no filter"); the RPC
  // cannot filter FOR a null site_code.
  site_code: fc.option(fc.constantFrom(...SITES), { nil: null }),
  status: fc.option(fc.constantFrom<GrantStatus>(...ALL_STATUSES), { nil: null }),
});

// ===========================================================================
// Property 35: Grant list filter correctness  (Req 10.1)
//
// For any combination of grant-list filters, every returned grant satisfies ALL
// supplied filters and no violating grant is returned (and none is wrongly
// excluded). Verified by listing with a page large enough to hold the whole
// filtered set and checking each row against an independent per-field predicate.
// ===========================================================================
describe('Feature: security-access-federation, Property 35: Grant list filter correctness', () => {
  it('returns exactly the grants matching every supplied filter (sound and complete)', () => {
    fc.assert(
      fc.property(datasetArb, filtersArb, (dataset, filters) => {
        // page_size large enough that the whole filtered set fits on page 1.
        const pageSize = Math.min(Math.max(dataset.length, 1), 100);
        const result = listGrantsModel(dataset, filters, 1, pageSize);

        // Independent per-field predicate (does NOT reuse the model's filter).
        const satisfies = (row: GrantRow): boolean => {
          if (filters.principal_id != null && row.principal_id !== filters.principal_id) {
            return false;
          }
          if (filters.role_key != null && row.role_key !== filters.role_key) return false;
          if (
            filters.role_category != null &&
            ROLE_CATEGORY[row.role_key] !== filters.role_category
          ) {
            return false;
          }
          if (filters.site_code != null && row.site_code !== filters.site_code) return false;
          if (filters.status != null && row.status !== filters.status) return false;
          return true;
        };

        // Soundness: every returned row satisfies all filters.
        for (const row of result.rows) {
          expect(satisfies(row)).toBe(true);
        }

        // Completeness: membership in the result matches the predicate for the
        // entire dataset (nothing wrongly excluded, nothing wrongly included).
        const returnedIds = new Set(result.rows.map((r) => r.id));
        for (const row of dataset) {
          expect(returnedIds.has(row.id)).toBe(satisfies(row));
        }

        // total_count equals the number of matching rows.
        expect(result.total_count).toBe(dataset.filter(satisfies).length);
      }),
      { numRuns: 200 },
    );
  });

  it('treats filters conjunctively — an inconsistent role/category pair yields no rows', () => {
    fc.assert(
      fc.property(datasetArb, (dataset) => {
        // admin is a governance role, so requiring category=branch must exclude
        // every admin grant -> the combined filter returns nothing.
        const result = listGrantsModel(
          dataset,
          { role_key: 'admin', role_category: 'branch' },
          1,
          100,
        );
        expect(result.rows).toHaveLength(0);
        expect(result.total_count).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('a concrete site_code filter never returns grants whose site_code is null', () => {
    fc.assert(
      fc.property(
        datasetArb,
        fc.constantFrom(...SITES),
        (dataset, site) => {
          const result = listGrantsModel(dataset, { site_code: site }, 1, 100);
          for (const row of result.rows) {
            expect(row.site_code).toBe(site);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ===========================================================================
// Property 36: Case-insensitive email search  (Req 10.2)
//
// For any email substring query, every returned grant's email contains the
// query case-insensitively, and every grant whose email contains the query is
// included. Mirrors SQL `u.email ilike '%' || q || '%'`.
// ===========================================================================
describe('Feature: security-access-federation, Property 36: Case-insensitive email search', () => {
  // A query derived from a real email substring (random casing) OR an arbitrary
  // short token, so both matching and non-matching queries are exercised.
  const queryArb = fc.oneof(
    // substring of one of the known emails, re-cased randomly
    fc
      .constantFrom(...EMAILS)
      .chain((email) =>
        fc
          .tuple(
            fc.nat({ max: Math.max(email.length - 1, 0) }),
            fc.integer({ min: 1, max: email.length }),
          )
          .map(([start, len]) => email.slice(start, start + len)),
      )
      .chain((sub) =>
        fc
          .array(fc.boolean(), { minLength: sub.length, maxLength: sub.length })
          .map((flags) =>
            sub
              .split('')
              .map((ch, i) => (flags[i] ? ch.toUpperCase() : ch.toLowerCase()))
              .join(''),
          ),
      ),
    fc.string({ maxLength: 4 }),
  );

  it('returns exactly the grants whose email contains the query case-insensitively', () => {
    fc.assert(
      fc.property(datasetArb, queryArb, (dataset, query) => {
        const result = listGrantsModel(dataset, { email_search: query }, 1, 100);
        const q = query.toLowerCase();

        // Soundness: every returned email contains the query (case-insensitive).
        for (const row of result.rows) {
          expect(row.email.toLowerCase().includes(q)).toBe(true);
        }

        // Completeness: membership matches the case-insensitive substring test.
        const returnedIds = new Set(result.rows.map((r) => r.id));
        for (const row of dataset) {
          expect(returnedIds.has(row.id)).toBe(row.email.toLowerCase().includes(q));
        }
      }),
      { numRuns: 200 },
    );
  });

  it('an empty query matches every grant (SQL ilike "%%")', () => {
    fc.assert(
      fc.property(datasetArb, (dataset) => {
        const result = listGrantsModel(dataset, { email_search: '' }, 1, 100);
        expect(result.total_count).toBe(dataset.length);
      }),
      { numRuns: 200 },
    );
  });

  it('search is invariant to the casing of the query', () => {
    fc.assert(
      fc.property(datasetArb, queryArb, (dataset, query) => {
        const lower = listGrantsModel(dataset, { email_search: query.toLowerCase() }, 1, 100);
        const upper = listGrantsModel(dataset, { email_search: query.toUpperCase() }, 1, 100);
        expect(new Set(upper.rows.map((r) => r.id))).toEqual(
          new Set(lower.rows.map((r) => r.id)),
        );
      }),
      { numRuns: 200 },
    );
  });
});

// ===========================================================================
// Property 37: Pagination bounds and total count  (Req 10.3)
//
// For any dataset and page/page_size, the returned page holds at most the
// clamped page_size items, total_count equals the full filtered count
// independent of pagination, and walking every page reconstructs the full
// ordered set with no gaps, overlaps, or duplicates.
// ===========================================================================
describe('Feature: security-access-federation, Property 37: Pagination bounds and total count', () => {
  // --- page_size clamp helper contract (default 20, min 1, max 100) ---
  it('clampPageSize maps null/undefined/non-finite inputs to the default 20', () => {
    expect(clampPageSize(null)).toBe(20);
    expect(clampPageSize(undefined)).toBe(20);
    expect(clampPageSize(Number.NaN)).toBe(20);
    expect(clampPageSize(Number.POSITIVE_INFINITY)).toBe(20);
    expect(clampPageSize(Number.NEGATIVE_INFINITY)).toBe(20);
  });

  it('clampPageSize result is always an integer in [1, 100] with correct bounds', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -500, max: 500, noNaN: true, noDefaultInfinity: true }),
        (n) => {
          const clamped = clampPageSize(n);
          const floored = Math.floor(n);

          // Always a valid in-range integer.
          expect(Number.isInteger(clamped)).toBe(true);
          expect(clamped).toBeGreaterThanOrEqual(1);
          expect(clamped).toBeLessThanOrEqual(100);

          // Bounds behaviour, independent of the implementation internals.
          if (floored < 1) expect(clamped).toBe(1);
          else if (floored > 100) expect(clamped).toBe(100);
          else expect(clamped).toBe(floored);
        },
      ),
      { numRuns: 200 },
    );
  });

  // --- pagination bounds + total_count ---
  const pageArb = fc.integer({ min: -2, max: 12 });
  const rawSizeArb = fc.oneof(
    fc.integer({ min: -5, max: 150 }),
    fc.constant(0),
    fc.constant(101),
  );

  it('returns at most page_size items and an offset-correct slice; total_count is page-independent', () => {
    fc.assert(
      fc.property(
        datasetArb,
        filtersArb,
        pageArb,
        rawSizeArb,
        (dataset, filters, page, rawSize) => {
          const result = listGrantsModel(dataset, filters, page, rawSize);
          const clampedSize = clampPageSize(rawSize);

          // The page never exceeds the clamped page_size.
          expect(result.rows.length).toBeLessThanOrEqual(clampedSize);

          // Build the full ordered filtered list independently to derive the
          // expected slice and total.
          const fullResult = listGrantsModel(dataset, filters, 1, dataset.length || 1);
          // fullResult page 1 with size = dataset.length holds the whole set.
          const ordered = listGrantsModel(
            dataset,
            filters,
            1,
            Math.min(Math.max(dataset.length, 1), 100),
          ).rows;
          const total = fullResult.total_count;

          // total_count equals the full filtered count, regardless of page.
          expect(result.total_count).toBe(total);

          // The returned slice equals the expected offset window.
          const vPage = Math.max(page, 1);
          const offset = (vPage - 1) * clampedSize;
          const expectedSlice =
            offset >= ordered.length ? [] : ordered.slice(offset, offset + clampedSize);
          expect(result.rows.map((r) => r.id)).toEqual(expectedSlice.map((r) => r.id));

          // Out-of-range page yields an empty slice but total_count is preserved.
          if (offset >= total) {
            expect(result.rows).toHaveLength(0);
            expect(result.total_count).toBe(total);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('walking every page reconstructs the full ordered set with no gaps or duplicates', () => {
    fc.assert(
      fc.property(datasetArb, filtersArb, rawSizeArb, (dataset, filters, rawSize) => {
        const size = clampPageSize(rawSize);
        const total = listGrantsModel(dataset, filters, 1, 1).total_count;
        const pageCount = Math.ceil(total / size);

        const collected: string[] = [];
        for (let p = 1; p <= pageCount; p++) {
          const pageRows = listGrantsModel(dataset, filters, p, rawSize).rows;
          // No page (except possibly the last) is over-full; none is empty.
          expect(pageRows.length).toBeGreaterThan(0);
          expect(pageRows.length).toBeLessThanOrEqual(size);
          for (const row of pageRows) collected.push(row.id);
        }

        // Concatenation equals the full ordered filtered list exactly.
        const ordered = listGrantsModel(
          dataset,
          filters,
          1,
          Math.min(Math.max(total, 1), 100),
        ).rows;
        // total may exceed 100; rebuild ordered fully via large pages if needed.
        const fullOrdered =
          total <= 100
            ? ordered.map((r) => r.id)
            : (() => {
                const ids: string[] = [];
                const big = 100;
                for (let p = 1; p <= Math.ceil(total / big); p++) {
                  for (const r of listGrantsModel(dataset, filters, p, big).rows) ids.push(r.id);
                }
                return ids;
              })();

        expect(collected).toEqual(fullOrdered);
        expect(new Set(collected).size).toBe(collected.length); // no duplicates
        expect(collected.length).toBe(total); // no gaps
      }),
      { numRuns: 200 },
    );
  });
});

// ===========================================================================
// OPTIONAL DB cross-check (A1 opt-in pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof ADMIN_JWT === 'string' &&
  ADMIN_JWT.length > 0;

const describeDb = INTEGRATION_READY ? describe : describe.skip;

function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT as string}` } },
  });
}

function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface ListGrantsRpcRow {
  id: string;
  principal_id: string;
  role_key: RoleKey;
  site_code: string | null;
  status: GrantStatus;
  email: string;
  total_count: number;
}

describeDb('security-access-federation — Listing & search (DB cross-check)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
  // Three governance/security principals (null-site grants -> no A1 location
  // provisioning needed). Each row: principal index + role + email.
  const principalIds: string[] = [];
  const emails: string[] = [
    `c12-listing-ALICE-${RUN_STAMP}@example.test`, // uppercase token ALICE
    `c12-listing-bob-${RUN_STAMP}@example.test`,
    `c12-listing-carol-${RUN_STAMP}@example.test`,
  ];
  // The known dataset we provision, as model rows (granted_at is unknown/unused
  // for set-based comparisons; site_code is null for all).
  const modelRows: GrantRow[] = [];
  const createdGrantIds: string[] = [];

  async function createGrant(principalId: string, roleKey: RoleKey): Promise<void> {
    const { data, error } = await admin.rpc('create_access_grant', {
      p_principal_id: principalId,
      p_role_key: roleKey,
      p_site_code: null,
      p_source_request_id: null,
    });
    if (error || typeof data !== 'string') {
      throw new Error(`create_access_grant failed: ${error?.message ?? 'no id'}`);
    }
    createdGrantIds.push(data);
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    for (let i = 0; i < emails.length; i++) {
      const { data, error } = await svc.auth.admin.createUser({
        email: emails[i],
        email_confirm: true,
      });
      if (error || !data?.user) {
        throw new Error(`failed to provision principal ${i}: ${error?.message ?? 'unknown'}`);
      }
      principalIds.push(data.user.id);
    }

    // P0: operations + finance ; P1: operations ; P2: security_admin (all null-site).
    const plan: Array<{ p: number; role: RoleKey }> = [
      { p: 0, role: 'operations' },
      { p: 0, role: 'finance' },
      { p: 1, role: 'operations' },
      { p: 2, role: 'security_admin' },
    ];
    for (const { p, role } of plan) {
      await createGrant(principalIds[p], role);
      modelRows.push({
        id: `${principalIds[p]}:${role}`,
        principal_id: principalIds[p],
        role_key: role,
        site_code: null,
        status: 'active',
        granted_at: '2026-01-01T00:00:00.000Z',
        email: emails[p],
      });
    }
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    for (const pid of principalIds) {
      await svc.from('access_grants').delete().eq('principal_id', pid);
      await svc.from('app_metadata_projections').delete().eq('principal_id', pid);
      await svc.auth.admin.deleteUser(pid);
    }
  });

  /** Call the live RPC and return its rows. */
  async function listGrantsRpc(args: Record<string, unknown>): Promise<ListGrantsRpcRow[]> {
    const { data, error } = await admin.rpc('list_grants', args);
    if (error) throw new Error(`list_grants failed: ${error.message}`);
    return (data ?? []) as ListGrantsRpcRow[];
  }

  /** Compare two row collections as a set of (principal_id, role_key). */
  type KeyedRow = { principal_id: string; role_key: RoleKey };
  function expectSameSet(actual: readonly KeyedRow[], expected: readonly KeyedRow[]): void {
    const key = (r: KeyedRow) => `${r.principal_id}:${r.role_key}`;
    expect(new Set(actual.map(key))).toEqual(new Set(expected.map(key)));
  }

  describe('Feature: security-access-federation, Property 35: Grant list filter correctness', () => {
    it('filters by principal_id, role_key, role_category and status conjunctively', async () => {
      // principal_id filter
      const byPrincipal = await listGrantsRpc({ p_principal_id: principalIds[0], p_page_size: 100 });
      expectSameSet(
        byPrincipal,
        listGrantsModel(modelRows, { principal_id: principalIds[0] }, 1, 100).rows,
      );

      // role_key filter
      const byRole = await listGrantsRpc({ p_role_key: 'operations', p_page_size: 100 });
      expectSameSet(byRole, listGrantsModel(modelRows, { role_key: 'operations' }, 1, 100).rows);

      // role_category filter (governance excludes the security_admin grant)
      const byCategory = await listGrantsRpc({ p_role_category: 'governance', p_page_size: 100 });
      expectSameSet(
        byCategory,
        listGrantsModel(modelRows, { role_category: 'governance' }, 1, 100).rows,
      );

      // a concrete site_code filter excludes all null-site grants
      const bySite = await listGrantsRpc({ p_site_code: 'ZZQ-NONE-99', p_page_size: 100 });
      expect(bySite).toHaveLength(0);

      // status='revoked' matches none (all provisioned grants are active)
      const revoked = await listGrantsRpc({ p_status: 'revoked', p_page_size: 100 });
      for (const row of revoked) {
        // only assert about OUR principals; the shared DB may hold other rows
        if (principalIds.includes(row.principal_id)) {
          expect(row.status).toBe('revoked');
        }
      }
    });
  });

  describe('Feature: security-access-federation, Property 36: Case-insensitive email search', () => {
    it('matches the principal email case-insensitively', async () => {
      // lowercase query against an uppercase token in P0's email.
      const lower = await listGrantsRpc({ p_email_search: 'alice', p_page_size: 100 });
      const ourLower = lower.filter((r) => principalIds.includes(r.principal_id));
      expectSameSet(
        ourLower,
        listGrantsModel(modelRows, { email_search: 'alice' }, 1, 100).rows,
      );

      // uppercase query yields the same set.
      const upper = await listGrantsRpc({ p_email_search: 'ALICE', p_page_size: 100 });
      const ourUpper = upper.filter((r) => principalIds.includes(r.principal_id));
      expectSameSet(ourUpper, ourLower);
    });
  });

  describe('Feature: security-access-federation, Property 37: Pagination bounds and total count', () => {
    it('clamps page_size and exposes a page-independent total_count', async () => {
      // restrict to a single principal so total_count is deterministic for us.
      const all = await listGrantsRpc({ p_principal_id: principalIds[0], p_page_size: 100 });
      const total = all.length > 0 ? all[0].total_count : 0;
      expect(total).toBe(2); // P0 has operations + finance

      // page_size=1 returns at most 1 row but reports the full total_count.
      const page1 = await listGrantsRpc({
        p_principal_id: principalIds[0],
        p_page: 1,
        p_page_size: 1,
      });
      expect(page1.length).toBe(1);
      expect(page1[0].total_count).toBe(total);

      const page2 = await listGrantsRpc({
        p_principal_id: principalIds[0],
        p_page: 2,
        p_page_size: 1,
      });
      expect(page2.length).toBe(1);
      expect(page2[0].total_count).toBe(total);

      // out-of-range page returns no rows.
      const page99 = await listGrantsRpc({
        p_principal_id: principalIds[0],
        p_page: 99,
        p_page_size: 1,
      });
      expect(page99).toHaveLength(0);
    });
  });
});
