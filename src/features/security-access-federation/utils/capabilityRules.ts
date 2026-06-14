// src/features/security-access-federation/utils/capabilityRules.ts
//
// Pure helpers that classify Resource_Classes and validate the branch-role
// Capability_Matrix constraints (Req 1.5). They have NO side effects and are
// used by the UI to enforce constraints before submission and to mirror the
// server-side checks inside public.upsert_capability_entry.
//
// Req 1.5 — for a branch-category role:
//   * permission_level for `access_grant` MUST be `none`;
//   * `write` is permitted ONLY on site-scoped Resource_Classes;
//   * non-site-scoped Resource_Classes (other than `access_grant`) carry at
//     most `read`.

import type { PermissionLevel, ResourceClass } from '../types/federation';

/**
 * Resource_Classes that are scoped to a specific site. Branch roles may hold
 * `write` only on these classes (Req 1.5).
 */
export const SITE_SCOPED_RESOURCE_CLASSES: readonly ResourceClass[] = [
  'enterprise_structure',
  'production_batch',
  'release_projection',
];

/**
 * True when the given Resource_Class is site-scoped.
 */
export function isSiteScopedResourceClass(rc: ResourceClass): boolean {
  return SITE_SCOPED_RESOURCE_CLASSES.includes(rc);
}

export interface BranchCapabilityValidation {
  ok: boolean;
  reason?: string;
}

/**
 * Validate a single Capability_Matrix entry for a branch-category role against
 * Req 1.5. Returns `{ ok: true }` when the (resourceClass, permissionLevel)
 * pair is permitted, or `{ ok: false, reason }` describing the violation.
 */
export function validateBranchCapability(
  resourceClass: ResourceClass,
  permissionLevel: PermissionLevel,
): BranchCapabilityValidation {
  // access_grant must always be `none` for branch roles.
  if (resourceClass === 'access_grant') {
    if (permissionLevel !== 'none') {
      return {
        ok: false,
        reason:
          'branch roles must have permission_level none for the access_grant resource class',
      };
    }
    return { ok: true };
  }

  if (isSiteScopedResourceClass(resourceClass)) {
    // Site-scoped classes allow none, read, or write.
    return { ok: true };
  }

  // Non-site-scoped classes other than access_grant: at most read.
  if (permissionLevel === 'write') {
    return {
      ok: false,
      reason: `branch roles may have at most read permission on non-site-scoped resource class ${resourceClass}`,
    };
  }

  return { ok: true };
}
