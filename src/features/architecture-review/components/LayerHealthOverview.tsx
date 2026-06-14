// src/features/architecture-review/components/LayerHealthOverview.tsx
// Container component that renders a grid of LayerHealthCard components.
// Subscribes to the Redux store for layer health data and supports
// auto-refresh within 30s on status change without full page reload.

import { useEffect, useRef } from 'react';
import { useArchReviewSelector, useArchReviewDispatch } from './ArchitectureReviewStoreProvider';
import { loadLayerHealth } from '../architectureReviewStore';
import { HEALTH_POLLING_INTERVAL_MS } from '../constants';
import { LayerHealthCard } from './LayerHealthCard';
import type { LayerHealth } from '../types';

// ===== HealthLegend =====

function HealthLegend() {
  const legendItems = [
    { color: 'bg-green-500', label: 'Healthy' },
    { color: 'bg-yellow-500', label: 'Warning' },
    { color: 'bg-red-500', label: 'Critical' },
    { color: 'bg-gray-400', label: 'Unknown' },
  ];

  return (
    <div
      className="flex flex-wrap gap-4 text-xs text-gray-600"
      role="legend"
      aria-label="Health status legend"
    >
      {legendItems.map(({ color, label }) => (
        <div key={label} className="flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${color}`} aria-hidden="true" />
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

// ===== LayerHealthOverview Component =====

/**
 * LayerHealthOverview — renders all layer health cards in a responsive grid.
 *
 * Features:
 * - Subscribes to Redux store `selectLayerHealth` data
 * - Auto-refreshes within 30s polling interval (handled by parent ArchitectureReviewTab)
 * - Detects status changes and triggers immediate refresh if status changed
 * - Displays loading state while data is being fetched
 * - Displays error state if health data fails to load
 * - Shows last successful check timestamp for unknown layers prominently
 */
export function LayerHealthOverview() {
  const dispatch = useArchReviewDispatch();

  const layerHealth = useArchReviewSelector(
    (state) => state.architectureReview.layerHealth,
  );
  const isLoading = useArchReviewSelector(
    (state) => state.architectureReview.loading['layerHealth'] ?? false,
  );
  const error = useArchReviewSelector(
    (state) => state.architectureReview.errors['layerHealth'] ?? null,
  );
  const lastRefreshedAt = useArchReviewSelector(
    (state) => state.architectureReview.lastRefreshedAt['layerHealth'],
  );

  // Track previous statuses to detect changes and trigger refresh
  const prevStatusesRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (layerHealth.length === 0) return;

    const currentStatuses = new Map(
      layerHealth.map((lh) => [lh.layerId, lh.status]),
    );

    // If we have previous data, check for changes
    if (prevStatusesRef.current.size > 0) {
      let hasChanged = false;
      for (const [layerId, status] of currentStatuses) {
        const prevStatus = prevStatusesRef.current.get(layerId);
        if (prevStatus && prevStatus !== status) {
          hasChanged = true;
          break;
        }
      }

      // On status change, schedule a refresh within 30s (next poll cycle)
      // The polling is managed by the parent tab component (30s interval),
      // so changes are auto-detected on the next poll without full page reload.
      if (hasChanged) {
        // Dispatch immediate refresh to ensure data is fresh
        dispatch(loadLayerHealth());
      }
    }

    prevStatusesRef.current = currentStatuses;
  }, [layerHealth, dispatch]);

  // --- Loading state ---
  if (isLoading && layerHealth.length === 0) {
    return (
      <section
        className="rounded-lg border border-gray-200 bg-white p-6"
        role="region"
        aria-label="Layer Health Overview"
        aria-busy="true"
      >
        <h3 className="text-sm font-semibold text-gray-700 mb-4">
          Layer Health Overview
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="rounded-lg border border-gray-200 bg-gray-50 p-4 animate-pulse h-28"
              aria-hidden="true"
            />
          ))}
        </div>
      </section>
    );
  }

  // --- Error state (with no cached data) ---
  if (error && layerHealth.length === 0) {
    return (
      <section
        className="rounded-lg border border-red-200 bg-red-50 p-6"
        role="region"
        aria-label="Layer Health Overview"
      >
        <h3 className="text-sm font-semibold text-gray-700 mb-2">
          Layer Health Overview
        </h3>
        <p className="text-sm text-red-600" role="alert">
          Failed to load layer health data: {error}
        </p>
      </section>
    );
  }

  return (
    <section
      className="rounded-lg border border-gray-200 bg-white p-6"
      role="region"
      aria-label="Layer Health Overview"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-700">
          Layer Health Overview
        </h3>
        <div className="flex items-center gap-3">
          {isLoading && (
            <span className="text-xs text-gray-400" aria-live="polite">
              Refreshing…
            </span>
          )}
          {lastRefreshedAt && (
            <span className="text-xs text-gray-400">
              Updated: {formatRefreshTimestamp(lastRefreshedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="mb-4">
        <HealthLegend />
      </div>

      {/* Error banner (when we have cached data but latest fetch failed) */}
      {error && layerHealth.length > 0 && (
        <div
          className="mb-4 rounded-md bg-yellow-50 border border-yellow-200 px-3 py-2"
          role="alert"
        >
          <p className="text-xs text-yellow-700">
            ⚠ Unable to refresh health data. Showing last known status.
          </p>
        </div>
      )}

      {/* Health Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {layerHealth.map((layer: LayerHealth) => (
          <LayerHealthCard key={layer.layerId} layer={layer} />
        ))}
      </div>
    </section>
  );
}

// ===== Helper =====

function formatRefreshTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export default LayerHealthOverview;
