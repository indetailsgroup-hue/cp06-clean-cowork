// src/features/architecture-review/components/PromotionPathView.tsx
// Timeline-style display showing the promotion path for a selected artifact.
// Shows full path for emitted artifacts and partial path for non-emitted ones.

import type { ArtifactPromotionSummary, PromotionPathNode } from '../types';

// ===== Sub-components =====

interface TimelineNodeProps {
  node: PromotionPathNode;
  isLast: boolean;
  index: number;
}

function TimelineNode({ node, isLast, index }: TimelineNodeProps) {
  const hasTimestamp = node.timestamp !== null;

  return (
    <div className="flex items-start gap-3" role="listitem">
      {/* Timeline dot and connector */}
      <div className="flex flex-col items-center">
        <div
          className={`w-3 h-3 rounded-full border-2 ${
            hasTimestamp
              ? 'bg-green-500 border-green-600'
              : 'bg-gray-200 border-gray-300'
          }`}
          aria-hidden="true"
        />
        {!isLast && (
          <div className="w-0.5 h-8 bg-gray-200" aria-hidden="true" />
        )}
      </div>

      {/* Content */}
      <div className="pb-4">
        <p className="text-sm font-medium text-gray-800">{node.step}</p>
        <p className="text-xs text-gray-600 mt-0.5">{node.detail}</p>
        {hasTimestamp && (
          <p className="text-xs text-gray-400 mt-0.5">
            {new Date(node.timestamp!).toLocaleString()}
          </p>
        )}
      </div>
    </div>
  );
}

// ===== Main Component =====

export interface PromotionPathViewProps {
  artifact: ArtifactPromotionSummary | null;
}

/**
 * PromotionPathView — shows the promotion path steps for a selected artifact.
 * Renders a vertical timeline-style display.
 * - Full path for emitted artifacts (source → creation → review → target)
 * - Partial path for non-emitted artifacts (up to current status)
 */
export function PromotionPathView({ artifact }: PromotionPathViewProps) {
  if (!artifact) {
    return (
      <div className="p-4 text-center text-sm text-gray-500" role="status">
        Select an artifact to view its promotion path
      </div>
    );
  }

  const { promotionPath, artifactId, artifactType, status } = artifact;

  return (
    <div className="p-4" role="region" aria-label={`Promotion path for ${artifactId}`}>
      {/* Header */}
      <div className="mb-4">
        <h4 className="text-sm font-semibold text-gray-800">
          {artifactType}
        </h4>
        <p className="text-xs text-gray-500">
          ID: {artifactId} — Status: <span className="font-medium">{status}</span>
        </p>
      </div>

      {/* Timeline */}
      <div role="list" aria-label="Promotion path timeline">
        {promotionPath.map((node, index) => (
          <TimelineNode
            key={`${node.step}-${index}`}
            node={node}
            isLast={index === promotionPath.length - 1}
            index={index}
          />
        ))}
      </div>

      {/* Partial path indicator */}
      {status !== 'emitted' && (
        <p className="text-xs text-amber-600 mt-2 italic">
          Partial path — artifact has not been promoted yet
        </p>
      )}
    </div>
  );
}

export default PromotionPathView;
