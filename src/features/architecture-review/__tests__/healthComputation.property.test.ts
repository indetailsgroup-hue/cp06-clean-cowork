// src/features/architecture-review/__tests__/healthComputation.property.test.ts
// Property-based test for health status computation (Property 1)
// **Validates: Requirements 1.3, 1.5**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { computeLayerHealth, classifySignal } from '../computations/healthComputation';
import type { LayerHealthSignals, LayerHealthStatus } from '../types';

/**
 * Property 1: Health Status Computation with Worst-Case Severity
 *
 * For any set of layer health signals (RLS coverage percent, workflow failure rate,
 * days since release update, schema migration delta), the computed health status
 * SHALL equal the most severe classification among all individual signal classifications,
 * where critical > warning > healthy.
 */
describe('Feature: system-architecture-review, Property 1: Health Status Computation with Worst-Case Severity', () => {
  // Arbitrary for nullable float signals (0-100 range for percentages, wider for days/delta)
  const nullablePercent = fc.option(fc.float({ min: 0, max: 100, noNaN: true }), { nil: null });
  const nullableDays = fc.option(fc.float({ min: 0, max: 365, noNaN: true }), { nil: null });
  const nullableDelta = fc.option(fc.float({ min: 0, max: 50, noNaN: true }), { nil: null });

  const layerHealthSignalsArb: fc.Arbitrary<LayerHealthSignals> = fc.record({
    rlsCoveragePercent: nullablePercent,
    agentWorkflowFailureRate: nullablePercent,
    releaseProjectionDaysSinceUpdate: nullableDays,
    schemaMigrationDelta: nullableDelta,
  });

  /** Helper: determine worst-case severity from a list of classifications */
  function worstCaseSeverity(classifications: Array<'healthy' | 'warning' | 'critical' | 'unknown'>): LayerHealthStatus {
    const nonUnknown = classifications.filter((c) => c !== 'unknown');

    if (nonUnknown.length === 0) {
      return 'unknown';
    }

    if (nonUnknown.includes('critical')) return 'critical';
    if (nonUnknown.includes('warning')) return 'warning';
    return 'healthy';
  }

  it('should return the most severe classification among all non-null signal classifications', () => {
    fc.assert(
      fc.property(layerHealthSignalsArb, (signals) => {
        const result = computeLayerHealth(signals);

        // Independently classify each signal
        const classifications = [
          classifySignal('rlsCoveragePercent', signals.rlsCoveragePercent),
          classifySignal('agentWorkflowFailureRate', signals.agentWorkflowFailureRate),
          classifySignal('releaseProjectionDaysSinceUpdate', signals.releaseProjectionDaysSinceUpdate),
          classifySignal('schemaMigrationDelta', signals.schemaMigrationDelta),
        ];

        const expected = worstCaseSeverity(classifications);
        expect(result).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  it('should return "critical" when at least one signal classifies as critical', () => {
    fc.assert(
      fc.property(layerHealthSignalsArb, (signals) => {
        const classifications = [
          classifySignal('rlsCoveragePercent', signals.rlsCoveragePercent),
          classifySignal('agentWorkflowFailureRate', signals.agentWorkflowFailureRate),
          classifySignal('releaseProjectionDaysSinceUpdate', signals.releaseProjectionDaysSinceUpdate),
          classifySignal('schemaMigrationDelta', signals.schemaMigrationDelta),
        ];

        const hasCritical = classifications.some((c) => c === 'critical');

        if (hasCritical) {
          expect(computeLayerHealth(signals)).toBe('critical');
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should return "warning" when no signal is critical but at least one is warning', () => {
    fc.assert(
      fc.property(layerHealthSignalsArb, (signals) => {
        const classifications = [
          classifySignal('rlsCoveragePercent', signals.rlsCoveragePercent),
          classifySignal('agentWorkflowFailureRate', signals.agentWorkflowFailureRate),
          classifySignal('releaseProjectionDaysSinceUpdate', signals.releaseProjectionDaysSinceUpdate),
          classifySignal('schemaMigrationDelta', signals.schemaMigrationDelta),
        ];

        const hasCritical = classifications.some((c) => c === 'critical');
        const hasWarning = classifications.some((c) => c === 'warning');

        if (!hasCritical && hasWarning) {
          expect(computeLayerHealth(signals)).toBe('warning');
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should return "healthy" when all non-null signals classify as healthy', () => {
    fc.assert(
      fc.property(layerHealthSignalsArb, (signals) => {
        const classifications = [
          classifySignal('rlsCoveragePercent', signals.rlsCoveragePercent),
          classifySignal('agentWorkflowFailureRate', signals.agentWorkflowFailureRate),
          classifySignal('releaseProjectionDaysSinceUpdate', signals.releaseProjectionDaysSinceUpdate),
          classifySignal('schemaMigrationDelta', signals.schemaMigrationDelta),
        ];

        const nonUnknown = classifications.filter((c) => c !== 'unknown');
        const allHealthy = nonUnknown.length > 0 && nonUnknown.every((c) => c === 'healthy');

        if (allHealthy) {
          expect(computeLayerHealth(signals)).toBe('healthy');
        }
      }),
      { numRuns: 200 },
    );
  });

  it('should return "unknown" when ALL signals are null', () => {
    fc.assert(
      fc.property(fc.constant(null), fc.constant(null), fc.constant(null), fc.constant(null), (a, b, c, d) => {
        const signals: LayerHealthSignals = {
          rlsCoveragePercent: a,
          agentWorkflowFailureRate: b,
          releaseProjectionDaysSinceUpdate: c,
          schemaMigrationDelta: d,
        };

        expect(computeLayerHealth(signals)).toBe('unknown');
      }),
      { numRuns: 100 },
    );
  });

  it('should ignore null signals and apply worst-case to remaining non-null signals', () => {
    // Generate signals where at least one is null and at least one is non-null
    const mixedSignalsArb = fc.record({
      rlsCoveragePercent: nullablePercent,
      agentWorkflowFailureRate: nullablePercent,
      releaseProjectionDaysSinceUpdate: nullableDays,
      schemaMigrationDelta: nullableDelta,
    }).filter((signals) => {
      const values = Object.values(signals);
      const hasNull = values.some((v) => v === null);
      const hasNonNull = values.some((v) => v !== null);
      return hasNull && hasNonNull;
    });

    fc.assert(
      fc.property(mixedSignalsArb, (signals) => {
        const result = computeLayerHealth(signals);

        // Only consider non-null signal classifications
        const classifications = [
          classifySignal('rlsCoveragePercent', signals.rlsCoveragePercent),
          classifySignal('agentWorkflowFailureRate', signals.agentWorkflowFailureRate),
          classifySignal('releaseProjectionDaysSinceUpdate', signals.releaseProjectionDaysSinceUpdate),
          classifySignal('schemaMigrationDelta', signals.schemaMigrationDelta),
        ];

        const nonUnknown = classifications.filter((c) => c !== 'unknown');

        // result should never be 'unknown' when we have at least one non-null
        expect(result).not.toBe('unknown');

        // Verify worst-case logic
        const expected = worstCaseSeverity(classifications);
        expect(result).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});
