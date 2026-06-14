// src/features/architecture-review/__tests__/franchiseCompliance.property.test.ts
// Property-based tests for franchise compliance scoring, site visibility filtering,
// and expired-but-active resource detection (Properties 11, 12, 13)
// **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  computeSiteComplianceScore,
  filterSitesByUserClaims,
  detectExpiredActiveResources,
} from '../computations/franchiseCompliance';
import type {
  ComplianceDimensions,
  OverrideInput,
  CertificationInput,
} from '../computations/franchiseCompliance';
import type { SiteComplianceScore } from '../types';
import { GOVERNANCE_ROLES, BRANCH_ROLES } from '../constants';

/**
 * Property 11: Franchise Compliance Weighted Score
 *
 * Verifies that:
 * - computeSiteComplianceScore computes the overall score as the weighted average of
 *   4 dimensions at 25% each.
 * - The result is rounded to the nearest integer.
 * - The result is always clamped to [0, 100].
 *
 * **Validates: Requirements 8.1**
 */
describe('Feature: system-architecture-review, Property 11: Franchise Compliance Weighted Score', () => {
  // ===== Arbitraries =====

  const siteCodeArb = fc.constantFrom('SITE-A', 'SITE-B', 'SITE-C', 'SITE-D', 'SITE-E', 'SITE-F');

  const dimensionValueArb = fc.integer({ min: 0, max: 100 });

  const complianceDimensionsArb: fc.Arbitrary<ComplianceDimensions> = fc.record({
    siteCode: siteCodeArb,
    overrideHealth: dimensionValueArb,
    trainingCompletion: dimensionValueArb,
    certificationValidity: dimensionValueArb,
    dispatchCompliance: dimensionValueArb,
  });

  const expiredCountArb = fc.integer({ min: 0, max: 20 });

  // ===== Tests =====

  it('should compute overall score as weighted average of 4 dimensions at 25% each, rounded to nearest integer', () => {
    fc.assert(
      fc.property(
        complianceDimensionsArb,
        expiredCountArb,
        expiredCountArb,
        (dimensions, expOverrides, expCerts) => {
          const result = computeSiteComplianceScore(dimensions, expOverrides, expCerts);

          const rawScore =
            dimensions.overrideHealth * 0.25 +
            dimensions.trainingCompletion * 0.25 +
            dimensions.certificationValidity * 0.25 +
            dimensions.dispatchCompliance * 0.25;

          const expectedScore = Math.max(0, Math.min(100, Math.round(rawScore)));

          expect(result.overallScore).toBe(expectedScore);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should always produce an overall score in [0, 100]', () => {
    fc.assert(
      fc.property(
        complianceDimensionsArb,
        expiredCountArb,
        expiredCountArb,
        (dimensions, expOverrides, expCerts) => {
          const result = computeSiteComplianceScore(dimensions, expOverrides, expCerts);

          expect(result.overallScore).toBeGreaterThanOrEqual(0);
          expect(result.overallScore).toBeLessThanOrEqual(100);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should set hasWarning to true when expired active overrides or certifications > 0', () => {
    fc.assert(
      fc.property(
        complianceDimensionsArb,
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 20 }),
        (dimensions, expOverrides, expCerts) => {
          const result = computeSiteComplianceScore(dimensions, expOverrides, expCerts);

          const expectedWarning = expOverrides > 0 || expCerts > 0;
          expect(result.hasWarning).toBe(expectedWarning);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should preserve all dimension values in the result', () => {
    fc.assert(
      fc.property(complianceDimensionsArb, (dimensions) => {
        const result = computeSiteComplianceScore(dimensions);

        expect(result.siteCode).toBe(dimensions.siteCode);
        expect(result.dimensions.overrideHealth).toBe(dimensions.overrideHealth);
        expect(result.dimensions.trainingCompletion).toBe(dimensions.trainingCompletion);
        expect(result.dimensions.certificationValidity).toBe(dimensions.certificationValidity);
        expect(result.dimensions.dispatchCompliance).toBe(dimensions.dispatchCompliance);
      }),
      { numRuns: 200 },
    );
  });

  it('should produce score = 100 when all dimensions are 100', () => {
    const result = computeSiteComplianceScore({
      siteCode: 'TEST',
      overrideHealth: 100,
      trainingCompletion: 100,
      certificationValidity: 100,
      dispatchCompliance: 100,
    });
    expect(result.overallScore).toBe(100);
  });

  it('should produce score = 0 when all dimensions are 0', () => {
    const result = computeSiteComplianceScore({
      siteCode: 'TEST',
      overrideHealth: 0,
      trainingCompletion: 0,
      certificationValidity: 0,
      dispatchCompliance: 0,
    });
    expect(result.overallScore).toBe(0);
  });
});

/**
 * Property 12: Site Visibility Filtering by Role
 *
 * Verifies that:
 * - Governance role users see ALL sites.
 * - Branch role users see only sites matching their app_metadata.site_codes.
 * - Users with no matching roles see an empty array.
 *
 * **Validates: Requirements 8.2, 8.3**
 */
describe('Feature: system-architecture-review, Property 12: Site Visibility Filtering by Role', () => {
  // ===== Arbitraries =====

  const siteCodeArb: fc.Arbitrary<string> = fc.constantFrom(
    'SITE-A',
    'SITE-B',
    'SITE-C',
    'SITE-D',
    'SITE-E',
    'SITE-F',
  );

  const siteComplianceScoreArb: fc.Arbitrary<SiteComplianceScore> = siteCodeArb.chain((siteCode) =>
    fc.record({
      siteCode: fc.constant(siteCode),
      overallScore: fc.integer({ min: 0, max: 100 }),
      dimensions: fc.record({
        overrideHealth: fc.integer({ min: 0, max: 100 }),
        trainingCompletion: fc.integer({ min: 0, max: 100 }),
        certificationValidity: fc.integer({ min: 0, max: 100 }),
        dispatchCompliance: fc.integer({ min: 0, max: 100 }),
      }),
      expiredActiveOverrides: fc.integer({ min: 0, max: 10 }),
      expiredActiveCertifications: fc.integer({ min: 0, max: 10 }),
      hasWarning: fc.boolean(),
    }),
  );

  const sitesArb = fc.array(siteComplianceScoreArb, { minLength: 1, maxLength: 10 });

  const governanceRoleArb = fc.constantFrom(...GOVERNANCE_ROLES);
  const branchRoleArb = fc.constantFrom(...BRANCH_ROLES);

  // ===== Tests =====

  it('should return ALL sites when user has any governance role', () => {
    fc.assert(
      fc.property(
        sitesArb,
        fc.array(governanceRoleArb, { minLength: 1, maxLength: 3 }),
        fc.array(siteCodeArb, { maxLength: 5 }),
        (sites, roles, userSiteCodes) => {
          const result = filterSitesByUserClaims(sites, roles, userSiteCodes);

          expect(result).toEqual(sites);
          expect(result.length).toBe(sites.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return only sites matching user site codes for branch roles (no governance role)', () => {
    fc.assert(
      fc.property(
        sitesArb,
        fc.array(branchRoleArb, { minLength: 1, maxLength: 2 }),
        fc.array(siteCodeArb, { minLength: 0, maxLength: 5 }),
        (sites, roles, userSiteCodes) => {
          const result = filterSitesByUserClaims(sites, roles, userSiteCodes);

          // Every returned site must have a siteCode in userSiteCodes
          for (const site of result) {
            expect(userSiteCodes).toContain(site.siteCode);
          }

          // Every site whose siteCode is in userSiteCodes must be returned
          const expectedSites = sites.filter((s) => userSiteCodes.includes(s.siteCode));
          expect(result.length).toBe(expectedSites.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return empty array when user has no governance or branch roles', () => {
    fc.assert(
      fc.property(
        sitesArb,
        fc.array(fc.constantFrom('unknown_role', 'viewer', 'guest', 'custom_role'), { minLength: 1, maxLength: 3 }),
        fc.array(siteCodeArb, { maxLength: 5 }),
        (sites, roles, userSiteCodes) => {
          const result = filterSitesByUserClaims(sites, roles, userSiteCodes);

          expect(result).toEqual([]);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return empty array when user has empty roles', () => {
    fc.assert(
      fc.property(sitesArb, fc.array(siteCodeArb, { maxLength: 5 }), (sites, userSiteCodes) => {
        const result = filterSitesByUserClaims(sites, [], userSiteCodes);

        expect(result).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });

  it('governance role should take precedence over branch role when both are present', () => {
    fc.assert(
      fc.property(
        sitesArb,
        governanceRoleArb,
        branchRoleArb,
        fc.array(siteCodeArb, { maxLength: 3 }),
        (sites, govRole, branchRole, userSiteCodes) => {
          const roles = [branchRole, govRole];
          const result = filterSitesByUserClaims(sites, roles, userSiteCodes);

          // Governance takes precedence: all sites should be returned
          expect(result).toEqual(sites);
        },
      ),
      { numRuns: 200 },
    );
  });
});

/**
 * Property 13: Expired-but-Active Resource Detection
 *
 * Verifies that:
 * - Any override with effective_until in the past AND status "active" is flagged.
 * - Any certification with valid_until in the past AND status "active" is flagged.
 * - The counts match the number of flagged resources.
 * - Resources that are NOT expired or NOT active are never flagged.
 *
 * **Validates: Requirements 8.4, 8.5**
 */
describe('Feature: system-architecture-review, Property 13: Expired-but-Active Resource Detection', () => {
  // ===== Arbitraries =====

  const idArb = fc.uuid();
  const statusArb = fc.constantFrom('active', 'inactive', 'expired', 'revoked');

  // Reference date fixed at a known point for deterministic testing
  const referenceDateArb = fc.integer({ min: 1_650_000_000_000, max: 1_700_000_000_000 }).map(
    (ms) => new Date(ms),
  );

  /** Generate an override that is guaranteed to be expired (effectiveUntil before referenceDate) */
  const expiredOverrideArb = (refMs: number): fc.Arbitrary<OverrideInput> =>
    fc.record({
      id: idArb,
      effectiveUntil: fc.integer({ min: refMs - 365 * 24 * 60 * 60 * 1000, max: refMs - 1 }).map(
        (ms) => new Date(ms).toISOString(),
      ),
      status: statusArb,
    });

  /** Generate an override that is NOT expired (effectiveUntil at or after referenceDate) */
  const validOverrideArb = (refMs: number): fc.Arbitrary<OverrideInput> =>
    fc.record({
      id: idArb,
      effectiveUntil: fc.integer({ min: refMs, max: refMs + 365 * 24 * 60 * 60 * 1000 }).map(
        (ms) => new Date(ms).toISOString(),
      ),
      status: statusArb,
    });

  /** Generate a certification that is guaranteed to be expired */
  const expiredCertArb = (refMs: number): fc.Arbitrary<CertificationInput> =>
    fc.record({
      id: idArb,
      validUntil: fc.integer({ min: refMs - 365 * 24 * 60 * 60 * 1000, max: refMs - 1 }).map(
        (ms) => new Date(ms).toISOString(),
      ),
      status: statusArb,
    });

  /** Generate a certification that is NOT expired */
  const validCertArb = (refMs: number): fc.Arbitrary<CertificationInput> =>
    fc.record({
      id: idArb,
      validUntil: fc.integer({ min: refMs, max: refMs + 365 * 24 * 60 * 60 * 1000 }).map(
        (ms) => new Date(ms).toISOString(),
      ),
      status: statusArb,
    });

  // ===== Tests =====

  it('should flag only overrides that are expired AND have status "active"', () => {
    fc.assert(
      fc.property(
        referenceDateArb.chain((refDate) => {
          const refMs = refDate.getTime();
          return fc.tuple(
            fc.array(expiredOverrideArb(refMs), { maxLength: 10 }),
            fc.array(validOverrideArb(refMs), { maxLength: 10 }),
            fc.array(expiredCertArb(refMs), { maxLength: 5 }),
            fc.constant(refDate),
          );
        }),
        ([expiredOverrides, validOverrides, certs, refDate]) => {
          const allOverrides = [...expiredOverrides, ...validOverrides];
          const result = detectExpiredActiveResources(allOverrides, certs, refDate);

          // Every flagged override must be expired AND active
          for (const flagged of result.expiredActiveOverrides) {
            const effectiveUntilMs = new Date(flagged.effectiveUntil).getTime();
            expect(effectiveUntilMs).toBeLessThan(refDate.getTime());
            expect(flagged.status).toBe('active');
          }

          // Count must match
          expect(result.expiredActiveOverrideCount).toBe(result.expiredActiveOverrides.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should flag only certifications that are expired AND have status "active"', () => {
    fc.assert(
      fc.property(
        referenceDateArb.chain((refDate) => {
          const refMs = refDate.getTime();
          return fc.tuple(
            fc.array(expiredOverrideArb(refMs), { maxLength: 5 }),
            fc.array(expiredCertArb(refMs), { maxLength: 10 }),
            fc.array(validCertArb(refMs), { maxLength: 10 }),
            fc.constant(refDate),
          );
        }),
        ([overrides, expiredCerts, validCerts, refDate]) => {
          const allCerts = [...expiredCerts, ...validCerts];
          const result = detectExpiredActiveResources(overrides, allCerts, refDate);

          // Every flagged cert must be expired AND active
          for (const flagged of result.expiredActiveCertifications) {
            const validUntilMs = new Date(flagged.validUntil).getTime();
            expect(validUntilMs).toBeLessThan(refDate.getTime());
            expect(flagged.status).toBe('active');
          }

          // Count must match
          expect(result.expiredActiveCertificationCount).toBe(result.expiredActiveCertifications.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should never flag resources that are NOT expired', () => {
    fc.assert(
      fc.property(
        referenceDateArb.chain((refDate) => {
          const refMs = refDate.getTime();
          return fc.tuple(
            fc.array(validOverrideArb(refMs), { minLength: 1, maxLength: 10 }),
            fc.array(validCertArb(refMs), { minLength: 1, maxLength: 10 }),
            fc.constant(refDate),
          );
        }),
        ([validOverrides, validCerts, refDate]) => {
          // Force all to "active" status to ensure only date matters
          const activeOverrides = validOverrides.map((o) => ({ ...o, status: 'active' }));
          const activeCerts = validCerts.map((c) => ({ ...c, status: 'active' }));

          const result = detectExpiredActiveResources(activeOverrides, activeCerts, refDate);

          expect(result.expiredActiveOverrides).toHaveLength(0);
          expect(result.expiredActiveCertifications).toHaveLength(0);
          expect(result.expiredActiveOverrideCount).toBe(0);
          expect(result.expiredActiveCertificationCount).toBe(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should never flag resources that are expired but NOT "active"', () => {
    fc.assert(
      fc.property(
        referenceDateArb.chain((refDate) => {
          const refMs = refDate.getTime();
          return fc.tuple(
            fc.array(expiredOverrideArb(refMs), { minLength: 1, maxLength: 10 }),
            fc.array(expiredCertArb(refMs), { minLength: 1, maxLength: 10 }),
            fc.constant(refDate),
          );
        }),
        ([expiredOverrides, expiredCerts, refDate]) => {
          // Force all to non-"active" status
          const nonActiveStatuses = ['inactive', 'expired', 'revoked'];
          const nonActiveOverrides = expiredOverrides.map((o, i) => ({
            ...o,
            status: nonActiveStatuses[i % nonActiveStatuses.length],
          }));
          const nonActiveCerts = expiredCerts.map((c, i) => ({
            ...c,
            status: nonActiveStatuses[i % nonActiveStatuses.length],
          }));

          const result = detectExpiredActiveResources(nonActiveOverrides, nonActiveCerts, refDate);

          expect(result.expiredActiveOverrides).toHaveLength(0);
          expect(result.expiredActiveCertifications).toHaveLength(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should detect the exact count of expired-active resources matching both conditions', () => {
    fc.assert(
      fc.property(
        referenceDateArb.chain((refDate) => {
          const refMs = refDate.getTime();
          return fc.tuple(
            fc.array(expiredOverrideArb(refMs), { minLength: 1, maxLength: 15 }),
            fc.array(expiredCertArb(refMs), { minLength: 1, maxLength: 15 }),
            fc.constant(refDate),
          );
        }),
        ([overrides, certs, refDate]) => {
          const result = detectExpiredActiveResources(overrides, certs, refDate);

          // Manually compute expected counts
          const refMs = refDate.getTime();
          const expectedOverrideCount = overrides.filter(
            (o) => new Date(o.effectiveUntil).getTime() < refMs && o.status === 'active',
          ).length;
          const expectedCertCount = certs.filter(
            (c) => new Date(c.validUntil).getTime() < refMs && c.status === 'active',
          ).length;

          expect(result.expiredActiveOverrideCount).toBe(expectedOverrideCount);
          expect(result.expiredActiveCertificationCount).toBe(expectedCertCount);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return empty results for empty inputs', () => {
    const result = detectExpiredActiveResources([], []);
    expect(result.expiredActiveOverrides).toEqual([]);
    expect(result.expiredActiveCertifications).toEqual([]);
    expect(result.expiredActiveOverrideCount).toBe(0);
    expect(result.expiredActiveCertificationCount).toBe(0);
  });
});
