// src/features/architecture-review/layerMapping.ts
// File path to architecture layer mapping configuration and resolver
// Validates: Requirements 9.1, 9.4, 10.3

import type { ArchitectureLayerId } from './types';

/**
 * Maps file path prefixes to their owning architecture layer.
 * Used by CI integration to correlate failures to affected layers.
 */
export const FILE_PATH_TO_LAYER: Record<string, ArchitectureLayerId> = {
  'src/data/agentOrchestration': 'agent_orchestration',
  'src/data/agentControlPlane': 'agent_orchestration',
  'supabase/migrations/': 'master_data',
  'src/lib/featureFlags': 'runtime_operator',
  'src/data/accessControl': 'governance_authoring',
  'src/data/workspaceAudience': 'governance_authoring',
  'docs/': 'external_brain',
  '.github/': 'master_data',
  'e2e/': 'quality_evidence',
  'src/components/tabs/': 'runtime_operator',
  'src/features/governance/': 'governance_authoring',
  'src/features/ops/': 'franchise_execution',
  'src/features/security/': 'governance_authoring',
};

/**
 * Resolves the architecture layer a file belongs to based on longest-prefix-match.
 *
 * Algorithm:
 * 1. Sort mapping entries by prefix length descending
 * 2. Return the layer for the first (longest) matching prefix
 * 3. Return null if no prefix matches
 *
 * This ensures more specific paths (e.g., 'src/features/governance/')
 * take precedence over less specific paths (e.g., 'src/').
 *
 * @param filePath - The file path to resolve
 * @param mapping - The prefix-to-layer mapping configuration
 * @returns The matching ArchitectureLayerId or null if no match
 */
export function resolveLayerFromFilePath(
  filePath: string,
  mapping: Record<string, ArchitectureLayerId>
): ArchitectureLayerId | null {
  // Sort entries by prefix length descending for longest-prefix-match
  const sortedEntries = Object.entries(mapping).sort(
    (a, b) => b[0].length - a[0].length
  );

  for (const [prefix, layer] of sortedEntries) {
    if (filePath.startsWith(prefix) || filePath.includes(prefix)) {
      return layer;
    }
  }

  return null;
}
