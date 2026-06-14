// src/features/architecture-review/components/ReleaseReadinessPanel.tsx
// Main container for the Release Readiness panel.
// Displays per-projection readiness reports with layer scores,
// go/no-go recommendation, prerequisite checks, and blocking issues.

import { useState } from 'react';
import { useArchReviewSelector } from './ArchitectureReviewStoreProvider';
import { ReadinessScoreCard } from './ReadinessScoreCard';
import { GoNoGoRecommendation } from './GoNoGoRecommendation';
import { BlockingIssuesList } from './BlockingIssuesList';
import type { ReleaseReadinessReport, ReleasePrerequisiteCheck } from '../types';

// ===== Prerequisite Checks Sub-component =====

interface PrerequisiteChecksProps {
  prerequisites: ReleasePrerequisiteCheck[];
}

function PrerequisiteChecks({ prerequisites }: PrerequisiteChecksProps) {
  if (prerequisites.length === 0) {
    return null;
  }

  return (
    <div className="space-y-1" role="list" aria-label="Release prerequisites">
      {prerequisites.map((check) => (
        <div
          key={check.name}
          className="flex items-start gap-2 text-xs"
          role="listitem"
        >
          <span
            className={`mt-0.5 inline-block w-4 h-4 rounded-full text-center font-bold leading-4 ${
              check.passed
                ? 'bg-green-100 text-green-700'
                : 'bg-red-100 text-red-700'
            }`}
            aria-label={check.passed ? 'Passed' : 'Failed'}
          >
            {check.passed ? '✓' : '✗'}
          </span>
          <div className="flex-1 min-w-0">
            <span className="font-medium text-gray-700">
              {check.name.replace(/_/g, ' ')}
            </span>
            <p className="text-gray-500 truncate">{check.detail}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ===== Staleness Indicator Sub-component =====

interface StalenessIndicatorProps {
  lastRefreshedAt: string | undefined;
}

function StalenessIndicator({ lastRefreshedAt }: StalenessIndicatorProps) {
  const formattedTime = lastRefreshedAt
    ? new Date(lastRefreshedAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'unknown';

  return (
    <div
      className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2"
      role="alert"
    >
      <p className="text-xs text-amber-700">
        ⚠ Data may be stale. Last successful refresh: {formattedTime}
      </p>
    </div>
  );
}

// ===== Single Report View =====

interface ReportViewProps {
  report: ReleaseReadinessReport;
}

function ReportView({ report }: ReportViewProps) {
  const {
    projectionId,
    runtimeKey,
    releaseStatus,
    overallScore,
    recommendation,
    layers,
    prerequisites,
    isIncomplete,
  } = report;

  const hasCriticalIssue = layers.some((l) => l.hasCriticalIssue);
  const showPrerequisites = releaseStatus === 'pending_release';

  return (
    <div className="space-y-4">
      {/* Report header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <p className="text-xs text-gray-500">
            Projection: <span className="font-mono text-gray-700">{projectionId}</span>
          </p>
          <p className="text-xs text-gray-500">
            Runtime: <span className="font-medium text-gray-700">{runtimeKey}</span>
            {' · '}
            Status: <span className="font-medium text-gray-700">{releaseStatus}</span>
          </p>
        </div>
      </div>

      {/* Go/No-Go Recommendation */}
      <GoNoGoRecommendation
        recommendation={recommendation}
        overallScore={overallScore}
        isIncomplete={isIncomplete}
      />

      {/* Per-layer readiness score cards */}
      <section aria-label="Layer readiness scores">
        <h4 className="text-xs font-medium text-gray-600 mb-2">
          Per-Layer Readiness
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {layers.map((layer) => (
            <ReadinessScoreCard key={layer.layerId} layer={layer} />
          ))}
        </div>
      </section>

      {/* Prerequisite checks (only for pending_release status) */}
      {showPrerequisites && prerequisites.length > 0 && (
        <section aria-label="Release prerequisites">
          <h4 className="text-xs font-medium text-gray-600 mb-2">
            Release Prerequisites
          </h4>
          <div className="rounded-md border border-gray-200 bg-white p-3">
            <PrerequisiteChecks prerequisites={prerequisites} />
          </div>
        </section>
      )}

      {/* Blocking issues */}
      {hasCriticalIssue || layers.some((l) => l.blockingIssues.length > 0) ? (
        <section aria-label="Blocking issues">
          <h4 className="text-xs font-medium text-gray-600 mb-2">
            Blocking Issues
          </h4>
          <BlockingIssuesList layers={layers} />
        </section>
      ) : null}
    </div>
  );
}

// ===== Main Component =====

/**
 * ReleaseReadinessPanel — container for all release readiness reports.
 *
 * Reads data from the Redux store via useArchReviewSelector and renders:
 * - GoNoGoRecommendation: overall recommendation badge
 * - ReadinessScoreCard: per-layer score cards (×10)
 * - PrerequisiteChecks: for pending_release projections
 * - BlockingIssuesList: grouped by layer, max 50 per layer
 * - StalenessIndicator: when report is incomplete/stale
 *
 * Supports multiple release projections via a selector.
 */
export function ReleaseReadinessPanel() {
  const releaseReadiness = useArchReviewSelector(
    (state) => state.architectureReview.releaseReadiness,
  );
  const loading = useArchReviewSelector(
    (state) => state.architectureReview.loading['releaseReadiness'] ?? false,
  );
  const lastRefreshedAt = useArchReviewSelector(
    (state) => state.architectureReview.lastRefreshedAt['releaseReadiness'],
  );

  const [selectedIndex, setSelectedIndex] = useState(0);

  // Loading state
  if (loading) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Release Readiness"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Release Readiness
        </h3>
        <p className="text-sm text-gray-400">Loading readiness data…</p>
      </div>
    );
  }

  // No data state
  if (!releaseReadiness || releaseReadiness.length === 0) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Release Readiness"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Release Readiness
        </h3>
        <p className="text-sm text-gray-500" role="status">
          No release projections available
        </p>
      </div>
    );
  }

  const currentReport: ReleaseReadinessReport | undefined = releaseReadiness[selectedIndex];

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-4"
      role="region"
      aria-label="Release Readiness"
    >
      {/* Panel header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-800">
          Release Readiness
        </h3>

        {/* Projection selector (if multiple) */}
        {releaseReadiness.length > 1 && (
          <select
            className="text-xs border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-700 focus:outline-none focus:ring-1 focus:ring-purple-400"
            value={selectedIndex}
            onChange={(e) => setSelectedIndex(Number(e.target.value))}
            aria-label="Select release projection"
          >
            {releaseReadiness.map((report, index) => (
              <option key={report.projectionId} value={index}>
                {report.runtimeKey} — {report.releaseStatus}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Staleness indicator for incomplete reports */}
      {currentReport?.isIncomplete && (
        <StalenessIndicator lastRefreshedAt={lastRefreshedAt} />
      )}

      {/* Report content */}
      {currentReport && <ReportView report={currentReport} />}
    </div>
  );
}

export default ReleaseReadinessPanel;
