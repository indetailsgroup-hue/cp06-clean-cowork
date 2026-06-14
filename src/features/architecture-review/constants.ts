// src/features/architecture-review/constants.ts
// Constants for the System Architecture Review Dashboard

import type { ArchitectureLayerId } from './types';

// ===== Layer IDs =====

export const ARCHITECTURE_LAYER_IDS: ArchitectureLayerId[] = [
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

// ===== Health Thresholds =====

export const HEALTH_THRESHOLDS = {
  rlsCoverage: {
    healthy: 90,   // ≥ 90% → healthy
    warning: 70,   // 70–89% → warning
    // < 70% → critical
  },
  workflowFailureRate: {
    healthy: 5,    // ≤ 5% → healthy
    warning: 15,   // 6–15% → warning
    // > 15% → critical
  },
  releaseProjectionDaysSinceUpdate: {
    healthy: 7,    // ≤ 7 days → healthy
    warning: 14,   // 8–14 days → warning
    // > 14 days → critical
  },
  schemaMigrationDelta: {
    healthy: 0,    // delta = 0 → healthy
    critical: 2,   // delta > 2 → critical
    // 1-2 → warning (implicit)
  },
} as const;

// ===== Polling Intervals =====

/** Health polling interval in milliseconds (30 seconds) */
export const HEALTH_POLLING_INTERVAL_MS = 30_000;

/** Health polling interval in seconds */
export const HEALTH_POLLING_INTERVAL_S = 30;

/** CI status polling interval in milliseconds (5 minutes) */
export const CI_POLLING_INTERVAL_MS = 300_000;

/** CI status polling interval in seconds */
export const CI_POLLING_INTERVAL_S = 300;

// ===== Canonical Roles =====

/** All canonical application roles */
export const CANONICAL_ROLES = [
  'branch_operator',
  'branch_manager',
  'central_operator',
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
  'admin',
] as const;

export type CanonicalRole = (typeof CANONICAL_ROLES)[number];

/** Governance roles that have full dashboard access */
export const GOVERNANCE_ROLES: CanonicalRole[] = [
  'central_operator',
  'knowledge_curator',
  'food_science',
  'operations',
  'finance',
  'qa_release',
  'executive_owner',
  'admin',
];

/** Branch roles with limited or no dashboard access */
export const BRANCH_ROLES: CanonicalRole[] = [
  'branch_operator',
  'branch_manager',
];

// ===== Canonical Claim Paths =====

/** JWT claim paths used for authorization checks */
export const CANONICAL_CLAIM_PATHS = [
  'app_metadata.roles',
  'app_metadata.site_codes',
  'app_metadata.capabilities',
] as const;

export type CanonicalClaimPath = (typeof CANONICAL_CLAIM_PATHS)[number];

// ===== Miscellaneous Constants =====

/** Maximum description length for drift findings */
export const MAX_DRIFT_DESCRIPTION_LENGTH = 200;

/** Maximum entities shown per dependency edge tooltip */
export const MAX_EDGE_ENTITIES = 5;

/** Maximum consistency rules per validation run */
export const MAX_CONSISTENCY_RULES = 200;

/** Per-rule timeout in milliseconds (30 seconds) */
export const CONSISTENCY_RULE_TIMEOUT_MS = 30_000;

/** RPC timeout in milliseconds (15 seconds) */
export const RPC_TIMEOUT_MS = 15_000;

/** Bottleneck threshold default in hours */
export const DEFAULT_BOTTLENECK_THRESHOLD_HOURS = 24;

/** Minimum sample count for time-to-promotion average */
export const MIN_PROMOTION_SAMPLE_COUNT = 3;

/** Time-to-promotion window in days */
export const PROMOTION_WINDOW_DAYS = 30;

/** Maximum blocking issues displayed per layer */
export const MAX_BLOCKING_ISSUES_PER_LAYER = 50;

/** Critical cap for overall readiness score when critical issues exist */
export const READINESS_CRITICAL_CAP = 70;

/** Stalled workflow threshold in minutes */
export const STALLED_WORKFLOW_THRESHOLD_MINUTES = 30;
