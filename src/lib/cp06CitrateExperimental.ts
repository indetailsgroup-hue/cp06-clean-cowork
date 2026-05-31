/**
 * CP-06 + Trisodium citrate (E331(iii)) overlay — EXPERIMENTAL constants.
 *
 * Status: CONDITIONAL-GO (R&D `/cp-recipe-review` 2026-04-19)
 *  - Safety GATE: PASS (pH 4.72 predicted, a_w 0.92, Na⁺ offset via −10..15% salt)
 *  - Cost / QA:   PASS
 *  - Sensory:     PENDING ISO 4120 triangle test (n ≥ 24 panelists)
 *
 * NOT production-binding. Do not wire these values into HACCP decision
 * logic without a full food-science-reviewer sign-off per R-02.
 * Gated behind `FEATURE_FLAGS.CP06_CITRATE_OVERLAY` (default OFF).
 *
 * Source of truth:
 *  - PH_WITH_CITRATE_PREDICTED → 7-day cold-chain test matrix,
 *    Node Patch Proposal CP-06-2026-04-19-citrate.md
 *  - CITRATE_PCT_W_W + salt mitigation band → sensory agent Option A
 */
export const CP06_CITRATE_EXPERIMENTAL = {
  PH_WITH_CITRATE_PREDICTED: 4.72,           // 7-day cold-chain predicted pH
  CITRATE_PCT_W_W: 0.3,                      // 30 g / 10 kg paste basis
  CITRATE_MITIGATION_SALT_REDUCTION_MIN: 0.1,  // 10% salt reduction floor
  CITRATE_MITIGATION_SALT_REDUCTION_MAX: 0.15, // 15% salt reduction ceiling
} as const;

export type CP06CitrateExperimentalKey = keyof typeof CP06_CITRATE_EXPERIMENTAL;
