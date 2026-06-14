// src/features/architecture-review/computations/healthComputation.ts
// Pure computation logic for layer health status classification.

import type { LayerHealthSignals, LayerHealthStatus } from '../types';
import { HEALTH_THRESHOLDS } from '../constants';

/**
 * Signal classification result for a single health signal.
 * null input → 'unknown', otherwise 'healthy' | 'warning' | 'critical'.
 */
export type SignalClassification = 'healthy' | 'warning' | 'critical' | 'unknown';

/**
 * Classifies the RLS coverage percent signal.
 * - ≥ 90% → healthy
 * - 70–89% → warning
 * - < 70% → critical
 * - null → unknown
 */
export function classifyRlsCoverage(value: number | null): SignalClassification {
  if (value === null) return 'unknown';
  if (value >= HEALTH_THRESHOLDS.rlsCoverage.healthy) return 'healthy';
  if (value >= HEALTH_THRESHOLDS.rlsCoverage.warning) return 'warning';
  return 'critical';
}

/**
 * Classifies the workflow failure rate signal.
 * - ≤ 5% → healthy
 * - 6–15% → warning
 * - > 15% → critical
 * - null → unknown
 */
export function classifyWorkflowFailureRate(value: number | null): SignalClassification {
  if (value === null) return 'unknown';
  if (value <= HEALTH_THRESHOLDS.workflowFailureRate.healthy) return 'healthy';
  if (value <= HEALTH_THRESHOLDS.workflowFailureRate.warning) return 'warning';
  return 'critical';
}

/**
 * Classifies the release projection days since update signal.
 * - ≤ 7 days → healthy
 * - 8–14 days → warning
 * - > 14 days → critical
 * - null → unknown
 */
export function classifyDaysSinceUpdate(value: number | null): SignalClassification {
  if (value === null) return 'unknown';
  if (value <= HEALTH_THRESHOLDS.releaseProjectionDaysSinceUpdate.healthy) return 'healthy';
  if (value <= HEALTH_THRESHOLDS.releaseProjectionDaysSinceUpdate.warning) return 'warning';
  return 'critical';
}

/**
 * Classifies the schema migration delta signal.
 * - 0 → healthy
 * - 1–2 → warning
 * - > 2 → critical
 * - null → unknown
 */
export function classifySchemaMigrationDelta(value: number | null): SignalClassification {
  if (value === null) return 'unknown';
  if (value <= HEALTH_THRESHOLDS.schemaMigrationDelta.healthy) return 'healthy';
  if (value > HEALTH_THRESHOLDS.schemaMigrationDelta.critical) return 'critical';
  return 'warning';
}

/**
 * Classifies a single signal by dispatching to the appropriate classifier.
 * This is the main entry point for classifying any individual signal by name.
 */
export function classifySignal(
  signalName: keyof LayerHealthSignals,
  value: number | null,
): SignalClassification {
  switch (signalName) {
    case 'rlsCoveragePercent':
      return classifyRlsCoverage(value);
    case 'agentWorkflowFailureRate':
      return classifyWorkflowFailureRate(value);
    case 'releaseProjectionDaysSinceUpdate':
      return classifyDaysSinceUpdate(value);
    case 'schemaMigrationDelta':
      return classifySchemaMigrationDelta(value);
    default:
      return 'unknown';
  }
}

/** Severity ordering: higher number = more severe */
const SEVERITY_ORDER: Record<SignalClassification, number> = {
  unknown: -1,
  healthy: 0,
  warning: 1,
  critical: 2,
};

/**
 * Computes the overall layer health status from a set of signals using
 * worst-case severity aggregation.
 *
 * Rules:
 * - If ALL signals are null → 'unknown'
 * - If at least one signal is non-null, ignore null signals (treat as unknown)
 *   and apply worst-case severity among the non-null classifications
 * - Severity order: critical > warning > healthy
 *
 * This is a pure function with no side effects.
 */
export function computeLayerHealth(signals: LayerHealthSignals): LayerHealthStatus {
  const signalNames: (keyof LayerHealthSignals)[] = [
    'rlsCoveragePercent',
    'agentWorkflowFailureRate',
    'releaseProjectionDaysSinceUpdate',
    'schemaMigrationDelta',
  ];

  const classifications = signalNames.map((name) => classifySignal(name, signals[name]));

  // Filter out unknown (null) signals
  const nonUnknown = classifications.filter((c) => c !== 'unknown');

  // If all signals are null/unknown, overall status is unknown
  if (nonUnknown.length === 0) {
    return 'unknown';
  }

  // Find the most severe classification among non-null signals
  let worstSeverity = SEVERITY_ORDER.healthy;
  for (const classification of nonUnknown) {
    const severity = SEVERITY_ORDER[classification];
    if (severity > worstSeverity) {
      worstSeverity = severity;
    }
  }

  // Map severity back to status
  if (worstSeverity >= SEVERITY_ORDER.critical) return 'critical';
  if (worstSeverity >= SEVERITY_ORDER.warning) return 'warning';
  return 'healthy';
}
