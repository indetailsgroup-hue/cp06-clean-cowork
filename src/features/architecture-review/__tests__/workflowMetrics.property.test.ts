// src/features/architecture-review/__tests__/workflowMetrics.property.test.ts
// Property-based test for workflow metrics and bottleneck detection (Property 10)
// **Validates: Requirements 7.1, 7.2, 7.4**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  computeWorkflowMetrics,
  detectBottlenecks,
  computeArtifactPromotionSuccessRate,
} from '../computations/workflowMetrics';
import type {
  AgentRunInput,
  HandoffInput,
  ArtifactStatusInput,
} from '../computations/workflowMetrics';
import { DEFAULT_BOTTLENECK_THRESHOLD_HOURS } from '../constants';

/**
 * Property 10: Workflow Metrics and Bottleneck Detection
 *
 * Verifies that:
 * - computeWorkflowMetrics correctly computes failure rate, human escalation rate,
 *   handoff acceptance rate, and average run duration per agent.
 * - detectBottlenecks only returns runs in 'blocked' or 'awaiting_human_input' status
 *   exceeding the threshold duration.
 * - computeArtifactPromotionSuccessRate correctly computes emitted/(emitted+rejected+superseded)
 *   per agent, ignoring non-terminal statuses.
 */
describe('Feature: system-architecture-review, Property 10: Workflow Metrics and Bottleneck Detection', () => {
  // ===== Arbitraries =====

  const agentKeyArb = fc.constantFrom('agent-a', 'agent-b', 'agent-c', 'agent-d', 'agent-e');

  const statusArb = fc.constantFrom<AgentRunInput['status']>(
    'completed', 'failed', 'blocked', 'awaiting_human_input', 'running',
  );

  /** Generate a pair of ISO timestamps where finishedAt >= startedAt */
  const timestampPairArb = fc.integer({ min: 1_600_000_000_000, max: 1_700_000_000_000 }).chain((startMs) =>
    fc.integer({ min: 0, max: 7 * 24 * 60 * 60 * 1000 }).map((offsetMs) => ({
      startedAt: new Date(startMs).toISOString(),
      finishedAt: new Date(startMs + offsetMs).toISOString(),
      startMs,
      endMs: startMs + offsetMs,
    })),
  );

  const agentRunArb: fc.Arbitrary<AgentRunInput> = fc.tuple(agentKeyArb, statusArb, timestampPairArb).map(
    ([agentKey, status, { startedAt, finishedAt }]) => ({
      agentKey,
      startedAt,
      finishedAt: status === 'running' ? null : finishedAt,
      status,
    }),
  );

  const handoffArb: fc.Arbitrary<HandoffInput> = fc.record({
    sourceAgentKey: agentKeyArb,
    targetAgentKey: agentKeyArb,
    accepted: fc.boolean(),
  });

  const artifactStatusArb = fc.constantFrom<ArtifactStatusInput['status']>(
    'proposed', 'attached', 'approved', 'rejected', 'superseded', 'emitted',
  );

  const artifactInputArb: fc.Arbitrary<ArtifactStatusInput> = fc.record({
    agentKey: agentKeyArb,
    status: artifactStatusArb,
  });

  // ===== computeWorkflowMetrics =====

  describe('computeWorkflowMetrics', () => {
    it('should return empty array when runs are empty', () => {
      fc.assert(
        fc.property(fc.array(handoffArb, { maxLength: 10 }), (handoffs) => {
          const result = computeWorkflowMetrics([], handoffs);
          expect(result).toEqual([]);
        }),
        { numRuns: 200 },
      );
    });

    it('should compute failureRate = (failed / total) * 100 per agent', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.array(handoffArb, { maxLength: 10 }),
          (runs, handoffs) => {
            const result = computeWorkflowMetrics(runs, handoffs);

            for (const metrics of result) {
              const agentRuns = runs.filter((r) => r.agentKey === metrics.agentKey);
              const failedCount = agentRuns.filter((r) => r.status === 'failed').length;
              const expectedRate = agentRuns.length === 0 ? 0 : (failedCount / agentRuns.length) * 100;
              expect(metrics.failureRate).toBeCloseTo(expectedRate, 5);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should compute humanEscalationRate = (awaiting_human_input / total) * 100 per agent', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.array(handoffArb, { maxLength: 10 }),
          (runs, handoffs) => {
            const result = computeWorkflowMetrics(runs, handoffs);

            for (const metrics of result) {
              const agentRuns = runs.filter((r) => r.agentKey === metrics.agentKey);
              const escalatedCount = agentRuns.filter((r) => r.status === 'awaiting_human_input').length;
              const expectedRate = agentRuns.length === 0 ? 0 : (escalatedCount / agentRuns.length) * 100;
              expect(metrics.humanEscalationRate).toBeCloseTo(expectedRate, 5);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should compute handoffAcceptanceRate = (accepted / total handoffs for target agent) * 100', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.array(handoffArb, { maxLength: 20 }),
          (runs, handoffs) => {
            const result = computeWorkflowMetrics(runs, handoffs);

            for (const metrics of result) {
              const agentHandoffs = handoffs.filter((h) => h.targetAgentKey === metrics.agentKey);
              const acceptedCount = agentHandoffs.filter((h) => h.accepted).length;
              const expectedRate = agentHandoffs.length === 0 ? 0 : (acceptedCount / agentHandoffs.length) * 100;
              expect(metrics.handoffAcceptanceRate).toBeCloseTo(expectedRate, 5);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should compute averageRunDurationMinutes as mean of completed run durations', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.array(handoffArb, { maxLength: 5 }),
          (runs, handoffs) => {
            const result = computeWorkflowMetrics(runs, handoffs);

            for (const metrics of result) {
              const completedRuns = runs.filter(
                (r) => r.agentKey === metrics.agentKey && r.status === 'completed' && r.finishedAt !== null,
              );

              if (completedRuns.length === 0) {
                expect(metrics.averageRunDurationMinutes).toBe(0);
              } else {
                let totalMinutes = 0;
                let validCount = 0;
                for (const run of completedRuns) {
                  const startMs = new Date(run.startedAt).getTime();
                  const endMs = new Date(run.finishedAt!).getTime();
                  const durationMinutes = (endMs - startMs) / (1000 * 60);
                  if (durationMinutes >= 0) {
                    totalMinutes += durationMinutes;
                    validCount++;
                  }
                }
                const expectedAvg = validCount === 0 ? 0 : totalMinutes / validCount;
                expect(metrics.averageRunDurationMinutes).toBeCloseTo(expectedAvg, 5);
              }
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should produce rates in [0, 100] range', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.array(handoffArb, { maxLength: 10 }),
          (runs, handoffs) => {
            const result = computeWorkflowMetrics(runs, handoffs);

            for (const metrics of result) {
              expect(metrics.failureRate).toBeGreaterThanOrEqual(0);
              expect(metrics.failureRate).toBeLessThanOrEqual(100);
              expect(metrics.humanEscalationRate).toBeGreaterThanOrEqual(0);
              expect(metrics.humanEscalationRate).toBeLessThanOrEqual(100);
              expect(metrics.handoffAcceptanceRate).toBeGreaterThanOrEqual(0);
              expect(metrics.handoffAcceptanceRate).toBeLessThanOrEqual(100);
              expect(metrics.averageRunDurationMinutes).toBeGreaterThanOrEqual(0);
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  // ===== detectBottlenecks =====

  describe('detectBottlenecks', () => {
    it('should only return runs with status blocked or awaiting_human_input', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.integer({ min: 1, max: 168 }),
          (runs, threshold) => {
            const results = detectBottlenecks(runs, threshold);

            for (const b of results) {
              expect(['blocked', 'awaiting_human_input']).toContain(b.status);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should only include runs exceeding threshold hours', () => {
      fc.assert(
        fc.property(
          fc.array(agentRunArb, { minLength: 1, maxLength: 20 }),
          fc.integer({ min: 1, max: 168 }),
          (runs, threshold) => {
            const results = detectBottlenecks(runs, threshold);

            for (const b of results) {
              expect(b.durationHours).toBeGreaterThan(threshold);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should compute durationHours = (endMs - startMs) / (1000 * 60 * 60) for runs with finishedAt', () => {
      // Generate a single blocked run with a guaranteed long duration so threshold=0 is always exceeded
      const blockedRunArb = fc.integer({ min: 1_600_000_000_000, max: 1_690_000_000_000 }).chain((startMs) =>
        fc.integer({ min: 3600000, max: 7 * 24 * 60 * 60 * 1000 }).chain((offsetMs) => // at least 1 hour
          fc.constantFrom<'blocked' | 'awaiting_human_input'>('blocked', 'awaiting_human_input').map((status) => ({
            run: {
              agentKey: 'test-agent',
              startedAt: new Date(startMs).toISOString(),
              finishedAt: new Date(startMs + offsetMs).toISOString(),
              status,
            } as AgentRunInput,
            expectedHours: offsetMs / (1000 * 60 * 60),
          })),
        ),
      );

      fc.assert(
        fc.property(blockedRunArb, ({ run, expectedHours }) => {
          const results = detectBottlenecks([run], 0);
          expect(results.length).toBe(1);
          expect(results[0].durationHours).toBeCloseTo(expectedHours, 5);
        }),
        { numRuns: 200 },
      );
    });

    it('should use DEFAULT_BOTTLENECK_THRESHOLD_HOURS (24) when no threshold provided', () => {
      // Runs that are definitely over 24 hours
      const longBlockedRunArb = fc.integer({ min: 1_600_000_000_000, max: 1_690_000_000_000 }).map((startMs) => ({
        agentKey: 'test',
        startedAt: new Date(startMs).toISOString(),
        finishedAt: new Date(startMs + 25 * 60 * 60 * 1000).toISOString(), // 25 hours later
        status: 'blocked' as const,
      }));

      fc.assert(
        fc.property(fc.array(longBlockedRunArb, { minLength: 1, maxLength: 5 }), (runs) => {
          const results = detectBottlenecks(runs);
          // All runs are 25 hours which > 24 (default threshold)
          expect(results.length).toBe(runs.length);
          for (const b of results) {
            expect(b.durationHours).toBeGreaterThan(DEFAULT_BOTTLENECK_THRESHOLD_HOURS);
          }
        }),
        { numRuns: 200 },
      );
    });

    it('should return empty array for empty input', () => {
      const result = detectBottlenecks([]);
      expect(result).toEqual([]);
    });
  });

  // ===== computeArtifactPromotionSuccessRate =====

  describe('computeArtifactPromotionSuccessRate', () => {
    it('should return empty record for empty input', () => {
      const result = computeArtifactPromotionSuccessRate([]);
      expect(result).toEqual({});
    });

    it('should compute success rate = emitted / (emitted + rejected + superseded) * 100 per agent', () => {
      fc.assert(
        fc.property(
          fc.array(artifactInputArb, { minLength: 1, maxLength: 30 }),
          (artifacts) => {
            const result = computeArtifactPromotionSuccessRate(artifacts);

            // Group terminal artifacts by agent
            const terminalStatuses = ['emitted', 'rejected', 'superseded'];
            const terminalByAgent: Record<string, ArtifactStatusInput[]> = {};

            for (const a of artifacts) {
              if (terminalStatuses.includes(a.status)) {
                if (!terminalByAgent[a.agentKey]) terminalByAgent[a.agentKey] = [];
                terminalByAgent[a.agentKey].push(a);
              }
            }

            for (const [agentKey, agentArtifacts] of Object.entries(terminalByAgent)) {
              const emittedCount = agentArtifacts.filter((a) => a.status === 'emitted').length;
              const totalTerminal = agentArtifacts.length;
              const expectedRate = totalTerminal === 0 ? 0 : (emittedCount / totalTerminal) * 100;
              expect(result[agentKey]).toBeCloseTo(expectedRate, 5);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should exclude non-terminal statuses (proposed, attached, approved)', () => {
      fc.assert(
        fc.property(
          fc.array(artifactInputArb, { minLength: 1, maxLength: 30 }),
          (artifacts) => {
            const result = computeArtifactPromotionSuccessRate(artifacts);

            // Agents that have ONLY non-terminal statuses should not appear in results
            const nonTerminalStatuses = ['proposed', 'attached', 'approved'];
            const agentKeys = [...new Set(artifacts.map((a) => a.agentKey))];

            for (const agentKey of agentKeys) {
              const agentArtifacts = artifacts.filter((a) => a.agentKey === agentKey);
              const hasTerminal = agentArtifacts.some((a) => !nonTerminalStatuses.includes(a.status));

              if (!hasTerminal) {
                expect(result[agentKey]).toBeUndefined();
              }
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('should produce rates in [0, 100] range', () => {
      fc.assert(
        fc.property(
          fc.array(artifactInputArb, { minLength: 1, maxLength: 30 }),
          (artifacts) => {
            const result = computeArtifactPromotionSuccessRate(artifacts);

            for (const rate of Object.values(result)) {
              expect(rate).toBeGreaterThanOrEqual(0);
              expect(rate).toBeLessThanOrEqual(100);
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
