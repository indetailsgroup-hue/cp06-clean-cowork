/**
 * CP-06 (Green Curry Paste) — authoritative HACCP limits.
 *
 * This module contains ONLY production-binding limits that have been
 * reviewed + signed off by food-science-reviewer per R-02.
 * Experimental / CONDITIONAL values (citrate overlay, predicted pH,
 * mitigation bands) live in `cp06CitrateExperimental.ts` and MUST NOT
 * be re-exported from here.
 *
 * Source of truth:
 *  - CHLOROPHYLLASE_MAX_C → MASTER_AI_PROMPT_PACKAGE_V1.json hard_limits.cp06
 *    (also CCP-04 in HACCP-Master-Table.md)
 *  - PH_BASELINE → current production raw-paste target (optimal 5.8)
 */
export const CP06_HACCP = {
  CHLOROPHYLLASE_MAX_C: 20, // CCP-04 hard limit (grinding temperature)
  PH_BASELINE: 5.8,         // current production pH (non-ambient-shelf-stable path)
  // CCP-07 pH hard limit 4.6 (see HACCP-Master-Table). Baseline 5.8 > 4.6 →
  // product is NOT on shelf-stable-ambient path; it is chilled-chain only.
} as const;

export type CP06HaccpKey = keyof typeof CP06_HACCP;
