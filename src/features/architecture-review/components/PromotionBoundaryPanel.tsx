// src/features/architecture-review/components/PromotionBoundaryPanel.tsx
// Main container component for the Promotion Boundary and Data Flow Tracking panel.
// Composes ArtifactStatusSummary, PromotionPathView, and TimeToPromotionChart.

import { useState, useMemo } from 'react';
import { useArchReviewSelector } from './ArchitectureReviewStoreProvider';
import { ArtifactStatusSummary } from './ArtifactStatusSummary';
import { PromotionPathView } from './PromotionPathView';
import { TimeToPromotionChart } from './TimeToPromotionChart';
import type { ArtifactPromotionSummary, ArtifactStatusGroup } from '../types';

// ===== Helper =====

function isEmptyState(statusCounts: Record<ArtifactStatusGroup, number>): boolean {
  return Object.values(statusCounts).every((count) => count === 0);
}

// ===== Main Component =====

/**
 * PromotionBoundaryPanel — main container for promotion boundary tracking.
 *
 * Reads data from the store via `selectPromotionBoundary` and renders:
 * - ArtifactStatusSummary: counts per status
 * - PromotionPathView: timeline for a selected artifact
 * - TimeToPromotionChart: bar chart of average hours per artifact_type
 *
 * Empty state: "No artifacts available" when all counts are zero.
 * Renders within 3s for up to 10,000 artifacts (pure data flow, no heavy computation in render).
 */
export function PromotionBoundaryPanel() {
  const promotionBoundary = useArchReviewSelector(
    (state) => state.architectureReview.promotionBoundary,
  );
  const loading = useArchReviewSelector(
    (state) => state.architectureReview.loading['promotionBoundary'] ?? false,
  );

  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);

  // Find selected artifact from the list
  const selectedArtifact: ArtifactPromotionSummary | null = useMemo(() => {
    if (!selectedArtifactId || !promotionBoundary) return null;
    return (
      promotionBoundary.artifacts.find((a) => a.artifactId === selectedArtifactId) ?? null
    );
  }, [selectedArtifactId, promotionBoundary]);

  // Loading state
  if (loading) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Promotion Boundary"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Promotion Boundary Tracking
        </h3>
        <p className="text-sm text-gray-400">Loading promotion data…</p>
      </div>
    );
  }

  // No data state
  if (!promotionBoundary) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Promotion Boundary"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Promotion Boundary Tracking
        </h3>
        <p className="text-sm text-gray-500">No promotion data loaded</p>
      </div>
    );
  }

  const { statusCounts, artifacts, timeToPromotion } = promotionBoundary;

  // Empty state — all counts zero
  if (isEmptyState(statusCounts)) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Promotion Boundary"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Promotion Boundary Tracking
        </h3>
        <p className="text-sm text-gray-500" role="status">
          No artifacts available
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-6"
      role="region"
      aria-label="Promotion Boundary"
    >
      {/* Header */}
      <h3 className="text-sm font-semibold text-gray-800">
        Promotion Boundary Tracking
      </h3>

      {/* Status Summary */}
      <section aria-label="Status summary">
        <ArtifactStatusSummary statusCounts={statusCounts} />
      </section>

      {/* Time to Promotion Chart */}
      <section aria-label="Time to promotion">
        <h4 className="text-xs font-medium text-gray-600 mb-2">
          Average Time to Promotion (hours)
        </h4>
        <TimeToPromotionChart metrics={timeToPromotion} />
      </section>

      {/* Artifact Selection + Promotion Path */}
      <section aria-label="Artifact promotion path">
        <h4 className="text-xs font-medium text-gray-600 mb-2">
          Artifact Promotion Path
        </h4>
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Artifact selector list */}
          <div className="lg:w-1/3 max-h-64 overflow-y-auto border border-gray-100 rounded-lg">
            {artifacts.length === 0 ? (
              <p className="p-3 text-xs text-gray-400">No artifacts to display</p>
            ) : (
              <ul role="listbox" aria-label="Select an artifact">
                {artifacts.map((artifact) => (
                  <li
                    key={artifact.artifactId}
                    role="option"
                    aria-selected={selectedArtifactId === artifact.artifactId}
                    className={`px-3 py-2 cursor-pointer text-xs border-b border-gray-50 hover:bg-gray-50 ${
                      selectedArtifactId === artifact.artifactId
                        ? 'bg-purple-50 border-l-2 border-l-purple-500'
                        : ''
                    }`}
                    onClick={() => setSelectedArtifactId(artifact.artifactId)}
                  >
                    <p className="font-medium text-gray-700 truncate">
                      {artifact.artifactType}
                    </p>
                    <p className="text-gray-400 truncate">
                      {artifact.artifactId} — {artifact.status}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Promotion path view */}
          <div className="lg:w-2/3 border border-gray-100 rounded-lg">
            <PromotionPathView artifact={selectedArtifact} />
          </div>
        </div>
      </section>
    </div>
  );
}

export default PromotionBoundaryPanel;
