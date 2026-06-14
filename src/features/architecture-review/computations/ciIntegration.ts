// src/features/architecture-review/computations/ciIntegration.ts
// Pure computation logic for CI status integration, migration drift detection,
// stalled workflow detection, and failure-to-layer correlation.
// Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6

import type { ArchitectureLayerId, MigrationEnvironmentStatus } from '../types';
import { STALLED_WORKFLOW_THRESHOLD_MINUTES } from '../constants';
import { resolveLayerFromFilePath, FILE_PATH_TO_LAYER } from '../layerMapping';

// Re-export resolveLayerFromFilePath for consumers that import from ciIntegration
export { resolveLayerFromFilePath } from '../layerMapping';

// ===== Input Types =====

/** Represents a CI workflow run for stalled detection. */
export interface WorkflowRunInput {
  /** Unique identifier for the workflow run */
  runId: string;
  /** Name of the workflow */
  workflowName: string;
  /** Current status of the run */
  status: 'in_progress' | 'completed' | 'failed' | 'cancelled';
  /** ISO timestamp when the run started */
  startedAt: string;
  /** ISO timestamp when the run completed (null if still running) */
  completedAt: string | null;
}

/** Input structure for migration sets across environments. */
export interface EnvironmentMigrationsInput {
  local: string[];
  staging: string[];
  production: string[];
}

// ===== Core Computation Functions =====

/**
 * Detects migration environment drift by comparing migration sets across environments.
 *
 * Drift is flagged when an environment is missing migrations that have been applied
 * to a higher-precedence environment. Precedence order: production > staging > local.
 *
 * For each environment:
 * - `missingFromHigher` contains migrations applied in a higher env but not in this env
 * - `hasDrift` is true if `missingFromHigher` is non-empty
 *
 * Examples:
 * - If production has migration "001" but staging does not → staging has drift
 * - If staging has migration "002" but local does not → local has drift
 * - If local has migration "003" but production does not → local is NOT drifted (lower doesn't cause drift)
 *
 * Edge cases:
 * - All environments have the same set → no drift
 * - Empty arrays → no drift
 * - Duplicate migrations within an environment are deduplicated
 */
export function detectMigrationEnvironmentDrift(
  envMigrations: EnvironmentMigrationsInput,
): MigrationEnvironmentStatus[] {
  // Deduplicate migration identifiers per environment
  const productionSet = new Set(envMigrations.production);
  const stagingSet = new Set(envMigrations.staging);
  const localSet = new Set(envMigrations.local);

  // Production: highest precedence, no higher environment to compare against
  const productionMissing: string[] = [];

  // Staging: must have all migrations from production
  const stagingMissing: string[] = [];
  for (const migration of productionSet) {
    if (!stagingSet.has(migration)) {
      stagingMissing.push(migration);
    }
  }

  // Local: must have all migrations from both staging and production
  const localMissing: string[] = [];
  const higherThanLocal = new Set([...productionSet, ...stagingSet]);
  for (const migration of higherThanLocal) {
    if (!localSet.has(migration)) {
      localMissing.push(migration);
    }
  }

  return [
    {
      environment: 'local',
      appliedMigrations: [...localSet],
      missingFromHigher: localMissing.sort(),
      hasDrift: localMissing.length > 0,
    },
    {
      environment: 'staging',
      appliedMigrations: [...stagingSet],
      missingFromHigher: stagingMissing.sort(),
      hasDrift: stagingMissing.length > 0,
    },
    {
      environment: 'production',
      appliedMigrations: [...productionSet],
      missingFromHigher: productionMissing,
      hasDrift: false,
    },
  ];
}

/**
 * Detects stalled workflow runs — runs that have been in_progress for longer
 * than the stalled threshold (default: 30 minutes) without completing.
 *
 * A workflow is considered stalled if:
 * 1. Its status is 'in_progress'
 * 2. It has no completedAt timestamp
 * 3. The elapsed time since startedAt exceeds STALLED_WORKFLOW_THRESHOLD_MINUTES
 *
 * @param workflows - Array of workflow run inputs to check
 * @param now - Current time for comparison (defaults to Date.now() for testability)
 * @returns Array of workflow runs that are stalled
 *
 * Edge cases:
 * - Empty input → empty array
 * - Completed workflows are never stalled
 * - Workflows just started (within threshold) are not stalled
 */
export function detectStalledWorkflows(
  workflows: WorkflowRunInput[],
  now: number = Date.now(),
): WorkflowRunInput[] {
  const thresholdMs = STALLED_WORKFLOW_THRESHOLD_MINUTES * 60 * 1000;

  return workflows.filter((workflow) => {
    // Only in_progress workflows without completion can be stalled
    if (workflow.status !== 'in_progress') return false;
    if (workflow.completedAt !== null) return false;

    const startMs = new Date(workflow.startedAt).getTime();
    const elapsedMs = now - startMs;

    return elapsedMs > thresholdMs;
  });
}

/**
 * Correlates changed file paths to affected architecture layers using the
 * file-path-prefix-to-layer mapping configuration.
 *
 * Uses `resolveLayerFromFilePath()` from layerMapping.ts which implements
 * longest-prefix-match logic.
 *
 * @param changedFiles - Array of file paths from the triggering commit
 * @param mapping - Prefix-to-layer mapping configuration (defaults to FILE_PATH_TO_LAYER)
 * @returns Array of unique ArchitectureLayerIds affected by the changed files
 *
 * Edge cases:
 * - Empty changedFiles → empty array
 * - Files with no matching prefix are ignored (resolveLayerFromFilePath returns null)
 * - Multiple files mapping to same layer → layer appears only once in result
 */
export function correlateFailureToLayers(
  changedFiles: string[],
  mapping: Record<string, ArchitectureLayerId> = FILE_PATH_TO_LAYER,
): ArchitectureLayerId[] {
  const affectedLayers = new Set<ArchitectureLayerId>();

  for (const filePath of changedFiles) {
    const layer = resolveLayerFromFilePath(filePath, mapping);
    if (layer !== null) {
      affectedLayers.add(layer);
    }
  }

  return [...affectedLayers];
}
