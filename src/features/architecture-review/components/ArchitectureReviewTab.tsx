// src/features/architecture-review/components/ArchitectureReviewTab.tsx
// Root component for the System Architecture Review Dashboard tab.
// Wraps with store provider, applies access gate, sets up polling intervals.

import { useEffect, useState, useCallback } from 'react';
import {
  ArchitectureReviewStoreProvider,
  useArchReviewDispatch,
  useArchReviewSelector,
} from './ArchitectureReviewStoreProvider';
import { ArchReviewAccessGate, type ArchReviewAccessContext } from './ArchReviewAccessGate';
import type { DashboardModule } from '../computations/accessControl';
import {
  loadLayerHealth,
  loadCIStatus,
  loadDriftReport,
  loadAuthCoverage,
  loadPromotionBoundary,
  loadReleaseReadiness,
  loadWorkflowMetrics,
  loadSiteCompliance,
  loadMigrationStatus,
} from '../architectureReviewStore';
import { HEALTH_POLLING_INTERVAL_MS, CI_POLLING_INTERVAL_MS } from '../constants';
import { LayerHealthOverview } from './LayerHealthOverview';

// ===== Module Panel Placeholder =====

interface ModulePanelProps {
  moduleId: DashboardModule;
}

function ModulePanel({ moduleId }: ModulePanelProps) {
  const loading = useArchReviewSelector(
    (s) => s.architectureReview.loading[moduleId] ?? false,
  );

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label={`Module: ${moduleId}`}
    >
      <h3 className="text-sm font-medium text-gray-700 mb-2">
        {moduleId.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())}
      </h3>
      {loading ? (
        <p className="text-xs text-gray-400">Loading…</p>
      ) : (
        <p className="text-xs text-gray-400">
          Placeholder — UI component pending implementation
        </p>
      )}
    </div>
  );
}

// ===== Dashboard Content (inside store provider + access gate) =====

interface DashboardContentProps {
  accessContext: ArchReviewAccessContext;
}

/**
 * Dashboard content — dispatches data loads and sets up polling intervals.
 * Only renders modules visible to the user based on their access level.
 */
function DashboardContent({ accessContext }: DashboardContentProps) {
  const dispatch = useArchReviewDispatch();
  const { accessLevel, visibleModules } = accessContext;

  // --- Polling: health (30s) and CI (5min) ---
  useEffect(() => {
    // Initial fetch for all data relevant to the user's access level
    dispatch(loadLayerHealth());
    dispatch(loadSiteCompliance());

    // Full access users get all modules loaded
    if (accessLevel === 'full') {
      dispatch(loadCIStatus());
      dispatch(loadDriftReport());
      dispatch(loadAuthCoverage());
      dispatch(loadPromotionBoundary());
      dispatch(loadReleaseReadiness());
      dispatch(loadWorkflowMetrics());
      dispatch(loadMigrationStatus());
    }

    // Health polling — 30s (for all access levels that can see health)
    const healthTimer = setInterval(() => {
      dispatch(loadLayerHealth());
    }, HEALTH_POLLING_INTERVAL_MS);

    // CI polling — 5min (only for full access)
    let ciTimer: ReturnType<typeof setInterval> | null = null;
    if (accessLevel === 'full') {
      ciTimer = setInterval(() => {
        dispatch(loadCIStatus());
      }, CI_POLLING_INTERVAL_MS);
    }

    return () => {
      clearInterval(healthTimer);
      if (ciTimer) clearInterval(ciTimer);
    };
  }, [dispatch, accessLevel]);

  return (
    <div className="p-4 space-y-4">
      <header className="mb-4">
        <h2 className="text-lg font-semibold text-gray-800">
          System Architecture Review
        </h2>
        <p className="text-xs text-gray-500">
          Access level: {accessLevel} — {visibleModules.length} module(s) visible
        </p>
      </header>

      {/* Layer Health Overview — full-width, rendered outside the generic grid */}
      {visibleModules.includes('layerHealth') && <LayerHealthOverview />}

      {/* Generic module panels for remaining modules */}
      {visibleModules.filter((m) => m !== 'layerHealth').length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleModules
            .filter((m) => m !== 'layerHealth')
            .map((moduleId) => (
              <ModulePanel key={moduleId} moduleId={moduleId} />
            ))}
        </div>
      )}
    </div>
  );
}

// ===== Inner wrapper that connects access gate + dashboard =====

function ArchReviewDashboardWithGate() {
  // Get user roles and token expiration from auth context.
  // In production, these come from the Supabase auth session JWT.
  // For dev/test, we support injection via window global.
  const [userRoles] = useState<string[]>(() => {
    const testRoles = (window as unknown as Record<string, unknown>)
      .__ARCH_REVIEW_TEST_ROLES__;
    if (Array.isArray(testRoles)) return testRoles as string[];
    return ['central_operator']; // default for dev — full access
  });

  const [tokenExpiresAt] = useState<string | null>(() => {
    const testExpiry = (window as unknown as Record<string, unknown>)
      .__ARCH_REVIEW_TEST_TOKEN_EXPIRES_AT__;
    if (typeof testExpiry === 'string') return testExpiry;
    return null; // no expiry check in dev mode
  });

  const handleSessionExpired = useCallback(() => {
    // In production, navigate to auth page.
    // For now, log and allow the gate to display the expiry message.
    // Integration with the app router will be wired in task 18.
    console.warn('[ArchitectureReview] Session expired — redirect to auth');
  }, []);

  return (
    <ArchReviewAccessGate
      roles={userRoles}
      tokenExpiresAt={tokenExpiresAt}
      onSessionExpired={handleSessionExpired}
    >
      {(accessContext) => <DashboardContent accessContext={accessContext} />}
    </ArchReviewAccessGate>
  );
}

// ===== Exported Tab Component =====

/**
 * ArchitectureReviewTab — top-level tab component registered in navigation.
 * Wraps the dashboard content with the scoped RTK store provider and access gate.
 */
export function ArchitectureReviewTab() {
  return (
    <ArchitectureReviewStoreProvider>
      <ArchReviewDashboardWithGate />
    </ArchitectureReviewStoreProvider>
  );
}

export default ArchitectureReviewTab;
