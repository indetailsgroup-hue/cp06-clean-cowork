// src/features/architecture-review/computations/authCoverage.ts
// Pure computation logic for auth and RLS coverage analysis.

import type { RlsOperationType, RpcCoverage, RoleCoverageGap, TableCoverage } from '../types';

// ===== Input Types =====

/**
 * Raw table data input for auth coverage analysis.
 * Represents a table from pg_catalog with RLS status and policy counts.
 */
export interface TableInput {
  tableName: string;
  rlsEnabled: boolean;
  policyCounts: Record<RlsOperationType, number>;
}

/**
 * Raw RPC function data input for role guard analysis.
 * Represents a security definer function with its source text.
 */
export interface RpcInput {
  functionName: string;
  isSecurityDefiner: boolean;
  sourceText: string;
}

/**
 * Table policy input for role coverage gap analysis.
 * Represents a table with its associated policy expressions.
 */
export interface TablePolicyInput {
  tableName: string;
  policyExpressions: string[];
}

// ===== Constants =====

const ALL_OPERATIONS: RlsOperationType[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

// ===== Functions =====

/**
 * Detects unguarded tables from a list of table inputs.
 *
 * A table is considered "unguarded" (isUnguarded = true) if:
 * - RLS is disabled on the table, OR
 * - Any operation type (SELECT, INSERT, UPDATE, DELETE) has zero policies attached
 *
 * All tables are initially marked as not allowlisted (isAllowlisted = false).
 * Use `filterAllowlistedTables()` to separate allowlisted tables afterwards.
 *
 * @param tables - Raw table data with RLS status and policy counts
 * @returns TableCoverage[] with isUnguarded flag set appropriately
 */
export function detectUnguardedTables(tables: TableInput[]): TableCoverage[] {
  return tables.map((table) => {
    const hasZeroPolicyOnAnyOperation = ALL_OPERATIONS.some(
      (op) => (table.policyCounts[op] ?? 0) === 0,
    );

    const isUnguarded = !table.rlsEnabled || hasZeroPolicyOnAnyOperation;

    return {
      tableName: table.tableName,
      rlsEnabled: table.rlsEnabled,
      policyCounts: { ...table.policyCounts },
      isUnguarded,
      isAllowlisted: false,
    };
  });
}

/**
 * Detects RPC functions missing role guards by checking function source text
 * for references to canonical JWT claim paths.
 *
 * A function is marked hasRoleGuard = true if its source text contains at least
 * one reference to any of the provided claim paths. Functions with zero matches
 * are marked hasRoleGuard = false ("missing role guard").
 *
 * The search is case-insensitive and checks for substring presence of each
 * claim path in the function source text.
 *
 * @param rpcs - RPC function data with source text
 * @param claimPaths - Canonical claim path patterns to search for
 * @returns RpcCoverage[] with hasRoleGuard and referencedClaims populated
 */
export function detectMissingRoleGuards(rpcs: RpcInput[], claimPaths: string[]): RpcCoverage[] {
  return rpcs.map((rpc) => {
    const sourceLower = rpc.sourceText.toLowerCase();
    const referencedClaims: string[] = [];

    for (const claimPath of claimPaths) {
      if (sourceLower.includes(claimPath.toLowerCase())) {
        referencedClaims.push(claimPath);
      }
    }

    return {
      functionName: rpc.functionName,
      isSecurityDefiner: rpc.isSecurityDefiner,
      hasRoleGuard: referencedClaims.length > 0,
      referencedClaims,
    };
  });
}

/**
 * Computes role coverage gaps by cross-referencing canonical roles against
 * RLS policy expressions for each table.
 *
 * For each role-table combination, checks whether any policy expression
 * references the role name (case-insensitive substring match). If no policy
 * expression references the role, the combination is marked as a gap
 * (hasExplicitPolicyPath = false).
 *
 * @param roles - List of canonical roles to check (e.g., CANONICAL_ROLES)
 * @param tablePolicies - Tables with their associated policy expression texts
 * @returns RoleCoverageGap[] for all role-table combinations without explicit coverage
 */
export function computeRoleCoverageGaps(
  roles: string[],
  tablePolicies: TablePolicyInput[],
): RoleCoverageGap[] {
  const gaps: RoleCoverageGap[] = [];

  for (const tablePolicy of tablePolicies) {
    for (const role of roles) {
      const roleLower = role.toLowerCase();
      const hasExplicitPath = tablePolicy.policyExpressions.some((expr) =>
        expr.toLowerCase().includes(roleLower),
      );

      gaps.push({
        role,
        tableName: tablePolicy.tableName,
        hasExplicitPolicyPath: hasExplicitPath,
      });
    }
  }

  return gaps;
}

/**
 * Separates allowlisted tables from unguarded findings.
 *
 * Tables whose names appear in the allowlist are:
 * - Removed from the "unguarded" result list
 * - Placed in the "allowlisted" result list with isAllowlisted = true
 *
 * Tables NOT in the allowlist that are unguarded remain in the "unguarded" list.
 * Tables that are NOT unguarded are excluded from both lists (they're guarded).
 *
 * @param tables - TableCoverage results (typically from detectUnguardedTables)
 * @param allowlist - Array of table names that are intentionally unprotected
 * @returns Object with separated unguarded and allowlisted table arrays
 */
export function filterAllowlistedTables(
  tables: TableCoverage[],
  allowlist: string[],
): { unguarded: TableCoverage[]; allowlisted: TableCoverage[] } {
  const allowlistSet = new Set(allowlist.map((name) => name.toLowerCase()));

  const unguarded: TableCoverage[] = [];
  const allowlisted: TableCoverage[] = [];

  for (const table of tables) {
    const isInAllowlist = allowlistSet.has(table.tableName.toLowerCase());

    if (isInAllowlist) {
      allowlisted.push({
        ...table,
        isAllowlisted: true,
      });
    } else if (table.isUnguarded) {
      unguarded.push(table);
    }
  }

  return { unguarded, allowlisted };
}
