// src/features/architecture-review/components/AgentWorkflowMonitorPanel.tsx
// Main container component for the Agent Workflow Efficiency Monitoring panel.
// Composes WorkflowMetricsCards, BottleneckAlerts, and FailureChainView.
//
// Requirements 7.1–7.5:
// - Display workflow metrics per agent_key (7.1)
// - Identify bottlenecks with configurable threshold (7.2)
// - Show failure chain on workflow failure (7.3)
// - Track artifact promotion success rate per agent (7.4)
// - Display empty-state when no workflows exist in time window (7.5)

import { useArchReviewSelector } from './ArchitectureReviewStoreProvider';
import { WorkflowMetricsCards } from './WorkflowMetricsCards';
import { BottleneckAlerts } from './BottleneckAlerts';
import { FailureChainView } from './FailureChainView';

// ===== Main Component =====

/**
 * AgentWorkflowMonitorPanel — main container for agent workflow monitoring.
 *
 * Reads workflowMetrics and workflowFailures from the store and renders:
 * - WorkflowMetricsCards: per-agent-key performance metrics
 * - BottleneckAlerts: agents with runs exceeding threshold
 * - FailureChainView: failure details with handoff chain visualization
 *
 * Empty state: "No workflow data available for the selected period" when
 * no agent_workflows exist within the configured time window.
 */
export function AgentWorkflowMonitorPanel() {
  const workflowMetrics = useArchReviewSelector(
    (state) => state.architectureReview.workflowMetrics,
  );
  const workflowFailures = useArchReviewSelector(
    (state) => state.architectureReview.workflowFailures,
  );
  const loading = useArchReviewSelector(
    (state) => state.architectureReview.loading['workflowMetrics'] ?? false,
  );

  // Loading state
  if (loading) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Agent Workflow Monitor"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Agent Workflow Monitor
        </h3>
        <p className="text-sm text-gray-400">Loading workflow metrics…</p>
      </div>
    );
  }

  // Empty state — no workflows in time window (Requirement 7.5)
  if (workflowMetrics.length === 0 && workflowFailures.length === 0) {
    return (
      <div
        className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        role="region"
        aria-label="Agent Workflow Monitor"
      >
        <h3 className="text-sm font-semibold text-gray-800 mb-4">
          Agent Workflow Monitor
        </h3>
        <p className="text-sm text-gray-500" role="status">
          No workflow data available for the selected period
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-6"
      role="region"
      aria-label="Agent Workflow Monitor"
    >
      {/* Header */}
      <h3 className="text-sm font-semibold text-gray-800">
        Agent Workflow Monitor
      </h3>

      {/* Workflow Metrics Cards (Req 7.1, 7.4) */}
      {workflowMetrics.length > 0 && (
        <section aria-label="Workflow metrics per agent">
          <h4 className="text-xs font-medium text-gray-600 mb-3">
            Per-Agent Metrics (7-day window)
          </h4>
          <WorkflowMetricsCards metrics={workflowMetrics} />
        </section>
      )}

      {/* Bottleneck Alerts (Req 7.2) */}
      {workflowMetrics.length > 0 && (
        <section aria-label="Bottleneck alerts">
          <h4 className="text-xs font-medium text-gray-600 mb-2">
            Bottleneck Detection
          </h4>
          <BottleneckAlerts metrics={workflowMetrics} />
        </section>
      )}

      {/* Failure Chain View (Req 7.3) */}
      <section aria-label="Workflow failures">
        <h4 className="text-xs font-medium text-gray-600 mb-2">
          Recent Failures
        </h4>
        <FailureChainView failures={workflowFailures} />
      </section>
    </div>
  );
}

export default AgentWorkflowMonitorPanel;
