// src/features/architecture-review/components/ReadinessScoreCard.tsx
// Displays readiness score for a single architecture layer with score indicator,
// critical issue flag, and blocking issue count.

import type { LayerReadinessScore } from '../types';
import { formatLayerName } from './LayerHealthCard';

// ===== Score Color Configuration =====

interface ScoreConfig {
  color: string;
  bgColor: string;
  borderColor: string;
}

function getScoreConfig(score: number, hasCritical: boolean): ScoreConfig {
  if (hasCritical) {
    return { color: 'text-red-700', bgColor: 'bg-red-50', borderColor: 'border-red-300' };
  }
  if (score >= 90) {
    return { color: 'text-green-700', bgColor: 'bg-green-50', borderColor: 'border-green-300' };
  }
  if (score >= 70) {
    return { color: 'text-yellow-700', bgColor: 'bg-yellow-50', borderColor: 'border-yellow-300' };
  }
  return { color: 'text-red-700', bgColor: 'bg-red-50', borderColor: 'border-red-300' };
}

// ===== Component =====

export interface ReadinessScoreCardProps {
  layer: LayerReadinessScore;
}

/**
 * ReadinessScoreCard — shows readiness score for one architecture layer.
 *
 * Color coding:
 * - Green: score ≥ 90, no critical issues
 * - Yellow: score 70–89, no critical issues
 * - Red: score < 70 or has critical issues
 *
 * Displays blocking issue count when > 0.
 */
export function ReadinessScoreCard({ layer }: ReadinessScoreCardProps) {
  const { layerId, score, blockingIssues, hasCriticalIssue } = layer;
  const config = getScoreConfig(score, hasCriticalIssue);
  const displayName = formatLayerName(layerId);
  const issueCount = blockingIssues.length;

  return (
    <div
      className={`rounded-lg border p-3 shadow-sm transition-colors ${config.bgColor} ${config.borderColor}`}
      role="article"
      aria-label={`${displayName} readiness score: ${score}`}
    >
      {/* Layer name */}
      <h5 className="text-xs font-medium text-gray-700 truncate mb-1">
        {displayName}
      </h5>

      {/* Score display */}
      <div className="flex items-baseline gap-1">
        <span className={`text-xl font-bold ${config.color}`}>
          {score}
        </span>
        <span className="text-xs text-gray-500">/100</span>
      </div>

      {/* Critical indicator */}
      {hasCriticalIssue && (
        <p className="text-xs font-semibold text-red-600 mt-1" role="alert">
          Critical issue
        </p>
      )}

      {/* Blocking issues count */}
      {issueCount > 0 && !hasCriticalIssue && (
        <p className="text-xs text-gray-500 mt-1">
          {issueCount} blocking issue{issueCount !== 1 ? 's' : ''}
        </p>
      )}

      {/* All clear */}
      {issueCount === 0 && !hasCriticalIssue && (
        <p className="text-xs text-green-600 mt-1">No issues</p>
      )}
    </div>
  );
}

export default ReadinessScoreCard;
