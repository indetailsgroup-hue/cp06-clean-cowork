// src/features/architecture-review/computations/releaseReadiness.ts
// Pure computation logic for release readiness scoring and recommendation.

import type {
  ArchitectureLayerId,
  LayerReadinessScore,
  ReadinessRecommendation,
  ReleasePrerequisiteCheck,
} from '../types';
import { READINESS_CRITICAL_CAP } from '../constants';

// ===== Input Types =====

/**
 * Signals used to compute a single layer's readiness score.
 * Each signal is a percentage (0–100) or null if data is unavailable.
 */
export interface LayerReadinessSignals {
  layerId: ArchitectureLayerId;
  /** Percentage: 100 if zero pending conflicts, 0 if unresolved conflict exists */
  migrationConsistency: number | null;
  /** Percentage: tables with RLS enabled and at least one policy / total public tables × 100 */
  rlsCoveragePercent: number | null;
  /** Percentage: successful agent_runs / total agent_runs in the last 7 days × 100 */
  workflowCompletionPercent: number | null;
  /** Percentage: 100 if docs updated within 30 days of latest migration, scaled down otherwise */
  docFreshnessPercent: number | null;
  /** Percentage: passed tests / total tests in the latest CI run × 100 */
  testPassRatePercent: number | null;
}

/**
 * Input for checking release prerequisites.
 */
export interface ProjectionInput {
  projectionId: string;
  runtimeKey: string;
  packageStatus: string;
  riskLevel: string;
  hasHighRiskOverride: boolean;
  otherActiveProjectionsForSameRuntime: number;
}

// ===== Signal Weights =====

/**
 * Default weights for readiness signals.
 * All weights sum to 1.0.
 */
export const READINESS_SIGNAL_WEIGHTS = {
  migrationConsistency: 0.25,
  rlsCoveragePercent: 0.20,
  workflowCompletionPercent: 0.20,
  docFreshnessPercent: 0.15,
  testPassRatePercent: 0.20,
} as const;

// ===== Critical Issue Thresholds =====

/**
 * Thresholds below which a signal constitutes a critical blocking issue.
 */
export const CRITICAL_THRESHOLDS = {
  rlsCoveragePercent: 80,
  workflowCompletionPercent: 60,
  testPassRatePercent: 70,
  migrationConsistency: 100, // Any unresolved conflict (< 100%) is critical
} as const;

// ===== Core Functions =====

/**
 * Computes the readiness score for a single architecture layer from weighted signals.
 *
 * - Null signals are excluded from the weighted calculation; their weight is redistributed
 *   proportionally among non-null signals.
 * - Identifies blocking issues when signals fall below critical thresholds.
 * - Score is clamped to [0, 100].
 *
 * @param signals - The readiness signals for the layer
 * @returns LayerReadinessScore with computed score, blocking issues, and critical flag
 */
export function computeLayerReadinessScore(signals: LayerReadinessSignals): LayerReadinessScore {
  const blockingIssues: string[] = [];
  let hasCriticalIssue = false;

  // Check for critical blocking issues
  if (signals.rlsCoveragePercent !== null && signals.rlsCoveragePercent < CRITICAL_THRESHOLDS.rlsCoveragePercent) {
    blockingIssues.push(`RLS coverage at ${signals.rlsCoveragePercent}% (below ${CRITICAL_THRESHOLDS.rlsCoveragePercent}%)`);
    hasCriticalIssue = true;
  }

  if (signals.workflowCompletionPercent !== null && signals.workflowCompletionPercent < CRITICAL_THRESHOLDS.workflowCompletionPercent) {
    blockingIssues.push(`Workflow completion at ${signals.workflowCompletionPercent}% (below ${CRITICAL_THRESHOLDS.workflowCompletionPercent}%)`);
    hasCriticalIssue = true;
  }

  if (signals.testPassRatePercent !== null && signals.testPassRatePercent < CRITICAL_THRESHOLDS.testPassRatePercent) {
    blockingIssues.push(`Test pass rate at ${signals.testPassRatePercent}% (below ${CRITICAL_THRESHOLDS.testPassRatePercent}%)`);
    hasCriticalIssue = true;
  }

  if (signals.migrationConsistency !== null && signals.migrationConsistency < CRITICAL_THRESHOLDS.migrationConsistency) {
    blockingIssues.push('Unresolved schema migration conflict');
    hasCriticalIssue = true;
  }

  // Compute weighted score from available signals
  const signalEntries: { value: number; weight: number }[] = [];

  if (signals.migrationConsistency !== null) {
    signalEntries.push({ value: signals.migrationConsistency, weight: READINESS_SIGNAL_WEIGHTS.migrationConsistency });
  }
  if (signals.rlsCoveragePercent !== null) {
    signalEntries.push({ value: signals.rlsCoveragePercent, weight: READINESS_SIGNAL_WEIGHTS.rlsCoveragePercent });
  }
  if (signals.workflowCompletionPercent !== null) {
    signalEntries.push({ value: signals.workflowCompletionPercent, weight: READINESS_SIGNAL_WEIGHTS.workflowCompletionPercent });
  }
  if (signals.docFreshnessPercent !== null) {
    signalEntries.push({ value: signals.docFreshnessPercent, weight: READINESS_SIGNAL_WEIGHTS.docFreshnessPercent });
  }
  if (signals.testPassRatePercent !== null) {
    signalEntries.push({ value: signals.testPassRatePercent, weight: READINESS_SIGNAL_WEIGHTS.testPassRatePercent });
  }

  let score: number;

  if (signalEntries.length === 0) {
    // No signals available — score is 0
    score = 0;
  } else {
    // Redistribute weights proportionally among available signals
    const totalAvailableWeight = signalEntries.reduce((sum, entry) => sum + entry.weight, 0);
    const weightedSum = signalEntries.reduce(
      (sum, entry) => sum + entry.value * (entry.weight / totalAvailableWeight),
      0,
    );
    score = Math.round(Math.min(100, Math.max(0, weightedSum)));
  }

  return {
    layerId: signals.layerId,
    score,
    blockingIssues,
    hasCriticalIssue,
  };
}

/**
 * Computes the overall release readiness score from layer scores.
 *
 * - Averages all layer scores.
 * - If ANY layer has a critical issue, the overall score is capped at READINESS_CRITICAL_CAP (70).
 * - Returns 0 if no layers are provided.
 *
 * @param layers - Array of layer readiness scores
 * @returns Overall readiness score (0–100), capped at 70 if critical issues exist
 */
export function computeOverallReadiness(layers: LayerReadinessScore[]): number {
  if (layers.length === 0) {
    return 0;
  }

  const average = layers.reduce((sum, layer) => sum + layer.score, 0) / layers.length;
  const roundedAverage = Math.round(average);

  const hasCritical = layers.some((layer) => layer.hasCriticalIssue);

  if (hasCritical) {
    return Math.min(roundedAverage, READINESS_CRITICAL_CAP);
  }

  return roundedAverage;
}

/**
 * Determines the release recommendation based on overall score and critical issue presence.
 *
 * Classification per Property 9:
 * - "go": score ≥ 90 AND no critical issues
 * - "no-go": score < 70 OR critical issues exist
 * - "conditional": remaining cases (score 70–89 AND no critical issues)
 *
 * @param overallScore - The computed overall readiness score (0–100)
 * @param hasCriticalIssue - Whether any layer has at least one critical blocking issue
 * @returns ReadinessRecommendation: 'go' | 'conditional' | 'no-go'
 */
export function determineRecommendation(
  overallScore: number,
  hasCriticalIssue: boolean,
): ReadinessRecommendation {
  if (hasCriticalIssue || overallScore < 70) {
    return 'no-go';
  }
  if (overallScore >= 90) {
    return 'go';
  }
  return 'conditional';
}

/**
 * Checks release prerequisites for the activate_release_projection RPC.
 *
 * Validates:
 * 1. package_status must be 'approved' or 'released'
 * 2. risk_level must not be 'red_zone'
 * 3. If risk_level is 'high', a high-risk override must be present
 * 4. No other active projection may exist for the same runtime_key
 *
 * @param projection - Input data for the projection to validate
 * @returns Array of prerequisite checks with pass/fail and detail
 */
export function checkReleasePrerequisites(projection: ProjectionInput): ReleasePrerequisiteCheck[] {
  const checks: ReleasePrerequisiteCheck[] = [];

  // Check 1: package_status must be approved or released
  const validPackageStatuses = ['approved', 'released'];
  const packageStatusPassed = validPackageStatuses.includes(projection.packageStatus);
  checks.push({
    name: 'package_status',
    passed: packageStatusPassed,
    detail: packageStatusPassed
      ? `Package status is '${projection.packageStatus}'`
      : `Package status '${projection.packageStatus}' is not approved or released`,
  });

  // Check 2: risk_level must not be red_zone
  const riskLevelPassed = projection.riskLevel !== 'red_zone';
  checks.push({
    name: 'risk_level_not_red_zone',
    passed: riskLevelPassed,
    detail: riskLevelPassed
      ? `Risk level is '${projection.riskLevel}'`
      : 'Risk level is red_zone — release blocked',
  });

  // Check 3: high-risk override if risk_level is high
  const highRiskApplicable = projection.riskLevel === 'high';
  const highRiskPassed = !highRiskApplicable || projection.hasHighRiskOverride;
  checks.push({
    name: 'high_risk_override',
    passed: highRiskPassed,
    detail: highRiskApplicable
      ? (projection.hasHighRiskOverride
          ? 'High-risk override is present'
          : 'Risk level is high but no override provided')
      : 'Not applicable — risk level is not high',
  });

  // Check 4: no other active projection for the same runtime_key
  const noConflictPassed = projection.otherActiveProjectionsForSameRuntime === 0;
  checks.push({
    name: 'no_conflicting_active_projection',
    passed: noConflictPassed,
    detail: noConflictPassed
      ? `No other active projection for runtime_key '${projection.runtimeKey}'`
      : `${projection.otherActiveProjectionsForSameRuntime} other active projection(s) exist for runtime_key '${projection.runtimeKey}'`,
  });

  return checks;
}
