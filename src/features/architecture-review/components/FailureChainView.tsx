// src/features/architecture-review/components/FailureChainView.tsx
// Displays workflow failure details including error summary, failing agent,
// run sequence position, and the ordered handoff chain that led to failure.

import type { WorkflowFailureDetail } from '../types';

// ===== Component =====

export interface FailureChainViewProps {
  failures: WorkflowFailureDetail[];
}

/**
 * FailureChainView — renders failure details for failed workflows.
 *
 * Requirement 7.3: When a workflow transitions to "failed" status, display
 * the error_summary, agent_key, run_sequence, and the ordered handoff chain.
 */
export function FailureChainView({ failures }: FailureChainViewProps) {
  if (failures.length === 0) {
    return (
      <p className="text-xs text-gray-500">
        No workflow failures recorded in the current time window.
      </p>
    );
  }

  return (
    <div className="space-y-3" role="list" aria-label="Workflow failures">
      {failures.map((failure) => (
        <div
          key={failure.workflowId}
          className="rounded-lg border border-red-100 bg-red-50/50 p-3 space-y-2"
          role="listitem"
          aria-label={`Failure in workflow ${failure.workflowId}`}
        >
          {/* Header row */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-700 truncate" title={failure.workflowId}>
                Workflow: {failure.workflowId}
              </p>
              <p className="text-[10px] text-gray-600 mt-0.5">
                Failed at:{' '}
                <span className="font-medium text-gray-700">{failure.failedAgentKey}</span>
                {' '}(run #{failure.runSequence})
              </p>
            </div>
          </div>

          {/* Error Summary */}
          <div className="bg-white/80 rounded px-2.5 py-1.5 border border-red-100">
            <p className="text-[10px] uppercase tracking-wide text-gray-500 mb-0.5">
              Error
            </p>
            <p className="text-xs text-red-800 break-words">
              {failure.errorSummary}
            </p>
          </div>

          {/* Handoff Chain */}
          {failure.handoffChain.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-wide text-gray-500 mb-1">
                Handoff Chain
              </p>
              <div
                className="flex flex-wrap items-center gap-1"
                aria-label={`Handoff chain for workflow ${failure.workflowId}`}
              >
                {failure.handoffChain.map((handoff, index) => (
                  <span key={`${handoff.source}-${handoff.target}-${index}`} className="flex items-center gap-1">
                    {index === 0 && (
                      <span className="text-xs font-medium text-gray-700 bg-gray-100 px-1.5 py-0.5 rounded">
                        {handoff.source}
                      </span>
                    )}
                    <span className="text-gray-400 text-xs" aria-hidden="true">→</span>
                    <span
                      className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                        index === failure.handoffChain.length - 1
                          ? 'text-red-700 bg-red-100'
                          : 'text-gray-700 bg-gray-100'
                      }`}
                    >
                      {handoff.target}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default FailureChainView;
