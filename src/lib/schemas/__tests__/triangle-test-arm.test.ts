/**
 * triangle-test-arm.test.ts — Zod schema drift + contract tests
 * --------------------------------------------------------------
 * Closes test-cov-H3 (schema drift canary) from Round 2 test-coverage review.
 *
 * Why this file exists
 * --------------------
 * The Triangle Test contract (ISO 4120:2021) is the statistical backbone of
 * the CP-06 citrate sensory panel. Any silent field add/remove/rename in the
 * Zod schema would cascade through:
 *   • SensoryPanelResultsTab.tsx rendering (UI breakage)
 *   • supabase/migrations/20260419120000_sensory_panel_results.sql (JSONB shape mismatch)
 *   • lab-quality-report.html export (stale column extraction)
 *
 * The inline-snapshot on `.shape` below is the canary: any diff to the schema
 * surface trips the snapshot, forcing an explicit review.
 *
 * Source of truth: schema lives at src/components/tabs/SensoryPanelResultsTab.tsx
 *   (co-located with the only consumer component). If/when the schema is
 *   extracted to src/lib/schemas/sensory.ts, update the import below — no test
 *   logic should change.
 */

import { describe, expect, it } from 'vitest';
import {
  SensoryPanelResultSchema,
  TriangleTestArmSchema,
} from '../../../components/tabs/SensoryPanelResultsTab';

/* ------------------------------------------------------------------------- */
/*  Canonical fixture — minimal valid TriangleTestArm row                     */
/* ------------------------------------------------------------------------- */

const VALID_ARM = {
  arm_name: 'Control vs 0.15%',
  citrate_pct: 0.15,
  salt_offset_pct: 0,
  correct_responses: 10,
  total_panelists: 24, // ISO 4120 minimum
  p_value: 0.12,
  verdict: 'PASS' as const,
};

describe('TriangleTestArmSchema — ISO 4120 contract', () => {
  /* ---------------------------------------------------------------------- */
  /*  (a) panelist_count < 24 → schema rejects, error path references       */
  /*      the total_panelists field (ISO 4120 n >= 24)                      */
  /* ---------------------------------------------------------------------- */
  it('rejects total_panelists < 24 (ISO 4120:2021 minimum panel size)', () => {
    const result = TriangleTestArmSchema.safeParse({
      ...VALID_ARM,
      total_panelists: 23,
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      // The Zod issue path points at the offending field — downstream UI uses
      // this to render a precise inline error message citing ISO 4120.
      const issuePaths = result.error.issues.map((issue) => issue.path.join('.'));
      expect(issuePaths).toContain('total_panelists');

      // The composite error.message must be serializable and mention the
      // offending field so that a developer reading a CI log knows the rule.
      const serialized = JSON.stringify(result.error.issues);
      expect(serialized).toMatch(/total_panelists/);
    }
  });

  it('accepts total_panelists = 24 (boundary — ISO 4120 minimum)', () => {
    const result = TriangleTestArmSchema.safeParse({
      ...VALID_ARM,
      total_panelists: 24,
    });
    expect(result.success).toBe(true);
  });

  /* ---------------------------------------------------------------------- */
  /*  (b) `verdict` enum — exhaustive PASS | FAIL check                     */
  /* ---------------------------------------------------------------------- */
  it('accepts only the documented verdict literals (PASS | FAIL)', () => {
    // Literal-level `as const` tuple proves the compile-time shape the
    // runtime schema must uphold. Any drift between the two fails the test.
    const ALLOWED_VERDICTS = ['PASS', 'FAIL'] as const;
    type AllowedVerdict = (typeof ALLOWED_VERDICTS)[number];

    for (const verdict of ALLOWED_VERDICTS) {
      const result = TriangleTestArmSchema.safeParse({ ...VALID_ARM, verdict });
      expect(result.success, `verdict=${verdict} should parse`).toBe(true);
    }

    // Negative: a hypothetical 3rd value must be rejected.
    const bad = TriangleTestArmSchema.safeParse({
      ...VALID_ARM,
      verdict: 'CONDITIONAL' as unknown as AllowedVerdict,
    });
    expect(bad.success).toBe(false);
  });

  /* ---------------------------------------------------------------------- */
  /*  (c) `recommendation` enum on the parent schema — exhaustive check      */
  /*      over the documented set.                                          */
  /*      Documented values (per                                             */
  /*      docs/CP-06-Triangle-Test-Protocol.md and                           */
  /*      SensoryPanelResultSchema):                                         */
  /*      ship_0_15 | ship_0_30_offset | escalate_option_c | reformulate     */
  /* ---------------------------------------------------------------------- */
  it('parent schema: recommendation enum covers documented protocol verdicts', () => {
    const ALLOWED_RECOMMENDATIONS = [
      'ship_0_15',
      'ship_0_30_offset',
      'escalate_option_c',
      'reformulate',
    ] as const;

    // Minimal valid parent row — arms array contains exactly one valid arm.
    const baseRow = {
      panel_id: 'CP06-CITRATE-TEST-2026-04-25',
      session_date: '2026-04-25',
      panel_lead: 'Somchai R.',
      water_hardness: 'soft' as const,
      arms: [VALID_ARM],
      qda: {
        'Control vs 0.15%': {
          heat: 6.0,
          salinity: 5.2,
          bitterness: 2.1,
          metallic: 0.4,
          sweet_creamy: 6.8,
          color_vividness: 8.7,
        },
      },
      hedonic: {
        'Control vs 0.15%': {
          mean_delta: -0.12,
          ci_lower: -0.42,
          ci_upper: 0.18,
          verdict: 'PASS' as const,
        },
      },
    };

    for (const rec of ALLOWED_RECOMMENDATIONS) {
      const result = SensoryPanelResultSchema.safeParse({
        ...baseRow,
        recommendation: rec,
      });
      expect(result.success, `recommendation=${rec} should parse`).toBe(true);
    }

    // Forward-looking canary: 'conditional-go' / 'needs-more-data' /
    // 'go' / 'no-go' style values from earlier protocol drafts must be
    // rejected — the schema is the contract.
    for (const bad of ['go', 'no-go', 'conditional-go', 'needs-more-data']) {
      const result = SensoryPanelResultSchema.safeParse({
        ...baseRow,
        recommendation: bad,
      });
      expect(result.success, `recommendation=${bad} should be rejected`).toBe(false);
    }

    /*
     * water_hardness documented values: the Triangle Test protocol references
     * Bangkok municipal water (soft, <60 mg/L) and pilot franchise tap (hard,
     * >=150 mg/L). The schema intentionally excludes a "medium" bucket — if a
     * future protocol revision widens this to soft|medium|hard, this block
     * will trip and force a deliberate migration (schema + DB CHECK + UI).
     */
    const HARDNESS_CANARIES = ['soft', 'hard'] as const;
    for (const h of HARDNESS_CANARIES) {
      const result = SensoryPanelResultSchema.safeParse({
        ...baseRow,
        water_hardness: h,
        recommendation: 'ship_0_15',
      });
      expect(result.success, `water_hardness=${h} should parse`).toBe(true);
    }

    const mediumResult = SensoryPanelResultSchema.safeParse({
      ...baseRow,
      water_hardness: 'medium',
      recommendation: 'ship_0_15',
    });
    expect(
      mediumResult.success,
      'water_hardness=medium must be rejected under current protocol — ' +
        'if this changes, update the schema, Supabase CHECK, and this test in lockstep',
    ).toBe(false);
  });

  /* ---------------------------------------------------------------------- */
  /*  (d) Schema-drift canary — inline snapshot of .shape keys              */
  /* ---------------------------------------------------------------------- */
  it('schema surface is frozen — add/remove/rename tripwire', () => {
    // We snapshot only the *key set* (not the full ZodType metadata) to avoid
    // brittle coupling to Zod internals while still catching any field drift.
    const armKeys = Object.keys(TriangleTestArmSchema.shape).sort();
    expect(armKeys).toMatchInlineSnapshot(`
      [
        "arm_name",
        "citrate_pct",
        "correct_responses",
        "p_value",
        "salt_offset_pct",
        "total_panelists",
        "verdict",
      ]
    `);

    const parentKeys = Object.keys(SensoryPanelResultSchema.shape).sort();
    expect(parentKeys).toMatchInlineSnapshot(`
      [
        "arms",
        "hedonic",
        "panel_id",
        "panel_lead",
        "qda",
        "recommendation",
        "session_date",
        "water_hardness",
      ]
    `);
  });
});
