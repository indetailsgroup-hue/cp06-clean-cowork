// src/features/architecture-review/__tests__/authCoverage.property.test.ts
// Property-based tests for auth coverage analysis (Properties 4, 5)
// **Validates: Requirements 4.2, 4.3, 4.4, 4.6**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  detectUnguardedTables,
  detectMissingRoleGuards,
  computeRoleCoverageGaps,
  filterAllowlistedTables,
} from '../computations/authCoverage';
import type { TableInput, RpcInput, TablePolicyInput } from '../computations/authCoverage';
import type { RlsOperationType, TableCoverage } from '../types';

// ===== Arbitraries =====

const ALL_OPERATIONS: RlsOperationType[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

const tableNameArb = fc.stringMatching(/^[a-z][a-z0-9_]{2,30}$/).filter((n) => n.length >= 3);

const policyCountsArb: fc.Arbitrary<Record<RlsOperationType, number>> = fc.record({
  SELECT: fc.nat({ max: 10 }),
  INSERT: fc.nat({ max: 10 }),
  UPDATE: fc.nat({ max: 10 }),
  DELETE: fc.nat({ max: 10 }),
});

const tableInputArb: fc.Arbitrary<TableInput> = fc.record({
  tableName: tableNameArb,
  rlsEnabled: fc.boolean(),
  policyCounts: policyCountsArb,
});

const functionNameArb = fc.stringMatching(/^[a-z][a-z0-9_]{2,30}$/).filter((n) => n.length >= 3);

const claimPathsArb = fc.constant<string[]>([
  'app_metadata.roles',
  'app_metadata.site_codes',
  'app_metadata.capabilities',
]);

const rpcInputArb: fc.Arbitrary<RpcInput> = fc.record({
  functionName: functionNameArb,
  isSecurityDefiner: fc.boolean(),
  sourceText: fc.string({ minLength: 0, maxLength: 500 }),
});

const roleNameArb = fc.constantFrom(
  'branch_operator',
  'branch_manager',
  'central_operator',
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
  'admin',
);

/**
 * Property 4: Auth Coverage Detection
 *
 * For any set of table inputs:
 * - A table with RLS disabled SHALL be classified as unguarded.
 * - A table with RLS enabled but at least one operation type having zero policies
 *   SHALL be classified as unguarded.
 * - A table with RLS enabled and all operation types having at least one policy
 *   SHALL NOT be classified as unguarded.
 *
 * For any set of RPC inputs and claim paths:
 * - An RPC whose source contains at least one claim path SHALL have hasRoleGuard = true.
 * - An RPC whose source contains no claim paths SHALL have hasRoleGuard = false.
 *
 * For role coverage gap computation:
 * - Every role-table combination SHALL be present in the output.
 * - A role-table combination where at least one policy expression references the role
 *   SHALL have hasExplicitPolicyPath = true.
 */
describe('Feature: system-architecture-review, Property 4: Auth Coverage Detection', () => {
  it('should mark tables with RLS disabled as unguarded', () => {
    const rlsDisabledTableArb = fc.record({
      tableName: tableNameArb,
      rlsEnabled: fc.constant(false),
      policyCounts: policyCountsArb,
    });

    fc.assert(
      fc.property(fc.array(rlsDisabledTableArb, { minLength: 1, maxLength: 20 }), (tables) => {
        const results = detectUnguardedTables(tables);

        for (const result of results) {
          expect(result.isUnguarded).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should mark tables with RLS enabled but zero policies on any operation as unguarded', () => {
    // Generate tables with RLS enabled but at least one operation with zero policies
    const partiallyGuardedArb = fc
      .record({
        tableName: tableNameArb,
        rlsEnabled: fc.constant(true),
        policyCounts: policyCountsArb,
      })
      .filter((table) =>
        ALL_OPERATIONS.some((op) => table.policyCounts[op] === 0),
      );

    fc.assert(
      fc.property(fc.array(partiallyGuardedArb, { minLength: 1, maxLength: 20 }), (tables) => {
        const results = detectUnguardedTables(tables);

        for (const result of results) {
          expect(result.isUnguarded).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should NOT mark tables with RLS enabled and all operations having policies as unguarded', () => {
    const fullyGuardedArb = fc.record({
      tableName: tableNameArb,
      rlsEnabled: fc.constant(true),
      policyCounts: fc.record({
        SELECT: fc.integer({ min: 1, max: 10 }),
        INSERT: fc.integer({ min: 1, max: 10 }),
        UPDATE: fc.integer({ min: 1, max: 10 }),
        DELETE: fc.integer({ min: 1, max: 10 }),
      }),
    });

    fc.assert(
      fc.property(fc.array(fullyGuardedArb, { minLength: 1, maxLength: 20 }), (tables) => {
        const results = detectUnguardedTables(tables);

        for (const result of results) {
          expect(result.isUnguarded).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should correctly detect unguarded status for arbitrary table inputs', () => {
    fc.assert(
      fc.property(fc.array(tableInputArb, { minLength: 1, maxLength: 30 }), (tables) => {
        const results = detectUnguardedTables(tables);

        expect(results.length).toBe(tables.length);

        for (let i = 0; i < tables.length; i++) {
          const input = tables[i];
          const result = results[i];

          const hasZeroPolicyOnAny = ALL_OPERATIONS.some(
            (op) => (input.policyCounts[op] ?? 0) === 0,
          );
          const expectedUnguarded = !input.rlsEnabled || hasZeroPolicyOnAny;

          expect(result.isUnguarded).toBe(expectedUnguarded);
          expect(result.tableName).toBe(input.tableName);
          expect(result.rlsEnabled).toBe(input.rlsEnabled);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should mark RPCs with role guard references as hasRoleGuard = true', () => {
    // Generate RPC source that contains at least one claim path
    const rpcWithGuardArb = fc.record({
      functionName: functionNameArb,
      isSecurityDefiner: fc.boolean(),
      sourceText: fc
        .tuple(
          fc.string({ minLength: 0, maxLength: 50 }),
          fc.constantFrom('app_metadata.roles', 'app_metadata.site_codes', 'app_metadata.capabilities'),
          fc.string({ minLength: 0, maxLength: 50 }),
        )
        .map(([prefix, claim, suffix]) => `${prefix}${claim}${suffix}`),
    });

    fc.assert(
      fc.property(
        fc.array(rpcWithGuardArb, { minLength: 1, maxLength: 20 }),
        claimPathsArb,
        (rpcs, claimPaths) => {
          const results = detectMissingRoleGuards(rpcs, claimPaths);

          for (const result of results) {
            expect(result.hasRoleGuard).toBe(true);
            expect(result.referencedClaims.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should mark RPCs without any role guard references as hasRoleGuard = false', () => {
    // Generate source text guaranteed to NOT contain any claim paths
    const safeSourceArb = fc
      .string({ minLength: 0, maxLength: 200 })
      .filter(
        (s) =>
          !s.toLowerCase().includes('app_metadata.roles') &&
          !s.toLowerCase().includes('app_metadata.site_codes') &&
          !s.toLowerCase().includes('app_metadata.capabilities'),
      );

    const rpcWithoutGuardArb = fc.record({
      functionName: functionNameArb,
      isSecurityDefiner: fc.boolean(),
      sourceText: safeSourceArb,
    });

    fc.assert(
      fc.property(
        fc.array(rpcWithoutGuardArb, { minLength: 1, maxLength: 20 }),
        claimPathsArb,
        (rpcs, claimPaths) => {
          const results = detectMissingRoleGuards(rpcs, claimPaths);

          for (const result of results) {
            expect(result.hasRoleGuard).toBe(false);
            expect(result.referencedClaims).toHaveLength(0);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should produce one gap entry per role-table combination', () => {
    const rolesArb = fc.uniqueArray(roleNameArb, { minLength: 1, maxLength: 10 });
    const tablePolicyArb: fc.Arbitrary<TablePolicyInput> = fc.record({
      tableName: tableNameArb,
      policyExpressions: fc.array(fc.string({ minLength: 1, maxLength: 100 }), { maxLength: 5 }),
    });

    fc.assert(
      fc.property(
        rolesArb,
        fc.array(tablePolicyArb, { minLength: 1, maxLength: 10 }),
        (roles, tablePolicies) => {
          // Deduplicate table policies by tableName to avoid duplicate keys
          const uniqueTablePolicies = [
            ...new Map(tablePolicies.map((tp) => [tp.tableName, tp])).values(),
          ];

          const gaps = computeRoleCoverageGaps(roles, uniqueTablePolicies);

          // Total entries should be roles × unique tables
          expect(gaps.length).toBe(roles.length * uniqueTablePolicies.length);

          // Every role-table combination should appear exactly once
          const seen = new Set<string>();
          for (const gap of gaps) {
            const key = `${gap.role}::${gap.tableName}`;
            expect(seen.has(key)).toBe(false);
            seen.add(key);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should set hasExplicitPolicyPath = true when a policy expression references the role', () => {
    // Generate a table policy that explicitly contains the role name
    fc.assert(
      fc.property(roleNameArb, tableNameArb, (role, tableName) => {
        const tablePolicies: TablePolicyInput[] = [
          {
            tableName,
            policyExpressions: [`(current_setting('app.role')::text = '${role}')`],
          },
        ];

        const gaps = computeRoleCoverageGaps([role], tablePolicies);

        expect(gaps.length).toBe(1);
        expect(gaps[0].hasExplicitPolicyPath).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('should set hasExplicitPolicyPath = false when no policy expression references the role', () => {
    // Generate policy expressions guaranteed to NOT contain any canonical role name
    const safePolicyArb = fc
      .string({ minLength: 1, maxLength: 100 })
      .filter(
        (s) =>
          !s.toLowerCase().includes('branch_operator') &&
          !s.toLowerCase().includes('branch_manager') &&
          !s.toLowerCase().includes('central_operator') &&
          !s.toLowerCase().includes('knowledge_curator') &&
          !s.toLowerCase().includes('food_science') &&
          !s.toLowerCase().includes('operations') &&
          !s.toLowerCase().includes('finance') &&
          !s.toLowerCase().includes('qa_release') &&
          !s.toLowerCase().includes('executive_owner') &&
          !s.toLowerCase().includes('admin'),
      );

    fc.assert(
      fc.property(
        roleNameArb,
        tableNameArb,
        fc.array(safePolicyArb, { minLength: 0, maxLength: 5 }),
        (role, tableName, safeExpressions) => {
          const tablePolicies: TablePolicyInput[] = [
            { tableName, policyExpressions: safeExpressions },
          ];

          const gaps = computeRoleCoverageGaps([role], tablePolicies);

          expect(gaps.length).toBe(1);
          expect(gaps[0].hasExplicitPolicyPath).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });
});

/**
 * Property 5: Allowlist Exclusion from Findings
 *
 * For any set of table coverage results and an allowlist:
 * - Tables whose name appears in the allowlist SHALL be excluded from the
 *   "unguarded" findings list regardless of their guarded/unguarded status.
 * - Allowlisted tables SHALL appear in the "allowlisted" list with isAllowlisted = true.
 * - Tables NOT in the allowlist that are unguarded SHALL remain in the "unguarded" list.
 * - Tables NOT in the allowlist that are guarded SHALL appear in neither list.
 * - The union of unguarded + allowlisted SHALL never contain duplicates.
 */
describe('Feature: system-architecture-review, Property 5: Allowlist Exclusion from Findings', () => {
  const tableCoverageArb: fc.Arbitrary<TableCoverage> = fc.record({
    tableName: tableNameArb,
    rlsEnabled: fc.boolean(),
    policyCounts: fc.record({
      SELECT: fc.nat({ max: 10 }),
      INSERT: fc.nat({ max: 10 }),
      UPDATE: fc.nat({ max: 10 }),
      DELETE: fc.nat({ max: 10 }),
    }),
    isUnguarded: fc.boolean(),
    isAllowlisted: fc.constant(false), // initial state before filtering
  });

  it('should exclude allowlisted tables from unguarded findings', () => {
    fc.assert(
      fc.property(
        fc.array(tableCoverageArb, { minLength: 1, maxLength: 20 }),
        (tables) => {
          // Pick some tables to allowlist
          const allowlist = tables
            .filter((_, i) => i % 2 === 0)
            .map((t) => t.tableName);

          const { unguarded } = filterAllowlistedTables(tables, allowlist);

          const allowlistLower = new Set(allowlist.map((n) => n.toLowerCase()));

          // No table in unguarded list should be in the allowlist
          for (const table of unguarded) {
            expect(allowlistLower.has(table.tableName.toLowerCase())).toBe(false);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should place allowlisted tables in the allowlisted list with isAllowlisted = true', () => {
    fc.assert(
      fc.property(
        fc.array(tableCoverageArb, { minLength: 1, maxLength: 20 }),
        (tables) => {
          const allowlist = tables
            .filter((_, i) => i % 3 === 0)
            .map((t) => t.tableName);

          const { allowlisted } = filterAllowlistedTables(tables, allowlist);

          for (const table of allowlisted) {
            expect(table.isAllowlisted).toBe(true);
          }

          // Every allowlisted table from input should appear in the allowlisted output
          const allowlistLower = new Set(allowlist.map((n) => n.toLowerCase()));
          const outputTableNames = new Set(allowlisted.map((t) => t.tableName.toLowerCase()));

          for (const inputTable of tables) {
            if (allowlistLower.has(inputTable.tableName.toLowerCase())) {
              expect(outputTableNames.has(inputTable.tableName.toLowerCase())).toBe(true);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should keep non-allowlisted unguarded tables in the unguarded list', () => {
    // Generate tables that are all unguarded and not allowlisted
    const unguardedTableArb: fc.Arbitrary<TableCoverage> = fc.record({
      tableName: tableNameArb,
      rlsEnabled: fc.constant(false),
      policyCounts: fc.record({
        SELECT: fc.constant(0),
        INSERT: fc.constant(0),
        UPDATE: fc.constant(0),
        DELETE: fc.constant(0),
      }),
      isUnguarded: fc.constant(true),
      isAllowlisted: fc.constant(false),
    });

    fc.assert(
      fc.property(
        fc.array(unguardedTableArb, { minLength: 1, maxLength: 20 }),
        (tables) => {
          // Empty allowlist - all unguarded tables should remain
          const { unguarded } = filterAllowlistedTables(tables, []);

          expect(unguarded.length).toBe(tables.length);

          for (const table of unguarded) {
            expect(table.isUnguarded).toBe(true);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should not include guarded non-allowlisted tables in either list', () => {
    // Generate tables that are NOT unguarded
    const guardedTableArb: fc.Arbitrary<TableCoverage> = fc.record({
      tableName: tableNameArb,
      rlsEnabled: fc.constant(true),
      policyCounts: fc.record({
        SELECT: fc.integer({ min: 1, max: 5 }),
        INSERT: fc.integer({ min: 1, max: 5 }),
        UPDATE: fc.integer({ min: 1, max: 5 }),
        DELETE: fc.integer({ min: 1, max: 5 }),
      }),
      isUnguarded: fc.constant(false),
      isAllowlisted: fc.constant(false),
    });

    fc.assert(
      fc.property(
        fc.array(guardedTableArb, { minLength: 1, maxLength: 20 }),
        (tables) => {
          const { unguarded, allowlisted } = filterAllowlistedTables(tables, []);

          // Guarded tables with no allowlist → neither list should have entries
          expect(unguarded.length).toBe(0);
          expect(allowlisted.length).toBe(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should never have duplicates across unguarded and allowlisted lists when input has unique names', () => {
    // Use unique table names to ensure no input-level duplicates
    const uniqueTablesArb = fc
      .uniqueArray(tableNameArb, { minLength: 1, maxLength: 20 })
      .chain((names) =>
        fc.tuple(
          fc.array(
            fc.record({
              rlsEnabled: fc.boolean(),
              policyCounts: fc.record({
                SELECT: fc.nat({ max: 10 }),
                INSERT: fc.nat({ max: 10 }),
                UPDATE: fc.nat({ max: 10 }),
                DELETE: fc.nat({ max: 10 }),
              }),
              isUnguarded: fc.boolean(),
              isAllowlisted: fc.constant(false),
            }),
            { minLength: names.length, maxLength: names.length },
          ),
          fc.constant(names),
        ),
      )
      .map(([records, names]) =>
        records.map((r, i) => ({ ...r, tableName: names[i] }) as TableCoverage),
      );

    fc.assert(
      fc.property(
        uniqueTablesArb,
        fc.array(tableNameArb, { minLength: 0, maxLength: 10 }),
        (tables, allowlist) => {
          const { unguarded, allowlisted } = filterAllowlistedTables(tables, allowlist);

          // A table should never appear in BOTH unguarded and allowlisted
          const unguardedNames = new Set(unguarded.map((t) => t.tableName.toLowerCase()));
          const allowlistedNames = new Set(allowlisted.map((t) => t.tableName.toLowerCase()));

          for (const name of unguardedNames) {
            expect(allowlistedNames.has(name)).toBe(false);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should handle case-insensitive allowlist matching', () => {
    fc.assert(
      fc.property(
        tableNameArb,
        fc.constantFrom('upper', 'lower', 'mixed') as fc.Arbitrary<'upper' | 'lower' | 'mixed'>,
        (tableName, caseVariant) => {
          // Create a table that is unguarded
          const table: TableCoverage = {
            tableName,
            rlsEnabled: false,
            policyCounts: { SELECT: 0, INSERT: 0, UPDATE: 0, DELETE: 0 },
            isUnguarded: true,
            isAllowlisted: false,
          };

          // Create allowlist with different casing
          let allowlistEntry: string;
          switch (caseVariant) {
            case 'upper':
              allowlistEntry = tableName.toUpperCase();
              break;
            case 'lower':
              allowlistEntry = tableName.toLowerCase();
              break;
            case 'mixed':
              allowlistEntry = tableName
                .split('')
                .map((c, i) => (i % 2 === 0 ? c.toUpperCase() : c.toLowerCase()))
                .join('');
              break;
          }

          const { unguarded, allowlisted } = filterAllowlistedTables([table], [allowlistEntry]);

          // Table should be in allowlisted, not unguarded (case-insensitive match)
          expect(unguarded.length).toBe(0);
          expect(allowlisted.length).toBe(1);
          expect(allowlisted[0].isAllowlisted).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });
});
