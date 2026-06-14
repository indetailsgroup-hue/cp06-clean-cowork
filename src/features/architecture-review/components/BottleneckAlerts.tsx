// src/features/architecture-review/components/BottleneckAlerts.tsx
// Displays bottleneck alerts for agent workflows that exceed a configurable
// time threshold. Highlights agent_runs stuck in "blocked" or "awaiting_human_input"
// status beyond the threshold (default 24h, configurable 1–168h).

import { useState } from 'react';
import type { AgentWorkflowMetrics } from '../types';

// ===== Constants =====

const MIN_THRESHOLD_HOURS = 1;
const MAX_THRESHOLD_HOURS = 168;
const DEFAULT_THRESHOLD_HOURS = 24;

// ===== Component =====

export interface BottleneckAlertsProps {
  metrics: AgentWorkflowMetrics[];
}

/**
 * BottleneckAlerts — shows agents with bottlenecked runs and provides
 * a configurable threshold slider (1–168 hours).
 *
 * Requirement 7.2: Identify workflow bottlenecks by highlighting agent_runs
 * that remain blocked/awaiting_human_input longer than threshold.
 */
export function BottleneckAlerts({ metrics }: BottleneckAlertsProps) {
  const [thresholdHours, setThresholdHours] = useState(DEFAULT_THRESHOLD_HOURS);

  // Filter agents with bottlenecked runs
  const bottleneckedAgents = metrics.filter(
    (m) => m.bottleneckedRunCount > 0,
  );

  const totalBottlenecked = bottleneckedAgents.reduce(
    (sum, m) => sum + m.bottleneckedRunCount,
    0,
  );

  return (
    <div className="space-y-3">
      {/* Threshold Config */}
      <div className="flex items-center gap-3 flex-wrap">
        <label
          htmlFor="bottleneck-threshold"
          className="text-xs text-gray-600 whitespace-nowrap"
        >
          Bottleneck threshold:
        </label>
        <input
          id="bottleneck-threshold"
          type="range"
          min={MIN_THRESHOLD_HOURS}
          max={MAX_THRESHOLD_HOURS}
          value={thresholdHours}
          onChange={(e) => setThresholdHours(Number(e.target.value))}
          className="w-32 h-1.5 accent-purple-600"
          aria-valuemin={MIN_THRESHOLD_HOURS}
          aria-valuemax={MAX_THRESHOLD_HOURS}
          aria-valuenow={thresholdHours}
        />
        <span className="text-xs font-medium text-gray-700 min-w-[3.5rem]">
          {thresholdHours}h
        </span>
      </div>

      {/* Alert Summary */}
      {totalBottlenecked === 0 ? (
        <p className="text-xs text-green-600 flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-green-500" aria-hidden="true" />
          No bottlenecks detected (threshold: {thresholdHours}h)
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-amber-700 font-medium flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
            {totalBottlenecked} bottlenecked run{totalBottlenecked !== 1 ? 's' : ''} detected (threshold: {thresholdHours}h)
          </p>

          {/* Per-agent breakdown */}
          <ul
            className="space-y-1"
            role="list"
            aria-label="Bottlenecked agents"
          >
            {bottleneckedAgents.map((agent) => (
              <li
                key={agent.agentKey}
                className="flex items-center justify-between px-3 py-2 rounded-md bg-amber-50 border border-amber-100 text-xs"
              >
                <span className="font-medium text-gray-700 truncate" title={agent.agentKey}>
                  {agent.agentKey}
                </span>
                <span className="text-amber-700 font-semibold whitespace-nowrap ml-2">
                  {agent.bottleneckedRunCount} run{agent.bottleneckedRunCount !== 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default BottleneckAlerts;
