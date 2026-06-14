// src/features/architecture-review/components/DriftDetectionPanel.tsx
// Container component for drift detection. Shows drift report data from
// Redux store with a "Run Detection" button to trigger analysis.

import { useCallback } from 'react';
import {
  useArchReviewDispatch,
  useArchReviewSelector,
} from './ArchitectureReviewStoreProvider';
import { loadDriftReport } from '../architectureReviewStore';
import { DriftFindingsList } from './DriftFindingsList';

// ===== DriftDetectionPanel =====

/**
 * DriftDetectionPanel — container that displays drift detection results.
 * Reads driftReport from Redux store and provides a button to trigger detection.
 */
export function DriftDetectionPanel() {
  const dispatch = useArchReviewDispatch();

  const driftReport = useArchReviewSelector(
    (state) => state.architectureReview.driftReport,
  );
  const isLoading = useArchReviewSelector(
    (state) => state.architectureReview.loading['driftReport'] ?? false,
  );
  const error = useArchReviewSelector(
    (state) => state.architectureReview.errors['driftReport'] ?? null,
  );
  const lastRefreshed = useArchReviewSelector(
    (state) => state.architectureReview.lastRefreshedAt['driftReport'] ?? null,
  );

  const handleRunDetection = useCallback(() => {
    dispatch(loadDriftReport());
  }, [dispatch]);

  return (
    <section
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label="Drift Detection"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">Drift Detection</h3>
          {lastRefreshed && (
            <p className="text-xs text-gray-400 mt-0.5">
              Last run: {new Date(lastRefreshed).toLocaleString()}
            </p>
          )}
        </div>
        <button
          onClick={handleRunDetection}
          disabled={isLoading}
          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
            isLoading
              ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
              : 'bg-gray-800 text-white border-gray-800 hover:bg-gray-700'
          }`}
          aria-label="Run drift detection"
        >
          {isLoading ? 'Running…' : 'Run Detection'}
        </button>
      </div>

      {/* Error state */}
      {error && (
        <div
          className="mb-4 p-3 rounded-md bg-red-50 border border-red-100"
          role="alert"
          aria-live="polite"
        >
          <p className="text-xs text-red-700">{error}</p>
        </div>
      )}

      {/* Loading state */}
      {isLoading && !driftReport && (
        <div className="flex items-center justify-center py-8">
          <p className="text-sm text-gray-400">Analyzing drift across layers…</p>
        </div>
      )}

      {/* Empty state — no report yet */}
      {!isLoading && !driftReport && !error && (
        <div className="text-center py-8">
          <p className="text-sm text-gray-500">
            No drift report available. Click "Run Detection" to analyze.
          </p>
        </div>
      )}

      {/* Report content */}
      {driftReport && (
        <div className="space-y-4">
          {/* Summary stats */}
          <div className="flex gap-4 text-xs text-gray-500">
            <span>
              <strong className="text-gray-700">{driftReport.findings.length}</strong>{' '}
              finding{driftReport.findings.length !== 1 ? 's' : ''}
            </span>
            {driftReport.skippedLayers.length > 0 && (
              <span>
                <strong className="text-yellow-600">{driftReport.skippedLayers.length}</strong>{' '}
                layer{driftReport.skippedLayers.length !== 1 ? 's' : ''} skipped
              </span>
            )}
            <span>
              Analyzed at {new Date(driftReport.analyzedAt).toLocaleTimeString()}
            </span>
          </div>

          {/* Skipped layers warning */}
          {driftReport.skippedLayers.length > 0 && (
            <div
              className="p-2 rounded-md bg-yellow-50 border border-yellow-100"
              role="status"
              aria-label="Skipped layers warning"
            >
              <p className="text-xs text-yellow-700 font-medium mb-1">Skipped Layers:</p>
              <ul className="text-xs text-yellow-600 space-y-0.5">
                {driftReport.skippedLayers.map((skipped) => (
                  <li key={skipped.layerId}>
                    <span className="font-mono">{skipped.layerId}</span>
                    {' — '}
                    {skipped.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Findings list */}
          <DriftFindingsList findings={driftReport.findings} />
        </div>
      )}
    </section>
  );
}

export default DriftDetectionPanel;
