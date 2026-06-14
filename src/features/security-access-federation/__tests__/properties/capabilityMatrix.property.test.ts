// src/features/security-access-federation/__tests__/properties/capabilityMatrix.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Capability Matrix (Module C12).
//
// **Validates: Requirements 1.1, 1.3, 1.4, 1.5**
//   - Property 1: Role category alignment                 (DB-backed)
//   - Property 2: Capability matrix pair uniqueness        (DB-backed)
//   - Property 3: Capability matrix query is total with default none (PURE)
//   - Property 4: Branch-role capability constraints       (PURE + DB-backed)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// This suite mixes two execution models:
//
//   * PURE properties run unconditionally with fast-check (numRuns 200). They
//     verify in-memory logic that mirrors the database:
//       - Property 3 models `public.get_capability_matrix(role_key)` totality
//         (exactly one permission_level per Resource_Class, default `none`).
//       - Property 4 (pure half) exercises
//         `capabilityRules.validateBranchCapability` directly.
//
//   * DB-backed properties describe behaviour that depends on a live Postgres +
//     PostgREST stack (the app_roles category-alignment CHECK constraint, the
//     capability_matrix uniqueness constraint, and the server-side branch-role
//     enforcement inside `public.upsert_capability_entry`). They follow the
//     same A1 opt-in pattern as the other C12 property suites and are SKIPPED
//     by default so the normal `npm test` run stays green without a database.
//
// To RUN the DB-backed properties against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). upsert_capability_entry calls
//      is_access_admin(); a plain anon / service_role token does NOT pass.
//      A security_admin JWT is also accepted for these privileged calls.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>      # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                      # privileged RPCs
//        # optional — falls back to ADMIN_JWT when unset:
//        export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/properties/capabilityMatrix.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// DB describes are skipped — they will not fail the build. The PURE describes
// always run.
// -----------------------------------------------------------------------------

import { afterAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  SITE_SCOPED_RESOURCE_CLASSES,
  isSiteScopedResourceClass,
  validateBranchCapability,
} from '../../utils/capabilityRules';
import type {
  PermissionLevel,
  ResourceClass,
  RoleCategory,
  RoleKey,
} from '../../types/federation';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC/table calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;
// Pure properties run with the standard pure-pattern iteration count.
const PURE_RUNS = 200;

// ===========================================================================
// Domain constants (mirror the C12 enums + seed)
// ===========================================================================

// The seven roles seeded by migration
// 20260603000000_federation_enums_roles_capability.sql.
const ALL_ROLE_KEYS: readonly RoleKey[] = [
  'admin',
  'operations',
  'finance',
  'executive_owner',
  'branch_manager',
  'branch_operator',
  'security_admin',
];

const BRANCH_ROLE_KEYS: readonly RoleKey[] = ['branch_manager', 'branch_operator'];

// The intrinsic category each role_key must align with (Req 1.1, matching the
// app_roles_category_alignment CHECK constraint).
const INTRINSIC_CATEGORY: Record<RoleKey, RoleCategory> = {
  admin: 'governance',
  operations: 'governance',
  finance: 'governance',
  executive_owner: 'governance',
  branch_manager: 'branch',
  branch_operator: 'branch',
  security_admin: 'security',
};

const ALL_CATEGORIES: readonly RoleCategory[] = ['governance', 'branch', 'security'];

// The six Resource_Classes (public.resource_class enum).
const ALL_RESOURCE_CLASSES: readonly ResourceClass[] = [
  'enterprise_structure',
  'knowledge_package',
  'production_batch',
  'release_projection',
  'audit_event',
  'access_grant',
];

const ALL_PERMISSION_LEVELS: readonly PermissionLevel[] = ['none', 'read', 'write'];

// ===========================================================================
// PURE PROPERTIES (always run)
// ===========================================================================

/**
 * Pure model of `public.get_capability_matrix(role_key)`:
 * project every Resource_Class to its configured permission_level, defaulting
 * any unconfigured class to `none`. Mirrors the SQL left-join-over-enum_range
 * implementation in migration 20260603000011.
 */
function modelGetCapabilityMatrix(
  configured: ReadonlyMap<ResourceClass, PermissionLevel>,
): Record<ResourceClass, PermissionLevel> {
  const out = {} as Record<ResourceClass, PermissionLevel>;
  for (const rc of ALL_RESOURCE_CLASSES) {
    out[rc] = configured.get(rc) ?? 'none';
  }
  return out;
}

// Property 3: Capability matrix query is total with default none
//   For any role_key and any subset of explicitly configured entries,
//   get_capability_matrix returns exactly one permission_level for each of the
//   six Resource_Classes, with every unconfigured class defaulting to none.
//   Req 1.4
describe('Feature: security-access-federation, Property 3: Capability matrix query is total with default none', () => {
  // An arbitrary subset of explicitly configured (resource_class -> level)
  // entries, with each resource_class appearing at most once.
  const configuredArb = fc
    .uniqueArray(
      fc.record({
        rc: fc.constantFrom(...ALL_RESOURCE_CLASSES),
        level: fc.constantFrom(...ALL_PERMISSION_LEVELS),
      }),
      { selector: (e) => e.rc, maxLength: ALL_RESOURCE_CLASSES.length },
    )
    .map((entries) => new Map(entries.map((e) => [e.rc, e.level] as const)));

  it('returns exactly one permission_level for each of the six Resource_Classes', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ALL_ROLE_KEYS), configuredArb, (_roleKey, configured) => {
        const result = modelGetCapabilityMatrix(configured);
        const keys = Object.keys(result) as ResourceClass[];

        // Totality: exactly the six Resource_Classes, each present exactly once.
        expect(keys.length).toBe(ALL_RESOURCE_CLASSES.length);
        for (const rc of ALL_RESOURCE_CLASSES) {
          expect(keys).toContain(rc);
          expect(ALL_PERMISSION_LEVELS).toContain(result[rc]);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('defaults every unconfigured Resource_Class to none and echoes configured ones', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ALL_ROLE_KEYS), configuredArb, (_roleKey, configured) => {
        const result = modelGetCapabilityMatrix(configured);
        for (const rc of ALL_RESOURCE_CLASSES) {
          if (configured.has(rc)) {
            expect(result[rc]).toBe(configured.get(rc));
          } else {
            expect(result[rc]).toBe('none');
          }
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// Property 4 (pure half): Branch-role capability constraints
//   validateBranchCapability accepts an entry iff: access_grant is none; write
//   only on site-scoped classes; non-site-scoped classes (other than
//   access_grant) carry at most read. Req 1.5
describe('Feature: security-access-federation, Property 4: Branch-role capability constraints', () => {
  it('accepts a branch capability entry exactly when it satisfies the Req 1.5 rules', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_RESOURCE_CLASSES),
        fc.constantFrom(...ALL_PERMISSION_LEVELS),
        (resourceClass, permissionLevel) => {
          const result = validateBranchCapability(resourceClass, permissionLevel);

          // Independent re-derivation of the rule to compare against the helper.
          let expectedOk: boolean;
          if (resourceClass === 'access_grant') {
            expectedOk = permissionLevel === 'none';
          } else if (isSiteScopedResourceClass(resourceClass)) {
            expectedOk = true; // none/read/write all allowed on site-scoped classes
          } else {
            expectedOk = permissionLevel !== 'write'; // at most read
          }

          expect(result.ok).toBe(expectedOk);
          if (!expectedOk) {
            expect(typeof result.reason).toBe('string');
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('never permits write on non-site-scoped classes and never permits any access_grant permission', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_RESOURCE_CLASSES),
        fc.constantFrom(...ALL_PERMISSION_LEVELS),
        (resourceClass, permissionLevel) => {
          const { ok } = validateBranchCapability(resourceClass, permissionLevel);

          if (resourceClass === 'access_grant' && permissionLevel !== 'none') {
            expect(ok).toBe(false);
          }
          if (
            permissionLevel === 'write' &&
            !SITE_SCOPED_RESOURCE_CLASSES.includes(resourceClass) &&
            resourceClass !== 'access_grant'
          ) {
            expect(ok).toBe(false);
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Harness configuration (A1 pattern) — DB describes SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// A dedicated security_admin JWT is optional; both admin and security_admin
// pass is_access_admin(), so we fall back to the admin JWT when unset.
const SECURITY_ADMIN_JWT =
  process.env.SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT ?? ADMIN_JWT;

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

/** Access-admin-scoped client (admin role): passes is_access_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/** Security-admin-scoped client: also passes is_access_admin(). */
function makeSecurityAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${SECURITY_ADMIN_JWT as string}` } },
  });
}

/** Service-role client for provisioning, teardown, and constraint-level checks. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

async function upsertCapabilityEntry(
  client: SupabaseClient,
  roleKey: RoleKey,
  resourceClass: ResourceClass,
  permissionLevel: PermissionLevel,
): Promise<{ data: { permission_level?: PermissionLevel } | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('upsert_capability_entry', {
    p_role_key: roleKey,
    p_resource_class: resourceClass,
    p_permission_level: permissionLevel,
  });
  return {
    data: (data as { permission_level?: PermissionLevel } | null) ?? null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('security-access-federation — Capability matrix (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  /** Delete a single capability_matrix row (no-op if absent). */
  async function deleteCapabilityRow(roleKey: RoleKey, resourceClass: ResourceClass): Promise<void> {
    await svc
      .from('capability_matrix')
      .delete()
      .eq('role_key', roleKey)
      .eq('resource_class', resourceClass);
  }

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // The migration seeds NO capability_matrix rows, so removing everything the
    // properties created restores the seeded (empty) matrix state.
    await svc.from('capability_matrix').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    // Restore every seeded role to its intrinsic category in case a Property-1
    // aligned update touched a row.
    for (const roleKey of ALL_ROLE_KEYS) {
      await svc
        .from('app_roles')
        .update({ role_category: INTRINSIC_CATEGORY[roleKey] })
        .eq('role_key', roleKey);
    }
  });

  // =========================================================================
  // Property 1: Role category alignment
  //   Setting an App_Role's role_category succeeds only when it matches the
  //   role_key's intrinsic category, and is rejected (check_violation)
  //   otherwise. Exercises the app_roles_category_alignment CHECK constraint.
  //   Req 1.1
  // =========================================================================
  describe('Feature: security-access-federation, Property 1: Role category alignment', () => {
    it('accepts an aligned role_category and rejects every misaligned one', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...ALL_ROLE_KEYS),
          fc.constantFrom(...ALL_CATEGORIES),
          async (roleKey, candidateCategory) => {
            const intrinsic = INTRINSIC_CATEGORY[roleKey];

            const { error } = await svc
              .from('app_roles')
              .update({ role_category: candidateCategory })
              .eq('role_key', roleKey);

            if (candidateCategory === intrinsic) {
              // Aligned: accepted (row already holds this category).
              expect(error).toBeNull();
            } else {
              // Misaligned: rejected by the alignment CHECK constraint.
              expect(error).not.toBeNull();
              const err = error as unknown as RpcError;
              expect(err.code ?? err.message ?? '').toMatch(
                /check_violation|23514|app_roles_category_alignment/i,
              );
            }

            // Defensive restore: keep the seed pristine for the next iteration.
            await svc
              .from('app_roles')
              .update({ role_category: intrinsic })
              .eq('role_key', roleKey);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 2: Capability matrix pair uniqueness
  //   The first capability_matrix entry for a (role_key, resource_class) pair
  //   is accepted; a second direct insert for the same pair is rejected with a
  //   duplicate (unique_violation) error. Exercises
  //   capability_matrix_role_resource_unique. Req 1.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 2: Capability matrix pair uniqueness', () => {
    it('accepts the first entry for a pair and rejects a duplicate insert', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...ALL_ROLE_KEYS),
          fc.constantFrom(...ALL_RESOURCE_CLASSES),
          fc.constantFrom(...ALL_PERMISSION_LEVELS),
          fc.constantFrom(...ALL_PERMISSION_LEVELS),
          async (roleKey, resourceClass, firstLevel, secondLevel) => {
            // Ensure a clean slate for this pair before the run.
            await deleteCapabilityRow(roleKey, resourceClass);

            // First insert: accepted.
            const first = await svc
              .from('capability_matrix')
              .insert({
                role_key: roleKey,
                resource_class: resourceClass,
                permission_level: firstLevel,
              });
            expect(first.error).toBeNull();

            // Second insert for the SAME pair: rejected as a duplicate.
            const second = await svc
              .from('capability_matrix')
              .insert({
                role_key: roleKey,
                resource_class: resourceClass,
                permission_level: secondLevel,
              });
            expect(second.error).not.toBeNull();
            const err = second.error as unknown as RpcError;
            expect(err.code ?? err.message ?? '').toMatch(
              /23505|duplicate|unique|capability_matrix_role_resource_unique/i,
            );

            // Cleanup so the pair is free for the next iteration.
            await deleteCapabilityRow(roleKey, resourceClass);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 4 (DB half): Branch-role capability constraints
  //   public.upsert_capability_entry accepts a branch-role entry exactly when
  //   validateBranchCapability accepts it, and rejects (check_violation) the
  //   entries the pure rule forbids. Req 1.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 4: Branch-role capability constraints', () => {
    it('upsert_capability_entry enforces the same branch-role rules as validateBranchCapability', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.constantFrom(...ALL_RESOURCE_CLASSES),
          fc.constantFrom(...ALL_PERMISSION_LEVELS),
          // Either privileged caller is accepted by is_access_admin().
          fc.boolean(),
          async (branchRole, resourceClass, permissionLevel, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;
            const expected = validateBranchCapability(resourceClass, permissionLevel);

            const { data, error } = await upsertCapabilityEntry(
              caller,
              branchRole,
              resourceClass,
              permissionLevel,
            );

            if (expected.ok) {
              expect(error).toBeNull();
              expect(data?.permission_level).toBe(permissionLevel);
            } else {
              expect(data).toBeNull();
              expect(error).not.toBeNull();
              expect(error?.code ?? error?.message ?? '').toMatch(
                /check_violation|23514/i,
              );
            }

            // Cleanup any row this run may have written.
            await deleteCapabilityRow(branchRole, resourceClass);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
