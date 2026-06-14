// src/features/ai-assistant-autonomy-ladder/utils/kpiMath.ts
//
// Pure KPI aggregations for the AI Assistant Autonomy Ladder + Guardrail (D2)
// (Req 10.1). These are the in-memory mirror of the ratios `get_autonomy_kpis`
// (20260606000011) computes from the append-only audit trail. Each ratio guards
// its denominator and returns `null` when there is nothing to measure (no
// division by zero, no misleading 0/0 = 0), so the UI can render "n/a" rather
// than a fabricated rate. This module is pure: no IO, no side effects,
// deterministic.

/**
 * Raw KPI counts read from the autonomous-action audit trail over a window.
 *
 * @property proposed         actions proposed (L1 drafts surfaced for approval)
 * @property approved         proposed actions a human approved
 * @property executed         autonomous executions (L2/L3 guardrail passes)
 * @property reversed         executed actions later reversed within their window
 * @property escalated        guardrail failures that produced an escalation
 * @property r02BoundExecuted r02_bound autonomous executions (safety invariant:
 *                            always zero)
 */
export interface KpiInputs {
  proposed: number;
  approved: number;
  executed: number;
  reversed: number;
  escalated: number;
  r02BoundExecuted: number;
}

/**
 * Proposal acceptance rate: `approved / proposed` (Req 10.1). Returns `null`
 * when `proposed === 0` (nothing was proposed, so there is no rate).
 *
 * @param i the KPI counts
 * @returns the acceptance ratio in [0, 1], or `null` when none were proposed
 */
export function proposalAcceptanceRate(i: KpiInputs): number | null {
  return i.proposed === 0 ? null : i.approved / i.proposed;
}

/**
 * Autonomous reversal rate: `reversed / executed` (Req 10.1). Returns `null`
 * when `executed === 0` (nothing was executed, so there is no rate).
 *
 * @param i the KPI counts
 * @returns the reversal ratio in [0, 1], or `null` when none were executed
 */
export function autonomousReversalRate(i: KpiInputs): number | null {
  return i.executed === 0 ? null : i.reversed / i.executed;
}

/**
 * Guardrail catch rate: `escalated / (escalated + executed)` (Req 10.1) — the
 * share of guardrail-gated attempts that were caught and escalated rather than
 * executed. Returns `null` when the denominator is zero (no gated attempts).
 *
 * @param i the KPI counts
 * @returns the catch ratio in [0, 1], or `null` when there were no gated attempts
 */
export function guardrailCatchRate(i: KpiInputs): number | null {
  const denom = i.escalated + i.executed;
  return denom === 0 ? null : i.escalated / denom;
}
