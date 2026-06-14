// src/features/security-access-federation/utils/projectionHelpers.ts
//
// Pure, in-memory helpers that mirror the database projection mechanism
// (public.recompute_app_metadata_projection). They compute the roles and
// site_codes that an App_Metadata_Projection should contain for a given set
// of Access_Grants. These functions have NO side effects and never touch the
// database — they exist so the frontend can derive the expected projection
// for display/optimistic updates and so the logic can be property-tested
// without a database round-trip.
//
// Requirements: 4.2 (roles = distinct active role_keys),
//               4.3 (site_codes = distinct active branch-scoped site_codes),
//               4.7 (governance/security roles contribute NO site_codes).

import type { AccessGrant, RoleCategory, RoleKey } from '../types/federation';

/**
 * Compute the projected `app_metadata.roles` for a principal from a set of
 * grants: the distinct set of role_keys drawn from ACTIVE grants only
 * (Req 4.2, 4.4). Revoked grants never contribute.
 *
 * Order is deterministic: first-seen order across the input grants.
 */
export function computeProjectedRoles(grants: readonly AccessGrant[]): RoleKey[] {
  const seen = new Set<RoleKey>();
  const result: RoleKey[] = [];

  for (const grant of grants) {
    if (grant.status !== 'active') continue;
    if (seen.has(grant.role_key)) continue;
    seen.add(grant.role_key);
    result.push(grant.role_key);
  }

  return result;
}

/**
 * Compute the projected `app_metadata.site_codes` for a principal from a set
 * of grants: the distinct set of site_codes drawn from ACTIVE, branch-scoped
 * grants only (Req 4.3, 4.7). Governance and security roles contribute no
 * site_codes, and grants with a null site_code are ignored.
 *
 * @param grants               the principal's grants
 * @param roleCategoryByKey    mapping of role_key -> role_category, used to
 *                             determine which grants are branch-scoped
 */
export function computeProjectedSiteCodes(
  grants: readonly AccessGrant[],
  roleCategoryByKey: Readonly<Record<string, RoleCategory>>,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const grant of grants) {
    if (grant.status !== 'active') continue;
    if (grant.site_code === null) continue;
    if (roleCategoryByKey[grant.role_key] !== 'branch') continue;
    if (seen.has(grant.site_code)) continue;
    seen.add(grant.site_code);
    result.push(grant.site_code);
  }

  return result;
}
