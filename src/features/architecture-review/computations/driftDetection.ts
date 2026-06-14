// src/features/architecture-review/computations/driftDetection.ts
// Pure computation logic for drift detection between architecture layers.

import type { ArchitectureLayerId, DriftFinding, DriftSeverity, DriftType } from '../types';
import { MAX_DRIFT_DESCRIPTION_LENGTH } from '../constants';

/**
 * Entity type classification used to determine drift severity.
 * - 'auth': entities related to auth/RLS logic (policy names, RPC guards, JWT claims)
 * - 'runtime': entities related to runtime data (release projections, operator config, feature flags)
 * - 'docs': entities related to documentation (doc references, agent md files)
 */
export type EntityType = 'auth' | 'runtime' | 'docs';

/**
 * Result of computing set drift between source and target entity sets.
 * Contains the symmetric difference split into missing_in_target and missing_in_source.
 */
export interface SetDriftResult {
  /** Entities present in source but absent from target */
  missingInTarget: string[];
  /** Entities present in target but absent from source */
  missingInSource: string[];
}

/**
 * Computes the symmetric difference between source and target entity sets.
 *
 * - Entities in source but not in target → missingInTarget
 * - Entities in target but not in source → missingInSource
 *
 * This produces zero false positives and zero false negatives:
 * every entity in the symmetric difference is reported, and no entity
 * present in both sets is reported.
 *
 * Duplicates within a set are treated as a single entity (set semantics).
 */
export function computeSetDrift(sourceEntities: string[], targetEntities: string[]): SetDriftResult {
  const sourceSet = new Set(sourceEntities);
  const targetSet = new Set(targetEntities);

  const missingInTarget: string[] = [];
  for (const entity of sourceSet) {
    if (!targetSet.has(entity)) {
      missingInTarget.push(entity);
    }
  }

  const missingInSource: string[] = [];
  for (const entity of targetSet) {
    if (!sourceSet.has(entity)) {
      missingInSource.push(entity);
    }
  }

  return { missingInTarget, missingInSource };
}

/**
 * Classifies drift severity based on the entity type affected.
 *
 * Mapping:
 * - 'auth' (RLS policies, RPC guards, JWT claims) → 'critical'
 * - 'runtime' (release projections, operator config, feature flags) → 'warning'
 * - 'docs' (documentation references, agent md files) → 'info'
 *
 * This ensures no finding receives a severity lower than its entity
 * characteristics mandate.
 */
export function classifyDriftSeverity(entityType: EntityType): DriftSeverity {
  switch (entityType) {
    case 'auth':
      return 'critical';
    case 'runtime':
      return 'warning';
    case 'docs':
      return 'info';
  }
}

/**
 * Truncates a description string to the maximum allowed length (200 chars).
 * If the description exceeds the limit, it is truncated and an ellipsis is appended.
 */
export function truncateDescription(description: string): string {
  if (description.length <= MAX_DRIFT_DESCRIPTION_LENGTH) {
    return description;
  }
  return description.slice(0, MAX_DRIFT_DESCRIPTION_LENGTH - 3) + '...';
}

/**
 * Builds a structured DriftFinding with a description capped at 200 characters.
 *
 * Produces findings conforming to the DriftFinding interface with:
 * - sourceLayer and targetLayer identifying the compared layers
 * - entityId identifying the drifted entity
 * - driftType indicating the nature of the drift
 * - severity classified by entity type
 * - description truncated to MAX_DRIFT_DESCRIPTION_LENGTH (200 chars)
 */
export function buildDriftFinding(params: {
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  entityId: string;
  driftType: DriftType;
  entityType: EntityType;
  description: string;
}): DriftFinding {
  return {
    sourceLayer: params.sourceLayer,
    targetLayer: params.targetLayer,
    entityId: params.entityId,
    driftType: params.driftType,
    severity: classifyDriftSeverity(params.entityType),
    description: truncateDescription(params.description),
  };
}

/**
 * Convenience function: computes set drift and produces DriftFinding[] for all
 * entities in the symmetric difference between source and target.
 *
 * This combines computeSetDrift, classifyDriftSeverity, and buildDriftFinding
 * into a single operation for common use cases.
 */
export function computeSetDriftFindings(params: {
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  sourceEntities: string[];
  targetEntities: string[];
  entityType: EntityType;
  descriptionPrefix?: string;
}): DriftFinding[] {
  const { sourceLayer, targetLayer, sourceEntities, targetEntities, entityType } = params;
  const prefix = params.descriptionPrefix ?? '';

  const { missingInTarget, missingInSource } = computeSetDrift(sourceEntities, targetEntities);
  const findings: DriftFinding[] = [];

  for (const entityId of missingInTarget) {
    findings.push(
      buildDriftFinding({
        sourceLayer,
        targetLayer,
        entityId,
        driftType: 'missing_in_target',
        entityType,
        description: `${prefix}Entity "${entityId}" exists in ${sourceLayer} but is missing from ${targetLayer}`,
      }),
    );
  }

  for (const entityId of missingInSource) {
    findings.push(
      buildDriftFinding({
        sourceLayer,
        targetLayer,
        entityId,
        driftType: 'missing_in_source',
        entityType,
        description: `${prefix}Entity "${entityId}" exists in ${targetLayer} but is missing from ${sourceLayer}`,
      }),
    );
  }

  return findings;
}
