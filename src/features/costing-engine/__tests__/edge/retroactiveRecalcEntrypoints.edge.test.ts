// src/features/costing-engine/__tests__/edge/retroactiveRecalcEntrypoints.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the backdated-version / credit-note retroactive-recalc
// ENTRYPOINTS (Req 8.1, 8.2). PURE, in-memory (no DB). recalc_retroactive_cogs
// (20260608000008) is the single SECURITY DEFINER entrypoint for all three
// triggers; it identifies affected Posted_Snapshots in a Closed_Period, fails
// closed on explosion_failed per subject, and APPENDS a retroactive_adjustment
// (never overwriting the original). The identification + append + A16 gate are
// DB-side and exercised by the env-gated DB suites.
//
// Where representable we pin the request contract + the trigger mapping:
//   - recalcRetroactiveCogsSchema ACCEPTS the backdated-recipe entrypoint
//     (Req 8.1) and the credit-note entrypoint (Req 8.2) — and corrected_price —
//     each with a valid subject (recipe_version_id) + sales_type + period;
//   - it REJECTS an unknown trigger, a malformed subject, and an empty period;
//   - the trigger label maps the real-world cause to the retro_trigger enum the
//     entrypoint records.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { recalcRetroactiveCogsSchema } from '../../schemas/retroAdjustmentSchema';
import { type RetroTrigger } from '../../types/costing';

const RECIPE_VERSION = '11111111-1111-1111-1111-111111111111';

function recalcRequest(trigger: unknown) {
  return {
    trigger,
    recipe_version_id: RECIPE_VERSION,
    sales_type: 'dine_in' as const,
    period: '2026-02',
  };
}

describe('retroactive-recalc entrypoints — request contract (Req 8.1, 8.2)', () => {
  it('accepts the BACKDATED RecipeVersion entrypoint (Req 8.1)', () => {
    const result = recalcRetroactiveCogsSchema.safeParse(recalcRequest('backdated_recipe'));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.trigger).toBe('backdated_recipe');
    expect(result.data.recipe_version_id).toBe(RECIPE_VERSION);
    expect(result.data.period).toBe('2026-02');
  });

  it('accepts the delayed CREDIT NOTE entrypoint (Req 8.2)', () => {
    const result = recalcRetroactiveCogsSchema.safeParse(recalcRequest('credit_note'));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.trigger).toBe('credit_note');
  });

  it('accepts the corrected Actual_Purchase_Price entrypoint (Req 8.2)', () => {
    const result = recalcRetroactiveCogsSchema.safeParse(recalcRequest('corrected_price'));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.trigger).toBe('corrected_price');
  });

  it('rejects an unknown trigger label', () => {
    const result = recalcRetroactiveCogsSchema.safeParse(recalcRequest('manual_fiddle'));
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('trigger'))).toBe(true);
  });

  it('rejects a malformed recipe_version_id subject', () => {
    const result = recalcRetroactiveCogsSchema.safeParse({
      ...recalcRequest('backdated_recipe'),
      recipe_version_id: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('recipe_version_id'))).toBe(true);
  });

  it('rejects an empty Costing_Period', () => {
    const result = recalcRetroactiveCogsSchema.safeParse({
      ...recalcRequest('backdated_recipe'),
      period: '   ',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('period'))).toBe(true);
  });
});

// =============================================================================
// Req 8.1 / 8.2 — trigger mapping the entrypoint records, modelled.
// DB OWNER: recalc_retroactive_cogs (20260608000008) persists this as the
// retro_trigger enum on the appended retroactive_adjustment.
// =============================================================================

type RetroCause = 'recipe_backdated' | 'credit_note_received' | 'purchase_price_corrected';

/** Pure model of the real-world cause -> retro_trigger enum mapping. */
function triggerForCause(cause: RetroCause): RetroTrigger {
  switch (cause) {
    case 'recipe_backdated':
      return 'backdated_recipe'; // Req 8.1
    case 'credit_note_received':
      return 'credit_note'; // Req 8.2
    case 'purchase_price_corrected':
      return 'corrected_price'; // Req 8.2
  }
}

describe('retroactive-recalc trigger mapping (Req 8.1, 8.2)', () => {
  it('maps a backdated RecipeVersion to the backdated_recipe trigger (Req 8.1)', () => {
    expect(triggerForCause('recipe_backdated')).toBe('backdated_recipe');
  });

  it('maps a delayed credit note to the credit_note trigger (Req 8.2)', () => {
    expect(triggerForCause('credit_note_received')).toBe('credit_note');
  });

  it('maps a corrected purchase price to the corrected_price trigger (Req 8.2)', () => {
    expect(triggerForCause('purchase_price_corrected')).toBe('corrected_price');
  });
});
