// src/features/architecture-review/components/PipelineStatusCards.tsx
// Displays CI pipeline status cards for build, typecheck, and test results.
// Shows pass/fail/stalled indicators with visual severity.

import type { CIJobStatus, CIPipelineStatus } from '../types';

// ===== Types =====

interface PipelineStatusCardsProps {
  pipeline: CIPipelineStatus;
  /** Affected architecture layers correlated from failures */
  affectedLayers?: string[];
}

// ===== Status Helpers =====

function getStatusConfig(status: CIJobStatus): {
  label: string;
  bgClass: string;
  textClass: string;
  dotClass: string;
} {
  switch (status) {
    case 'pass':
      return {
        label: 'Pass',
        bgClass: 'bg-green-50 border-green-200',
        textClass: 'text-green-700',
        dotClass: 'bg-green-500',
      };
    case 'fail':
      return {
        label: 'Fail',
        bgClass: 'bg-red-50 border-red-200',
        textClass: 'text-red-700',
        dotClass: 'bg-red-500',
      };
    case 'stalled':
      return {
        label: 'Stalled',
        bgClass: 'bg-yellow-50 border-yellow-200',
        textClass: 'text-yellow-700',
        dotClass: 'bg-yellow-500',
      };
    case 'in_progress':
      return {
        label: 'In Progress',
        bgClass: 'bg-blue-50 border-blue-200',
        textClass: 'text-blue-700',
        dotClass: 'bg-blue-500',
      };
    case 'unknown':
    default:
      return {
        label: 'Unknown',
        bgClass: 'bg-gray-50 border-gray-200',
        textClass: 'text-gray-500',
        dotClass: 'bg-gray-400',
      };
  }
}

// ===== Component =====

/**
 * PipelineStatusCards — renders status cards for build, typecheck, and unit tests.
 * Each card shows a status dot, label, and severity color coding.
 * Correlates failures to affected architecture layers when provided.
 */
export function PipelineStatusCards({ pipeline, affectedLayers }: PipelineStatusCardsProps) {
  const buildConfig = getStatusConfig(pipeline.buildStatus);
  const typeCheckConfig = getStatusConfig(pipeline.typeCheckStatus);

  // Derive unit test status from pass rate
  const unitTestStatus: CIJobStatus =
    pipeline.unitTestPassRate >= 95
      ? 'pass'
      : pipeline.unitTestPassRate >= 70
        ? 'in_progress'
        : 'fail';
  const unitTestConfig = getStatusConfig(unitTestStatus);

  return (
    <div className="space-y-3">
      {/* Workflow info header */}
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>
          <span className="font-medium text-gray-700">{pipeline.workflowName}</span>
          {' '}on{' '}
          <span className="font-mono text-gray-600">{pipeline.branch}</span>
        </span>
        <span>{new Date(pipeline.runTimestamp).toLocaleString()}</span>
      </div>

      {/* Status cards grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {/* Build status */}
        <div
          className={`rounded-md border p-3 ${buildConfig.bgClass}`}
          role="status"
          aria-label={`Build status: ${buildConfig.label}`}
        >
          <div className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${buildConfig.dotClass}`} aria-hidden="true" />
            <span className="text-xs font-medium text-gray-600">Build</span>
          </div>
          <p className={`mt-1 text-sm font-semibold ${buildConfig.textClass}`}>
            {buildConfig.label}
          </p>
        </div>

        {/* TypeCheck status */}
        <div
          className={`rounded-md border p-3 ${typeCheckConfig.bgClass}`}
          role="status"
          aria-label={`TypeCheck status: ${typeCheckConfig.label}`}
        >
          <div className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${typeCheckConfig.dotClass}`} aria-hidden="true" />
            <span className="text-xs font-medium text-gray-600">TypeCheck</span>
          </div>
          <p className={`mt-1 text-sm font-semibold ${typeCheckConfig.textClass}`}>
            {typeCheckConfig.label}
          </p>
        </div>

        {/* Unit Test pass rate */}
        <div
          className={`rounded-md border p-3 ${unitTestConfig.bgClass}`}
          role="status"
          aria-label={`Unit test pass rate: ${pipeline.unitTestPassRate}%`}
        >
          <div className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${unitTestConfig.dotClass}`} aria-hidden="true" />
            <span className="text-xs font-medium text-gray-600">Unit Tests</span>
          </div>
          <p className={`mt-1 text-sm font-semibold ${unitTestConfig.textClass}`}>
            {pipeline.unitTestPassRate.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Affected layers on failure */}
      {affectedLayers && affectedLayers.length > 0 && (
        <div
          className="rounded-md border border-red-100 bg-red-50 p-2"
          role="alert"
          aria-label="Affected architecture layers"
        >
          <p className="text-xs font-medium text-red-700 mb-1">Affected Layers:</p>
          <div className="flex flex-wrap gap-1">
            {affectedLayers.map((layer) => (
              <span
                key={layer}
                className="inline-block rounded bg-red-100 px-1.5 py-0.5 text-xs font-mono text-red-800"
              >
                {layer}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default PipelineStatusCards;
