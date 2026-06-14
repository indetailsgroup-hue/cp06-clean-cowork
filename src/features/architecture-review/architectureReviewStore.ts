// src/features/architecture-review/architectureReviewStore.ts
// Redux Toolkit slice for the Architecture Review Dashboard state management.
// Wires async thunks to the architectureReviewBackend and transforms responses
// into display-ready state via computation functions.

import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import type {
  ArchitectureReviewState,
  LayerHealth,
  DriftReport,
  AuthCoverageReport,
  PromotionBoundarySnapshot,
  ReleaseReadinessReport,
  AgentWorkflowMetrics,
  WorkflowFailureDetail,
  SiteComplianceScore,
  ConsistencyRule,
  ConsistencyRuleResult,
  CIPipelineStatus,
  MigrationEnvironmentStatus,
} from './types';
import { architectureReviewBackend } from './architectureReviewBackend';
import { BUILT_IN_CONSISTENCY_RULES } from './consistencyRules';

// ===== Initial State =====

export const initialState: ArchitectureReviewState = {
  layerHealth: [],
  dependencyGraph: null,
  driftReport: null,
  authCoverage: null,
  promotionBoundary: null,
  releaseReadiness: [],
  workflowMetrics: [],
  workflowFailures: [],
  siteCompliance: [],
  consistencyResults: [],
  ciStatus: null,
  migrationStatus: [],
  loading: {},
  errors: {},
  lastRefreshedAt: {},
};

// ===== Async Thunks =====

/**
 * Load layer health snapshot from backend.
 * Retrieves health signals for all 10 architecture layers.
 */
export const loadLayerHealth = createAsyncThunk<
  LayerHealth[],
  void,
  { rejectValue: string }
>(
  'architectureReview/loadLayerHealth',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.loadLayerHealthSnapshot();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load layer health';
      return rejectWithValue(message);
    }
  },
);

/**
 * Run drift detection analysis.
 * Compares entities across layers and returns a drift report.
 */
export const loadDriftReport = createAsyncThunk<
  DriftReport,
  void,
  { rejectValue: string }
>(
  'architectureReview/loadDriftReport',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.runDriftDetection();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load drift report';
      return rejectWithValue(message);
    }
  },
);

/**
 * Run auth and RLS coverage analysis.
 * Introspects schema to identify unguarded tables and RPCs.
 */
export const loadAuthCoverage = createAsyncThunk<
  AuthCoverageReport,
  void,
  { rejectValue: string }
>(
  'architectureReview/loadAuthCoverage',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.runAuthCoverageAnalysis();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load auth coverage';
      return rejectWithValue(message);
    }
  },
);

/**
 * Load promotion boundary snapshot.
 * Aggregates artifact statuses and promotion paths.
 */
export const loadPromotionBoundary = createAsyncThunk<
  PromotionBoundarySnapshot,
  void,
  { rejectValue: string }
>(
  'architectureReview/loadPromotionBoundary',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.loadPromotionBoundarySnapshot();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load promotion boundary';
      return rejectWithValue(message);
    }
  },
);

/**
 * Load release readiness reports.
 * Gathers readiness signals per release projection.
 */
export const loadReleaseReadiness = createAsyncThunk<
  ReleaseReadinessReport[],
  void,
  { rejectValue: string }
>(
  'architectureReview/loadReleaseReadiness',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.loadReleaseReadinessReports();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load release readiness';
      return rejectWithValue(message);
    }
  },
);

/**
 * Load workflow metrics and failure details.
 * Retrieves agent workflow stats for the trailing 7-day window.
 */
export const loadWorkflowMetrics = createAsyncThunk<
  { metrics: AgentWorkflowMetrics[]; failures: WorkflowFailureDetail[] },
  { windowDays?: number } | void,
  { rejectValue: string }
>(
  'architectureReview/loadWorkflowMetrics',
  async (args, { rejectWithValue }) => {
    try {
      const windowDays = (args && 'windowDays' in args) ? args.windowDays ?? 7 : 7;
      const [metrics, failures] = await Promise.all([
        architectureReviewBackend.loadWorkflowMetrics(windowDays),
        architectureReviewBackend.loadWorkflowFailures(windowDays),
      ]);
      return { metrics, failures };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load workflow metrics';
      return rejectWithValue(message);
    }
  },
);

/**
 * Load site compliance scores.
 * Optionally filters by site codes for branch-level access.
 */
export const loadSiteCompliance = createAsyncThunk<
  SiteComplianceScore[],
  { siteCodes: string[] | null } | void,
  { rejectValue: string }
>(
  'architectureReview/loadSiteCompliance',
  async (args, { rejectWithValue }) => {
    try {
      const siteCodes = (args && 'siteCodes' in args) ? args.siteCodes : null;
      return await architectureReviewBackend.loadSiteCompliance(siteCodes);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load site compliance';
      return rejectWithValue(message);
    }
  },
);

/**
 * Run consistency validation rules.
 * Executes configured rules (defaults to built-in rules if none provided).
 */
export const runConsistencyValidation = createAsyncThunk<
  ConsistencyRuleResult[],
  { rules?: ConsistencyRule[] } | void,
  { rejectValue: string }
>(
  'architectureReview/runConsistencyValidation',
  async (args, { rejectWithValue }) => {
    try {
      const rules = (args && 'rules' in args && args.rules) ? args.rules : BUILT_IN_CONSISTENCY_RULES;
      return await architectureReviewBackend.runConsistencyValidation(rules);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to run consistency validation';
      return rejectWithValue(message);
    }
  },
);

/**
 * Load CI pipeline status.
 * Retrieves the latest workflow run status for the main branch.
 */
export const loadCIStatus = createAsyncThunk<
  CIPipelineStatus | null,
  void,
  { rejectValue: string }
>(
  'architectureReview/loadCIStatus',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.loadCIStatus();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load CI status';
      return rejectWithValue(message);
    }
  },
);

/**
 * Load migration environment status.
 * Compares applied migrations across local/staging/production.
 */
export const loadMigrationStatus = createAsyncThunk<
  MigrationEnvironmentStatus[],
  void,
  { rejectValue: string }
>(
  'architectureReview/loadMigrationStatus',
  async (_, { rejectWithValue }) => {
    try {
      return await architectureReviewBackend.loadMigrationEnvironmentStatus();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load migration status';
      return rejectWithValue(message);
    }
  },
);

// ===== Slice Helpers =====

function setLoading(state: ArchitectureReviewState, key: string, value: boolean) {
  state.loading[key] = value;
}

function setError(state: ArchitectureReviewState, key: string, error: string | null) {
  state.errors[key] = error;
}

function setRefreshed(state: ArchitectureReviewState, key: string) {
  state.lastRefreshedAt[key] = new Date().toISOString();
}

// ===== Slice =====

export const architectureReviewSlice = createSlice({
  name: 'architectureReview',
  initialState,
  reducers: {
    resetState: () => initialState,
  },
  extraReducers: (builder) => {
    // --- loadLayerHealth ---
    builder
      .addCase(loadLayerHealth.pending, (state) => {
        setLoading(state, 'layerHealth', true);
        setError(state, 'layerHealth', null);
      })
      .addCase(loadLayerHealth.fulfilled, (state, action) => {
        state.layerHealth = action.payload;
        setLoading(state, 'layerHealth', false);
        setRefreshed(state, 'layerHealth');
      })
      .addCase(loadLayerHealth.rejected, (state, action) => {
        setLoading(state, 'layerHealth', false);
        setError(state, 'layerHealth', action.payload ?? action.error.message ?? 'Failed to load layer health');
      });

    // --- loadDriftReport ---
    builder
      .addCase(loadDriftReport.pending, (state) => {
        setLoading(state, 'driftReport', true);
        setError(state, 'driftReport', null);
      })
      .addCase(loadDriftReport.fulfilled, (state, action) => {
        state.driftReport = action.payload;
        setLoading(state, 'driftReport', false);
        setRefreshed(state, 'driftReport');
      })
      .addCase(loadDriftReport.rejected, (state, action) => {
        setLoading(state, 'driftReport', false);
        setError(state, 'driftReport', action.payload ?? action.error.message ?? 'Failed to load drift report');
      });

    // --- loadAuthCoverage ---
    builder
      .addCase(loadAuthCoverage.pending, (state) => {
        setLoading(state, 'authCoverage', true);
        setError(state, 'authCoverage', null);
      })
      .addCase(loadAuthCoverage.fulfilled, (state, action) => {
        state.authCoverage = action.payload;
        setLoading(state, 'authCoverage', false);
        setRefreshed(state, 'authCoverage');
      })
      .addCase(loadAuthCoverage.rejected, (state, action) => {
        setLoading(state, 'authCoverage', false);
        setError(state, 'authCoverage', action.payload ?? action.error.message ?? 'Failed to load auth coverage');
      });

    // --- loadPromotionBoundary ---
    builder
      .addCase(loadPromotionBoundary.pending, (state) => {
        setLoading(state, 'promotionBoundary', true);
        setError(state, 'promotionBoundary', null);
      })
      .addCase(loadPromotionBoundary.fulfilled, (state, action) => {
        state.promotionBoundary = action.payload;
        setLoading(state, 'promotionBoundary', false);
        setRefreshed(state, 'promotionBoundary');
      })
      .addCase(loadPromotionBoundary.rejected, (state, action) => {
        setLoading(state, 'promotionBoundary', false);
        setError(state, 'promotionBoundary', action.payload ?? action.error.message ?? 'Failed to load promotion boundary');
      });

    // --- loadReleaseReadiness ---
    builder
      .addCase(loadReleaseReadiness.pending, (state) => {
        setLoading(state, 'releaseReadiness', true);
        setError(state, 'releaseReadiness', null);
      })
      .addCase(loadReleaseReadiness.fulfilled, (state, action) => {
        state.releaseReadiness = action.payload;
        setLoading(state, 'releaseReadiness', false);
        setRefreshed(state, 'releaseReadiness');
      })
      .addCase(loadReleaseReadiness.rejected, (state, action) => {
        setLoading(state, 'releaseReadiness', false);
        setError(state, 'releaseReadiness', action.payload ?? action.error.message ?? 'Failed to load release readiness');
      });

    // --- loadWorkflowMetrics ---
    builder
      .addCase(loadWorkflowMetrics.pending, (state) => {
        setLoading(state, 'workflowMetrics', true);
        setError(state, 'workflowMetrics', null);
      })
      .addCase(loadWorkflowMetrics.fulfilled, (state, action) => {
        state.workflowMetrics = action.payload.metrics;
        state.workflowFailures = action.payload.failures;
        setLoading(state, 'workflowMetrics', false);
        setRefreshed(state, 'workflowMetrics');
      })
      .addCase(loadWorkflowMetrics.rejected, (state, action) => {
        setLoading(state, 'workflowMetrics', false);
        setError(state, 'workflowMetrics', action.payload ?? action.error.message ?? 'Failed to load workflow metrics');
      });

    // --- loadSiteCompliance ---
    builder
      .addCase(loadSiteCompliance.pending, (state) => {
        setLoading(state, 'siteCompliance', true);
        setError(state, 'siteCompliance', null);
      })
      .addCase(loadSiteCompliance.fulfilled, (state, action) => {
        state.siteCompliance = action.payload;
        setLoading(state, 'siteCompliance', false);
        setRefreshed(state, 'siteCompliance');
      })
      .addCase(loadSiteCompliance.rejected, (state, action) => {
        setLoading(state, 'siteCompliance', false);
        setError(state, 'siteCompliance', action.payload ?? action.error.message ?? 'Failed to load site compliance');
      });

    // --- runConsistencyValidation ---
    builder
      .addCase(runConsistencyValidation.pending, (state) => {
        setLoading(state, 'consistencyResults', true);
        setError(state, 'consistencyResults', null);
      })
      .addCase(runConsistencyValidation.fulfilled, (state, action) => {
        state.consistencyResults = action.payload;
        setLoading(state, 'consistencyResults', false);
        setRefreshed(state, 'consistencyResults');
      })
      .addCase(runConsistencyValidation.rejected, (state, action) => {
        setLoading(state, 'consistencyResults', false);
        setError(state, 'consistencyResults', action.payload ?? action.error.message ?? 'Failed to run consistency validation');
      });

    // --- loadCIStatus ---
    builder
      .addCase(loadCIStatus.pending, (state) => {
        setLoading(state, 'ciStatus', true);
        setError(state, 'ciStatus', null);
      })
      .addCase(loadCIStatus.fulfilled, (state, action) => {
        state.ciStatus = action.payload;
        setLoading(state, 'ciStatus', false);
        setRefreshed(state, 'ciStatus');
      })
      .addCase(loadCIStatus.rejected, (state, action) => {
        setLoading(state, 'ciStatus', false);
        setError(state, 'ciStatus', action.payload ?? action.error.message ?? 'Failed to load CI status');
      });

    // --- loadMigrationStatus ---
    builder
      .addCase(loadMigrationStatus.pending, (state) => {
        setLoading(state, 'migrationStatus', true);
        setError(state, 'migrationStatus', null);
      })
      .addCase(loadMigrationStatus.fulfilled, (state, action) => {
        state.migrationStatus = action.payload;
        setLoading(state, 'migrationStatus', false);
        setRefreshed(state, 'migrationStatus');
      })
      .addCase(loadMigrationStatus.rejected, (state, action) => {
        setLoading(state, 'migrationStatus', false);
        setError(state, 'migrationStatus', action.payload ?? action.error.message ?? 'Failed to load migration status');
      });
  },
});

// ===== Actions =====

export const { resetState } = architectureReviewSlice.actions;

// ===== Selectors =====

/** Root state type expected by selectors */
interface RootState {
  architectureReview: ArchitectureReviewState;
}

/** Select the entire architecture review state */
export const selectArchitectureReview = (state: RootState): ArchitectureReviewState =>
  state.architectureReview;

/** Select layer health data */
export const selectLayerHealth = (state: RootState): LayerHealth[] =>
  state.architectureReview.layerHealth;

/** Select dependency graph */
export const selectDependencyGraph = (state: RootState) =>
  state.architectureReview.dependencyGraph;

/** Select drift report */
export const selectDriftReport = (state: RootState): DriftReport | null =>
  state.architectureReview.driftReport;

/** Select auth coverage report */
export const selectAuthCoverage = (state: RootState): AuthCoverageReport | null =>
  state.architectureReview.authCoverage;

/** Select promotion boundary snapshot */
export const selectPromotionBoundary = (state: RootState): PromotionBoundarySnapshot | null =>
  state.architectureReview.promotionBoundary;

/** Select release readiness reports */
export const selectReleaseReadiness = (state: RootState): ReleaseReadinessReport[] =>
  state.architectureReview.releaseReadiness;

/** Select workflow metrics */
export const selectWorkflowMetrics = (state: RootState): AgentWorkflowMetrics[] =>
  state.architectureReview.workflowMetrics;

/** Select workflow failure details */
export const selectWorkflowFailures = (state: RootState): WorkflowFailureDetail[] =>
  state.architectureReview.workflowFailures;

/** Select site compliance scores */
export const selectSiteCompliance = (state: RootState): SiteComplianceScore[] =>
  state.architectureReview.siteCompliance;

/** Select consistency validation results */
export const selectConsistencyResults = (state: RootState): ConsistencyRuleResult[] =>
  state.architectureReview.consistencyResults;

/** Select CI pipeline status */
export const selectCIStatus = (state: RootState): CIPipelineStatus | null =>
  state.architectureReview.ciStatus;

/** Select migration environment status */
export const selectMigrationStatus = (state: RootState): MigrationEnvironmentStatus[] =>
  state.architectureReview.migrationStatus;

/** Select loading state for a specific module */
export const selectIsLoading = (state: RootState, key: string): boolean =>
  state.architectureReview.loading[key] ?? false;

/** Select error state for a specific module */
export const selectError = (state: RootState, key: string): string | null =>
  state.architectureReview.errors[key] ?? null;

/** Select last refreshed timestamp for a specific module */
export const selectLastRefreshedAt = (state: RootState, key: string): string | undefined =>
  state.architectureReview.lastRefreshedAt[key];

/** Select all loading states */
export const selectAllLoading = (state: RootState): Record<string, boolean> =>
  state.architectureReview.loading;

/** Select all error states */
export const selectAllErrors = (state: RootState): Record<string, string | null> =>
  state.architectureReview.errors;

/** Select all lastRefreshedAt timestamps */
export const selectAllLastRefreshedAt = (state: RootState): Record<string, string> =>
  state.architectureReview.lastRefreshedAt;

// ===== Default Export =====

export default architectureReviewSlice.reducer;
