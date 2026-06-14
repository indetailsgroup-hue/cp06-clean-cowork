// src/features/architecture-review/computations/promotionBoundary.ts
// Pure computation logic for promotion boundary tracking.

import type {
  ArtifactStatusGroup,
  PromotionPathNode,
  ArtifactPromotionSummary,
  TimeToPromotionMetric,
  PromotionBoundarySnapshot,
} from '../types';
import { MIN_PROMOTION_SAMPLE_COUNT, PROMOTION_WINDOW_DAYS } from '../constants';

// ===== Input Types =====

/**
 * Minimal artifact input needed for status grouping.
 */
export interface ArtifactInput {
  artifactId: string;
  artifactType: string;
  status: ArtifactStatusGroup;
  linkedEntityType: string | null;
  linkedEntityId: string | null;
}

/**
 * Artifact input for time-to-promotion computation.
 * Only emitted artifacts with valid timestamps are expected.
 */
export interface EmittedArtifactInput {
  artifactId: string;
  artifactType: string;
  createdAt: string; // ISO 8601 timestamp
  updatedAt: string; // ISO 8601 timestamp
}

/**
 * Detailed artifact input for building promotion paths.
 */
export interface ArtifactDetailInput {
  artifactId: string;
  artifactType: string;
  status: ArtifactStatusGroup;
  createdAt: string; // ISO 8601 timestamp
  linkedEntityType: string | null;
  linkedEntityId: string | null;
  // Source agent run info
  sourceAgentKey: string | null;
  sourceRunSequence: number | null;
  sourceFinishedAt: string | null;
  // Review info (from artifact_payload or related data)
  reviewedBy: string | null;
  reviewedAt: string | null;
}

// ===== All Defined Statuses =====

/** All valid artifact status groups — used for ensuring exhaustive grouping. */
export const ALL_ARTIFACT_STATUSES: readonly ArtifactStatusGroup[] = [
  'proposed',
  'attached',
  'approved',
  'rejected',
  'superseded',
  'emitted',
] as const;

// ===== Functions =====

/**
 * Groups artifacts by status and returns a count for each defined status.
 *
 * Guarantees:
 * - Exactly one entry per defined ArtifactStatusGroup (6 statuses)
 * - Count for each status equals the number of artifacts with that status
 * - Sum of all counts equals the total number of input artifacts
 *
 * This is a pure function with no side effects.
 */
export function groupArtifactsByStatus(
  artifacts: ArtifactInput[],
): Record<ArtifactStatusGroup, number> {
  const counts: Record<ArtifactStatusGroup, number> = {
    proposed: 0,
    attached: 0,
    approved: 0,
    rejected: 0,
    superseded: 0,
    emitted: 0,
  };

  for (const artifact of artifacts) {
    if (artifact.status in counts) {
      counts[artifact.status]++;
    }
  }

  return counts;
}

/**
 * Computes the average time-to-promotion per artifact_type for emitted artifacts.
 *
 * Rules:
 * - Groups emitted artifacts by artifactType
 * - Filters to artifacts whose updatedAt falls within the windowDays period
 *   (relative to the most recent updatedAt in the input set as reference time)
 * - Computes mean of (updatedAt - createdAt) in hours
 * - Rounds to 1 decimal place
 * - Returns null for averageHours if sampleCount < MIN_PROMOTION_SAMPLE_COUNT (3)
 *
 * This is a pure function with no side effects.
 */
export function computeTimeToPromotion(
  artifacts: EmittedArtifactInput[],
  windowDays: number = PROMOTION_WINDOW_DAYS,
): TimeToPromotionMetric[] {
  if (artifacts.length === 0) {
    return [];
  }

  // Find the reference time (most recent updatedAt)
  let referenceTime = -Infinity;
  for (const artifact of artifacts) {
    const t = new Date(artifact.updatedAt).getTime();
    if (t > referenceTime) {
      referenceTime = t;
    }
  }

  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  const cutoffTime = referenceTime - windowMs;

  // Group by artifactType, filtered to within window
  const groups = new Map<string, { hoursElapsed: number }[]>();

  for (const artifact of artifacts) {
    const updatedAtMs = new Date(artifact.updatedAt).getTime();

    // Only include artifacts within the window
    if (updatedAtMs < cutoffTime) {
      continue;
    }

    const createdAtMs = new Date(artifact.createdAt).getTime();
    const hoursElapsed = (updatedAtMs - createdAtMs) / (1000 * 60 * 60);

    const existing = groups.get(artifact.artifactType);
    if (existing) {
      existing.push({ hoursElapsed });
    } else {
      groups.set(artifact.artifactType, [{ hoursElapsed }]);
    }
  }

  // Compute metrics per type
  const metrics: TimeToPromotionMetric[] = [];

  for (const [artifactType, samples] of groups) {
    const sampleCount = samples.length;

    if (sampleCount < MIN_PROMOTION_SAMPLE_COUNT) {
      metrics.push({
        artifactType,
        averageHours: null,
        sampleCount,
      });
    } else {
      const totalHours = samples.reduce((sum, s) => sum + s.hoursElapsed, 0);
      const averageHours = Math.round((totalHours / sampleCount) * 10) / 10;
      metrics.push({
        artifactType,
        averageHours,
        sampleCount,
      });
    }
  }

  return metrics;
}

/**
 * Builds the promotion path for an artifact.
 *
 * Rules:
 * - For emitted artifacts: returns full path (source → creation → review → target)
 * - For non-emitted artifacts: returns partial path up to current status
 *
 * Each node has:
 * - step: descriptive label for the stage
 * - detail: specific information for that stage
 * - timestamp: ISO string or null if not yet reached
 *
 * This is a pure function with no side effects.
 */
export function buildPromotionPath(artifact: ArtifactDetailInput): PromotionPathNode[] {
  const path: PromotionPathNode[] = [];

  // Step 1: Source agent run
  path.push({
    step: 'Source Agent Run',
    detail: artifact.sourceAgentKey
      ? `${artifact.sourceAgentKey} (run #${artifact.sourceRunSequence ?? '?'})`
      : 'Unknown source',
    timestamp: artifact.sourceFinishedAt,
  });

  // Step 2: Artifact creation
  path.push({
    step: 'Artifact Created',
    detail: `${artifact.artifactType} (${artifact.artifactId})`,
    timestamp: artifact.createdAt,
  });

  // Step 3: Review decision (only for approved, rejected, superseded, emitted)
  const reviewStatuses: ArtifactStatusGroup[] = ['approved', 'rejected', 'superseded', 'emitted'];
  if (reviewStatuses.includes(artifact.status)) {
    path.push({
      step: 'Review Decision',
      detail: artifact.reviewedBy
        ? `Reviewed by ${artifact.reviewedBy}`
        : 'Review completed',
      timestamp: artifact.reviewedAt,
    });
  }

  // Step 4: Target business entity (only for emitted)
  if (artifact.status === 'emitted') {
    path.push({
      step: 'Promoted to Business Entity',
      detail: artifact.linkedEntityType && artifact.linkedEntityId
        ? `${artifact.linkedEntityType} (${artifact.linkedEntityId})`
        : 'Target entity not linked',
      timestamp: artifact.reviewedAt, // promotion happens at review time
    });
  }

  return path;
}

/**
 * Builds a complete PromotionBoundarySnapshot from raw artifact data.
 *
 * Combines:
 * - groupArtifactsByStatus for status counts
 * - computeTimeToPromotion for time metrics
 * - buildPromotionPath for individual artifact summaries
 *
 * This is a convenience function composing the three core computations.
 */
export function buildPromotionBoundarySnapshot(
  artifacts: ArtifactInput[],
  emittedArtifacts: EmittedArtifactInput[],
  detailedArtifacts: ArtifactDetailInput[],
  windowDays: number = PROMOTION_WINDOW_DAYS,
): PromotionBoundarySnapshot {
  const statusCounts = groupArtifactsByStatus(artifacts);
  const timeToPromotion = computeTimeToPromotion(emittedArtifacts, windowDays);

  const artifactSummaries: ArtifactPromotionSummary[] = detailedArtifacts.map((detail) => ({
    artifactId: detail.artifactId,
    artifactType: detail.artifactType,
    status: detail.status,
    promotionPath: buildPromotionPath(detail),
    linkedEntityType: detail.linkedEntityType,
    linkedEntityId: detail.linkedEntityId,
  }));

  return {
    statusCounts,
    artifacts: artifactSummaries,
    timeToPromotion,
  };
}
