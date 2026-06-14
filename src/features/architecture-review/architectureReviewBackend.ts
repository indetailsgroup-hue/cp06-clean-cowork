// src/features/architecture-review/architectureReviewBackend.ts
// Backend service for the System Architecture Review Dashboard.
// Handles Supabase RPC calls with timeout, retry, and cache-fallback logic.

import { getSupabaseClient } from '../../lib/supabaseClient';
import { RPC_TIMEOUT_MS } from './constants';
import type {
  AgentWorkflowMetrics,
  AuthCoverageReport,
  CIPipelineStatus,
  ConsistencyRule,
  ConsistencyRuleResult,
  DriftReport,
  LayerHealth,
  MigrationEnvironmentStatus,
  PromotionBoundarySnapshot,
  ReleaseReadinessReport,
  SiteComplianceScore,
  WorkflowFailureDetail,
} from './types';

// ===== Types =====

type SupabaseRuntimeClient = NonNullable<ReturnType<typeof getSupabaseClient>>;

interface RpcResponse<T> {
  data: T | null;
  error: { message: string } | null;
}

/** Error thrown when an RPC call exceeds the timeout. */
class RpcTimeoutError extends Error {
  constructor(rpcName: string, timeoutMs: number) {
    super(`RPC '${rpcName}' timed out after ${timeoutMs}ms`);
    this.name = 'RpcTimeoutError';
  }
}

/** Error thrown when Supabase client is not available. */
class BackendUnavailableError extends Error {
  constructor() {
    super('Supabase client is not configured or unavailable');
    this.name = 'BackendUnavailableError';
  }
}

// ===== Constants =====

const MAX_RETRIES = 2;
const INITIAL_BACKOFF_MS = 500;

// ===== In-Memory Cache =====

interface CacheEntry<T> {
  data: T;
  timestamp: string;
}

const cache: {
  layerHealth: CacheEntry<LayerHealth[]> | null;
  driftReport: CacheEntry<DriftReport> | null;
  authCoverage: CacheEntry<AuthCoverageReport> | null;
  promotionBoundary: CacheEntry<PromotionBoundarySnapshot> | null;
  releaseReadiness: CacheEntry<ReleaseReadinessReport[]> | null;
  workflowMetrics: CacheEntry<AgentWorkflowMetrics[]> | null;
  workflowFailures: CacheEntry<WorkflowFailureDetail[]> | null;
  siteCompliance: CacheEntry<SiteComplianceScore[]> | null;
  consistencyResults: CacheEntry<ConsistencyRuleResult[]> | null;
  ciStatus: CacheEntry<CIPipelineStatus | null> | null;
  migrationStatus: CacheEntry<MigrationEnvironmentStatus[]> | null;
} = {
  layerHealth: null,
  driftReport: null,
  authCoverage: null,
  promotionBoundary: null,
  releaseReadiness: null,
  workflowMetrics: null,
  workflowFailures: null,
  siteCompliance: null,
  consistencyResults: null,
  ciStatus: null,
  migrationStatus: null,
};

// ===== Utility Functions =====

function isTransientError(error: { message: string } | null): boolean {
  if (!error) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('500') ||
    msg.includes('connection') ||
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getClient(): SupabaseRuntimeClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new BackendUnavailableError();
  }
  return client;
}

/**
 * Execute an RPC call with timeout protection.
 * Returns the raw Supabase response or throws RpcTimeoutError.
 */
async function rpcWithTimeout<T>(
  client: SupabaseRuntimeClient,
  rpcName: string,
  params?: Record<string, unknown>,
): Promise<RpcResponse<T>> {
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new RpcTimeoutError(rpcName, RPC_TIMEOUT_MS)), RPC_TIMEOUT_MS);
  });

  const rpcPromise = (async (): Promise<RpcResponse<T>> => {
    const response = params
      ? await client.rpc(rpcName, params)
      : await client.rpc(rpcName);

    return {
      data: (response.data as T | null) ?? null,
      error: response.error ? { message: response.error.message } : null,
    };
  })();

  return Promise.race([rpcPromise, timeoutPromise]);
}

/**
 * Execute an RPC call with retry logic for transient failures.
 * Retries up to MAX_RETRIES times with exponential backoff.
 */
async function rpcWithRetry<T>(
  client: SupabaseRuntimeClient,
  rpcName: string,
  params?: Record<string, unknown>,
): Promise<RpcResponse<T>> {
  let lastError: { message: string } | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await rpcWithTimeout<T>(client, rpcName, params);

      if (response.error && isTransientError(response.error)) {
        lastError = response.error;
        if (attempt < MAX_RETRIES) {
          await sleep(INITIAL_BACKOFF_MS * Math.pow(2, attempt));
          continue;
        }
        return response;
      }

      return response;
    } catch (error) {
      if (error instanceof RpcTimeoutError) {
        throw error;
      }
      // For unexpected errors (network-level), retry
      const errorMsg = error instanceof Error ? error.message : String(error);
      lastError = { message: errorMsg };
      if (attempt < MAX_RETRIES) {
        await sleep(INITIAL_BACKOFF_MS * Math.pow(2, attempt));
        continue;
      }
    }
  }

  return { data: null, error: lastError };
}

// ===== Backend Interface =====

export interface ArchitectureReviewBackend {
  loadLayerHealthSnapshot(): Promise<LayerHealth[]>;
  runDriftDetection(): Promise<DriftReport>;
  runAuthCoverageAnalysis(): Promise<AuthCoverageReport>;
  loadPromotionBoundarySnapshot(): Promise<PromotionBoundarySnapshot>;
  loadReleaseReadinessReports(): Promise<ReleaseReadinessReport[]>;
  loadWorkflowMetrics(windowDays: number): Promise<AgentWorkflowMetrics[]>;
  loadWorkflowFailures(windowDays: number): Promise<WorkflowFailureDetail[]>;
  loadSiteCompliance(siteCodes: string[] | null): Promise<SiteComplianceScore[]>;
  runConsistencyValidation(rules: ConsistencyRule[]): Promise<ConsistencyRuleResult[]>;
  loadCIStatus(): Promise<CIPipelineStatus | null>;
  loadMigrationEnvironmentStatus(): Promise<MigrationEnvironmentStatus[]>;
}

// ===== Implementation =====

function updateCache<K extends keyof typeof cache>(
  key: K,
  data: NonNullable<(typeof cache)[K]>['data'],
): void {
  (cache[key] as CacheEntry<typeof data> | null) = {
    data,
    timestamp: new Date().toISOString(),
  };
}

function getCached<K extends keyof typeof cache>(
  key: K,
): NonNullable<(typeof cache)[K]>['data'] | null {
  const entry = cache[key];
  return entry ? (entry.data as NonNullable<(typeof cache)[K]>['data']) : null;
}

export function createArchitectureReviewBackend(
  clientOverride?: SupabaseRuntimeClient | null,
): ArchitectureReviewBackend {
  function resolveClient(): SupabaseRuntimeClient {
    if (clientOverride) return clientOverride;
    return getClient();
  }

  return {
    async loadLayerHealthSnapshot(): Promise<LayerHealth[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<LayerHealth[]>(
          client,
          'get_architecture_layer_health',
        );

        if (response.error) {
          const cached = getCached('layerHealth');
          if (cached) return cached;
          throw new Error(`Failed to load layer health: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('layerHealth', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('layerHealth');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async runDriftDetection(): Promise<DriftReport> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<DriftReport>(
          client,
          'get_drift_report',
        );

        if (response.error) {
          const cached = getCached('driftReport');
          if (cached) return cached;
          throw new Error(`Failed to run drift detection: ${response.error.message}`);
        }

        const data = response.data ?? { findings: [], analyzedAt: new Date().toISOString(), skippedLayers: [] };
        updateCache('driftReport', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('driftReport');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async runAuthCoverageAnalysis(): Promise<AuthCoverageReport> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<AuthCoverageReport>(
          client,
          'get_auth_coverage_report',
        );

        if (response.error) {
          const cached = getCached('authCoverage');
          if (cached) return cached;
          throw new Error(`Failed to run auth coverage analysis: ${response.error.message}`);
        }

        const data = response.data ?? {
          analyzedAt: new Date().toISOString(),
          totalTableCount: 0,
          totalRpcCount: 0,
          unguardedTables: [],
          unguardedRpcs: [],
          uncoveredRoleTableCombinations: [],
          criticalGaps: [],
          allowlistedTables: [],
        };
        updateCache('authCoverage', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('authCoverage');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async loadPromotionBoundarySnapshot(): Promise<PromotionBoundarySnapshot> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<PromotionBoundarySnapshot>(
          client,
          'get_promotion_boundary_snapshot',
        );

        if (response.error) {
          const cached = getCached('promotionBoundary');
          if (cached) return cached;
          throw new Error(`Failed to load promotion boundary: ${response.error.message}`);
        }

        const data = response.data ?? {
          statusCounts: { proposed: 0, attached: 0, approved: 0, rejected: 0, superseded: 0, emitted: 0 },
          artifacts: [],
          timeToPromotion: [],
        };
        updateCache('promotionBoundary', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('promotionBoundary');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async loadReleaseReadinessReports(): Promise<ReleaseReadinessReport[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<ReleaseReadinessReport[]>(
          client,
          'get_release_readiness_signals',
        );

        if (response.error) {
          const cached = getCached('releaseReadiness');
          if (cached) return cached;
          throw new Error(`Failed to load release readiness: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('releaseReadiness', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('releaseReadiness');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async loadWorkflowMetrics(windowDays: number): Promise<AgentWorkflowMetrics[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<AgentWorkflowMetrics[]>(
          client,
          'get_agent_workflow_metrics',
          { window_days: windowDays },
        );

        if (response.error) {
          const cached = getCached('workflowMetrics');
          if (cached) return cached;
          throw new Error(`Failed to load workflow metrics: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('workflowMetrics', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('workflowMetrics');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async loadWorkflowFailures(windowDays: number): Promise<WorkflowFailureDetail[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<WorkflowFailureDetail[]>(
          client,
          'get_agent_workflow_metrics',
          { window_days: windowDays, failures_only: true },
        );

        if (response.error) {
          const cached = getCached('workflowFailures');
          if (cached) return cached;
          throw new Error(`Failed to load workflow failures: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('workflowFailures', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('workflowFailures');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async loadSiteCompliance(siteCodes: string[] | null): Promise<SiteComplianceScore[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<SiteComplianceScore[]>(
          client,
          'get_site_compliance_scores',
          { site_filter: siteCodes },
        );

        if (response.error) {
          const cached = getCached('siteCompliance');
          if (cached) return cached;
          throw new Error(`Failed to load site compliance: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('siteCompliance', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('siteCompliance');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async runConsistencyValidation(rules: ConsistencyRule[]): Promise<ConsistencyRuleResult[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<ConsistencyRuleResult[]>(
          client,
          'run_consistency_validation',
          { rules: JSON.parse(JSON.stringify(rules)) },
        );

        if (response.error) {
          const cached = getCached('consistencyResults');
          if (cached) return cached;
          throw new Error(`Failed to run consistency validation: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('consistencyResults', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('consistencyResults');
          if (cached) return cached;
        }
        throw error;
      }
    },

    async loadCIStatus(): Promise<CIPipelineStatus | null> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<CIPipelineStatus | null>(
          client,
          'get_ci_pipeline_status',
        );

        if (response.error) {
          const cached = getCached('ciStatus');
          if (cached !== null) return cached;
          throw new Error(`Failed to load CI status: ${response.error.message}`);
        }

        const data = response.data ?? null;
        updateCache('ciStatus', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('ciStatus');
          if (cached !== null) return cached;
        }
        throw error;
      }
    },

    async loadMigrationEnvironmentStatus(): Promise<MigrationEnvironmentStatus[]> {
      const client = resolveClient();
      try {
        const response = await rpcWithRetry<MigrationEnvironmentStatus[]>(
          client,
          'get_migration_environment_status',
        );

        if (response.error) {
          const cached = getCached('migrationStatus');
          if (cached) return cached;
          throw new Error(`Failed to load migration status: ${response.error.message}`);
        }

        const data = response.data ?? [];
        updateCache('migrationStatus', data);
        return data;
      } catch (error) {
        if (error instanceof RpcTimeoutError) {
          const cached = getCached('migrationStatus');
          if (cached) return cached;
        }
        throw error;
      }
    },
  };
}

// ===== Exported Utilities =====

/** Reset cache for testing purposes */
export function resetArchitectureReviewCache(): void {
  cache.layerHealth = null;
  cache.driftReport = null;
  cache.authCoverage = null;
  cache.promotionBoundary = null;
  cache.releaseReadiness = null;
  cache.workflowMetrics = null;
  cache.workflowFailures = null;
  cache.siteCompliance = null;
  cache.consistencyResults = null;
  cache.ciStatus = null;
  cache.migrationStatus = null;
}

/** Export error classes for external handling */
export { RpcTimeoutError, BackendUnavailableError };

/** Default singleton backend instance */
export const architectureReviewBackend: ArchitectureReviewBackend = createArchitectureReviewBackend();
