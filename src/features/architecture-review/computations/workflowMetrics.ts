// src/features/architecture-review/computations/workflowMetrics.ts
// Pure computation logic for agent workflow metrics, bottleneck detection,
// and artifact promotion success rate.

import type { AgentWorkflowMetrics } from '../types';
import { DEFAULT_BOTTLENECK_THRESHOLD_HOURS } from '../constants';

// ===== Input Types =====

/** Represents a single agent run record for metrics computation. */
export interface AgentRunInput {
  agentKey: string;
  /** ISO timestamp when run started */
  startedAt: string;
  /** ISO timestamp when run finished (null if still running) */
  finishedAt: string | null;
  /** Current status of this run */
  status: 'completed' | 'failed' | 'blocked' | 'awaiting_human_input' | 'running';
}

/** Represents a handoff between agents for acceptance rate computation. */
export interface HandoffInput {
  /** The agent that proposed the handoff */
  sourceAgentKey: string;
  /** The agent that received the handoff */
  targetAgentKey: string;
  /** Whether the handoff was accepted */
  accepted: boolean;
}

/** Represents an artifact with its status for promotion success computation. */
export interface ArtifactStatusInput {
  agentKey: string;
  /** Current artifact status */
  status: 'proposed' | 'attached' | 'approved' | 'rejected' | 'superseded' | 'emitted';
}

/** Result of bottleneck detection for a single run. */
export interface BottleneckResult {
  agentKey: string;
  startedAt: string;
  /** Duration in hours that the run has been active */
  durationHours: number;
  status: 'blocked' | 'awaiting_human_input';
}

// ===== Core Computation Functions =====

/**
 * Computes comprehensive workflow metrics grouped by agent_key.
 *
 * For each agent_key:
 * - averageRunDurationMinutes: arithmetic mean of (finishedAt - startedAt) for completed runs
 * - handoffAcceptanceRate: accepted / total proposed handoffs (as percentage)
 * - failureRate: failed runs / total runs (as percentage)
 * - humanEscalationRate: awaiting_human_input runs / total runs (as percentage)
 * - bottleneckedRunCount: runs exceeding the threshold duration
 * - artifactPromotionSuccessRate: placeholder 0 (use computeArtifactPromotionSuccessRate separately)
 *
 * Edge cases:
 * - Empty inputs → empty array
 * - Zero-division → 0 rate
 * - Runs without finishedAt are excluded from duration average
 */
export function computeWorkflowMetrics(
  runs: AgentRunInput[],
  handoffs: HandoffInput[],
  thresholdHours: number = DEFAULT_BOTTLENECK_THRESHOLD_HOURS,
): AgentWorkflowMetrics[] {
  if (runs.length === 0) return [];

  // Group runs by agentKey
  const runsByAgent = groupBy(runs, (r) => r.agentKey);

  // Group handoffs by targetAgentKey (handoffs proposed TO the agent)
  const handoffsByTarget = groupBy(handoffs, (h) => h.targetAgentKey);

  // Collect all unique agent keys from runs
  const agentKeys = Object.keys(runsByAgent);

  return agentKeys.map((agentKey): AgentWorkflowMetrics => {
    const agentRuns = runsByAgent[agentKey] ?? [];
    const agentHandoffs = handoffsByTarget[agentKey] ?? [];

    // Average run duration (completed runs only)
    const completedRuns = agentRuns.filter(
      (r) => r.status === 'completed' && r.finishedAt !== null,
    );
    const averageRunDurationMinutes = computeAverageDurationMinutes(completedRuns);

    // Handoff acceptance rate
    const handoffAcceptanceRate = computeHandoffAcceptanceRate(agentHandoffs);

    // Failure rate
    const failureRate = safePercent(
      agentRuns.filter((r) => r.status === 'failed').length,
      agentRuns.length,
    );

    // Human escalation rate
    const humanEscalationRate = safePercent(
      agentRuns.filter((r) => r.status === 'awaiting_human_input').length,
      agentRuns.length,
    );

    // Bottlenecked run count
    const bottleneckedRunCount = countBottleneckedRuns(agentRuns, thresholdHours);

    return {
      agentKey,
      averageRunDurationMinutes,
      handoffAcceptanceRate,
      failureRate,
      humanEscalationRate,
      bottleneckedRunCount,
      artifactPromotionSuccessRate: 0, // Computed separately via computeArtifactPromotionSuccessRate
    };
  });
}

/**
 * Detects bottlenecked runs — runs in "blocked" or "awaiting_human_input" status
 * that have been active longer than the specified threshold.
 *
 * Duration is computed as (now - startedAt) for runs without finishedAt,
 * or (finishedAt - startedAt) for completed blocked runs.
 *
 * Edge cases:
 * - Empty runs → empty array
 * - Runs with finishedAt use that timestamp instead of "now"
 */
export function detectBottlenecks(
  runs: AgentRunInput[],
  thresholdHours: number = DEFAULT_BOTTLENECK_THRESHOLD_HOURS,
): BottleneckResult[] {
  const bottleneckStatuses: AgentRunInput['status'][] = ['blocked', 'awaiting_human_input'];
  const now = Date.now();

  return runs
    .filter((r) => bottleneckStatuses.includes(r.status))
    .map((r) => {
      const startMs = new Date(r.startedAt).getTime();
      const endMs = r.finishedAt ? new Date(r.finishedAt).getTime() : now;
      const durationHours = (endMs - startMs) / (1000 * 60 * 60);
      return {
        agentKey: r.agentKey,
        startedAt: r.startedAt,
        durationHours,
        status: r.status as 'blocked' | 'awaiting_human_input',
      };
    })
    .filter((b) => b.durationHours > thresholdHours);
}

/**
 * Computes artifact promotion success rate per agent_key.
 *
 * Success rate = emitted / (emitted + rejected + superseded) as percentage.
 * Only considers artifacts in terminal promotion states (emitted, rejected, superseded).
 * Artifacts in proposed/attached/approved are not yet in a terminal state and are excluded.
 *
 * Edge cases:
 * - No terminal artifacts for an agent → 0
 * - Empty input → empty record
 */
export function computeArtifactPromotionSuccessRate(
  artifacts: ArtifactStatusInput[],
): Record<string, number> {
  if (artifacts.length === 0) return {};

  const terminalStatuses = ['emitted', 'rejected', 'superseded'] as const;

  // Only consider artifacts in terminal states
  const terminalArtifacts = artifacts.filter((a) =>
    terminalStatuses.includes(a.status as (typeof terminalStatuses)[number]),
  );

  // Group by agentKey
  const byAgent = groupBy(terminalArtifacts, (a) => a.agentKey);

  const result: Record<string, number> = {};

  for (const [agentKey, agentArtifacts] of Object.entries(byAgent)) {
    const emittedCount = agentArtifacts.filter((a) => a.status === 'emitted').length;
    const totalTerminal = agentArtifacts.length;
    result[agentKey] = safePercent(emittedCount, totalTerminal);
  }

  return result;
}

// ===== Internal Helpers =====

/**
 * Groups an array of items by a key extracted via the keyFn.
 */
function groupBy<T>(items: T[], keyFn: (item: T) => string): Record<string, T[]> {
  const groups: Record<string, T[]> = {};
  for (const item of items) {
    const key = keyFn(item);
    if (!groups[key]) {
      groups[key] = [];
    }
    groups[key].push(item);
  }
  return groups;
}

/**
 * Computes percentage safely, returning 0 when denominator is 0.
 */
function safePercent(numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return (numerator / denominator) * 100;
}

/**
 * Computes arithmetic mean of run durations in minutes for completed runs.
 * Returns 0 if no valid completed runs exist.
 */
function computeAverageDurationMinutes(
  completedRuns: AgentRunInput[],
): number {
  if (completedRuns.length === 0) return 0;

  let totalMinutes = 0;
  let validCount = 0;

  for (const run of completedRuns) {
    if (run.finishedAt === null) continue;
    const startMs = new Date(run.startedAt).getTime();
    const endMs = new Date(run.finishedAt).getTime();
    const durationMinutes = (endMs - startMs) / (1000 * 60);
    if (durationMinutes >= 0) {
      totalMinutes += durationMinutes;
      validCount++;
    }
  }

  if (validCount === 0) return 0;
  return totalMinutes / validCount;
}

/**
 * Computes handoff acceptance rate as percentage.
 * Returns 0 when no handoffs exist.
 */
function computeHandoffAcceptanceRate(handoffs: HandoffInput[]): number {
  if (handoffs.length === 0) return 0;
  const acceptedCount = handoffs.filter((h) => h.accepted).length;
  return safePercent(acceptedCount, handoffs.length);
}

/**
 * Counts runs that exceed the bottleneck threshold.
 * Only considers runs in "blocked" or "awaiting_human_input" status.
 */
function countBottleneckedRuns(
  runs: AgentRunInput[],
  thresholdHours: number,
): number {
  const now = Date.now();
  const bottleneckStatuses: AgentRunInput['status'][] = ['blocked', 'awaiting_human_input'];

  return runs.filter((r) => {
    if (!bottleneckStatuses.includes(r.status)) return false;
    const startMs = new Date(r.startedAt).getTime();
    const endMs = r.finishedAt ? new Date(r.finishedAt).getTime() : now;
    const durationHours = (endMs - startMs) / (1000 * 60 * 60);
    return durationHours > thresholdHours;
  }).length;
}
