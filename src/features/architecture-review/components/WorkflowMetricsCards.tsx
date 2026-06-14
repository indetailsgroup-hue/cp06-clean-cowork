// src/features/architecture-review/components/WorkflowMetricsCards.tsx
// Displays per-agent-key workflow metrics cards showing run duration,
// handoff acceptance rate, failure rate, human escalation rate,
// bottlenecked run count, and artifact promotion success rate.

import type { AgentWorkflowMetrics } from '../types';

// ===== Metric Configuration =====

interface MetricConfig {
  key: keyof Omit<AgentWorkflowMetrics, 'agentKey'>;
  label: string;
  format: (value: number) => string;
  warningThreshold?: number;
  criticalThreshold?: number;
  /** true = higher is worse (failure rate), false = higher is better (acceptance rate) */
  invertSeverity?: boolean;
}

const METRIC_CONFIGS: MetricConfig[] = [
  {
    key: 'averageRunDurationMinutes',
    label: 'Avg Duration',
    format: (v) => `${v.toFixed(1)} min`,
  },
  {
    key: 'handoffAcceptanceRate',
    label: 'Handoff Accept',
    format: (v) => `${v.toFixed(1)}%`,
    warningThreshold: 80,
    criticalThreshold: 60,
    invertSeverity: false,
  },
  {
    key: 'failureRate',
    label: 'Failure Rate',
    format: (v) => `${v.toFixed(1)}%`,
    warningThreshold: 10,
    criticalThreshold: 20,
    invertSeverity: true,
  },
  {
    key: 'humanEscalationRate',
    label: 'Escalation',
    format: (v) => `${v.toFixed(1)}%`,
    warningThreshold: 15,
    criticalThreshold: 30,
    invertSeverity: true,
  },
  {
    key: 'bottleneckedRunCount',
    label: 'Bottlenecked',
    format: (v) => `${v}`,
    warningThreshold: 3,
    criticalThreshold: 10,
    invertSeverity: true,
  },
  {
    key: 'artifactPromotionSuccessRate',
    label: 'Promotion Rate',
    format: (v) => `${v.toFixed(1)}%`,
    warningThreshold: 70,
    criticalThreshold: 50,
    invertSeverity: false,
  },
];

// ===== Helpers =====

function getSeverityColor(
  value: number,
  config: MetricConfig,
): string {
  if (!config.warningThreshold || !config.criticalThreshold) {
    return 'text-gray-700';
  }

  if (config.invertSeverity) {
    // Higher values are worse (e.g., failure rate)
    if (value >= config.criticalThreshold) return 'text-red-600';
    if (value >= config.warningThreshold) return 'text-amber-600';
    return 'text-green-600';
  } else {
    // Higher values are better (e.g., acceptance rate)
    if (value < config.criticalThreshold) return 'text-red-600';
    if (value < config.warningThreshold) return 'text-amber-600';
    return 'text-green-600';
  }
}

// ===== Component =====

export interface WorkflowMetricsCardsProps {
  metrics: AgentWorkflowMetrics[];
}

/**
 * WorkflowMetricsCards — displays a card per agent_key with workflow
 * performance metrics. Each card shows the key metrics with color-coded
 * severity indicators.
 */
export function WorkflowMetricsCards({ metrics }: WorkflowMetricsCardsProps) {
  if (metrics.length === 0) {
    return null;
  }

  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
      role="list"
      aria-label="Agent workflow metrics"
    >
      {metrics.map((agentMetrics) => (
        <div
          key={agentMetrics.agentKey}
          className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
          role="listitem"
          aria-label={`Metrics for ${agentMetrics.agentKey}`}
        >
          {/* Agent Key Header */}
          <h4 className="text-xs font-semibold text-gray-800 mb-3 truncate" title={agentMetrics.agentKey}>
            {agentMetrics.agentKey}
          </h4>

          {/* Metrics Grid */}
          <div className="grid grid-cols-2 gap-2">
            {METRIC_CONFIGS.map((config) => {
              const value = agentMetrics[config.key] as number;
              const colorClass = getSeverityColor(value, config);

              return (
                <div key={config.key} className="flex flex-col">
                  <span className="text-[10px] text-gray-500 uppercase tracking-wide">
                    {config.label}
                  </span>
                  <span className={`text-sm font-semibold ${colorClass}`}>
                    {config.format(value)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default WorkflowMetricsCards;
