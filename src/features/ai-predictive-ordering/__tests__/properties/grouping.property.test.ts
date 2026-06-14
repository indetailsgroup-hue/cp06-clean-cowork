// src/features/ai-predictive-ordering/__tests__/properties/grouping.property.test.ts
//
// Property-based tests for the AI Predictive Ordering pure grouping + packing
// core: per-supplier grouping, pack rounding, and deterministic supplier
// selection.
//
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**
//
// Covered correctness properties (from design.md "Correctness Properties"):
//   • Property 5: Per-supplier grouping
//       — for any set of Ingredients with positive Net_Requirement and their
//         Supplier_Item links, the engine produces exactly one Purchase_Order
//         per Supplier, every suppliable positive-net Ingredient's line appears
//         on the Purchase_Order of its selected Supplier, and any Ingredient
//         with no Supplier_Item link is reported as unsuppliable and excluded
//         from every Purchase_Order (Req 4.1, 4.2, 4.5).
//   • Property 6: Pack rounding
//       — for any positive Net_Requirement and positive Pack_Size, the
//         AI_Suggested_Quantity equals ceil(net / pack_size), is a non-negative
//         whole number, satisfies qty * pack_size >= net (covers the
//         requirement) and (qty - 1) * pack_size < net (no over-rounding by a
//         whole pack); non-positive net or pack_size yields 0 (Req 4.3, 4.4).
//   • Property 7: Deterministic supplier selection
//       — for any Ingredient offered by more than one Supplier, selection is
//         deterministic (lowest preferenceRank, ties broken by lowest
//         supplierId); re-running on a shuffled copy of the same links yields
//         the same assignment; Ingredients with no Supplier go to
//         unsuppliableIngredients (Req 4.6).
//
// Harness choice
// --------------
// `groupBySupplier` and `packsForNet` are PURE functions, so Properties 5, 6,
// and 7 are tested entirely IN-MEMORY with fast-check (>= 100 runs). No
// database is required and these always run on the default `npm test`.
//
// How to run
// ----------
//   npx vitest run src/features/ai-predictive-ordering/__tests__/properties/grouping.property.test.ts

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  groupBySupplier,
  type SupplierItemLink,
} from '../../utils/grouping';
import { packsForNet } from '../../utils/packing';

const NUM_RUNS = 200;

/* ------------------------------------------------------------------------- */
/*  Arbitraries                                                               */
/* ------------------------------------------------------------------------- */

// Stable pools of Ingredient / Supplier identifiers so collisions (an
// ingredient offered by several suppliers; multiple ingredients per supplier)
// happen often enough to exercise grouping and selection.
const INGREDIENT_POOL = [
  'ing-coconut-milk',
  'ing-rice-noodle',
  'ing-chicken',
  'ing-lemongrass',
  'ing-fish-sauce',
  'ing-galangal',
  'ing-palm-sugar',
  'ing-thai-basil',
];

const SUPPLIER_POOL = [
  'sup-alpha',
  'sup-bravo',
  'sup-charlie',
  'sup-delta',
  'sup-echo',
];

const ingredientIdArb = fc.constantFrom(...INGREDIENT_POOL);
const supplierIdArb = fc.constantFrom(...SUPPLIER_POOL);

// Pack_Size is always > 0 on a real Supplier_Item link.
const packSizeArb = fc.integer({ min: 1, max: 500 });

// preferenceRank: a small range so ties are common (exercises the
// tie-break-by-supplierId path of P7).
const preferenceRankArb = fc.integer({ min: 0, max: 3 });

const supplierLinkArb: fc.Arbitrary<SupplierItemLink> = fc.record({
  ingredientId: ingredientIdArb,
  supplierId: supplierIdArb,
  packSize: packSizeArb,
  preferenceRank: preferenceRankArb,
});

// A set of Supplier_Item links. The real `supplier_item_unique (supplier_id,
// ingredient_id)` constraint means a given supplier offers a given ingredient
// at most once, so we dedupe on (ingredientId, supplierId) — keeping the first
// occurrence — to stay inside the valid input space. (With distinct suppliers
// per ingredient, the lowest-preferenceRank / lowest-supplierId tie-break is
// total and selection is fully deterministic.)
const linksArb = fc
  .array(supplierLinkArb, { minLength: 0, maxLength: 24 })
  .map((links) => {
    const seen = new Set<string>();
    const out: SupplierItemLink[] = [];
    for (const link of links) {
      const key = `${link.ingredientId}\u0000${link.supplierId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(link);
    }
    return out;
  });

// Net_Requirement per ingredient. A mix of positive, zero, and negative values
// so the "only positive net appears" rule is exercised. Modeled on
// numeric(14,4): we use finite numbers with up to 4 decimal places.
const netValueArb = fc
  .integer({ min: -5_000, max: 5_000_0 })
  .map((n) => n / 10); // values like 1234.5, -25.0, 0

const netByIngredientArb: fc.Arbitrary<Record<string, number>> = fc
  .array(fc.tuple(ingredientIdArb, netValueArb), { minLength: 0, maxLength: 12 })
  .map((pairs) => {
    const rec: Record<string, number> = {};
    for (const [id, v] of pairs) rec[id] = v; // last write wins -> unique keys
    return rec;
  });

/* ------------------------------------------------------------------------- */
/*  Independent reference implementations (NOT the code under test)           */
/* ------------------------------------------------------------------------- */

/**
 * Reference deterministic winner: lowest preferenceRank, ties broken by lowest
 * supplierId. Mirrors the documented selection rule independently so the test
 * does not merely restate the implementation.
 */
function expectedWinner(links: readonly SupplierItemLink[]): SupplierItemLink | null {
  let chosen: SupplierItemLink | null = null;
  for (const link of links) {
    if (
      chosen === null ||
      link.preferenceRank < chosen.preferenceRank ||
      (link.preferenceRank === chosen.preferenceRank && link.supplierId < chosen.supplierId)
    ) {
      chosen = link;
    }
  }
  return chosen;
}

/** Fisher-Yates shuffle driven by a fast-check-provided permutation seed. */
function shuffleWith<T>(arr: readonly T[], swaps: readonly number[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = swaps.length > 0 ? swaps[(out.length - 1 - i) % swaps.length] % (i + 1) : 0;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ========================================================================= */
/*  Property 5: Per-supplier grouping                                         */
/*  (Requirements 4.1, 4.2, 4.5)                                              */
/* ========================================================================= */

describe('Feature: ai-predictive-ordering, Property 5: Per-supplier grouping', () => {
  it('produces exactly one PO per supplier, places every suppliable positive-net ingredient under exactly one supplier, and reports the rest as unsuppliable', () => {
    fc.assert(
      fc.property(netByIngredientArb, linksArb, (netByIngredient, links) => {
        const { posBySupplier, unsuppliableIngredients } = groupBySupplier(
          netByIngredient,
          links,
        );

        // Which ingredients SHOULD appear: positive, finite net AND at least one
        // supplier link.
        const linkedIngredients = new Set(links.map((l) => l.ingredientId));
        const positiveNetIngredients = Object.keys(netByIngredient).filter(
          (id) => Number.isFinite(netByIngredient[id]) && netByIngredient[id] > 0,
        );
        const expectedSuppliable = positiveNetIngredients.filter((id) =>
          linkedIngredients.has(id),
        );
        const expectedUnsuppliable = positiveNetIngredients.filter(
          (id) => !linkedIngredients.has(id),
        );

        // Collect every line that was placed.
        const allLines = Object.values(posBySupplier).flat();

        // Each line is stored under the key equal to its own supplierId, and
        // that supplier is the deterministically selected one (one PO per
        // supplier is implied by the record keying; we assert the placement).
        for (const supplierId of Object.keys(posBySupplier)) {
          for (const line of posBySupplier[supplierId]) {
            expect(line.supplierId).toBe(supplierId);
          }
        }

        // Every suppliable positive-net ingredient appears exactly once across
        // all POs (no missing, no duplicates).
        const placedIngredients = allLines.map((l) => l.ingredientId);
        expect(placedIngredients.length).toBe(new Set(placedIngredients).size); // no dup
        expect(new Set(placedIngredients)).toEqual(new Set(expectedSuppliable));

        // The count of distinct suppliers in the output equals the count of
        // distinct chosen suppliers across the placed lines (exactly one group
        // per supplier).
        const distinctChosenSuppliers = new Set(allLines.map((l) => l.supplierId));
        expect(Object.keys(posBySupplier).length).toBe(distinctChosenSuppliers.size);

        // Unsuppliable: positive-net ingredients with no supplier link, deduped
        // and sorted, excluded from every PO.
        expect(unsuppliableIngredients).toEqual([...expectedUnsuppliable].sort());
        for (const id of unsuppliableIngredients) {
          expect(placedIngredients).not.toContain(id);
        }

        // Non-positive / non-finite net ingredients never appear anywhere.
        for (const id of Object.keys(netByIngredient)) {
          const net = netByIngredient[id];
          if (!Number.isFinite(net) || net <= 0) {
            expect(placedIngredients).not.toContain(id);
            expect(unsuppliableIngredients).not.toContain(id);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ========================================================================= */
/*  Property 6: Pack rounding                                                 */
/*  (Requirements 4.3, 4.4)                                                   */
/* ========================================================================= */

describe('Feature: ai-predictive-ordering, Property 6: Pack rounding', () => {
  it('packsForNet equals ceil(net/packSize) for positive inputs, is a whole non-negative pack count, covers the net, and never over-rounds by a whole pack', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000 }), // net > 0 (base units)
        fc.integer({ min: 1, max: 10_000 }), // packSize > 0 (base units)
        (net, packSize) => {
          const qty = packsForNet(net, packSize);

          // Equals ceil(net / packSize).
          expect(qty).toBe(Math.ceil(net / packSize));

          // Non-negative whole number of packs (Req 4.4).
          expect(Number.isInteger(qty)).toBe(true);
          expect(qty).toBeGreaterThanOrEqual(0);

          // Covers the requirement: ordered base units >= net.
          expect(qty * packSize).toBeGreaterThanOrEqual(net);

          // No over-rounding by a whole pack: one fewer pack would not cover.
          expect((qty - 1) * packSize).toBeLessThan(net);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('returns 0 when net <= 0 or packSize <= 0', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -10_000, max: 10_000 }),
        fc.integer({ min: -10_000, max: 10_000 }),
        (net, packSize) => {
          if (net <= 0 || packSize <= 0) {
            expect(packsForNet(net, packSize)).toBe(0);
          } else {
            // Sanity: in the positive region it matches the formula.
            expect(packsForNet(net, packSize)).toBe(Math.ceil(net / packSize));
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ========================================================================= */
/*  Property 7: Deterministic supplier selection                              */
/*  (Requirements 4.6)                                                        */
/* ========================================================================= */

describe('Feature: ai-predictive-ordering, Property 7: Deterministic supplier selection', () => {
  it('selects the lowest-preferenceRank supplier (ties broken by lowest supplierId) and is invariant to input order', () => {
    fc.assert(
      fc.property(
        netByIngredientArb,
        linksArb,
        fc.array(fc.integer({ min: 0, max: 1_000 }), { minLength: 1, maxLength: 24 }),
        (netByIngredient, links, swaps) => {
          const base = groupBySupplier(netByIngredient, links);

          // Re-running on a shuffled copy of the SAME links yields an identical
          // result (selection + grouping are order-independent; Req 4.6).
          const shuffled = shuffleWith(links, swaps);
          const reshuffled = groupBySupplier(netByIngredient, shuffled);
          expect(reshuffled).toEqual(base);

          // The supplier chosen for each placed ingredient matches the
          // independent reference winner over that ingredient's candidate links.
          const linksByIngredient = new Map<string, SupplierItemLink[]>();
          for (const link of links) {
            const arr = linksByIngredient.get(link.ingredientId);
            if (arr) arr.push(link);
            else linksByIngredient.set(link.ingredientId, [link]);
          }

          for (const lines of Object.values(base.posBySupplier)) {
            for (const line of lines) {
              const candidates = linksByIngredient.get(line.ingredientId) ?? [];
              const winner = expectedWinner(candidates);
              expect(winner).not.toBeNull();
              expect(line.supplierId).toBe((winner as SupplierItemLink).supplierId);
              expect(line.packSize).toBe((winner as SupplierItemLink).packSize);
            }
          }

          // Ingredients with a positive net but NO supplier link are reported
          // unsuppliable, never assigned a supplier.
          for (const id of Object.keys(netByIngredient)) {
            const net = netByIngredient[id];
            if (Number.isFinite(net) && net > 0 && !linksByIngredient.has(id)) {
              expect(base.unsuppliableIngredients).toContain(id);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
