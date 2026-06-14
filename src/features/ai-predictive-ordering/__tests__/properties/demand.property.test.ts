// src/features/ai-predictive-ordering/__tests__/properties/demand.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Predictive Ordering pure demand core:
// recipe explosion, coverage-window filtering, net-requirement calculation with
// zero exclusion, and the projected-on-delivery window filter.
// (Feature: ai-predictive-ordering)
//
// **Validates: Requirements 1.2, 1.3, 1.4, 1.6, 1.7, 2.2, 2.5, 3.1, 3.2, 3.3,
//   5.3**
//   - Property 1: Recipe explosion correctness        (Req 1.2, 1.3, 1.4, 1.6, 1.7)
//   - Property 2: Coverage-window filter               (Req 2.2, 2.5)
//   - Property 3: Net-requirement calculation and zero exclusion (Req 3.1, 3.2, 5.3)
//   - Property 4: Projected-on-delivery window filter  (Req 3.3)
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Every property here exercises the deterministic ordering core entirely IN
// MEMORY (utils/coverage.ts, utils/explode.ts, utils/netRequirement.ts,
// utils/grouping.ts) with no database. They run on every `npm test` invocation
// and MUST pass. Generators constrain to the valid ordering input space and the
// suites run well above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import {
  sumItemQtyOverWindow,
  type HorizonItemQty,
} from '../../utils/coverage';
import {
  explodeToIngredientDemand,
  type RecipeLink,
} from '../../utils/explode';
import { netRequirement } from '../../utils/netRequirement';
import { groupBySupplier, type SupplierItemLink } from '../../utils/grouping';

// Pure properties are cheap, so we run well above the 100-iteration minimum.
const PURE_RUNS = 250;

// ===========================================================================
// Smart generators — constrain to the valid ordering input space
// ===========================================================================

// A small, stable pool of menu-item references so links and forecasts overlap.
const menuItemRefArb = fc.constantFrom(
  'item-a',
  'item-b',
  'item-c',
  'item-d',
  'item-e',
);

// A small, stable pool of ingredient ids so demand accumulates across items.
const ingredientIdArb = fc.constantFrom(
  'ing-1',
  'ing-2',
  'ing-3',
  'ing-4',
);

// Finite, non-negative quantities at a realistic ordering scale.
const qtyArb = fc.double({
  min: 0,
  max: 1_000,
  noNaN: true,
  noDefaultInfinity: true,
});

// Strictly-positive per-unit recipe quantity (Recipe_Ingredient qty_per_unit > 0).
const qtyPerUnitArb = fc.double({
  min: 0.001,
  max: 50,
  noNaN: true,
  noDefaultInfinity: true,
});

// Forecast 14-day horizon days are 1..14.
const horizonDayArb = fc.integer({ min: 1, max: 14 });

/** Relative-tolerance numeric equality robust at both large and tiny scales. */
function approxEqual(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return diff <= scale * 1e-9;
}

/**
 * A valid Coverage_Window `[start, start + days - 1]` that fits inside the
 * 14-day forecast horizon (Req 2.1): start in 1..14, days >= 1, end <= 14.
 */
const coverageWindowArb: fc.Arbitrary<{ start: number; days: number }> =
  horizonDayArb.chain((start) =>
    fc
      .integer({ min: 1, max: 14 - start + 1 })
      .map((days) => ({ start, days })),
  );

// A per-day, per-item forecast row (HorizonItemQty).
const horizonItemQtyArb: fc.Arbitrary<HorizonItemQty> = fc.record({
  horizonDay: horizonDayArb,
  menuItemRef: menuItemRefArb,
  qty: qtyArb,
});

const horizonItemsArb: fc.Arbitrary<HorizonItemQty[]> = fc.array(
  horizonItemQtyArb,
  { minLength: 0, maxLength: 40 },
);

// A Recipe_Ingredient link (unique per (menuItemRef, ingredientId)).
const recipeLinkArb: fc.Arbitrary<RecipeLink> = fc.record({
  menuItemRef: menuItemRefArb,
  ingredientId: ingredientIdArb,
  qtyPerUnit: qtyPerUnitArb,
});

/** A recipe with at most one link per (menuItemRef, ingredientId) pair. */
const recipeArb: fc.Arbitrary<RecipeLink[]> = fc
  .array(recipeLinkArb, { minLength: 0, maxLength: 16 })
  .map((links) => {
    const seen = new Set<string>();
    const deduped: RecipeLink[] = [];
    for (const link of links) {
      const key = `${link.menuItemRef}::${link.ingredientId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      deduped.push(link);
    }
    return deduped;
  });

/** A map of `menuItemRef -> in-window forecast quantity`. */
const itemQtyByRefArb: fc.Arbitrary<Record<string, number>> = fc
  .array(fc.tuple(menuItemRefArb, qtyArb), { minLength: 0, maxLength: 5 })
  .map((pairs) => {
    const out: Record<string, number> = {};
    for (const [ref, qty] of pairs) {
      out[ref] = qty; // last write wins -> unique keys
    }
    return out;
  });

// ===========================================================================
// Property 1: Recipe explosion correctness
// ===========================================================================

// Feature: ai-predictive-ordering, Property 1: Recipe explosion correctness
describe('Feature: ai-predictive-ordering, Property 1: Recipe explosion correctness', () => {
  it('ingredient demand equals the sum over items of itemQty * qtyPerUnit; unmapped items are reported and contribute zero', () => {
    fc.assert(
      fc.property(itemQtyByRefArb, recipeArb, (itemQtyByRef, recipe) => {
        const { demand, unmappedItems } = explodeToIngredientDemand(
          itemQtyByRef,
          recipe,
        );

        // Index recipe links by menu item for the independent re-derivation.
        const linksByItem = new Map<string, RecipeLink[]>();
        for (const link of recipe) {
          const list = linksByItem.get(link.menuItemRef) ?? [];
          list.push(link);
          linksByItem.set(link.menuItemRef, list);
        }

        // --- Re-derive expected demand: sum over every contributing item ----
        const expectedDemand: Record<string, number> = {};
        const expectedUnmapped = new Set<string>();
        for (const [menuItemRef, itemQty] of Object.entries(itemQtyByRef)) {
          const links = linksByItem.get(menuItemRef);
          if (!links || links.length === 0) {
            expectedUnmapped.add(menuItemRef);
            continue;
          }
          for (const link of links) {
            expectedDemand[link.ingredientId] =
              (expectedDemand[link.ingredientId] ?? 0) + itemQty * link.qtyPerUnit;
          }
        }

        // Demand matches the independently summed contributions (Req 1.2-1.4).
        expect(Object.keys(demand).sort()).toEqual(
          Object.keys(expectedDemand).sort(),
        );
        for (const ingredientId of Object.keys(expectedDemand)) {
          expect(approxEqual(demand[ingredientId], expectedDemand[ingredientId])).toBe(
            true,
          );
        }

        // Every computed demand is non-negative (Req 1.7).
        for (const value of Object.values(demand)) {
          expect(value).toBeGreaterThanOrEqual(0);
        }

        // Unmapped menu items are reported, deduped and sorted (Req 1.6) ...
        expect(unmappedItems).toEqual([...expectedUnmapped].sort());

        // ... and a reported unmapped item contributes to NO ingredient demand.
        for (const unmappedRef of unmappedItems) {
          expect(linksByItem.has(unmappedRef)).toBe(false);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 2: Coverage-window filter
// ===========================================================================

// Feature: ai-predictive-ordering, Property 2: Coverage-window filter
describe('Feature: ai-predictive-ordering, Property 2: Coverage-window filter', () => {
  it('sums only days within [start, start+days-1] per menuItemRef; out-of-window days never contribute', () => {
    fc.assert(
      fc.property(horizonItemsArb, coverageWindowArb, (items, window) => {
        const { start, days } = window;
        const endDay = start + days - 1;

        const result = sumItemQtyOverWindow(items, start, days);

        // --- Independently sum only the in-window entries -------------------
        const expected: Record<string, number> = {};
        for (const item of items) {
          if (item.horizonDay >= start && item.horizonDay <= endDay) {
            expected[item.menuItemRef] = (expected[item.menuItemRef] ?? 0) + item.qty;
          }
        }

        expect(Object.keys(result).sort()).toEqual(Object.keys(expected).sort());
        for (const ref of Object.keys(expected)) {
          expect(approxEqual(result[ref], expected[ref])).toBe(true);
        }

        // --- Out-of-window days never contribute (Req 2.2): dropping every
        //     in-window entry leaves an empty result -------------------------
        const onlyOutOfWindow = items.filter(
          (item) => item.horizonDay < start || item.horizonDay > endDay,
        );
        expect(sumItemQtyOverWindow(onlyOutOfWindow, start, days)).toEqual({});

        // --- Window consistency (Req 2.5): recomputing depends only on the
        //     in-window days, so adding far-out-of-window noise is inert ------
        const noise: HorizonItemQty[] = items.map((item) => ({
          ...item,
          // Shift every day outside the window deterministically.
          horizonDay: endDay + 100 + item.horizonDay,
        }));
        const withNoise = sumItemQtyOverWindow([...items, ...noise], start, days);
        expect(Object.keys(withNoise).sort()).toEqual(Object.keys(result).sort());
        for (const ref of Object.keys(result)) {
          expect(approxEqual(withNoise[ref], result[ref])).toBe(true);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 3: Net-requirement calculation and zero exclusion
// ===========================================================================

// A possibly-absent supply value (Req 3.5 treats missing on-hand as zero).
const maybeSupplyArb = fc.oneof(
  qtyArb,
  fc.constant(null),
  fc.constant(undefined),
);

// Feature: ai-predictive-ordering, Property 3: Net-requirement calculation and zero exclusion
describe('Feature: ai-predictive-ordering, Property 3: Net-requirement calculation and zero exclusion', () => {
  it('netRequirement = max(0, demand - (onHand + projected)); never negative; zero-net ingredients are excluded downstream', () => {
    fc.assert(
      fc.property(qtyArb, maybeSupplyArb, maybeSupplyArb, (demand, onHand, projected) => {
        const net = netRequirement(demand, onHand, projected);

        // Treat missing supply as zero (Req 3.5).
        const onHandVal = onHand != null && Number.isFinite(onHand) ? onHand : 0;
        const projVal = projected != null && Number.isFinite(projected) ? projected : 0;
        const expected = Math.max(0, demand - (onHandVal + projVal));

        // Equals max(0, demand - supply) (Req 3.1).
        expect(approxEqual(net, expected)).toBe(true);

        // Never negative (Req 3.2).
        expect(net).toBeGreaterThanOrEqual(0);

        // --- Zero exclusion downstream (Req 3.2, 5.3): an ingredient whose net
        //     is zero is dropped by grouping; a positive-net one is kept ------
        const ingredientId = 'ing-1';
        const links: SupplierItemLink[] = [
          { ingredientId, supplierId: 'sup-1', packSize: 5, preferenceRank: 0 },
        ];
        const { posBySupplier, unsuppliableIngredients } = groupBySupplier(
          { [ingredientId]: net },
          links,
        );
        const linesForSupplier = posBySupplier['sup-1'] ?? [];

        if (net > 0) {
          // Positive net appears on exactly one supplier line.
          expect(linesForSupplier).toHaveLength(1);
          expect(linesForSupplier[0].ingredientId).toBe(ingredientId);
        } else {
          // Zero net is excluded from every PO and is not "unsuppliable".
          expect(linesForSupplier).toHaveLength(0);
          expect(unsuppliableIngredients).not.toContain(ingredientId);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 4: Projected-on-delivery window filter
// ===========================================================================

// A projected outstanding-order arrival: a quantity arriving on a given day.
interface ProjectedArrival {
  arrivalDay: number;
  qty: number;
}

const projectedArrivalArb: fc.Arbitrary<ProjectedArrival> = fc.record({
  // Arrivals can land inside or well outside the horizon.
  arrivalDay: fc.integer({ min: 1, max: 30 }),
  qty: qtyArb,
});

const projectedArrivalsArb: fc.Arbitrary<ProjectedArrival[]> = fc.array(
  projectedArrivalArb,
  { minLength: 0, maxLength: 20 },
);

// Feature: ai-predictive-ordering, Property 4: Projected-on-delivery window filter
describe('Feature: ai-predictive-ordering, Property 4: Projected-on-delivery window filter', () => {
  it('only projected stock arriving within the coverage window reduces net requirement', () => {
    fc.assert(
      fc.property(
        qtyArb,
        qtyArb,
        projectedArrivalsArb,
        coverageWindowArb,
        (demand, onHand, arrivals, window) => {
          const { start, days } = window;
          const endDay = start + days - 1;

          // Window-filter the projected arrivals the same way the engine does:
          // reuse the generic window-sum over (arrivalDay -> ingredient bucket).
          const INGREDIENT = 'ing-1';
          const windowed = sumItemQtyOverWindow(
            arrivals.map((a) => ({
              horizonDay: a.arrivalDay,
              menuItemRef: INGREDIENT,
              qty: a.qty,
            })),
            start,
            days,
          );
          const projectedInWindow = windowed[INGREDIENT] ?? 0;

          // Independently sum only the in-window arrivals.
          const expectedProjected = arrivals
            .filter((a) => a.arrivalDay >= start && a.arrivalDay <= endDay)
            .reduce((sum, a) => sum + a.qty, 0);
          expect(approxEqual(projectedInWindow, expectedProjected)).toBe(true);

          // Net requirement uses ONLY the in-window projected supply (Req 3.3).
          const net = netRequirement(demand, onHand, projectedInWindow);
          const expectedNet = Math.max(0, demand - (onHand + expectedProjected));
          expect(approxEqual(net, expectedNet)).toBe(true);

          // --- Out-of-window arrivals do NOT change the net requirement ------
          const onlyOutOfWindow = arrivals.filter(
            (a) => a.arrivalDay < start || a.arrivalDay > endDay,
          );
          const windowedOut = sumItemQtyOverWindow(
            onlyOutOfWindow.map((a) => ({
              horizonDay: a.arrivalDay,
              menuItemRef: INGREDIENT,
              qty: a.qty,
            })),
            start,
            days,
          );
          // No in-window arrivals among the out-of-window set.
          expect(windowedOut[INGREDIENT] ?? 0).toBe(0);
          const netNoProjected = netRequirement(demand, onHand, windowedOut[INGREDIENT] ?? 0);
          expect(approxEqual(netNoProjected, Math.max(0, demand - onHand))).toBe(true);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});
