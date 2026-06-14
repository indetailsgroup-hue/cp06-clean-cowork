// src/features/architecture-review/components/DependencyGraphPanel.tsx
// Panel component for the Dependency Graph visualization.
// Connects to Redux store for DependencyGraph data, handles loading/error states,
// and retains previous graph state on data load failure (Requirement 2.6).

import { useRef } from 'react';
import { useArchReviewSelector } from './ArchitectureReviewStoreProvider';
import { DependencyGraphCanvas } from './DependencyGraphCanvas';
import type { DependencyGraph } from '../types';

// ===== Component =====

/**
 * DependencyGraphPanel — top-level panel for the dependency graph section.
 *
 * Behaviors per Requirements 2.1–2.6:
 * - Renders the DependencyGraphCanvas when data is available
 * - On data load failure: shows error message but retains previous graph (Req 2.6)
 * - Shows loading state during initial fetch
 */
export function DependencyGraphPanel() {
  const dependencyGraph = useArchReviewSelector(
    (state) => state.architectureReview.dependencyGraph,
  );
  const isLoading = useArchReviewSelector(
    (state) => state.architectureReview.loading['dependencyGraph'] ?? false,
  );
  const error = useArchReviewSelector(
    (state) => state.architectureReview.errors['dependencyGraph'] ?? null,
  );

  // Retain previous graph state on error (Requirement 2.6)
  const lastValidGraphRef = useRef<DependencyGraph | null>(null);

  // Update the ref when we receive valid data
  if (dependencyGraph) {
    lastValidGraphRef.current = dependencyGraph;
  }

  // The graph to render: current data, or last valid data on error
  const displayGraph = dependencyGraph ?? lastValidGraphRef.current;

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label="Cross-Layer Dependency Graph"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-gray-700">
          Cross-Layer Dependencies
        </h3>
        {isLoading && (
          <span className="text-xs text-gray-400 animate-pulse">
            Loading…
          </span>
        )}
      </div>

      {/* Error message — displayed while retaining previous graph (Requirement 2.6) */}
      {error && (
        <div
          className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-700"
          role="alert"
          aria-live="polite"
        >
          <span className="font-medium">Data unavailable:</span> {error}
          {displayGraph && (
            <span className="ml-1 text-red-500">
              — showing previous graph state
            </span>
          )}
        </div>
      )}

      {/* Graph Canvas */}
      {displayGraph ? (
        <DependencyGraphCanvas graph={displayGraph} />
      ) : isLoading ? (
        <div className="flex items-center justify-center h-48">
          <p className="text-sm text-gray-400">Loading dependency graph…</p>
        </div>
      ) : (
        <div className="flex items-center justify-center h-48">
          <p className="text-sm text-gray-400">
            No dependency data available
          </p>
        </div>
      )}

      {/* Legend */}
      {displayGraph && (
        <div className="mt-3 pt-3 border-t border-gray-100">
          <div className="flex flex-wrap gap-4 text-[10px] text-gray-500">
            <span className="flex items-center gap-1">
              <svg width="20" height="8">
                <line x1="0" y1="4" x2="20" y2="4" stroke="#6B7280" strokeWidth="1.5" />
              </svg>
              Data flow
            </span>
            <span className="flex items-center gap-1">
              <svg width="20" height="8">
                <line x1="0" y1="4" x2="20" y2="4" stroke="#2563EB" strokeWidth="1.5" />
              </svg>
              Auth dependency
            </span>
            <span className="flex items-center gap-1">
              <svg width="20" height="8">
                <line x1="0" y1="4" x2="20" y2="4" stroke="#D97706" strokeWidth="1.5" />
              </svg>
              Release gate
            </span>
            <span className="flex items-center gap-1">
              <svg width="20" height="8">
                <line x1="0" y1="4" x2="20" y2="4" stroke="#7C3AED" strokeWidth="1.5" strokeDasharray="4 2" />
              </svg>
              Promotion boundary
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default DependencyGraphPanel;
