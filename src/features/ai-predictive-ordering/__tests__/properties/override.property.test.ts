// src/features/ai-predictive-ordering/__tests__/properties/override.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the pure order-quantity core of AI Predictive
// Ordering (Module: ai-predictive-ordering).
//
// **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 10.5**
//   - Property 8:  Override non-destructiveness and round-trip   [PURE / in-memory]
//   - Property 9:  Override validation                           [PURE / in-memory]
//   - Property 13: Auto-submit eligibility classification        [PURE / in-memory]
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All three properties describe the canonical order-quantity math implemented by
// the PURE module `utils/orderMath.ts`:
//
//   - effectiveQty(aiSuggestedQty, overrideQty) = coalesce(override, suggestion)
//     The AI_Suggested_Quantity is immutable; an Override_Quantity is layered on
//     top and the effective Order_Quantity is DERIVED, never stored (Req 6.1,
//     6.2, 6.3; P8).
//   - isWholeNonNegative(value): the override validation predicate — true iff a
//     finite, whole, non-negative number of packs (Req 6.4; P9). This models the
//     RPC's rejection of negative / non-whole-pack overrides.
//   - withinPar(orderQty, parLevel): the autonomy-seam classifier used here to
//     model the per-PO auto_submit_eligible rule (Req 10.5; P13).
//
// Auto-submit eligibility (P13) is modelled by a small pure predicate over a
// generated set of lines: a Purchase_Order is auto_submit_eligible IFF no line
// is CCP AND every line's Order_Quantity is within the branch Par_Level. The
// classification never triggers submission — this module never auto-submits.
//
// Everything runs fully in-memory with fast-check (>= 100 runs, deterministic
// seed) and executes on every `npm test` / `npx vitest run`.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { effectiveQty, isWholeNonNegative, withinPar } from '../../utils/orderMath';

// Pure properties are cheap, so run generously above the >= 100 floor.
const PURE_RUNS = 500;

// Deterministic seed so failures reproduce exactly across runs.
const FC_CONFIG = { numRuns: PURE_RUNS, seed: 1337 } as const;

// ===========================================================================
// Generators
// ===========================================================================

// A valid AI_Suggested_Quantity / Override_Quantity: a whole, non-negative
// number of packs within a realistic range.
const wholePackArb = fc.integer({ min: 0, max: 100_000 });

// An override slot: either a concrete whole-pack quantity, or "no override".
// `null` and `undefined` both model the absence of an override (Req 6.3).
const overrideSlotArb: fc.Arbitrary<number | null | undefined> = fc.oneof(
  wholePackArb,
  fc.constant(null),
  fc.constant(undefined),
);

// Candidate override values spanning valid + invalid space for the validation
// predicate (Req 6.4; P9): whole non-negatives, negatives, fractionals, and the
// non-finite NaN / +-Infinity values.
const validOverrideArb = fc.integer({ min: 0, max: 1_000_000 });
const negativeWholeArb = fc.integer({ min: -1_000_000, max: -1 });
const fractionalArb = fc
  .double({ min: -100_000, max: 100_000, noNaN: true, noDefaultInfinity: true })
  .filter((n) => !Number.isInteger(n));
const nonFiniteArb = fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);

// A purchase-order line for the auto-submit eligibility model (P13).
interface ModelLine {
  isCcp: boolean;
  orderQty: number;
  parLevel: number | null;
}

const modelLineArb: fc.Arbitrary<ModelLine> = fc.record({
  isCcp: fc.boolean(),
  orderQty: fc.integer({ min: 0, max: 10_000 }),
  // A present par level, or null (no ceiling => always within par).
  parLevel: fc.oneof(fc.integer({ min: 0, max: 10_000 }), fc.constant(null)),
});

// ===========================================================================
// Reference model for P13 (independent of the implementation under test)
// ===========================================================================

// A Purchase_Order is auto_submit_eligible IFF no line is CCP AND every line's
// Order_Quantity is within the branch Par_Level (Req 10.5). Reuses `withinPar`
// for the per-line par check, exactly as the engine would.
function isAutoSubmitEligible(lines: ModelLine[]): boolean {
  return lines.every((line) => !line.isCcp && withinPar(line.orderQty, line.parLevel));
}

// ===========================================================================
// Property 8: Override non-destructiveness and round-trip
// ===========================================================================

describe('Feature: ai-predictive-ordering, Property 8: Override non-destructiveness and round-trip', () => {
  it('effectiveQty returns the override when present and the AI suggestion when absent', () => {
    fc.assert(
      fc.property(wholePackArb, overrideSlotArb, (aiSuggestedQty, overrideQty) => {
        const effective = effectiveQty(aiSuggestedQty, overrideQty);
        if (overrideQty == null) {
          // No override => effective quantity is the AI suggestion.
          expect(effective).toBe(aiSuggestedQty);
        } else {
          // Override present => effective quantity is the override.
          expect(effective).toBe(overrideQty);
        }
      }),
      FC_CONFIG,
    );
  });

  it('setting then clearing an override returns the effective qty to the unchanged AI suggestion', () => {
    fc.assert(
      fc.property(wholePackArb, wholePackArb, (aiSuggestedQty, overrideQty) => {
        // The immutable AI suggestion is snapshotted up-front.
        const storedSuggestion = aiSuggestedQty;

        // SET the override: effective qty becomes the override value.
        const whileOverridden = effectiveQty(storedSuggestion, overrideQty);
        expect(whileOverridden).toBe(overrideQty);

        // CLEAR the override (null and undefined both model removal): effective
        // qty reverts to the unchanged AI suggestion.
        expect(effectiveQty(storedSuggestion, null)).toBe(aiSuggestedQty);
        expect(effectiveQty(storedSuggestion, undefined)).toBe(aiSuggestedQty);

        // The AI suggestion was never altered by layering / removing an override.
        expect(storedSuggestion).toBe(aiSuggestedQty);
      }),
      FC_CONFIG,
    );
  });

  it('the AI suggestion is never altered by any sequence of set/clear override operations', () => {
    fc.assert(
      fc.property(wholePackArb, fc.array(overrideSlotArb, { maxLength: 12 }), (aiSuggestedQty, ops) => {
        const storedSuggestion = aiSuggestedQty;
        for (const op of ops) {
          const effective = effectiveQty(storedSuggestion, op);
          // Each derivation matches coalesce(override, suggestion)...
          expect(effective).toBe(op == null ? aiSuggestedQty : op);
          // ...and never mutates the stored AI suggestion.
          expect(storedSuggestion).toBe(aiSuggestedQty);
        }
        expect(storedSuggestion).toBe(aiSuggestedQty);
      }),
      FC_CONFIG,
    );
  });
});

// ===========================================================================
// Property 9: Override validation
// ===========================================================================

describe('Feature: ai-predictive-ordering, Property 9: Override validation', () => {
  it('accepts every non-negative whole number of packs', () => {
    fc.assert(
      fc.property(validOverrideArb, (value) => {
        expect(isWholeNonNegative(value)).toBe(true);
      }),
      FC_CONFIG,
    );
  });

  it('rejects negative whole numbers (the RPC rejects negative overrides)', () => {
    fc.assert(
      fc.property(negativeWholeArb, (value) => {
        expect(isWholeNonNegative(value)).toBe(false);
      }),
      FC_CONFIG,
    );
  });

  it('rejects non-whole (fractional) pack quantities', () => {
    fc.assert(
      fc.property(fractionalArb, (value) => {
        expect(isWholeNonNegative(value)).toBe(false);
      }),
      FC_CONFIG,
    );
  });

  it('rejects NaN and the infinities', () => {
    fc.assert(
      fc.property(nonFiniteArb, (value) => {
        expect(isWholeNonNegative(value)).toBe(false);
      }),
      FC_CONFIG,
    );
  });

  it('accepts a value if and only if it is a finite non-negative integer (full input space)', () => {
    const anyNumberArb = fc.oneof(
      validOverrideArb,
      negativeWholeArb,
      fractionalArb,
      nonFiniteArb,
    );
    fc.assert(
      fc.property(anyNumberArb, (value) => {
        const expected = Number.isInteger(value) && value >= 0;
        expect(isWholeNonNegative(value)).toBe(expected);
      }),
      FC_CONFIG,
    );
  });
});

// ===========================================================================
// Property 13: Auto-submit eligibility classification
// ===========================================================================

describe('Feature: ai-predictive-ordering, Property 13: Auto-submit eligibility classification', () => {
  it('is eligible iff no line is CCP and every line is within par', () => {
    fc.assert(
      fc.property(fc.array(modelLineArb, { minLength: 0, maxLength: 20 }), (lines) => {
        const eligible = isAutoSubmitEligible(lines);

        const anyCcp = lines.some((line) => line.isCcp);
        const allWithinPar = lines.every((line) => withinPar(line.orderQty, line.parLevel));

        // The classification matches the spec rule exactly.
        expect(eligible).toBe(!anyCcp && allWithinPar);

        // Any CCP line forces ineligibility.
        if (anyCcp) {
          expect(eligible).toBe(false);
        }
        // Any line not within par forces ineligibility.
        if (!allWithinPar) {
          expect(eligible).toBe(false);
        }
      }),
      FC_CONFIG,
    );
  });

  it('adding a CCP line to an otherwise-eligible PO makes it ineligible', () => {
    fc.assert(
      fc.property(
        // Build lines guaranteed within par (par null => always within par) and
        // not CCP, so the base PO is eligible.
        fc.array(
          fc.record({
            isCcp: fc.constant(false),
            orderQty: fc.integer({ min: 0, max: 10_000 }),
            parLevel: fc.constant(null as number | null),
          }),
          { minLength: 0, maxLength: 10 },
        ),
        fc.integer({ min: 0, max: 10_000 }),
        (eligibleLines, ccpQty) => {
          expect(isAutoSubmitEligible(eligibleLines)).toBe(true);

          const ccpLine: ModelLine = { isCcp: true, orderQty: ccpQty, parLevel: null };
          expect(isAutoSubmitEligible([...eligibleLines, ccpLine])).toBe(false);
        },
      ),
      FC_CONFIG,
    );
  });

  it('a line whose Order_Quantity exceeds its Par_Level makes the PO ineligible', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 1, max: 10_000 }),
        (parLevel, excess) => {
          // Order strictly above par => not within par => not eligible.
          const overParLine: ModelLine = {
            isCcp: false,
            orderQty: parLevel + excess,
            parLevel,
          };
          expect(withinPar(overParLine.orderQty, overParLine.parLevel)).toBe(false);
          expect(isAutoSubmitEligible([overParLine])).toBe(false);
        },
      ),
      FC_CONFIG,
    );
  });

  it('an empty PO (no lines) is vacuously eligible: no CCP line and no par breach', () => {
    expect(isAutoSubmitEligible([])).toBe(true);
  });
});

