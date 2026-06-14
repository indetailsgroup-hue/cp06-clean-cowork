// src/features/architecture-review/components/BlockingIssuesList.tsx
// Displays blocking issues per layer, capped at 50 per layer as per Requirement 6.2.

import type { LayerReadinessScore } from '../types';
import { formatLayerName } from './LayerHealthCard';

// ===== Constants =====

/** Maximum number of blocking issues displayed per layer (Requirement 6.2) */
const MAX_ISSUES_PER_LAYER = 50;

// ===== Component =====

export interface BlockingIssuesListProps {
  layers: LayerReadinessScore[];
}

/**
 * BlockingIssuesList — displays all blocking issues grouped by layer.
 *
 * Each layer section shows up to 50 issues (per Requirement 6.2).
 * Layers with zero issues are omitted.
 * Critical issues are visually highlighted.
 */
export function BlockingIssuesList({ layers }: BlockingIssuesListProps) {
  // Filter to layers that have at least one blocking issue
  const layersWithIssues = layers.filter((layer) => layer.blockingIssues.length > 0);

  if (layersWithIssues.length === 0) {
    return (
      <div className="text-sm text-green-600 py-2" role="status">
        No blocking issues across all layers
      </div>
    );
  }

  return (
    <div className="space-y-3" role="list" aria-label="Blocking issues by layer">
      {layersWithIssues.map((layer) => {
        const displayName = formatLayerName(layer.layerId);
        const displayedIssues = layer.blockingIssues.slice(0, MAX_ISSUES_PER_LAYER);
        const truncatedCount = layer.blockingIssues.length - displayedIssues.length;

        return (
          <div
            key={layer.layerId}
            className="rounded-md border border-gray-200 bg-white"
            role="listitem"
          >
            {/* Layer header */}
            <div
              className={`flex items-center justify-between px-3 py-2 border-b border-gray-100 ${
                layer.hasCriticalIssue ? 'bg-red-50' : 'bg-gray-50'
              }`}
            >
              <h5 className="text-xs font-semibold text-gray-700">
                {displayName}
              </h5>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                  layer.hasCriticalIssue
                    ? 'bg-red-100 text-red-700'
                    : 'bg-yellow-100 text-yellow-700'
                }`}
              >
                {layer.blockingIssues.length} issue{layer.blockingIssues.length !== 1 ? 's' : ''}
              </span>
            </div>

            {/* Issues list */}
            <ul className="divide-y divide-gray-50" aria-label={`Issues for ${displayName}`}>
              {displayedIssues.map((issue, index) => (
                <li
                  key={`${layer.layerId}-issue-${index}`}
                  className="px-3 py-1.5 text-xs text-gray-600"
                >
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full mr-2 ${
                      layer.hasCriticalIssue ? 'bg-red-500' : 'bg-yellow-500'
                    }`}
                    aria-hidden="true"
                  />
                  {issue}
                </li>
              ))}
            </ul>

            {/* Truncation notice */}
            {truncatedCount > 0 && (
              <p className="px-3 py-1.5 text-xs text-gray-400 border-t border-gray-50">
                … and {truncatedCount} more issue{truncatedCount !== 1 ? 's' : ''}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default BlockingIssuesList;
