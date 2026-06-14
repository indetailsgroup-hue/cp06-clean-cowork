// src/features/architecture-review/computations/accessControl.ts
// Pure computation logic for dashboard access control based on JWT claims.

import { GOVERNANCE_ROLES } from '../constants';

// ===== Access Level Type =====

export type AccessLevel = 'full' | 'limited' | 'denied';

// ===== Dashboard Module Identifiers =====

/**
 * All dashboard modules available in the Architecture Review Dashboard.
 * Uses camelCase identifiers matching the component panel names.
 */
export const ALL_MODULES = [
  'layerHealth',
  'dependencyGraph',
  'driftDetection',
  'authCoverage',
  'promotionBoundary',
  'releaseReadiness',
  'workflowMonitor',
  'franchiseCompliance',
  'consistencyValidator',
  'ciStatus',
] as const;

export type DashboardModule = (typeof ALL_MODULES)[number];

/** @deprecated Use ALL_MODULES instead */
export const DASHBOARD_MODULES = ALL_MODULES;

/**
 * Modules visible to branch_manager with limited access.
 * Per Requirements 11.2: compliance + health aggregate only.
 */
export const LIMITED_ACCESS_MODULES: DashboardModule[] = [
  'franchiseCompliance',
  'layerHealth',
];

// ===== Session Re-evaluation Buffer =====

/**
 * Buffer window in seconds before token expiration to trigger re-evaluation.
 * Per Requirements 11.4: re-evaluate access within 30 seconds of token expiration.
 */
export const SESSION_REEVAL_BUFFER_S = 30;

// ===== Core Functions =====

/**
 * Determines the access level for the Architecture Review Dashboard based on user roles.
 *
 * Access control logic per Property 18:
 * - If user has at least one governance role → 'full' (all modules visible)
 * - If user has 'branch_manager' without any governance role → 'limited' (compliance + health aggregate)
 * - Otherwise (only branch_operator or no valid roles) → 'denied'
 *
 * @param roles - Array of role strings from JWT app_metadata.roles
 * @returns AccessLevel: 'full' | 'limited' | 'denied'
 */
export function determineAccessLevel(roles: string[]): AccessLevel {
  // Check if user has at least one governance role
  const hasGovernanceRole = roles.some((role) =>
    GOVERNANCE_ROLES.includes(role as (typeof GOVERNANCE_ROLES)[number]),
  );

  if (hasGovernanceRole) {
    return 'full';
  }

  // Check if user has branch_manager role (without governance)
  const hasBranchManager = roles.includes('branch_manager');

  if (hasBranchManager) {
    return 'limited';
  }

  // Only branch_operator or no valid roles → denied
  return 'denied';
}

/**
 * Returns the list of visible dashboard modules based on the user's access level.
 *
 * - 'full': all 10 dashboard modules are visible
 * - 'limited': only franchiseCompliance and layerHealth (aggregate only)
 * - 'denied': no modules visible (empty array)
 *
 * @param accessLevel - The determined access level for the user
 * @returns Array of visible dashboard module identifiers
 */
export function getVisibleModules(accessLevel: AccessLevel): DashboardModule[] {
  switch (accessLevel) {
    case 'full':
      return [...ALL_MODULES];
    case 'limited':
      return [...LIMITED_ACCESS_MODULES];
    case 'denied':
      return [];
  }
}

/**
 * Checks whether a session has expired, including a 30-second buffer for re-evaluation.
 *
 * The function returns true if the current time has reached or exceeded the token
 * expiration minus the 30-second re-evaluation buffer. This allows callers to
 * trigger re-authentication or session refresh before actual token expiry.
 *
 * Per Requirements 11.4: re-evaluate access within 30 seconds of token expiration.
 *
 * @param tokenExpiresAt - Token expiration time as ISO 8601 string or Unix timestamp string
 * @param now - Optional current time as ISO 8601 string (defaults to current time)
 * @returns true if the session is expired or within the 30s re-evaluation window
 */
export function isSessionExpired(
  tokenExpiresAt: string,
  now?: string,
): boolean {
  const expiresAtMs = new Date(tokenExpiresAt).getTime();
  const nowMs = now ? new Date(now).getTime() : Date.now();

  // If either date is invalid, treat as expired for safety
  if (isNaN(expiresAtMs) || isNaN(nowMs)) {
    return true;
  }

  // Include the 30s buffer: session is considered expired if within re-evaluation window
  const bufferMs = SESSION_REEVAL_BUFFER_S * 1000;
  return nowMs >= expiresAtMs - bufferMs;
}
