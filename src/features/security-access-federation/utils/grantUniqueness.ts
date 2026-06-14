// src/features/security-access-federation/utils/grantUniqueness.ts
//
// Pure helpers for active-grant tuple uniqueness (Req 2.4) and grant-list
// page-size clamping (Req 10.3). No side effects.
//
// The active grant tuple is (principal_id, role_key, site_code) where
// site_code may be null for non-branch roles. This mirrors the database
// partial unique index `access_grants_active_unique` on
// (principal_id, role_key, coalesce(site_code, '')) WHERE status = 'active'.

import type { AccessGrant, RoleKey } from '../types/federation';

const DEFAULT_PAGE_SIZE = 20;
const MIN_PAGE_SIZE = 1;
const MAX_PAGE_SIZE = 100;

export interface GrantTuple {
  principal_id: string;
  role_key: RoleKey;
  site_code: string | null;
}

/**
 * Produce a stable string key for an active grant tuple, coalescing a null
 * site_code to the empty string so governance/security roles (which have a
 * null site_code) collapse to a single key per (principal, role).
 *
 * The use of a unit separator (\u001f) avoids accidental collisions between
 * field boundaries.
 */
export function normalizeGrantTuple({
  principal_id,
  role_key,
  site_code,
}: GrantTuple): string {
  return [principal_id, role_key, site_code ?? ''].join('\u001f');
}

/**
 * Return true when two or more ACTIVE grants share the same normalized tuple
 * (Req 2.4). Revoked grants are ignored, since uniqueness is enforced only
 * among active grants.
 */
export function hasDuplicateActiveTuple(grants: readonly AccessGrant[]): boolean {
  const seen = new Set<string>();

  for (const grant of grants) {
    if (grant.status !== 'active') continue;
    const key = normalizeGrantTuple(grant);
    if (seen.has(key)) return true;
    seen.add(key);
  }

  return false;
}

/**
 * Clamp a requested page_size to the supported range (Req 10.3): default 20
 * when not a finite number, minimum 1, maximum 100. Non-integer values are
 * floored.
 */
export function clampPageSize(n: number | null | undefined): number {
  if (n === null || n === undefined || !Number.isFinite(n)) {
    return DEFAULT_PAGE_SIZE;
  }

  const floored = Math.floor(n);

  if (floored < MIN_PAGE_SIZE) return MIN_PAGE_SIZE;
  if (floored > MAX_PAGE_SIZE) return MAX_PAGE_SIZE;
  return floored;
}
