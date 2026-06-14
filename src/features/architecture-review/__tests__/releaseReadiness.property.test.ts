// src/features/architecture-review/__tests__/releaseReadiness.property.test.ts
// Property-based tests for release readiness computation (Properties 8 and 9)
// **Validates: Requirements 6.1, 6.3, 6.6**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  computeLayerReadinessScore,
  computeOverallReadiness,
  determineRecommendation,
  checkReleasePrerequisites,
  READINESS_SIGNAL_WEIGHTS,
  CRITICAL_THRESHOLDS,
} from '../computations/releaseReadiness';
import type {
  LayerReadinessSignals,
  ProjectionInput,
} from '../computations/releaseReadiness';
import type { ArchitectureLayerId, LayerReadinessScore } from '../types';
import { READINESS_CRITICAL_CAP, ARCHITECTURE_LAYER_IDS } from '../constants';

// ===== Arbitraries =====

const layerIdArb: fc.Arbitrary<ArchitectureLayerId> = fc.constantFrom(...ARCHITECTURE_LAYER_IDS);

/** Generate a signal value: either null (unavailable) or a percentage 0-100 */
const signalValueArb: fc.Arbitrary<number | null> = fc.oneof(
  fc.constant(null),
  fc.integer({ min: 0, max: 100 }),
);

/** Generate a non-null signal value: percentage 0-100 */
const nonNullSignalArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 100 });

/** Generate layer readiness signals with optional nulls */
const layerReadinessSignalsArb: fc.Arbitrary<LayerReadinessSignals> = fc.record({
  layerId: layerIdArb,
  migrationConsistency: signalValueArb,
  rlsCoveragePercent: signalValueArb,
  workflowCompletionPercent: signalValueArb,
  docFreshnessPercent: signalValueArb,
  testPassRatePercent: signalValueArb,
});

/** Generate layer readiness signals where all signals are non-null */
const fullSignalsArb: fc.Arbitrary<LayerReadinessSignals> = fc.record({
  layerId: layerIdArb,
  migrationConsistency: nonNullSignalArb,
  rlsCoveragePercent: nonNullSignalArb,
  workflowCompletionPercent: nonNullSignalArb,
  docFreshnessPercent: nonNullSignalArb,
  testPassRatePercent: nonNullSignalArb,
});

/** Generate a LayerReadinessScore with optional critical issue */
const layerReadinessScoreArb: fc.Arbitrary<LayerReadinessScore> = fc.record({
  layerId: layerIdArb,
  score: fc.integer({ min: 0, max: 100 }),
  blockingIssues: fc.array(fc.string({ minLength: 1, maxLength: 80 }), { minLength: 0, maxLength: 5 }),
  hasCriticalIssue: fc.boolean(),
});

/** Generate a ProjectionInput for prerequisite checks */
const projectionInputArb: fc.Arbitrary<ProjectionInput> = fc.record({
  projectionId: fc.uuid(),
  runtimeKey: fc.string({ minLength: 3, maxLength: 30 }),
  packageStatus: fc.constantFrom('draft', 'pending', 'approved', 'released', 'archived'),
  riskLevel: fc.constantFrom('low', 'medium', 'high', 'red_zone'),
  hasHighRiskOverride: fc.boolean(),
  otherActiveProjectionsForSameRuntime: fc.integer({ min: 0, max: 5 }),
});

// ===== Property 8: Release Readiness Score with Critical Cap =====

/**
 * Property 8: Release Readiness Score with Critical Cap
 *
 * For any set of layer readiness signals, the overall score SHALL be computed
 * from the weighted signal formula, AND if any layer contains at least one
 * critical blocking issue, the overall score SHALL be capped at a maximum of 70
 * regardless of the computed value.
 *
 * **Validates: Requirements 6.1, 6.3**
 */
describe('Feature: system-architecture-review, Property 8: Release Readiness Score with Critical Cap', () => {
  it('should always produce a score in range [0, 100]', () => {
    fc.assert(
      fc.property(layerReadinessSignalsArb, (signals) => {
        const result = computeLayerReadinessScore(signals);
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(100);
      }),
      { numRuns: 200 },
    );
  });

  it('should cap overall readiness at READINESS_CRITICAL_CAP (70) when any layer has a critical issue', () => {
    // Generate layers where at least one has hasCriticalIssue = true
    const layersWithCriticalArb = fc
      .array(layerReadinessScoreArb, { minLength: 1, maxLength: 10 })
      .filter((layers) => layers.some((l) => l.hasCriticalIssue));

    fc.assert(
      fc.property(layersWithCriticalArb, (layers) => {
        const overall = computeOverallReadiness(layers);
        expect(overall).toBeLessThanOrEqual(READINESS_CRITICAL_CAP);
      }),
      { numRuns: 200 },
    );
  });

  it('should NOT cap overall readiness when no layer has a critical issue', () => {
    // Generate layers where none has hasCriticalIssue = true
    const layersNoCriticalArb = fc
      .array(
        fc.record({
          layerId: layerIdArb,
          score: fc.integer({ min: 0, max: 100 }),
          blockingIssues: fc.constant([] as string[]),
          hasCriticalIssue: fc.constant(false),
        }),
        { minLength: 1, maxLength: 10 },
      );

    fc.assert(
      fc.property(layersNoCriticalArb, (layers) => {
        const overall = computeOverallReadiness(layers);
        // Should equal the rounded average of all layer scores
        const expectedAverage = Math.round(
          layers.reduce((sum, l) => sum + l.score, 0) / layers.length,
        );
        expect(overall).toBe(expectedAverage);
      }),
      { numRuns: 200 },
    );
  });

  it('should return 0 for empty layer array', () => {
    const result = computeOverallReadiness([]);
    expect(result).toBe(0);
  });

  it('should compute weighted score correctly when all signals are non-null', () => {
    fc.assert(
      fc.property(fullSignalsArb, (signals) => {
        const result = computeLayerReadinessScore(signals);

        // Independently compute expected weighted score
        const expectedRaw =
          signals.migrationConsistency! * READINESS_SIGNAL_WEIGHTS.migrationConsistency +
          signals.rlsCoveragePercent! * READINESS_SIGNAL_WEIGHTS.rlsCoveragePercent +
          signals.workflowCompletionPercent! * READINESS_SIGNAL_WEIGHTS.workflowCompletionPercent +
          signals.docFreshnessPercent! * READINESS_SIGNAL_WEIGHTS.docFreshnessPercent +
          signals.testPassRatePercent! * READINESS_SIGNAL_WEIGHTS.testPassRatePercent;

        const expectedScore = Math.round(Math.min(100, Math.max(0, expectedRaw)));
        expect(result.score).toBe(expectedScore);
      }),
      { numRuns: 200 },
    );
  });

  it('should redistribute weight proportionally when some signals are null', () => {
    // Generate signals with exactly one null signal to verify redistribution
    fc.assert(
      fc.property(
        layerIdArb,
        nonNullSignalArb,
        nonNullSignalArb,
        nonNullSignalArb,
        nonNullSignalArb,
        (layerId, rls, workflow, doc, test) => {
          const signals: LayerReadinessSignals = {
            layerId,
            migrationConsistency: null, // Only this is null
            rlsCoveragePercent: rls,
            workflowCompletionPercent: workflow,
            docFreshnessPercent: doc,
            testPassRatePercent: test,
          };

          const result = computeLayerReadinessScore(signals);

          // Compute expected with redistributed weights (excluding migrationConsistency weight)
          const totalWeight =
            READINESS_SIGNAL_WEIGHTS.rlsCoveragePercent +
            READINESS_SIGNAL_WEIGHTS.workflowCompletionPercent +
            READINESS_SIGNAL_WEIGHTS.docFreshnessPercent +
            READINESS_SIGNAL_WEIGHTS.testPassRatePercent;

          const expectedRaw =
            rls * (READINESS_SIGNAL_WEIGHTS.rlsCoveragePercent / totalWeight) +
            workflow * (READINESS_SIGNAL_WEIGHTS.workflowCompletionPercent / totalWeight) +
            doc * (READINESS_SIGNAL_WEIGHTS.docFreshnessPercent / totalWeight) +
            test * (READINESS_SIGNAL_WEIGHTS.testPassRatePercent / totalWeight);

          const expectedScore = Math.round(Math.min(100, Math.max(0, expectedRaw)));
          expect(result.score).toBe(expectedScore);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return score of 0 when all signals are null', () => {
    fc.assert(
      fc.property(layerIdArb, (layerId) => {
        const signals: LayerReadinessSignals = {
          layerId,
          migrationConsistency: null,
          rlsCoveragePercent: null,
          workflowCompletionPercent: null,
          docFreshnessPercent: null,
          testPassRatePercent: null,
        };

        const result = computeLayerReadinessScore(signals);
        expect(result.score).toBe(0);
      }),
      { numRuns: 50 },
    );
  });

  it('should detect critical issues when signals fall below critical thresholds', () => {
    // Generate signals where RLS is below critical threshold
    fc.assert(
      fc.property(
        layerIdArb,
        fc.integer({ min: 0, max: CRITICAL_THRESHOLDS.rlsCoveragePercent - 1 }),
        (layerId, rlsValue) => {
          const signals: LayerReadinessSignals = {
            layerId,
            migrationConsistency: 100,
            rlsCoveragePercent: rlsValue,
            workflowCompletionPercent: 100,
            docFreshnessPercent: 100,
            testPassRatePercent: 100,
          };

          const result = computeLayerReadinessScore(signals);
          expect(result.hasCriticalIssue).toBe(true);
          expect(result.blockingIssues.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('should report no critical issues when all signals are at or above thresholds', () => {
    fc.assert(
      fc.property(layerIdArb, (layerId) => {
        const signals: LayerReadinessSignals = {
          layerId,
          migrationConsistency: 100, // Must be 100 (threshold is 100)
          rlsCoveragePercent: fc.sample(fc.integer({ min: CRITICAL_THRESHOLDS.rlsCoveragePercent, max: 100 }), 1)[0],
          workflowCompletionPercent: fc.sample(fc.integer({ min: CRITICAL_THRESHOLDS.workflowCompletionPercent, max: 100 }), 1)[0],
          docFreshnessPercent: 100, // No critical threshold for docs
          testPassRatePercent: fc.sample(fc.integer({ min: CRITICAL_THRESHOLDS.testPassRatePercent, max: 100 }), 1)[0],
        };

        const result = computeLayerReadinessScore(signals);
        expect(result.hasCriticalIssue).toBe(false);
        expect(result.blockingIssues).toHaveLength(0);
      }),
      { numRuns: 100 },
    );
  });
});

// ===== Property 9: Go/No-Go Recommendation Classification =====

/**
 * Property 9: Go/No-Go Recommendation Classification
 *
 * For any overall readiness score and critical blocking issue count, the recommendation
 * SHALL be "go" if and only if score ≥ 90 AND critical issues = 0, "no-go" if
 * score < 70 OR critical issues > 0, and "conditional" for all remaining cases
 * (score 70-89 AND critical issues = 0).
 *
 * **Validates: Requirements 6.3, 6.6**
 */
describe('Feature: system-architecture-review, Property 9: Go/No-Go Recommendation Classification', () => {
  it('should return "go" if and only if score >= 90 AND no critical issues', () => {
    fc.assert(
      fc.property(fc.integer({ min: 90, max: 100 }), (score) => {
        const result = determineRecommendation(score, false);
        expect(result).toBe('go');
      }),
      { numRuns: 100 },
    );
  });

  it('should return "no-go" when score < 70 regardless of critical issues', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 69 }),
        fc.boolean(),
        (score, hasCritical) => {
          const result = determineRecommendation(score, hasCritical);
          expect(result).toBe('no-go');
        },
      ),
      { numRuns: 200 },
    );
  });

  it('should return "no-go" when critical issues exist regardless of score', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (score) => {
        const result = determineRecommendation(score, true);
        expect(result).toBe('no-go');
      }),
      { numRuns: 200 },
    );
  });

  it('should return "conditional" for score 70-89 AND no critical issues', () => {
    fc.assert(
      fc.property(fc.integer({ min: 70, max: 89 }), (score) => {
        const result = determineRecommendation(score, false);
        expect(result).toBe('conditional');
      }),
      { numRuns: 100 },
    );
  });

  it('should never return "go" when critical issues exist', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (score) => {
        const result = determineRecommendation(score, true);
        expect(result).not.toBe('go');
      }),
      { numRuns: 200 },
    );
  });

  it('should never return "go" when score < 90', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 89 }), fc.boolean(), (score, hasCritical) => {
        const result = determineRecommendation(score, hasCritical);
        expect(result).not.toBe('go');
      }),
      { numRuns: 200 },
    );
  });

  it('should be exhaustive: every combination maps to exactly one of go/conditional/no-go', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), fc.boolean(), (score, hasCritical) => {
        const result = determineRecommendation(score, hasCritical);
        expect(['go', 'conditional', 'no-go']).toContain(result);

        // Verify the classification is mutually exclusive
        if (result === 'go') {
          expect(score).toBeGreaterThanOrEqual(90);
          expect(hasCritical).toBe(false);
        } else if (result === 'conditional') {
          expect(score).toBeGreaterThanOrEqual(70);
          expect(score).toBeLessThanOrEqual(89);
          expect(hasCritical).toBe(false);
        } else {
          // no-go: either score < 70 OR hasCritical
          expect(score < 70 || hasCritical).toBe(true);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('should integrate correctly with computeOverallReadiness and layer scores', () => {
    // End-to-end: layers → overall score → recommendation
    fc.assert(
      fc.property(
        fc.array(layerReadinessScoreArb, { minLength: 1, maxLength: 10 }),
        (layers) => {
          const overall = computeOverallReadiness(layers);
          const hasCritical = layers.some((l) => l.hasCriticalIssue);
          const recommendation = determineRecommendation(overall, hasCritical);

          // If critical issues, overall is capped at 70, so recommendation must be no-go
          if (hasCritical) {
            expect(overall).toBeLessThanOrEqual(READINESS_CRITICAL_CAP);
            expect(recommendation).toBe('no-go');
          }

          // Validate recommendation boundaries
          if (recommendation === 'go') {
            expect(overall).toBeGreaterThanOrEqual(90);
            expect(hasCritical).toBe(false);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ===== Bonus: Release Prerequisites Validation =====

/**
 * Additional property tests for checkReleasePrerequisites to complete coverage
 * of Requirement 6.6 (activate_release_projection validation).
 */
describe('Feature: system-architecture-review, Release Prerequisites Validation', () => {
  it('should always return exactly 4 prerequisite checks', () => {
    fc.assert(
      fc.property(projectionInputArb, (projection) => {
        const checks = checkReleasePrerequisites(projection);
        expect(checks).toHaveLength(4);
      }),
      { numRuns: 200 },
    );
  });

  it('should pass package_status check only for approved or released', () => {
    fc.assert(
      fc.property(projectionInputArb, (projection) => {
        const checks = checkReleasePrerequisites(projection);
        const packageCheck = checks.find((c) => c.name === 'package_status');

        expect(packageCheck).toBeDefined();
        if (['approved', 'released'].includes(projection.packageStatus)) {
          expect(packageCheck!.passed).toBe(true);
        } else {
          expect(packageCheck!.passed).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should fail risk_level check only for red_zone', () => {
    fc.assert(
      fc.property(projectionInputArb, (projection) => {
        const checks = checkReleasePrerequisites(projection);
        const riskCheck = checks.find((c) => c.name === 'risk_level_not_red_zone');

        expect(riskCheck).toBeDefined();
        if (projection.riskLevel === 'red_zone') {
          expect(riskCheck!.passed).toBe(false);
        } else {
          expect(riskCheck!.passed).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should require high_risk_override only when riskLevel is high', () => {
    fc.assert(
      fc.property(projectionInputArb, (projection) => {
        const checks = checkReleasePrerequisites(projection);
        const overrideCheck = checks.find((c) => c.name === 'high_risk_override');

        expect(overrideCheck).toBeDefined();
        if (projection.riskLevel === 'high' && !projection.hasHighRiskOverride) {
          expect(overrideCheck!.passed).toBe(false);
        } else {
          expect(overrideCheck!.passed).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should fail conflicting projection check when other active projections exist', () => {
    fc.assert(
      fc.property(projectionInputArb, (projection) => {
        const checks = checkReleasePrerequisites(projection);
        const conflictCheck = checks.find((c) => c.name === 'no_conflicting_active_projection');

        expect(conflictCheck).toBeDefined();
        if (projection.otherActiveProjectionsForSameRuntime > 0) {
          expect(conflictCheck!.passed).toBe(false);
        } else {
          expect(conflictCheck!.passed).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should pass all checks for a valid release-ready projection', () => {
    const validProjection: ProjectionInput = {
      projectionId: 'test-proj-001',
      runtimeKey: 'runtime-main',
      packageStatus: 'approved',
      riskLevel: 'low',
      hasHighRiskOverride: false,
      otherActiveProjectionsForSameRuntime: 0,
    };

    const checks = checkReleasePrerequisites(validProjection);
    expect(checks.every((c) => c.passed)).toBe(true);
  });
});
