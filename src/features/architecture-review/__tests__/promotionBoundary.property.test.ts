// src/features/architecture-review/__tests__/promotionBoundary.property.test.ts
// Property-based tests for promotion boundary computation (Properties 6 and 7)
// **Validates: Requirements 5.1, 5.6, 5.7**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  groupArtifactsByStatus,
  computeTimeToPromotion,
  ALL_ARTIFACT_STATUSES,
} from '../computations/promotionBoundary';
import type { ArtifactInput, EmittedArtifactInput } from '../computations/promotionBoundary';
import type { ArtifactStatusGroup } from '../types';
import { MIN_PROMOTION_SAMPLE_COUNT } from '../constants';

// ===== Arbitraries =====

const artifactStatusArb: fc.Arbitrary<ArtifactStatusGroup> = fc.constantFrom(
  'proposed',
  'attached',
  'approved',
  'rejected',
  'superseded',
  'emitted',
);

const artifactInputArb: fc.Arbitrary<ArtifactInput> = fc.record({
  artifactId: fc.uuid(),
  artifactType: fc.constantFrom('knowledge_package', 'review_task', 'override_request', 'dispatch_event'),
  status: artifactStatusArb,
  linkedEntityType: fc.option(fc.constantFrom('knowledge_packages', 'review_tasks', 'release_projections'), { nil: null }),
  linkedEntityId: fc.option(fc.uuid(), { nil: null }),
});

/**
 * Generates a valid ISO timestamp within a recent range.
 * createdAt is always before updatedAt.
 */
function emittedArtifactInputArb(windowDays: number): fc.Arbitrary<EmittedArtifactInput> {
  // Generate artifacts within the last windowDays from a fixed reference
  const now = Date.now();
  const windowMs = windowDays * 24 * 60 * 60 * 1000;

  return fc.record({
    artifactId: fc.uuid(),
    artifactType: fc.constantFrom('knowledge_package', 'review_task', 'override_request', 'dispatch_event'),
    // createdAt: some time in the past (up to 2x windowDays ago)
    createdAt: fc.integer({ min: now - windowMs * 2, max: now }).map((t) => new Date(t).toISOString()),
    // updatedAt: always >= createdAt and within the window
    updatedAt: fc.integer({ min: now - windowMs, max: now }).map((t) => new Date(t).toISOString()),
  }).filter((a) => new Date(a.updatedAt).getTime() >= new Date(a.createdAt).getTime());
}

// ===== Property 6: Artifact Status Grouping and Counts =====

/**
 * Property 6: Artifact Status Grouping and Counts
 *
 * For any list of artifacts with assigned statuses, the grouping function SHALL produce
 * exactly one group per defined status, where the count of each group equals the number
 * of artifacts with that status, and the sum of all group counts equals the total number
 * of input artifacts.
 *
 * **Validates: Requirements 5.1**
 */
describe('Feature: system-architecture-review, Property 6: Artifact Status Grouping and Counts', () => {
  it('should always produce exactly 6 keys (one per defined status)', () => {
    fc.assert(
      fc.property(fc.array(artifactInputArb, { minLength: 0, maxLength: 200 }), (artifacts) => {
        const result = groupArtifactsByStatus(artifacts);
        const keys = Object.keys(result);

        expect(keys).toHaveLength(6);
        for (const status of ALL_ARTIFACT_STATUSES) {
          expect(result).toHaveProperty(status);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('should have count per status equal to number of artifacts with that status', () => {
    fc.assert(
      fc.property(fc.array(artifactInputArb, { minLength: 1, maxLength: 200 }), (artifacts) => {
        const result = groupArtifactsByStatus(artifacts);

        for (const status of ALL_ARTIFACT_STATUSES) {
          const expectedCount = artifacts.filter((a) => a.status === status).length;
          expect(result[status]).toBe(expectedCount);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('should have sum of all counts equal to total artifacts.length', () => {
    fc.assert(
      fc.property(fc.array(artifactInputArb, { minLength: 0, maxLength: 200 }), (artifacts) => {
        const result = groupArtifactsByStatus(artifacts);
        const totalCount = Object.values(result).reduce((sum, count) => sum + count, 0);

        expect(totalCount).toBe(artifacts.length);
      }),
      { numRuns: 100 },
    );
  });

  it('should have zero counts for statuses with no artifacts', () => {
    fc.assert(
      fc.property(fc.array(artifactInputArb, { minLength: 0, maxLength: 200 }), (artifacts) => {
        const result = groupArtifactsByStatus(artifacts);
        const presentStatuses = new Set(artifacts.map((a) => a.status));

        for (const status of ALL_ARTIFACT_STATUSES) {
          if (!presentStatuses.has(status)) {
            expect(result[status]).toBe(0);
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  it('should produce all-zero counts for empty input', () => {
    const result = groupArtifactsByStatus([]);
    for (const status of ALL_ARTIFACT_STATUSES) {
      expect(result[status]).toBe(0);
    }
  });
});

// ===== Property 7: Time-to-Promotion Average Computation =====

/**
 * Property 7: Time-to-Promotion Average Computation
 *
 * For any set of emitted artifacts with valid created_at and updated_at timestamps
 * within the 30-day window, the computed average time-to-promotion SHALL equal
 * the arithmetic mean of (updated_at - created_at) in hours, rounded to 1 decimal place.
 * If fewer than 3 artifacts exist for an artifact_type, the result SHALL be null.
 *
 * **Validates: Requirements 5.6, 5.7**
 */
describe('Feature: system-architecture-review, Property 7: Time-to-Promotion Average Computation', () => {
  const windowDays = 30;

  it('should return null averageHours for artifact types with fewer than 3 samples', () => {
    // Generate 1-2 artifacts of the same type within the window
    const fewArtifactsArb = fc.integer({ min: 1, max: MIN_PROMOTION_SAMPLE_COUNT - 1 }).chain((count) =>
      fc.array(emittedArtifactInputArb(windowDays), { minLength: count, maxLength: count }).map((arr) =>
        arr.map((a) => ({ ...a, artifactType: 'single_type' })),
      ),
    );

    fc.assert(
      fc.property(fewArtifactsArb, (artifacts) => {
        const result = computeTimeToPromotion(artifacts, windowDays);

        // All artifacts are the same type, so there should be at most 1 metric entry
        const metric = result.find((m) => m.artifactType === 'single_type');
        if (metric) {
          expect(metric.averageHours).toBeNull();
          expect(metric.sampleCount).toBeLessThan(MIN_PROMOTION_SAMPLE_COUNT);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('should compute correct arithmetic mean for artifact types with >= 3 samples', () => {
    // Generate exactly 3-10 artifacts of the same type, all within the window
    const sufficientArtifactsArb = fc.integer({ min: MIN_PROMOTION_SAMPLE_COUNT, max: 10 }).chain((count) => {
      const now = Date.now();
      const windowMs = windowDays * 24 * 60 * 60 * 1000;

      // Generate artifacts with controlled timestamps: updatedAt within window, createdAt before updatedAt
      return fc.array(
        fc.record({
          artifactId: fc.uuid(),
          artifactType: fc.constant('test_type'),
          // Duration in hours between 1 and 720 (30 days)
          durationHours: fc.float({ min: Math.fround(0.1), max: Math.fround(720), noNaN: true }),
          // updatedAt offset from "now" (within window)
          updatedAtOffset: fc.integer({ min: 0, max: windowMs - 1 }),
        }),
        { minLength: count, maxLength: count },
      ).map((entries) =>
        entries.map((e) => {
          const updatedAtMs = now - e.updatedAtOffset;
          const createdAtMs = updatedAtMs - e.durationHours * 60 * 60 * 1000;
          return {
            artifactId: e.artifactId,
            artifactType: e.artifactType,
            createdAt: new Date(createdAtMs).toISOString(),
            updatedAt: new Date(updatedAtMs).toISOString(),
          };
        }),
      );
    });

    fc.assert(
      fc.property(sufficientArtifactsArb, (artifacts) => {
        const result = computeTimeToPromotion(artifacts, windowDays);
        const metric = result.find((m) => m.artifactType === 'test_type');

        expect(metric).toBeDefined();
        expect(metric!.sampleCount).toBeGreaterThanOrEqual(MIN_PROMOTION_SAMPLE_COUNT);
        expect(metric!.averageHours).not.toBeNull();

        // Independently compute expected average
        const referenceTime = Math.max(...artifacts.map((a) => new Date(a.updatedAt).getTime()));
        const cutoffTime = referenceTime - windowDays * 24 * 60 * 60 * 1000;

        const withinWindow = artifacts.filter(
          (a) => new Date(a.updatedAt).getTime() >= cutoffTime,
        );

        const hoursArray = withinWindow.map((a) => {
          const updatedMs = new Date(a.updatedAt).getTime();
          const createdMs = new Date(a.createdAt).getTime();
          return (updatedMs - createdMs) / (1000 * 60 * 60);
        });

        const expectedAvg = Math.round((hoursArray.reduce((s, h) => s + h, 0) / hoursArray.length) * 10) / 10;

        expect(metric!.averageHours).toBeCloseTo(expectedAvg, 1);
      }),
      { numRuns: 100 },
    );
  });

  it('should have sampleCount matching actual count of artifacts for that type within window', () => {
    // Generate mixed artifact types
    const mixedArtifactsArb = fc.array(emittedArtifactInputArb(windowDays), { minLength: 3, maxLength: 50 });

    fc.assert(
      fc.property(mixedArtifactsArb, (artifacts) => {
        const result = computeTimeToPromotion(artifacts, windowDays);

        // Find reference time (most recent updatedAt)
        const referenceTime = Math.max(...artifacts.map((a) => new Date(a.updatedAt).getTime()));
        const cutoffTime = referenceTime - windowDays * 24 * 60 * 60 * 1000;

        // Group artifacts within window by type
        const withinWindow = artifacts.filter(
          (a) => new Date(a.updatedAt).getTime() >= cutoffTime,
        );
        const expectedCounts = new Map<string, number>();
        for (const a of withinWindow) {
          expectedCounts.set(a.artifactType, (expectedCounts.get(a.artifactType) ?? 0) + 1);
        }

        for (const metric of result) {
          const expectedCount = expectedCounts.get(metric.artifactType) ?? 0;
          expect(metric.sampleCount).toBe(expectedCount);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('should return empty array for empty input', () => {
    const result = computeTimeToPromotion([], windowDays);
    expect(result).toEqual([]);
  });
});
