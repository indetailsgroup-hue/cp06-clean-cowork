// src/features/recipe-bom-management/__tests__/properties/explosion-contract.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Recipe / BOM Management (A3) pure explosion core
// (utils/explosion.ts -> explode, utils/allergen.ts -> rollupAllergens).
// (Feature: recipe-bom-management)
//
// **Validates: Requirements 4.5, 6.1, 6.2, 6.3, 6.4, 6.7, 8.1, 8.2, 8.5, 11.2,
//   11.3, 11.4, 14.4**
//   - Property 4: Quantity roll-up correctness and Explosion_Contract
//     determinism — each leaf's rolled-up quantity equals the sum over EVERY
//     path reaching it of its UOM-normalized, sub-recipe-scaled contribution in
//     the ingredient base UOM; leaves are canonically ordered by ingredientRef;
//     and repeated explosions of identical inputs are deeply equal.
//   - Property 6: Allergen roll-up equals the union of reached-leaf allergens —
//     the rollup is the sorted union of the A2 declarations of exactly the
//     reached leaves with resolved declarations; completeness is true IFF no
//     reached leaf has an unresolved declaration; and every reached leaf with an
//     unresolved declaration appears in unresolvedIngredients.
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties exercise the deterministic pure core entirely IN MEMORY. The
// generator builds acyclic multi-level recipe DAGs (a forced chain guarantees
// depth; extra forward-only sub-recipe links create diamonds so the SAME leaf
// ingredient is reachable via multiple paths) over a small shared ingredient
// pool, paired with a total ConversionTable (every line UOM is convertible) so
// explosion always succeeds (`explosion_ok`). A simple independent DFS oracle
// recomputes the expected per-leaf quantities and reached-leaf set, mirroring
// the explosion's sales-type filtering and `lineQty / subRecipeYield` scaling.
// Suites run above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { explode } from '../../utils/explosion';
import {
  type BomLineInput,
  type ConversionTable,
  type IngredientFacts,
  type ResolvedVersion,
  type SalesType,
} from '../../utils/types';

// Pure in-memory properties are cheap, so we run above the 100-iteration min.
const PURE_RUNS = 150;

const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;
const UOMS = ['g', 'kg', 'ml', 'l', 'ea'] as const;
const ALLERGEN_POOL = ['milk', 'egg', 'peanut', 'soy', 'gluten', 'fish'] as const;

// ===========================================================================
// Generated world: an acyclic multi-level recipe DAG + frozen A2 facts
// ===========================================================================

interface World {
  salesType: SalesType;
  root: ResolvedVersion;
  versionsByRecipe: Map<string, ResolvedVersion>;
  ingredientBaseUom: Map<string, string>;
  conversionFactors: Map<string, number>;
  ingredientAllergens: Map<string, string[] | null>;
}

const factorKey = (ref: string, from: string, to: string): string => `${ref}|${from}|${to}`;

// One A2 allergen declaration: null = unresolved (distinct from an explicit
// empty "no allergens" determination).
const allergenDeclArb: fc.Arbitrary<string[] | null> = fc.oneof(
  fc.constant<string[] | null>(null),
  fc.uniqueArray(fc.constantFrom(...ALLERGEN_POOL), { minLength: 0, maxLength: 3 }),
);

// Raw per-line material; resolved into an ingredient or sub-recipe line during
// construction based on the recipe's index in the DAG.
interface LineBlueprint {
  kindRoll: number; // 0 => ingredient, 1 => sub-recipe (only honored when a forward ref exists)
  ingredientIdx: number;
  subOffsetRoll: number;
  qty: number;
  useAltUom: boolean;
  salesTag: SalesType | null;
}

const lineBlueprintArb: fc.Arbitrary<LineBlueprint> = fc.record({
  kindRoll: fc.integer({ min: 0, max: 1 }),
  ingredientIdx: fc.integer({ min: 0, max: 99 }),
  subOffsetRoll: fc.integer({ min: 0, max: 99 }),
  qty: fc.integer({ min: 1, max: 10 }),
  useAltUom: fc.boolean(),
  salesTag: fc.constantFrom<SalesType | null>(null, ...SALES_TYPES),
});

interface RecipeBlueprint {
  yieldQty: number;
  lines: LineBlueprint[];
}

const recipeBlueprintArb: fc.Arbitrary<RecipeBlueprint> = fc.record({
  yieldQty: fc.integer({ min: 1, max: 10 }),
  lines: fc.array(lineBlueprintArb, { minLength: 1, maxLength: 4 }),
});

// World generator: K ingredients in a shared pool, N recipes (rec-0 = root)
// forming a forward-only (acyclic) DAG with a forced chain for depth.
const worldArb: fc.Arbitrary<World> = fc
  .integer({ min: 1, max: 3 }) // ingredient pool size K
  .chain((K) =>
    fc.integer({ min: 1, max: 4 }).chain((N) => // number of recipes (incl. root)
      fc
        .record({
          salesType: fc.constantFrom(...SALES_TYPES),
          baseUoms: fc.array(fc.constantFrom(...UOMS), { minLength: K, maxLength: K }),
          altUoms: fc.array(fc.constantFrom(...UOMS), { minLength: K, maxLength: K }),
          altFactors: fc.array(fc.integer({ min: 1, max: 5 }), { minLength: K, maxLength: K }),
          allergens: fc.array(allergenDeclArb, { minLength: K, maxLength: K }),
          recipes: fc.array(recipeBlueprintArb, { minLength: N, maxLength: N }),
        })
        .map((raw): World => {
          const ingredientRefs = Array.from({ length: K }, (_, i) => `ing-${i}`);
          const recipeIds = Array.from({ length: N }, (_, i) => `rec-${i}`);

          const ingredientBaseUom = new Map<string, string>();
          const conversionFactors = new Map<string, number>();
          const ingredientAllergens = new Map<string, string[] | null>();

          for (let i = 0; i < K; i += 1) {
            const ref = ingredientRefs[i];
            const baseUom = raw.baseUoms[i];
            const altUom = raw.altUoms[i];
            ingredientBaseUom.set(ref, baseUom);
            // Identity conversion always present, then the known alt->base factor
            // (overwrites identity only when altUom === baseUom, which is benign:
            // the oracle reads the same table, so both stay consistent).
            conversionFactors.set(factorKey(ref, baseUom, baseUom), 1);
            conversionFactors.set(factorKey(ref, altUom, baseUom), raw.altFactors[i]);
            ingredientAllergens.set(ref, raw.allergens[i]);
          }

          const versionsByRecipe = new Map<string, ResolvedVersion>();
          for (let i = 0; i < N; i += 1) {
            const recipeId = recipeIds[i];
            const lines: BomLineInput[] = [];
            let lineSeq = 0;

            const pushLine = (line: Omit<BomLineInput, 'id'>): void => {
              lines.push({ id: `${recipeId}-line-${lineSeq}`, ...line });
              lineSeq += 1;
            };

            // Forced chain rec-i -> rec-(i+1) guarantees a genuinely multi-level
            // DAG (depth N) and that every recipe is reachable from the root.
            if (i < N - 1) {
              pushLine({
                componentKind: 'sub_recipe',
                ingredientRef: null,
                subRecipeId: recipeIds[i + 1],
                quantity: 1,
                uom: 'ea',
                salesType: null,
                isPackaging: false,
              });
            }

            for (const bp of raw.recipes[i].lines) {
              const forwardCount = N - 1 - i; // # of recipes after this one
              if (bp.kindRoll === 1 && forwardCount > 0) {
                // Forward-only sub-recipe link => acyclic; extra links beyond the
                // forced chain create diamonds so a leaf is reached via many paths.
                const j = i + 1 + (bp.subOffsetRoll % forwardCount);
                pushLine({
                  componentKind: 'sub_recipe',
                  ingredientRef: null,
                  subRecipeId: recipeIds[j],
                  quantity: bp.qty,
                  uom: 'ea',
                  salesType: bp.salesTag,
                  isPackaging: false,
                });
              } else {
                const ingIdx = bp.ingredientIdx % K;
                const ref = ingredientRefs[ingIdx];
                const uom = bp.useAltUom ? raw.altUoms[ingIdx] : raw.baseUoms[ingIdx];
                pushLine({
                  componentKind: 'ingredient',
                  ingredientRef: ref,
                  subRecipeId: null,
                  quantity: bp.qty,
                  uom,
                  salesType: bp.salesTag,
                  isPackaging: false,
                });
              }
            }

            versionsByRecipe.set(recipeId, {
              recipeVersionId: `${recipeId}-v1`,
              recipeId,
              yieldQty: raw.recipes[i].yieldQty,
              yieldUom: 'ea',
              lines,
            });
          }

          return {
            salesType: raw.salesType,
            root: versionsByRecipe.get(recipeIds[0])!,
            versionsByRecipe,
            ingredientBaseUom,
            conversionFactors,
            ingredientAllergens,
          };
        }),
    ),
  );

// ===========================================================================
// Adapters + independent oracle
// ===========================================================================

function makeResolver(world: World): (recipeId: string) => ResolvedVersion | null {
  return (recipeId) => world.versionsByRecipe.get(recipeId) ?? null;
}

function makeConversions(world: World): ConversionTable {
  return {
    lookup: (ref, from, to) => world.conversionFactors.get(factorKey(ref, from, to)) ?? null,
  };
}

function makeIngredients(world: World): IngredientFacts {
  return {
    baseUom: (ref) => world.ingredientBaseUom.get(ref) ?? null,
    allergens: (ref) => (world.ingredientAllergens.has(ref) ? world.ingredientAllergens.get(ref)! : null),
  };
}

// Independent DFS oracle: recompute each leaf's expected rolled-up quantity as
// the sum over every reaching path of (scale * lineQty * factor) in base UOM,
// mirroring the explosion's sales-type filtering and lineQty/subRecipeYield
// scaling. This is the mathematical definition of the roll-up, computed without
// the explosion's error-handling / contract-assembly machinery.
function oracleLeafQuantities(world: World): Map<string, number> {
  const map = new Map<string, number>();
  const recurse = (version: ResolvedVersion, scale: number): void => {
    const selected = version.lines.filter(
      (line) => line.salesType === null || line.salesType === world.salesType,
    );
    for (const line of selected) {
      if (line.componentKind === 'sub_recipe') {
        const sub = world.versionsByRecipe.get(line.subRecipeId!)!;
        recurse(sub, scale * (line.quantity / sub.yieldQty));
      } else {
        const ref = line.ingredientRef!;
        const baseUom = world.ingredientBaseUom.get(ref)!;
        const factor = world.conversionFactors.get(factorKey(ref, line.uom, baseUom))!;
        map.set(ref, (map.get(ref) ?? 0) + scale * line.quantity * factor);
      }
    }
  };
  recurse(world.root, 1);
  return map;
}

function approxEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

// ===========================================================================
// Property 4: Quantity roll-up correctness + Explosion_Contract determinism
// ===========================================================================

// Feature: recipe-bom-management, Property 4: Quantity roll-up correctness and Explosion_Contract determinism
describe('Feature: recipe-bom-management, Property 4: Quantity roll-up correctness and Explosion_Contract determinism', () => {
  it('rolls each leaf up to the path-sum of UOM-normalized contributions, orders leaves canonically, and is deterministic', () => {
    fc.assert(
      fc.property(worldArb, (world) => {
        const resolver = makeResolver(world);
        const conversions = makeConversions(world);
        const ingredients = makeIngredients(world);

        const result = explode(world.root, world.salesType, resolver, conversions, ingredients);

        // The generated world is fully resolvable + convertible, so explosion
        // always succeeds (Req 6.1, 6.2).
        expect(result.outcome).toBe('explosion_ok');
        if (result.outcome !== 'explosion_ok') return;

        const expected = oracleLeafQuantities(world);

        // Reached-leaf set matches exactly (no spurious / missing leaves).
        const actualRefs = result.leaves.map((l) => l.ingredientRef);
        expect(new Set(actualRefs)).toEqual(new Set(expected.keys()));

        // Each leaf's rolled-up quantity equals the sum over EVERY path of its
        // scaled, UOM-normalized contribution in the base UOM (Req 6.2, 6.3, 6.4).
        for (const leaf of result.leaves) {
          expect(approxEqual(leaf.quantity, expected.get(leaf.ingredientRef)!)).toBe(true);
          expect(leaf.baseUom).toBe(world.ingredientBaseUom.get(leaf.ingredientRef));
          // Quantities + allergens only — never any monetary field (Req 6.7, 11.4, 14.4).
          expect(leaf).not.toHaveProperty('cost');
          expect(leaf).not.toHaveProperty('price');
        }

        // Leaves are canonically ordered by ingredientRef for determinism
        // (Req 11.3).
        expect(actualRefs).toEqual([...actualRefs].sort());

        // Determinism: re-exploding identical inputs yields a deeply-equal
        // contract (Req 11.2, 11.3).
        const again = explode(world.root, world.salesType, resolver, conversions, ingredients);
        expect(again).toEqual(result);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 6: Allergen roll-up equals the union of reached-leaf allergens
// ===========================================================================

// Feature: recipe-bom-management, Property 6: Allergen roll-up equals the union of reached-leaf allergens
describe('Feature: recipe-bom-management, Property 6: Allergen roll-up equals the union of reached-leaf allergens', () => {
  it('unions exactly the resolved reached-leaf allergens, sets completeness IFF all resolved, and lists every unresolved reached leaf', () => {
    fc.assert(
      fc.property(worldArb, (world) => {
        const resolver = makeResolver(world);
        const conversions = makeConversions(world);
        const ingredients = makeIngredients(world);

        const result = explode(world.root, world.salesType, resolver, conversions, ingredients);

        expect(result.outcome).toBe('explosion_ok');
        if (result.outcome !== 'explosion_ok') return;

        // Reached leaves come straight from the independent oracle's key set.
        const reachedRefs = [...oracleLeafQuantities(world).keys()];

        const expectedUnion = new Set<string>();
        const expectedUnresolved = new Set<string>();
        for (const ref of reachedRefs) {
          const decl = world.ingredientAllergens.get(ref) ?? null;
          if (decl === null) {
            expectedUnresolved.add(ref);
          } else {
            for (const a of decl) expectedUnion.add(a);
          }
        }

        // allergenRollup equals the sorted union of the declarations of exactly
        // the reached leaves with resolved declarations (Req 8.1, 8.2).
        expect(result.allergenRollup).toEqual([...expectedUnion].sort());

        // allergenComplete is true IFF no reached leaf has a null declaration
        // (Req 8.5).
        expect(result.allergenComplete).toBe(expectedUnresolved.size === 0);

        // Every reached leaf with an unresolved declaration is reported, and
        // nothing else (Req 8.5).
        expect(result.unresolvedIngredients).toEqual([...expectedUnresolved].sort());
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
