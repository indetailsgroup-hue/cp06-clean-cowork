// src/features/architecture-review/components/GoNoGoRecommendation.tsx
// Displays the overall go/conditional/no-go recommendation with visual styling
// and overall readiness score.

import type { ReadinessRecommendation } from '../types';

// ===== Recommendation Configuration =====

interface RecommendationConfig {
  label: string;
  description: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: string;
}

const RECOMMENDATION_CONFIG: Record<ReadinessRecommendation, RecommendationConfig> = {
  go: {
    label: 'GO',
    description: 'All layers pass readiness checks. Safe to release.',
    color: 'text-green-800',
    bgColor: 'bg-green-100',
    borderColor: 'border-green-400',
    icon: '✓',
  },
  conditional: {
    label: 'CONDITIONAL',
    description: 'Some layers have warnings. Review before proceeding.',
    color: 'text-yellow-800',
    bgColor: 'bg-yellow-100',
    borderColor: 'border-yellow-400',
    icon: '⚠',
  },
  'no-go': {
    label: 'NO-GO',
    description: 'Critical issues detected. Release is blocked.',
    color: 'text-red-800',
    bgColor: 'bg-red-100',
    borderColor: 'border-red-400',
    icon: '✗',
  },
};

// ===== Component =====

export interface GoNoGoRecommendationProps {
  recommendation: ReadinessRecommendation;
  overallScore: number;
  isIncomplete: boolean;
}

/**
 * GoNoGoRecommendation — displays the release readiness recommendation
 * with prominent visual indicators.
 *
 * Shows:
 * - Large recommendation badge (GO / CONDITIONAL / NO-GO)
 * - Overall numeric score
 * - Brief description
 * - Incomplete warning when data is stale
 */
export function GoNoGoRecommendation({
  recommendation,
  overallScore,
  isIncomplete,
}: GoNoGoRecommendationProps) {
  const config = RECOMMENDATION_CONFIG[recommendation];

  return (
    <div
      className={`rounded-lg border-2 p-4 ${config.bgColor} ${config.borderColor}`}
      role="status"
      aria-label={`Release recommendation: ${config.label}`}
    >
      <div className="flex items-center justify-between">
        {/* Recommendation badge */}
        <div className="flex items-center gap-3">
          <span
            className={`text-2xl font-bold ${config.color}`}
            aria-hidden="true"
          >
            {config.icon}
          </span>
          <div>
            <p className={`text-lg font-bold ${config.color}`}>
              {config.label}
            </p>
            <p className="text-xs text-gray-600">
              {config.description}
            </p>
          </div>
        </div>

        {/* Overall score */}
        <div className="text-right">
          <p className={`text-2xl font-bold ${config.color}`}>
            {overallScore}
          </p>
          <p className="text-xs text-gray-500">Overall Score</p>
        </div>
      </div>

      {/* Staleness / incomplete indicator */}
      {isIncomplete && (
        <div
          className="mt-3 rounded-md bg-yellow-50 border border-yellow-200 px-3 py-2"
          role="alert"
        >
          <p className="text-xs font-medium text-yellow-800">
            ⚠ Report incomplete — some layer data is stale or unavailable
          </p>
        </div>
      )}
    </div>
  );
}

export default GoNoGoRecommendation;
