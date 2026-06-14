// src/features/architecture-review/computations/franchiseCompliance.ts
// Pure computation functions for franchise compliance scoring,
// expired resource detection, and site visibility filtering.

import type { SiteComplianceScore } from '../types';
import { GOVERNANCE_ROLES } from '../constants';

// ===== Input Types =====

/** Four compliance dimensions, each scored 0-100. */
export interface ComplianceDimensions {
  siteCode: string;
  overrideHealth: number;
  trainingCompletion: number;
  certificationValidity: number;
  dispatchCompliance: number;
}

/** An override resource with effective_until date and status. */
export interface OverrideInput {
  id: string;
  effectiveUntil: string; // ISO date string
  status: string;
}

/** A certification resource with valid_until date and status. */
export interface CertificationInput {
  id: string;
  validUntil: string; // ISO date string
  status: string;
}

/** Result of expired-but-active resource detection. */
export interface ExpiredResourceResult {
  expiredActiveOverrides: OverrideInput[];
  expiredActiveCertifications: CertificationInput[];
  expiredActiveOverrideCount: number;
  expiredActiveCertificationCount: number;
}

// ===== Constants =====

const DIMENSION_WEIGHT = 0.25;

// ===== Functions =====

/**
 * Compute the overall site compliance score from four equally weighted dimensions.
 *
 * Each dimension contributes 25% to the overall score.
 * The result is rounded to the nearest integer and clamped to [0, 100].
 *
 * Property 11: Overall compliance score = (dim1 × 0.25 + dim2 × 0.25 + dim3 × 0.25 + dim4 × 0.25)
 * rounded to nearest integer, always in [0, 100].
 *
 * Validates: Requirements 8.1
 */
export function computeSiteComplianceScore(
  dimensions: ComplianceDimensions,
  expiredActiveOverrides: number = 0,
  expiredActiveCertifications: number = 0
): SiteComplianceScore {
  const rawScore =
    dimensions.overrideHealth * DIMENSION_WEIGHT +
    dimensions.trainingCompletion * DIMENSION_WEIGHT +
    dimensions.certificationValidity * DIMENSION_WEIGHT +
    dimensions.dispatchCompliance * DIMENSION_WEIGHT;

  // Round to nearest integer and clamp to [0, 100]
  const overallScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  const hasWarning = expiredActiveOverrides > 0 || expiredActiveCertifications > 0;

  return {
    siteCode: dimensions.siteCode,
    overallScore,
    dimensions: {
      overrideHealth: dimensions.overrideHealth,
      trainingCompletion: dimensions.trainingCompletion,
      certificationValidity: dimensions.certificationValidity,
      dispatchCompliance: dimensions.dispatchCompliance,
    },
    expiredActiveOverrides,
    expiredActiveCertifications,
    hasWarning,
  };
}

/**
 * Detect resources (overrides and certifications) that are expired but still active.
 *
 * A resource is flagged when:
 * - Its effective_until / valid_until date is in the past (before referenceDate)
 * - AND its status is "active"
 *
 * Property 13: Any resource where effective_until/valid_until is past AND status remains "active"
 * SHALL be flagged. The count of flagged resources SHALL equal the count of resources matching
 * both conditions.
 *
 * Validates: Requirements 8.4, 8.5
 */
export function detectExpiredActiveResources(
  overrides: OverrideInput[],
  certifications: CertificationInput[],
  referenceDate: Date = new Date()
): ExpiredResourceResult {
  const refTime = referenceDate.getTime();

  const expiredActiveOverrides = overrides.filter((override) => {
    const effectiveUntil = new Date(override.effectiveUntil).getTime();
    return effectiveUntil < refTime && override.status === 'active';
  });

  const expiredActiveCertifications = certifications.filter((cert) => {
    const validUntil = new Date(cert.validUntil).getTime();
    return validUntil < refTime && cert.status === 'active';
  });

  return {
    expiredActiveOverrides,
    expiredActiveCertifications,
    expiredActiveOverrideCount: expiredActiveOverrides.length,
    expiredActiveCertificationCount: expiredActiveCertifications.length,
  };
}

/**
 * Filter sites by user claims according to role-based visibility rules.
 *
 * - If the user has ANY governance role → ALL sites are visible.
 * - If the user has branch_manager or branch_operator role (but no governance role) →
 *   only sites whose siteCode is in userSiteCodes are visible.
 * - If no roles match governance or branch → return empty array.
 *
 * Property 12: Governance role → ALL sites visible. branch_manager/branch_operator →
 * only sites matching app_metadata.site_codes.
 *
 * Validates: Requirements 8.2, 8.3
 */
export function filterSitesByUserClaims(
  sites: SiteComplianceScore[],
  userRoles: string[],
  userSiteCodes: string[]
): SiteComplianceScore[] {
  // Check if user has any governance role
  const hasGovernanceRole = userRoles.some((role) =>
    GOVERNANCE_ROLES.includes(role as typeof GOVERNANCE_ROLES[number])
  );

  if (hasGovernanceRole) {
    return sites;
  }

  // Check if user has branch_manager or branch_operator role
  const hasBranchRole = userRoles.some(
    (role) => role === 'branch_manager' || role === 'branch_operator'
  );

  if (hasBranchRole) {
    return sites.filter((site) => userSiteCodes.includes(site.siteCode));
  }

  // No matching roles → empty result
  return [];
}
