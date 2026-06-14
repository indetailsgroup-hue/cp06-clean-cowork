// src/features/architecture-review/consistencyRules.ts
// Consistency rule schemas and built-in default rules
// Validates: Requirements 9.1, 9.4, 10.3

import { z } from 'zod';

import type { ConsistencyRule } from './types';

// ===== Architecture Layer ID enum for zod validation =====

const ARCHITECTURE_LAYER_IDS = [
  'governance_authoring',
  'knowledge_package',
  'review_approval',
  'release_projection',
  'runtime_operator',
  'quality_evidence',
  'franchise_execution',
  'agent_orchestration',
  'external_brain',
  'master_data',
] as const;

// ===== Zod Schemas =====

/**
 * Schema for a single consistency rule definition.
 * Validates that all required fields are present with valid values.
 */
export const ConsistencyRuleSchema = z.object({
  id: z.string().min(1),
  sourceLayer: z.enum(ARCHITECTURE_LAYER_IDS),
  targetLayer: z.enum(ARCHITECTURE_LAYER_IDS),
  comparisonLogic: z.string().min(1),
  severity: z.enum(['error', 'warning', 'info']),
  description: z.string().min(1).max(500),
});

/**
 * Schema for a consistency rule configuration file.
 * Enforces version = 1 and a maximum of 200 rules per file.
 */
export const ConsistencyRuleFileSchema = z.object({
  version: z.literal(1),
  rules: z.array(ConsistencyRuleSchema).max(200),
});

// ===== Type Inference =====

export type ConsistencyRuleInput = z.infer<typeof ConsistencyRuleSchema>;
export type ConsistencyRuleFileInput = z.infer<typeof ConsistencyRuleFileSchema>;

// ===== Built-in Default Rules (Requirement 9.4) =====

/**
 * Built-in consistency rules that ship with the system.
 * These validate critical cross-layer relationships:
 *
 * 1. Knowledge packages lifecycle vs review tasks completion
 * 2. Release projections active count per runtime_key (must be exactly 1)
 * 3. Agent definitions is_active flag vs .github/agents/ file existence
 * 4. RPC function signatures vs docs/ documentation entries
 */
export const BUILT_IN_CONSISTENCY_RULES: ConsistencyRule[] = [
  {
    id: 'builtin-knowledge-lifecycle-vs-review',
    sourceLayer: 'knowledge_package',
    targetLayer: 'review_approval',
    comparisonLogic: 'compareKnowledgePackageLifecycleVsReviewTasks',
    severity: 'error',
    description:
      'Verifies that knowledge_packages with lifecycle_status "approved" or "released" have corresponding review_tasks with completion_status "completed". Flags packages marked as approved without a completed review.',
  },
  {
    id: 'builtin-active-projection-count',
    sourceLayer: 'release_projection',
    targetLayer: 'runtime_operator',
    comparisonLogic: 'checkActiveProjectionCountPerRuntimeKey',
    severity: 'error',
    description:
      'Validates that each runtime_key has exactly 1 release_projection with release_status = "active". Multiple active projections for the same runtime_key indicates a consistency violation.',
  },
  {
    id: 'builtin-agent-definitions-vs-files',
    sourceLayer: 'agent_orchestration',
    targetLayer: 'master_data',
    comparisonLogic: 'compareAgentDefinitionsVsAgentFiles',
    severity: 'warning',
    description:
      'Checks that each agent_definitions entry with is_active = true has a corresponding .agent.md file in .github/agents/, and that no orphan .agent.md files exist without a registry entry.',
  },
  {
    id: 'builtin-rpc-signatures-vs-docs',
    sourceLayer: 'master_data',
    targetLayer: 'external_brain',
    comparisonLogic: 'compareRpcSignaturesVsDocs',
    severity: 'info',
    description:
      'Verifies that RPC function signatures defined in supabase/migrations/ have matching documentation entries in docs/. Flags undocumented RPCs and docs referencing non-existent functions.',
  },
];
