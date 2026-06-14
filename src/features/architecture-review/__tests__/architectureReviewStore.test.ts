// src/features/architecture-review/__tests__/architectureReviewStore.test.ts
// Unit tests for Architecture Review store thunks and reducers
// Validates: Requirements 1.1, 1.4, 6.5

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import reducer, {
  initialState,
  resetState,
  loadLayerHealth,
  loadDriftReport,
  loadAuthCoverage,
  loadPromotionBoundary,
  loadReleaseReadiness,
  loadWorkflowMetrics,
  loadSiteCompliance,
  runConsistencyValidation,
  loadCIStatus,
  loadMigrationStatus,
  selectLayerHealth,
  selectDriftReport,
  selectAuthCoverage,
  selectPromotionBoundary,
  selectReleaseReadiness,
  selectWorkflowMetrics,
  selectWorkflowFailures,
  selectSiteCompliance,
  selectConsistencyResults,
  selectCIStatus,
  selectMigrationStatus,
  selectIsLoading,
  selectError,
  selectLastRefreshedAt,
} from '../architectureReviewStore';
import type { ArchitectureReviewBackend } from '../architectureReviewBackend';
import type {
  LayerHealth,
  DriftReport,
  AuthCoverageReport,
  PromotionBoundarySnapshot,
  ReleaseReadinessReport,
  AgentWorkflowMetrics,
  WorkflowFailureDetail,
  SiteComplianceScore,
  ConsistencyRuleResult,
  CIPipelineStatus,
  MigrationEnvironmentStatus,
} from '../types';

// ===== Mock Backend =====

vi.mock('../architectureReviewBackend', () => {
  const mockBackend: ArchitectureReviewBackend = {
    loadLayerHealthSnapshot: vi.fn(),
    runDriftDetection: vi.fn(),
    runAuthCoverageAnalysis: vi.fn(),
    loadPromotionBoundarySnapshot: vi.fn(),
    loadReleaseReadinessReports: vi.fn(),
    loadWorkflowMetrics: vi.fn(),
    loadWorkflowFailures: vi.fn(),
    loadSiteCompliance: vi.fn(),
    runConsistencyValidation: vi.fn(),
    loadCIStatus: vi.fn(),
    loadMigrationEnvironmentStatus: vi.fn(),
  };
  return { architectureReviewBackend: mockBackend };
});

// Import after mock setup
import { architectureReviewBackend } from '../architectureReviewBackend';

const mockBackend = architectureReviewBackend as unknown as {
  [K in keyof ArchitectureReviewBackend]: ReturnType<typeof vi.fn>;
};

// ===== Test Helpers =====

function createTestStore() {
  return configureStore({
    reducer: { architectureReview: reducer },
  });
}

type TestStore = ReturnType<typeof createTestStore>;

// ===== Test Data Fixtures =====

const mockLayerHealth: LayerHealth[] = [
  {
    layerId: 'governance_authoring',
    status: 'healthy',
    signals: {
      rlsCoveragePercent: 95,
      agentWorkflowFailureRate: 2,
      releaseProjectionDaysSinceUpdate: 1,
      schemaMigrationDelta: 0,
    },
    lastCheckedAt: '2024-01-15T10:00:00Z',
  },
];

const mockDriftReport: DriftReport = {
  findings: [
    {
      sourceLayer: 'knowledge_package',
      targetLayer: 'review_approval',
      entityId: 'entity-1',
      driftType: 'missing_in_target',
      severity: 'warning',
      description: 'Entity missing in target layer',
    },
  ],
  analyzedAt: '2024-01-15T10:00:00Z',
  skippedLayers: [],
};

const mockAuthCoverage: AuthCoverageReport = {
  analyzedAt: '2024-01-15T10:00:00Z',
  totalTableCount: 20,
  totalRpcCount: 15,
  unguardedTables: [],
  unguardedRpcs: [],
  uncoveredRoleTableCombinations: [],
  criticalGaps: [],
  allowlistedTables: [],
};

const mockPromotionBoundary: PromotionBoundarySnapshot = {
  statusCounts: { proposed: 3, attached: 2, approved: 5, rejected: 1, superseded: 0, emitted: 4 },
  artifacts: [],
  timeToPromotion: [{ artifactType: 'knowledge_package', averageHours: 48, sampleCount: 10 }],
};

const mockReleaseReadiness: ReleaseReadinessReport[] = [
  {
    projectionId: 'proj-1',
    runtimeKey: 'runtime-a',
    releaseStatus: 'active',
    overallScore: 85,
    recommendation: 'go',
    layers: [],
    prerequisites: [{ name: 'migrations', passed: true, detail: 'All applied' }],
    isIncomplete: false,
  },
];

const mockWorkflowMetrics: AgentWorkflowMetrics[] = [
  {
    agentKey: 'review-agent',
    averageRunDurationMinutes: 5.2,
    handoffAcceptanceRate: 92,
    failureRate: 3,
    humanEscalationRate: 8,
    bottleneckedRunCount: 2,
    artifactPromotionSuccessRate: 88,
  },
];

const mockWorkflowFailures: WorkflowFailureDetail[] = [
  {
    workflowId: 'wf-1',
    failedAgentKey: 'review-agent',
    runSequence: 3,
    errorSummary: 'Timeout exceeded',
    handoffChain: [{ source: 'orchestrator', target: 'review-agent' }],
  },
];

const mockSiteCompliance: SiteComplianceScore[] = [
  {
    siteCode: 'SITE-01',
    overallScore: 78,
    dimensions: {
      overrideHealth: 85,
      trainingCompletion: 90,
      certificationValidity: 65,
      dispatchCompliance: 72,
    },
    expiredActiveOverrides: 2,
    expiredActiveCertifications: 1,
    hasWarning: true,
  },
];

const mockConsistencyResults: ConsistencyRuleResult[] = [
  {
    ruleId: 'builtin-knowledge-lifecycle-vs-review',
    result: 'pass',
    severity: 'error',
    affectedEntities: [],
    mismatchDescription: null,
    errorDetail: null,
  },
];

const mockCIStatus: CIPipelineStatus = {
  workflowName: 'CI Main',
  branch: 'main',
  buildStatus: 'pass',
  typeCheckStatus: 'pass',
  unitTestPassRate: 98.5,
  e2eResults: [{ domain: 'auth', passCount: 10, failCount: 0, skipCount: 1 }],
  runTimestamp: '2024-01-15T10:00:00Z',
};

const mockMigrationStatus: MigrationEnvironmentStatus[] = [
  {
    environment: 'local',
    appliedMigrations: ['001_init', '002_rls'],
    missingFromHigher: [],
    hasDrift: false,
  },
  {
    environment: 'staging',
    appliedMigrations: ['001_init', '002_rls'],
    missingFromHigher: [],
    hasDrift: false,
  },
];

// ===== Tests =====

describe('architectureReviewStore', () => {
  let store: TestStore;

  beforeEach(() => {
    store = createTestStore();
    vi.clearAllMocks();
  });

  // --- resetState reducer ---
  describe('resetState reducer', () => {
    it('resets state back to initialState', () => {
      // First populate some data
      mockBackend.loadLayerHealthSnapshot.mockResolvedValue(mockLayerHealth);
      return store.dispatch(loadLayerHealth()).then(() => {
        expect(store.getState().architectureReview.layerHealth).toHaveLength(1);
        store.dispatch(resetState());
        expect(store.getState().architectureReview).toEqual(initialState);
      });
    });
  });

  // --- loadLayerHealth thunk (Req 1.1) ---
  describe('loadLayerHealth', () => {
    it('sets loading=true and clears error on pending', () => {
      // Never resolves to catch pending state
      mockBackend.loadLayerHealthSnapshot.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadLayerHealth());

      const state = store.getState().architectureReview;
      expect(state.loading['layerHealth']).toBe(true);
      expect(state.errors['layerHealth']).toBeNull();
    });

    it('stores data, sets loading=false, and records lastRefreshedAt on fulfilled', async () => {
      mockBackend.loadLayerHealthSnapshot.mockResolvedValue(mockLayerHealth);

      await store.dispatch(loadLayerHealth());

      const state = store.getState().architectureReview;
      expect(state.layerHealth).toEqual(mockLayerHealth);
      expect(state.loading['layerHealth']).toBe(false);
      expect(state.lastRefreshedAt['layerHealth']).toBeDefined();
      expect(state.errors['layerHealth']).toBeNull();
    });

    it('sets error and loading=false on rejected (Req 1.4)', async () => {
      mockBackend.loadLayerHealthSnapshot.mockRejectedValue(new Error('Network timeout'));

      await store.dispatch(loadLayerHealth());

      const state = store.getState().architectureReview;
      expect(state.loading['layerHealth']).toBe(false);
      expect(state.errors['layerHealth']).toBe('Network timeout');
    });
  });

  // --- loadDriftReport thunk ---
  describe('loadDriftReport', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.runDriftDetection.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadDriftReport());

      const state = store.getState().architectureReview;
      expect(state.loading['driftReport']).toBe(true);
      expect(state.errors['driftReport']).toBeNull();
    });

    it('stores drift report on fulfilled', async () => {
      mockBackend.runDriftDetection.mockResolvedValue(mockDriftReport);

      await store.dispatch(loadDriftReport());

      const state = store.getState().architectureReview;
      expect(state.driftReport).toEqual(mockDriftReport);
      expect(state.loading['driftReport']).toBe(false);
      expect(state.lastRefreshedAt['driftReport']).toBeDefined();
    });

    it('sets error on rejected', async () => {
      mockBackend.runDriftDetection.mockRejectedValue(new Error('Drift analysis failed'));

      await store.dispatch(loadDriftReport());

      const state = store.getState().architectureReview;
      expect(state.loading['driftReport']).toBe(false);
      expect(state.errors['driftReport']).toBe('Drift analysis failed');
    });
  });

  // --- loadAuthCoverage thunk ---
  describe('loadAuthCoverage', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.runAuthCoverageAnalysis.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadAuthCoverage());

      const state = store.getState().architectureReview;
      expect(state.loading['authCoverage']).toBe(true);
      expect(state.errors['authCoverage']).toBeNull();
    });

    it('stores auth coverage on fulfilled', async () => {
      mockBackend.runAuthCoverageAnalysis.mockResolvedValue(mockAuthCoverage);

      await store.dispatch(loadAuthCoverage());

      const state = store.getState().architectureReview;
      expect(state.authCoverage).toEqual(mockAuthCoverage);
      expect(state.loading['authCoverage']).toBe(false);
      expect(state.lastRefreshedAt['authCoverage']).toBeDefined();
    });

    it('sets error on rejected', async () => {
      mockBackend.runAuthCoverageAnalysis.mockRejectedValue(new Error('Auth scan error'));

      await store.dispatch(loadAuthCoverage());

      const state = store.getState().architectureReview;
      expect(state.loading['authCoverage']).toBe(false);
      expect(state.errors['authCoverage']).toBe('Auth scan error');
    });
  });

  // --- loadPromotionBoundary thunk ---
  describe('loadPromotionBoundary', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.loadPromotionBoundarySnapshot.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadPromotionBoundary());

      const state = store.getState().architectureReview;
      expect(state.loading['promotionBoundary']).toBe(true);
      expect(state.errors['promotionBoundary']).toBeNull();
    });

    it('stores promotion boundary data on fulfilled', async () => {
      mockBackend.loadPromotionBoundarySnapshot.mockResolvedValue(mockPromotionBoundary);

      await store.dispatch(loadPromotionBoundary());

      const state = store.getState().architectureReview;
      expect(state.promotionBoundary).toEqual(mockPromotionBoundary);
      expect(state.loading['promotionBoundary']).toBe(false);
      expect(state.lastRefreshedAt['promotionBoundary']).toBeDefined();
    });

    it('sets error on rejected', async () => {
      mockBackend.loadPromotionBoundarySnapshot.mockRejectedValue(new Error('Promotion fetch failed'));

      await store.dispatch(loadPromotionBoundary());

      const state = store.getState().architectureReview;
      expect(state.loading['promotionBoundary']).toBe(false);
      expect(state.errors['promotionBoundary']).toBe('Promotion fetch failed');
    });
  });

  // --- loadReleaseReadiness thunk (Req 6.5) ---
  describe('loadReleaseReadiness', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.loadReleaseReadinessReports.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadReleaseReadiness());

      const state = store.getState().architectureReview;
      expect(state.loading['releaseReadiness']).toBe(true);
      expect(state.errors['releaseReadiness']).toBeNull();
    });

    it('stores release readiness reports on fulfilled', async () => {
      mockBackend.loadReleaseReadinessReports.mockResolvedValue(mockReleaseReadiness);

      await store.dispatch(loadReleaseReadiness());

      const state = store.getState().architectureReview;
      expect(state.releaseReadiness).toEqual(mockReleaseReadiness);
      expect(state.loading['releaseReadiness']).toBe(false);
      expect(state.lastRefreshedAt['releaseReadiness']).toBeDefined();
    });

    it('handles incomplete release readiness report (Req 6.5 - staleness)', async () => {
      const incompleteReport: ReleaseReadinessReport[] = [
        {
          projectionId: 'proj-stale',
          runtimeKey: 'runtime-b',
          releaseStatus: 'stale',
          overallScore: 45,
          recommendation: 'no-go',
          layers: [],
          prerequisites: [{ name: 'migrations', passed: false, detail: 'Pending 3 migrations' }],
          isIncomplete: true,
        },
      ];
      mockBackend.loadReleaseReadinessReports.mockResolvedValue(incompleteReport);

      await store.dispatch(loadReleaseReadiness());

      const state = store.getState().architectureReview;
      expect(state.releaseReadiness[0].isIncomplete).toBe(true);
      expect(state.releaseReadiness[0].recommendation).toBe('no-go');
    });

    it('sets error on rejected (Req 1.4 - graceful error handling)', async () => {
      mockBackend.loadReleaseReadinessReports.mockRejectedValue(new Error('Release check timed out'));

      await store.dispatch(loadReleaseReadiness());

      const state = store.getState().architectureReview;
      expect(state.loading['releaseReadiness']).toBe(false);
      expect(state.errors['releaseReadiness']).toBe('Release check timed out');
    });
  });

  // --- loadWorkflowMetrics thunk ---
  describe('loadWorkflowMetrics', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.loadWorkflowMetrics.mockReturnValue(new Promise(() => {}));
      mockBackend.loadWorkflowFailures.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadWorkflowMetrics());

      const state = store.getState().architectureReview;
      expect(state.loading['workflowMetrics']).toBe(true);
      expect(state.errors['workflowMetrics']).toBeNull();
    });

    it('stores metrics and failures separately on fulfilled', async () => {
      mockBackend.loadWorkflowMetrics.mockResolvedValue(mockWorkflowMetrics);
      mockBackend.loadWorkflowFailures.mockResolvedValue(mockWorkflowFailures);

      await store.dispatch(loadWorkflowMetrics());

      const state = store.getState().architectureReview;
      expect(state.workflowMetrics).toEqual(mockWorkflowMetrics);
      expect(state.workflowFailures).toEqual(mockWorkflowFailures);
      expect(state.loading['workflowMetrics']).toBe(false);
      expect(state.lastRefreshedAt['workflowMetrics']).toBeDefined();
    });

    it('sets error on rejected', async () => {
      mockBackend.loadWorkflowMetrics.mockRejectedValue(new Error('Workflow fetch error'));

      await store.dispatch(loadWorkflowMetrics());

      const state = store.getState().architectureReview;
      expect(state.loading['workflowMetrics']).toBe(false);
      expect(state.errors['workflowMetrics']).toBe('Workflow fetch error');
    });
  });

  // --- loadSiteCompliance thunk ---
  describe('loadSiteCompliance', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.loadSiteCompliance.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadSiteCompliance());

      const state = store.getState().architectureReview;
      expect(state.loading['siteCompliance']).toBe(true);
      expect(state.errors['siteCompliance']).toBeNull();
    });

    it('stores compliance data on fulfilled', async () => {
      mockBackend.loadSiteCompliance.mockResolvedValue(mockSiteCompliance);

      await store.dispatch(loadSiteCompliance());

      const state = store.getState().architectureReview;
      expect(state.siteCompliance).toEqual(mockSiteCompliance);
      expect(state.loading['siteCompliance']).toBe(false);
      expect(state.lastRefreshedAt['siteCompliance']).toBeDefined();
    });

    it('accepts optional siteCodes argument', async () => {
      mockBackend.loadSiteCompliance.mockResolvedValue(mockSiteCompliance);

      await store.dispatch(loadSiteCompliance({ siteCodes: ['SITE-01'] }));

      expect(mockBackend.loadSiteCompliance).toHaveBeenCalledWith(['SITE-01']);
    });

    it('passes null when no siteCodes provided', async () => {
      mockBackend.loadSiteCompliance.mockResolvedValue(mockSiteCompliance);

      await store.dispatch(loadSiteCompliance());

      expect(mockBackend.loadSiteCompliance).toHaveBeenCalledWith(null);
    });

    it('sets error on rejected', async () => {
      mockBackend.loadSiteCompliance.mockRejectedValue(new Error('Compliance unavailable'));

      await store.dispatch(loadSiteCompliance());

      const state = store.getState().architectureReview;
      expect(state.loading['siteCompliance']).toBe(false);
      expect(state.errors['siteCompliance']).toBe('Compliance unavailable');
    });
  });

  // --- runConsistencyValidation thunk ---
  describe('runConsistencyValidation', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.runConsistencyValidation.mockReturnValue(new Promise(() => {}));
      store.dispatch(runConsistencyValidation());

      const state = store.getState().architectureReview;
      expect(state.loading['consistencyResults']).toBe(true);
      expect(state.errors['consistencyResults']).toBeNull();
    });

    it('stores consistency results on fulfilled', async () => {
      mockBackend.runConsistencyValidation.mockResolvedValue(mockConsistencyResults);

      await store.dispatch(runConsistencyValidation());

      const state = store.getState().architectureReview;
      expect(state.consistencyResults).toEqual(mockConsistencyResults);
      expect(state.loading['consistencyResults']).toBe(false);
      expect(state.lastRefreshedAt['consistencyResults']).toBeDefined();
    });

    it('uses BUILT_IN_CONSISTENCY_RULES by default', async () => {
      mockBackend.runConsistencyValidation.mockResolvedValue(mockConsistencyResults);

      await store.dispatch(runConsistencyValidation());

      // The thunk should call with BUILT_IN_CONSISTENCY_RULES (4 rules)
      expect(mockBackend.runConsistencyValidation).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'builtin-knowledge-lifecycle-vs-review' }),
        ]),
      );
    });

    it('sets error on rejected', async () => {
      mockBackend.runConsistencyValidation.mockRejectedValue(new Error('Validation failed'));

      await store.dispatch(runConsistencyValidation());

      const state = store.getState().architectureReview;
      expect(state.loading['consistencyResults']).toBe(false);
      expect(state.errors['consistencyResults']).toBe('Validation failed');
    });
  });

  // --- loadCIStatus thunk ---
  describe('loadCIStatus', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.loadCIStatus.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadCIStatus());

      const state = store.getState().architectureReview;
      expect(state.loading['ciStatus']).toBe(true);
      expect(state.errors['ciStatus']).toBeNull();
    });

    it('stores CI status on fulfilled', async () => {
      mockBackend.loadCIStatus.mockResolvedValue(mockCIStatus);

      await store.dispatch(loadCIStatus());

      const state = store.getState().architectureReview;
      expect(state.ciStatus).toEqual(mockCIStatus);
      expect(state.loading['ciStatus']).toBe(false);
      expect(state.lastRefreshedAt['ciStatus']).toBeDefined();
    });

    it('handles null CI status (no CI data available)', async () => {
      mockBackend.loadCIStatus.mockResolvedValue(null);

      await store.dispatch(loadCIStatus());

      const state = store.getState().architectureReview;
      expect(state.ciStatus).toBeNull();
      expect(state.loading['ciStatus']).toBe(false);
      expect(state.lastRefreshedAt['ciStatus']).toBeDefined();
    });

    it('sets error on rejected', async () => {
      mockBackend.loadCIStatus.mockRejectedValue(new Error('CI service down'));

      await store.dispatch(loadCIStatus());

      const state = store.getState().architectureReview;
      expect(state.loading['ciStatus']).toBe(false);
      expect(state.errors['ciStatus']).toBe('CI service down');
    });
  });

  // --- loadMigrationStatus thunk ---
  describe('loadMigrationStatus', () => {
    it('sets loading=true and clears error on pending', () => {
      mockBackend.loadMigrationEnvironmentStatus.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadMigrationStatus());

      const state = store.getState().architectureReview;
      expect(state.loading['migrationStatus']).toBe(true);
      expect(state.errors['migrationStatus']).toBeNull();
    });

    it('stores migration status on fulfilled', async () => {
      mockBackend.loadMigrationEnvironmentStatus.mockResolvedValue(mockMigrationStatus);

      await store.dispatch(loadMigrationStatus());

      const state = store.getState().architectureReview;
      expect(state.migrationStatus).toEqual(mockMigrationStatus);
      expect(state.loading['migrationStatus']).toBe(false);
      expect(state.lastRefreshedAt['migrationStatus']).toBeDefined();
    });

    it('sets error on rejected', async () => {
      mockBackend.loadMigrationEnvironmentStatus.mockRejectedValue(new Error('Migration check failed'));

      await store.dispatch(loadMigrationStatus());

      const state = store.getState().architectureReview;
      expect(state.loading['migrationStatus']).toBe(false);
      expect(state.errors['migrationStatus']).toBe('Migration check failed');
    });
  });

  // --- Selectors ---
  describe('selectors', () => {
    it('selectLayerHealth returns layer health data', async () => {
      mockBackend.loadLayerHealthSnapshot.mockResolvedValue(mockLayerHealth);
      await store.dispatch(loadLayerHealth());

      expect(selectLayerHealth(store.getState())).toEqual(mockLayerHealth);
    });

    it('selectDriftReport returns drift report', async () => {
      mockBackend.runDriftDetection.mockResolvedValue(mockDriftReport);
      await store.dispatch(loadDriftReport());

      expect(selectDriftReport(store.getState())).toEqual(mockDriftReport);
    });

    it('selectAuthCoverage returns auth coverage report', async () => {
      mockBackend.runAuthCoverageAnalysis.mockResolvedValue(mockAuthCoverage);
      await store.dispatch(loadAuthCoverage());

      expect(selectAuthCoverage(store.getState())).toEqual(mockAuthCoverage);
    });

    it('selectPromotionBoundary returns promotion boundary', async () => {
      mockBackend.loadPromotionBoundarySnapshot.mockResolvedValue(mockPromotionBoundary);
      await store.dispatch(loadPromotionBoundary());

      expect(selectPromotionBoundary(store.getState())).toEqual(mockPromotionBoundary);
    });

    it('selectReleaseReadiness returns release readiness reports', async () => {
      mockBackend.loadReleaseReadinessReports.mockResolvedValue(mockReleaseReadiness);
      await store.dispatch(loadReleaseReadiness());

      expect(selectReleaseReadiness(store.getState())).toEqual(mockReleaseReadiness);
    });

    it('selectWorkflowMetrics returns workflow metrics', async () => {
      mockBackend.loadWorkflowMetrics.mockResolvedValue(mockWorkflowMetrics);
      mockBackend.loadWorkflowFailures.mockResolvedValue(mockWorkflowFailures);
      await store.dispatch(loadWorkflowMetrics());

      expect(selectWorkflowMetrics(store.getState())).toEqual(mockWorkflowMetrics);
    });

    it('selectWorkflowFailures returns workflow failures', async () => {
      mockBackend.loadWorkflowMetrics.mockResolvedValue(mockWorkflowMetrics);
      mockBackend.loadWorkflowFailures.mockResolvedValue(mockWorkflowFailures);
      await store.dispatch(loadWorkflowMetrics());

      expect(selectWorkflowFailures(store.getState())).toEqual(mockWorkflowFailures);
    });

    it('selectSiteCompliance returns site compliance scores', async () => {
      mockBackend.loadSiteCompliance.mockResolvedValue(mockSiteCompliance);
      await store.dispatch(loadSiteCompliance());

      expect(selectSiteCompliance(store.getState())).toEqual(mockSiteCompliance);
    });

    it('selectConsistencyResults returns consistency results', async () => {
      mockBackend.runConsistencyValidation.mockResolvedValue(mockConsistencyResults);
      await store.dispatch(runConsistencyValidation());

      expect(selectConsistencyResults(store.getState())).toEqual(mockConsistencyResults);
    });

    it('selectCIStatus returns CI status', async () => {
      mockBackend.loadCIStatus.mockResolvedValue(mockCIStatus);
      await store.dispatch(loadCIStatus());

      expect(selectCIStatus(store.getState())).toEqual(mockCIStatus);
    });

    it('selectMigrationStatus returns migration status', async () => {
      mockBackend.loadMigrationEnvironmentStatus.mockResolvedValue(mockMigrationStatus);
      await store.dispatch(loadMigrationStatus());

      expect(selectMigrationStatus(store.getState())).toEqual(mockMigrationStatus);
    });

    it('selectIsLoading returns loading state for a key', () => {
      mockBackend.loadLayerHealthSnapshot.mockReturnValue(new Promise(() => {}));
      store.dispatch(loadLayerHealth());

      expect(selectIsLoading(store.getState(), 'layerHealth')).toBe(true);
    });

    it('selectIsLoading returns false for unknown key', () => {
      expect(selectIsLoading(store.getState(), 'unknown')).toBe(false);
    });

    it('selectError returns error for a key', async () => {
      mockBackend.loadLayerHealthSnapshot.mockRejectedValue(new Error('Connection lost'));
      await store.dispatch(loadLayerHealth());

      expect(selectError(store.getState(), 'layerHealth')).toBe('Connection lost');
    });

    it('selectError returns null for key with no error', () => {
      expect(selectError(store.getState(), 'layerHealth')).toBeNull();
    });

    it('selectLastRefreshedAt returns timestamp after successful load', async () => {
      mockBackend.loadLayerHealthSnapshot.mockResolvedValue(mockLayerHealth);
      await store.dispatch(loadLayerHealth());

      const timestamp = selectLastRefreshedAt(store.getState(), 'layerHealth');
      expect(timestamp).toBeDefined();
      // Verify it is a valid ISO string
      expect(new Date(timestamp!).toISOString()).toBe(timestamp);
    });

    it('selectLastRefreshedAt returns undefined for never-loaded key', () => {
      expect(selectLastRefreshedAt(store.getState(), 'layerHealth')).toBeUndefined();
    });
  });

  // --- Error does not clear cached data (Req 1.4) ---
  describe('error handling preserves previous data (Req 1.4)', () => {
    it('a rejected thunk does not clear previously loaded data', async () => {
      // First load successfully
      mockBackend.loadLayerHealthSnapshot.mockResolvedValue(mockLayerHealth);
      await store.dispatch(loadLayerHealth());
      expect(store.getState().architectureReview.layerHealth).toEqual(mockLayerHealth);

      // Then fail on reload
      mockBackend.loadLayerHealthSnapshot.mockRejectedValue(new Error('Retry failed'));
      await store.dispatch(loadLayerHealth());

      // Data should still be there (not cleared by error)
      const state = store.getState().architectureReview;
      expect(state.layerHealth).toEqual(mockLayerHealth);
      expect(state.errors['layerHealth']).toBe('Retry failed');
    });
  });
});
