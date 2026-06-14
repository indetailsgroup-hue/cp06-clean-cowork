// src/features/architecture-review/components/CIStatusPanel.tsx
// Container panel for CI/DevOps integration status.
// Displays pipeline status, E2E test results by domain, and migration drift.
// Auto-refreshes every 5 minutes. Handles API unavailability with cached display.
// Correlates failures to affected architecture layers.
// Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6

import { useCallback, useEffect, useRef, useMemo } from 'react';
import {
  useArchReviewDispatch,
  useArchReviewSelector,
} from './ArchitectureReviewStoreProvider';
import { loadCIStatus, loadMigrationStatus } from '../architectureReviewStore';
import { CI_POLLING_INTERVAL_MS, STALLED_WORKFLOW_THRESHOLD_MINUTES } from '../constants';
import { correlateFailureToLayers } from '../computations/ciIntegration';
import { PipelineStatusCards } from './PipelineStatusCards';
import { TestResultsDomainGrid } from './TestResultsDomainGrid';
import { MigrationDriftIndicator } from './MigrationDriftIndicator';
import type { CIJobStatus } from '../types';

// ===== Helpers =====

/**
 * Determines if a workflow should be displayed as "stalled" based on its
 * run timestamp and the 30-minute threshold.
 */
function isWorkflowStalled(runTimestamp: string, status: CIJobStatus): boolean {
  if (status !== 'in_progress') return false;
  const elapsed = Date.now() - new Date(runTimestamp).getTime();
  return elapsed > STALLED_WORKFLOW_THRESHOLD_MINUTES * 60 * 1000;
}

// ===== Component =====

/**
 * CIStatusPanel — main container for the CI/DevOps integration module.
 *
 * Features:
 * - Auto-refreshes CI status and migration status every 5 minutes
 * - Displays pipeline status cards (build, typecheck, unit tests)
 * - Shows E2E test results grouped by feature domain
 * - Shows migration environment drift across local/staging/production
 * - Handles API unavailability with last-cached display + warning
 * - Displays "stalled" status for workflows > 30min
 * - Correlates failures to affected architecture layers
 */
export function CIStatusPanel() {
  const dispatch = useArchReviewDispatch();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ===== Selectors =====
  const ciStatus = useArchReviewSelector(
    (s) => s.architectureReview.ciStatus,
  );
  const migrationStatus = useArchReviewSelector(
    (s) => s.architectureReview.migrationStatus,
  );
  const isCILoading = useArchReviewSelector(
    (s) => s.architectureReview.loading['ciStatus'] ?? false,
  );
  const isMigrationLoading = useArchReviewSelector(
    (s) => s.architectureReview.loading['migrationStatus'] ?? false,
  );
  const ciError = useArchReviewSelector(
    (s) => s.architectureReview.errors['ciStatus'] ?? null,
  );
  const migrationError = useArchReviewSelector(
    (s) => s.architectureReview.errors['migrationStatus'] ?? null,
  );
  const lastCIRefreshed = useArchReviewSelector(
    (s) => s.architectureReview.lastRefreshedAt['ciStatus'] ?? null,
  );
  const lastMigrationRefreshed = useArchReviewSelector(
    (s) => s.architectureReview.lastRefreshedAt['migrationStatus'] ?? null,
  );

  // ===== Fetch functions =====
  const fetchAll = useCallback(() => {
    dispatch(loadCIStatus());
    dispatch(loadMigrationStatus());
  }, [dispatch]);

  // ===== Auto-refresh every 5 minutes =====
  useEffect(() => {
    // Initial fetch
    fetchAll();

    // Set up polling
    intervalRef.current = setInterval(fetchAll, CI_POLLING_INTERVAL_MS);

    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [fetchAll]);

  // ===== Compute stalled status display =====
  const displayPipeline = useMemo(() => {
    if (!ciStatus) return null;

    // Apply stalled detection — if build or typecheck is "in_progress" and
    // the workflow has been running for > 30 minutes, display as "stalled"
    const buildStatus: CIJobStatus = isWorkflowStalled(ciStatus.runTimestamp, ciStatus.buildStatus)
      ? 'stalled'
      : ciStatus.buildStatus;
    const typeCheckStatus: CIJobStatus = isWorkflowStalled(ciStatus.runTimestamp, ciStatus.typeCheckStatus)
      ? 'stalled'
      : ciStatus.typeCheckStatus;

    return {
      ...ciStatus,
      buildStatus,
      typeCheckStatus,
    };
  }, [ciStatus]);

  // ===== Correlate failures to layers =====
  const affectedLayers = useMemo(() => {
    if (!ciStatus) return [];
    const hasFailed = ciStatus.buildStatus === 'fail' || ciStatus.typeCheckStatus === 'fail';
    if (!hasFailed) return [];
    // Use E2E domain names as proxy for failure file paths (available context)
    // In a real integration this would use changed file paths from the commit.
    // Here we correlate using the e2e domain names mapped through the layer system.
    const failedDomains = ciStatus.e2eResults
      .filter((r) => r.failCount > 0)
      .map((r) => r.domain);
    // Map e2e domain paths to layers
    const paths = failedDomains.map((d) => `e2e/${d}`);
    return correlateFailureToLayers(paths);
  }, [ciStatus]);

  // ===== Derived state =====
  const isLoading = isCILoading || isMigrationLoading;
  const hasError = ciError !== null || migrationError !== null;
  const hasCachedData = ciStatus !== null || migrationStatus.length > 0;

  return (
    <section
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label="CI Status"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">CI / DevOps Status</h3>
          {lastCIRefreshed && (
            <p className="text-xs text-gray-400 mt-0.5">
              Last updated: {new Date(lastCIRefreshed).toLocaleString()}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={fetchAll}
          disabled={isLoading}
          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
            isLoading
              ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
              : 'bg-gray-800 text-white border-gray-800 hover:bg-gray-700'
          }`}
          aria-label="Refresh CI status"
        >
          {isLoading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {/* API unavailability warning — show cached data with warning */}
      {hasError && hasCachedData && (
        <div
          className="mb-4 rounded-md border border-yellow-200 bg-yellow-50 p-3"
          role="alert"
          aria-live="polite"
        >
          <p className="text-xs text-yellow-700 font-medium">
            Data source unreachable — showing last cached results.
          </p>
          {ciError && (
            <p className="text-xs text-yellow-600 mt-0.5">{ciError}</p>
          )}
          {migrationError && (
            <p className="text-xs text-yellow-600 mt-0.5">{migrationError}</p>
          )}
          {lastCIRefreshed && (
            <p className="text-xs text-yellow-500 mt-1">
              Last successful retrieval: {new Date(lastCIRefreshed).toLocaleString()}
            </p>
          )}
        </div>
      )}

      {/* Error state — no cached data available */}
      {hasError && !hasCachedData && (
        <div
          className="mb-4 rounded-md border border-red-200 bg-red-50 p-3"
          role="alert"
          aria-live="polite"
        >
          <p className="text-xs text-red-700">
            {ciError ?? migrationError ?? 'Failed to retrieve CI data.'}
          </p>
        </div>
      )}

      {/* Loading state — initial load */}
      {isLoading && !hasCachedData && (
        <div className="flex items-center justify-center py-8">
          <p className="text-sm text-gray-400">Loading CI pipeline status…</p>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !ciStatus && !hasError && (
        <div className="text-center py-8">
          <p className="text-sm text-gray-500">
            No CI pipeline data available.
          </p>
        </div>
      )}

      {/* Pipeline status content */}
      {displayPipeline && (
        <div className="space-y-6">
          {/* Pipeline status cards */}
          <section>
            <h4 className="mb-2 text-xs font-medium text-gray-600">Pipeline Status</h4>
            <PipelineStatusCards
              pipeline={displayPipeline}
              affectedLayers={affectedLayers}
            />
          </section>

          {/* E2E test results by domain */}
          {displayPipeline.e2eResults.length > 0 && (
            <section>
              <h4 className="mb-2 text-xs font-medium text-gray-600">
                E2E Test Results by Domain
              </h4>
              <TestResultsDomainGrid results={displayPipeline.e2eResults} />
            </section>
          )}
        </div>
      )}

      {/* Migration drift indicator */}
      {migrationStatus.length > 0 && (
        <div className={displayPipeline ? 'mt-6' : ''}>
          <section>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-medium text-gray-600">Migration Environment Drift</h4>
              {lastMigrationRefreshed && (
                <span className="text-xs text-gray-400">
                  {new Date(lastMigrationRefreshed).toLocaleTimeString()}
                </span>
              )}
            </div>
            <MigrationDriftIndicator migrations={migrationStatus} />
          </section>
        </div>
      )}

      {/* Auto-refresh indicator */}
      <div className="mt-4 text-center">
        <p className="text-xs text-gray-300">
          Auto-refreshes every 5 minutes
        </p>
      </div>
    </section>
  );
}

export default CIStatusPanel;
