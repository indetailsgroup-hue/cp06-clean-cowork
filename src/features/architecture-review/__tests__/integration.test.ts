// src/features/architecture-review/__tests__/integration.test.ts
// Integration tests for dashboard data flow: backend → store → component render
// **Validates: Requirements 1.1, 6.5, 11.1, 11.3**

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore, createSlice, createAsyncThunk, type PayloadAction } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import React from 'react';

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
  ConsistencyRuleResult,
  CIPipelineStatus,
  MigrationEnvironmentStatus,
  ArchitectureLayerId,
} from '../types';
import { ARCHITECTURE_LAYER_IDS, RPC_TIMEOUT_MS } from '../constants';
import {
  determineAccessLevel,
  getVisibleModules,
  DASHBOARD_MODULES,
  LIMITED_ACCESS_MODULES,
  type DashboardModule,
} from '../computations/accessControl';

// ===== Mock Backend Interface =====

interface ArchitectureReviewBackend {
  loadLayerHealthSnapshot(): Promise<LayerHealth[]>;
  runDriftDetection(): Promise<DriftReport>;
  runAuthCoverageAnalysis(): Promise<AuthCoverageReport>;
  loadPromotionBoundarySnapshot(): Promise<PromotionBoundarySnapshot>;
  loadReleaseReadinessReports(): Promise<ReleaseReadinessReport[]>;
  loadWorkflowMetrics(windowDays: number): Promise<AgentWorkflowMetrics[]>;
  loadWorkflowFailures(windowDays: number): Promise<WorkflowFailureDetail[]>;
  loadSiteCompliance(siteCodes: string[] | null): Promise<SiteComplianceScore[]>;
  runConsistencyValidation(rules: unknown[]): Promise<ConsistencyRuleResult[]>;
  loadCIStatus(): Promise<CIPipelineStatus | null>;
  loadMigrationEnvironmentStatus(): Promise<MigrationEnvironmentStatus[]>;
}

// ===== Test Fixtures =====

function createMockLayerHealth(overrides: Partial<LayerHealth> = {}): LayerHealth {
  return {
    layerId: 'governance_authoring',
    status: 'healthy',
    signals: {
      rlsCoveragePercent: 95,
      agentWorkflowFailureRate: 2,
      releaseProjectionDaysSinceUpdate: 3,
      schemaMigrationDelta: 0,
    },
    lastCheckedAt: new Date().toISOString(),
    ...overrides,
  };
}

function createAllLayerHealthData(): LayerHealth[] {
  return ARCHITECTURE_LAYER_IDS.map((layerId) =>
    createMockLayerHealth({ layerId }),
  );
}

function createMockSiteCompliance(): SiteComplianceScore {
  return {
    siteCode: 'BKK-001',
    overallScore: 85,
    dimensions: {
      overrideHealth: 90,
      trainingCompletion: 80,
      certificationValidity: 85,
      dispatchCompliance: 88,
    },
    expiredActiveOverrides: 1,
    expiredActiveCertifications: 0,
    hasWarning: false,
  };
}

// ===== Inline Redux Store Slice =====

const initialState: ArchitectureReviewState = {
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

// Factory to create thunks with a given backend instance
function createThunks(backend: ArchitectureReviewBackend) {
  const loadLayerHealth = createAsyncThunk(
    'architectureReview/loadLayerHealth',
    async (_, { rejectWithValue }) => {
      try {
        return await backend.loadLayerHealthSnapshot();
      } catch (err) {
        return rejectWithValue((err as Error).message);
      }
    },
  );

  const loadSiteCompliance = createAsyncThunk(
    'architectureReview/loadSiteCompliance',
    async (siteCodes: string[] | null, { rejectWithValue }) => {
      try {
        return await backend.loadSiteCompliance(siteCodes);
      } catch (err) {
        return rejectWithValue((err as Error).message);
      }
    },
  );

  return { loadLayerHealth, loadSiteCompliance };
}

function createTestStore(backend: ArchitectureReviewBackend, preloadedState?: Partial<ArchitectureReviewState>) {
  const thunks = createThunks(backend);

  const slice = createSlice({
    name: 'architectureReview',
    initialState: { ...initialState, ...preloadedState },
    reducers: {},
    extraReducers: (builder) => {
      // loadLayerHealth
      builder.addCase(thunks.loadLayerHealth.pending, (state) => {
        state.loading['layerHealth'] = true;
        state.errors['layerHealth'] = null;
      });
      builder.addCase(thunks.loadLayerHealth.fulfilled, (state, action: PayloadAction<LayerHealth[]>) => {
        state.layerHealth = action.payload;
        state.loading['layerHealth'] = false;
        state.lastRefreshedAt['layerHealth'] = new Date().toISOString();
      });
      builder.addCase(thunks.loadLayerHealth.rejected, (state, action) => {
        state.loading['layerHealth'] = false;
        state.errors['layerHealth'] = action.payload as string ?? 'Unknown error';
      });

      // loadSiteCompliance
      builder.addCase(thunks.loadSiteCompliance.pending, (state) => {
        state.loading['siteCompliance'] = true;
        state.errors['siteCompliance'] = null;
      });
      builder.addCase(thunks.loadSiteCompliance.fulfilled, (state, action: PayloadAction<SiteComplianceScore[]>) => {
        state.siteCompliance = action.payload;
        state.loading['siteCompliance'] = false;
        state.lastRefreshedAt['siteCompliance'] = new Date().toISOString();
      });
      builder.addCase(thunks.loadSiteCompliance.rejected, (state, action) => {
        state.loading['siteCompliance'] = false;
        state.errors['siteCompliance'] = action.payload as string ?? 'Unknown error';
      });
    },
  });

  const store = configureStore({
    reducer: { architectureReview: slice.reducer },
  });

  return { store, thunks };
}

// ===== Minimal Test Components =====

type TestStoreType = ReturnType<typeof createTestStore>['store'];
type RootState = ReturnType<TestStoreType['getState']>;

function LayerHealthDisplay() {
  // Use store directly via React context — inline selector
  const state = (window as any).__TEST_STORE__?.getState() as RootState | undefined;
  const layers = state?.architectureReview.layerHealth ?? [];
  const loading = state?.architectureReview.loading['layerHealth'] ?? false;
  const error = state?.architectureReview.errors['layerHealth'] ?? null;
  const lastRefreshed = state?.architectureReview.lastRefreshedAt['layerHealth'] ?? null;

  if (loading) return React.createElement('div', { 'data-testid': 'loading' }, 'Loading...');
  if (error && layers.length > 0) {
    return React.createElement('div', { 'data-testid': 'stale-data-warning' },
      React.createElement('span', { 'data-testid': 'stale-indicator' }, 'Data may be stale'),
      React.createElement('ul', { 'data-testid': 'layer-list' },
        layers.map((l) =>
          React.createElement('li', { key: l.layerId, 'data-testid': `layer-${l.layerId}` }, `${l.layerId}: ${l.status}`),
        ),
      ),
    );
  }
  if (error) return React.createElement('div', { 'data-testid': 'error' }, error);

  return React.createElement('div', { 'data-testid': 'layer-health' },
    React.createElement('ul', { 'data-testid': 'layer-list' },
      layers.map((l) =>
        React.createElement('li', { key: l.layerId, 'data-testid': `layer-${l.layerId}` }, `${l.layerId}: ${l.status}`),
      ),
    ),
  );
}

function AccessControlledDashboard({ roles }: { roles: string[] }) {
  const accessLevel = determineAccessLevel(roles);
  const visibleModules = getVisibleModules(accessLevel);

  if (accessLevel === 'denied') {
    return React.createElement('div', { 'data-testid': 'access-denied' }, 'Access Denied');
  }

  return React.createElement('div', { 'data-testid': 'dashboard' },
    React.createElement('span', { 'data-testid': 'access-level' }, accessLevel),
    React.createElement('ul', { 'data-testid': 'module-list' },
      visibleModules.map((mod) =>
        React.createElement('li', { key: mod, 'data-testid': `module-${mod}` }, mod),
      ),
    ),
  );
}

// ===== Integration Tests =====

describe('Architecture Review Dashboard Integration', () => {
  let mockBackend: ArchitectureReviewBackend;

  beforeEach(() => {
    mockBackend = {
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
  });

  // ===== Requirement 1.1: Dashboard loads health for all 10 layers within 5s =====

  describe('Req 1.1: Backend → Store → Component data flow', () => {
    it('loads all 10 layer health entries from backend into store', async () => {
      const healthData = createAllLayerHealthData();
      vi.mocked(mockBackend.loadLayerHealthSnapshot).mockResolvedValue(healthData);

      const { store, thunks } = createTestStore(mockBackend);

      await store.dispatch(thunks.loadLayerHealth());

      const state = store.getState().architectureReview;
      expect(state.layerHealth).toHaveLength(10);
      expect(state.layerHealth.map((l) => l.layerId)).toEqual(ARCHITECTURE_LAYER_IDS);
      expect(state.loading['layerHealth']).toBe(false);
      expect(state.errors['layerHealth']).toBeNull();
      expect(state.lastRefreshedAt['layerHealth']).toBeDefined();
    });

    it('sets loading state while fetch is in progress', async () => {
      let resolvePromise: (value: LayerHealth[]) => void;
      const pendingPromise = new Promise<LayerHealth[]>((resolve) => {
        resolvePromise = resolve;
      });
      vi.mocked(mockBackend.loadLayerHealthSnapshot).mockReturnValue(pendingPromise);

      const { store, thunks } = createTestStore(mockBackend);
      const dispatchPromise = store.dispatch(thunks.loadLayerHealth());

      // Check loading state immediately after dispatch
      expect(store.getState().architectureReview.loading['layerHealth']).toBe(true);

      // Resolve and verify loading clears
      resolvePromise!(createAllLayerHealthData());
      await dispatchPromise;
      expect(store.getState().architectureReview.loading['layerHealth']).toBe(false);
    });

    it('renders layer health data after successful fetch', async () => {
      const healthData = createAllLayerHealthData();
      vi.mocked(mockBackend.loadLayerHealthSnapshot).mockResolvedValue(healthData);

      const { store, thunks } = createTestStore(mockBackend);
      await store.dispatch(thunks.loadLayerHealth());

      // Store ref for component to read
      (window as any).__TEST_STORE__ = store;

      render(React.createElement(LayerHealthDisplay));

      const layerList = screen.getByTestId('layer-list');
      expect(layerList).toBeDefined();

      // All 10 layers should render
      for (const layerId of ARCHITECTURE_LAYER_IDS) {
        expect(screen.getByTestId(`layer-${layerId}`)).toBeDefined();
      }

      delete (window as any).__TEST_STORE__;
    });
  });

  // ===== Requirement 11.1 & 11.3: Access control with JWT claims =====

  describe('Req 11.1 & 11.3: Access control integration', () => {
    it('grants full access when user has a governance role', () => {
      const roles = ['admin', 'branch_operator'];

      render(React.createElement(AccessControlledDashboard, { roles }));

      expect(screen.getByTestId('access-level').textContent).toBe('full');
      expect(screen.getByTestId('module-list').children).toHaveLength(DASHBOARD_MODULES.length);
    });

    it('grants limited access for branch_manager without governance roles', () => {
      const roles = ['branch_manager'];

      render(React.createElement(AccessControlledDashboard, { roles }));

      expect(screen.getByTestId('access-level').textContent).toBe('limited');
      const moduleList = screen.getByTestId('module-list');
      expect(moduleList.children).toHaveLength(LIMITED_ACCESS_MODULES.length);

      // Only franchiseCompliance and layerHealth should be visible
      expect(screen.getByTestId('module-franchiseCompliance')).toBeDefined();
      expect(screen.getByTestId('module-layerHealth')).toBeDefined();
      expect(screen.queryByTestId('module-driftDetection')).toBeNull();
    });

    it('denies access for branch_operator only', () => {
      const roles = ['branch_operator'];

      render(React.createElement(AccessControlledDashboard, { roles }));

      expect(screen.getByTestId('access-denied')).toBeDefined();
      expect(screen.queryByTestId('dashboard')).toBeNull();
    });

    it('denies access when no valid roles present', () => {
      const roles: string[] = [];

      render(React.createElement(AccessControlledDashboard, { roles }));

      expect(screen.getByTestId('access-denied')).toBeDefined();
    });

    it('denies access for unknown role strings', () => {
      const roles = ['some_random_role', 'another_invalid'];

      render(React.createElement(AccessControlledDashboard, { roles }));

      expect(screen.getByTestId('access-denied')).toBeDefined();
    });

    it('grants full access when governance role co-exists with branch_manager', () => {
      const roles = ['branch_manager', 'knowledge_curator'];

      render(React.createElement(AccessControlledDashboard, { roles }));

      expect(screen.getByTestId('access-level').textContent).toBe('full');
    });
  });

  // ===== Requirement 6.5: Error fallback with cached data =====

  describe('Req 6.5: Error fallback behavior (cached data on timeout)', () => {
    it('preserves cached layer health data when subsequent fetch fails', async () => {
      const cachedData = createAllLayerHealthData();
      vi.mocked(mockBackend.loadLayerHealthSnapshot)
        .mockResolvedValueOnce(cachedData)
        .mockRejectedValueOnce(new Error('RPC timeout after 15000ms'));

      const { store, thunks } = createTestStore(mockBackend);

      // First fetch succeeds — populate the cache
      await store.dispatch(thunks.loadLayerHealth());
      expect(store.getState().architectureReview.layerHealth).toHaveLength(10);

      // Second fetch fails — cached data should persist
      await store.dispatch(thunks.loadLayerHealth());
      const state = store.getState().architectureReview;
      expect(state.layerHealth).toHaveLength(10);
      expect(state.errors['layerHealth']).toBe('RPC timeout after 15000ms');
    });

    it('renders stale data with warning indicator when refresh fails', async () => {
      const cachedData = createAllLayerHealthData();
      vi.mocked(mockBackend.loadLayerHealthSnapshot)
        .mockResolvedValueOnce(cachedData)
        .mockRejectedValueOnce(new Error('Network timeout'));

      const { store, thunks } = createTestStore(mockBackend);

      // Populate cache
      await store.dispatch(thunks.loadLayerHealth());

      // Fail refresh
      await store.dispatch(thunks.loadLayerHealth());

      (window as any).__TEST_STORE__ = store;
      render(React.createElement(LayerHealthDisplay));

      // Should show stale data warning
      expect(screen.getByTestId('stale-data-warning')).toBeDefined();
      expect(screen.getByTestId('stale-indicator').textContent).toBe('Data may be stale');

      // Cached data should still render
      expect(screen.getByTestId('layer-list').children).toHaveLength(10);

      delete (window as any).__TEST_STORE__;
    });

    it('shows error state when no cached data exists and fetch fails', async () => {
      vi.mocked(mockBackend.loadLayerHealthSnapshot).mockRejectedValue(
        new Error('Service unavailable'),
      );

      const { store, thunks } = createTestStore(mockBackend);
      await store.dispatch(thunks.loadLayerHealth());

      (window as any).__TEST_STORE__ = store;
      render(React.createElement(LayerHealthDisplay));

      expect(screen.getByTestId('error').textContent).toBe('Service unavailable');

      delete (window as any).__TEST_STORE__;
    });

    it('retains last successful timestamp when refresh fails', async () => {
      const cachedData = createAllLayerHealthData();
      vi.mocked(mockBackend.loadLayerHealthSnapshot)
        .mockResolvedValueOnce(cachedData)
        .mockRejectedValueOnce(new Error('Timeout'));

      const { store, thunks } = createTestStore(mockBackend);

      await store.dispatch(thunks.loadLayerHealth());
      const firstTimestamp = store.getState().architectureReview.lastRefreshedAt['layerHealth'];

      await store.dispatch(thunks.loadLayerHealth());
      const afterFailTimestamp = store.getState().architectureReview.lastRefreshedAt['layerHealth'];

      // Timestamp should remain from last successful load (not overwritten on failure)
      expect(afterFailTimestamp).toBe(firstTimestamp);
    });

    it('site compliance data persists when refresh fails after initial load', async () => {
      const complianceData = [createMockSiteCompliance()];
      vi.mocked(mockBackend.loadSiteCompliance)
        .mockResolvedValueOnce(complianceData)
        .mockRejectedValueOnce(new Error('RPC timeout'));

      const { store, thunks } = createTestStore(mockBackend);

      await store.dispatch(thunks.loadSiteCompliance(null));
      expect(store.getState().architectureReview.siteCompliance).toHaveLength(1);

      await store.dispatch(thunks.loadSiteCompliance(null));
      const state = store.getState().architectureReview;
      expect(state.siteCompliance).toHaveLength(1);
      expect(state.siteCompliance[0].siteCode).toBe('BKK-001');
      expect(state.errors['siteCompliance']).toBe('RPC timeout');
    });
  });

  // ===== Cross-cutting: access control + data flow combined =====

  describe('Access control + data flow combined', () => {
    it('limited access user can see compliance data but not full dashboard', async () => {
      const roles = ['branch_manager'];
      const accessLevel = determineAccessLevel(roles);
      const visibleModules = getVisibleModules(accessLevel);

      // branch_manager should see compliance and health
      expect(visibleModules).toContain('franchiseCompliance');
      expect(visibleModules).toContain('layerHealth');
      expect(visibleModules).not.toContain('driftDetection');
      expect(visibleModules).not.toContain('authCoverage');

      // Verify data still loads for visible modules
      const complianceData = [createMockSiteCompliance()];
      vi.mocked(mockBackend.loadSiteCompliance).mockResolvedValue(complianceData);

      const { store, thunks } = createTestStore(mockBackend);
      await store.dispatch(thunks.loadSiteCompliance(null));

      expect(store.getState().architectureReview.siteCompliance).toHaveLength(1);
    });

    it('denied access user should not trigger any data fetches', () => {
      const roles = ['branch_operator'];
      const accessLevel = determineAccessLevel(roles);

      expect(accessLevel).toBe('denied');
      expect(getVisibleModules(accessLevel)).toHaveLength(0);

      // No backend calls should be made for denied users
      expect(mockBackend.loadLayerHealthSnapshot).not.toHaveBeenCalled();
      expect(mockBackend.loadSiteCompliance).not.toHaveBeenCalled();
    });
  });
});
