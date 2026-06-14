// src/features/recipe-bom-management/__tests__/properties/gating-validation.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Recipe / BOM Management (A3) menu-publish gating,
// sales-type-scoped explosion, and conjunctive BOM-line validity.
// (Feature: recipe-bom-management)
//
// **Validates: Requirements 1.3, 1.5, 4.1, 4.2, 4.4, 7.2, 7.4, 7.5, 7.6**
//   - Property 11: Menu publish gate and explicit-publish-only — a Menu reaches
//     `published` ONLY in response to an explicit publish request AND only when
//     every MenuItem's Recipe has an Active_Published_Version; a Recipe gaining
//     an active version never by itself flips a Menu to `published`. The
//     menu-gate rule is modeled here as a small in-test predicate
//     `canPublishMenu` + `attemptPublish` because it is a DB-orchestrated rule
//     (no pure-core function owns it). (Req 1.3, 1.5)
//   - Property 12: Sales-type-scoped explosion and base invariance — exercised
//     against the real pure core `utils/explosion.ts -> explode`. (Req 7.2,
//     7.4, 7.5, 7.6)
//   - Property 15: Conjunctive BOM-line validity — exercised against the real
//     Zod schema `schemas/bomLineSchema.ts -> bomLineSchema`. The schema owns
//     the conjunctive *shape* rules (exactly one reference matching the kind,
//     quantity > 0, UOM non-empty); A2 ingredient existence and UOM
//     convertibility (Req 4.2, 4.4) are re-checked server-side in `add_bom_line`
//     and are not part of the client schema, so they are modeled as a noted
//     server-side concern rather than asserted against the schema here.
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Every property here is pure / in-memory with fast-check (>= 100 iterations)
// and runs on every `npm test` invocation with no database. Property 12 drives
// the real explosion core with a fully-convertible ConversionTable so that
// explosions always succeed and the sales-type *selection* and base-line
// *invariance* are isolated. Property 15 drives the real Zod schema.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { bomLineSchema } from '../../schemas/bomLineSchema';
import { explode } from '../../utils/explosion';
import {
  type BomLineInput,
  type ConversionTable,
  type IngredientFacts,
  type ResolvedVersion,
  type SalesType,
} from '../../utils/types';

// Pure properties are cheap, so we run well above the 100-iteration minimum.
const PURE_RUNS = 250;

// The three channel variants (mirrors public.sales_type).
const SALES_TYPES: readonly SalesType[] = ['dine_in', 'delivery', 'takeaway'];
const salesTypeArb: fc.Arbitrary<SalesType> = fc.constantFrom(...SALES_TYPES);

// ===========================================================================
// Property 11: Menu publish gate and explicit-publish-only
// ---------------------------------------------------------------------------
// Modeled as small in-test predicates: the menu-gate is a DB-orchestrated rule
// (`publish_menu` RPC), not a pure-core export, so we model the *pure rule* and
// assert its invariants. `canPublishMenu` is a PRECONDITION (a predicate), and
// `attemptPublish` is the only ACTION that can transition status — and only
// when an explicit publish request is made.
// ===========================================================================

type MenuStatus = 'draft' | 'published';

/** One MenuItem: the recipe it references, and whether that recipe currently
 *  resolves to an Active_Published_Version. */
interface MenuItemModel {
  recipeId: string;
  hasActiveVersion: boolean;
}

/** Precondition: a Menu may publish only when EVERY item's recipe has an
 *  Active_Published_Version (vacuously true for an empty menu) (Req 1.3, 1.5). */
function canPublishMenu(items: readonly MenuItemModel[]): boolean {
  return items.every((i) => i.hasActiveVersion);
}

/** The ONLY status-transition action. A Menu becomes `published` solely in
 *  response to an explicit publish request and only when the precondition holds;
 *  it is never published as a side effect (Req 1.5). */
function attemptPublish(items: readonly MenuItemModel[], explicitRequest: boolean): MenuStatus {
  if (!explicitRequest) {
    return 'draft';
  }
  return canPublishMenu(items) ? 'published' : 'draft';
}

const menuItemArb: fc.Arbitrary<MenuItemModel> = fc.record({
  recipeId: fc.uuid(),
  hasActiveVersion: fc.boolean(),
});

const menuItemsArb: fc.Arbitrary<MenuItemModel[]> = fc.array(menuItemArb, {
  minLength: 0,
  maxLength: 8,
});

// Feature: recipe-bom-management, Property 11: Menu publish gate and explicit-publish-only
describe('Feature: recipe-bom-management, Property 11: Menu publish gate and explicit-publish-only', () => {
  it('publishes IFF an explicit request AND every item resolves to an active version; a recipe gaining an active version never auto-publishes', () => {
    fc.assert(
      fc.property(menuItemsArb, fc.boolean(), (items, explicitRequest) => {
        const allActive = items.every((i) => i.hasActiveVersion);

        // The precondition equals "every item has an active version" (Req 1.3).
        expect(canPublishMenu(items)).toBe(allActive);

        // Explicit-publish-only: with NO explicit request the menu stays `draft`
        // for ANY item configuration — even when all items are publishable.
        expect(attemptPublish(items, false)).toBe('draft');

        // With an explicit request, the menu publishes IFF all items resolve to
        // an active version; otherwise it remains `draft` (Req 1.5).
        const expected: MenuStatus = explicitRequest && allActive ? 'published' : 'draft';
        expect(attemptPublish(items, explicitRequest)).toBe(expected);

        // A referenced recipe ACQUIRING an active version never by itself flips
        // a menu to `published`: simulate every item gaining an active version
        // with NO explicit publish request — status must remain `draft`.
        const afterAllGainActive = items.map((i) => ({ ...i, hasActiveVersion: true }));
        expect(attemptPublish(afterAllGainActive, false)).toBe('draft');
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 12: Sales-type-scoped explosion and base invariance
// ---------------------------------------------------------------------------
// Driven against the real pure core `explode`. We build a FLAT recipe (no
// sub-recipes) whose every line carries a UNIQUE ingredient ref, so each
// selected line maps 1:1 to exactly one leaf — letting us read off precisely
// which lines entered the explosion. A fully-convertible ConversionTable
// (factor 1, base UOM 'g' for every ingredient) guarantees `explosion_ok`, so
// the property isolates the sales-type SELECTION and base-line INVARIANCE.
// ===========================================================================

// A fully-convertible A2 conversion snapshot: every conversion exists (factor 1).
const fullyConvertible: ConversionTable = {
  lookup: () => 1,
};

// Resolved A2 ingredient facts: every ingredient has base UOM 'g' and a resolved
// (empty) allergen declaration, so explosion always succeeds.
const resolvedIngredients: IngredientFacts = {
  baseUom: () => 'g',
  allergens: () => [],
};

// All six ordered pairs of DISTINCT sales types (for the base-invariance check).
const distinctSalesTypePairArb: fc.Arbitrary<[SalesType, SalesType]> = fc.constantFrom(
  ...SALES_TYPES.flatMap((a) =>
    SALES_TYPES.filter((b) => b !== a).map((b): [SalesType, SalesType] => [a, b]),
  ),
);

/** A raw line spec before the unique ingredient ref is assigned by index. */
interface RawLineSpec {
  quantity: number;
  uom: string;
  salesType: SalesType | null;
  isPackaging: boolean;
}

const rawLineSpecArb: fc.Arbitrary<RawLineSpec> = fc.record({
  // Strictly-positive finite quantity so the line contributes a real leaf.
  quantity: fc.double({ min: 0.001, max: 1_000, noNaN: true, noDefaultInfinity: true }),
  uom: fc.constantFrom('g', 'kg', 'ml', 'l', 'unit'),
  // null = untagged base line (applies to every sales type); else a tagged line.
  salesType: fc.option(salesTypeArb, { nil: null }),
  isPackaging: fc.boolean(),
});

/** A flat ResolvedVersion: every line is an ingredient line with a unique ref. */
const flatVersionArb: fc.Arbitrary<ResolvedVersion> = fc
  .array(rawLineSpecArb, { minLength: 0, maxLength: 12 })
  .map((specs) => {
    const lines: BomLineInput[] = specs.map((spec, idx) => ({
      id: `line-${idx}`,
      componentKind: 'ingredient',
      ingredientRef: `ing-${idx}`, // unique per line => 1:1 line<->leaf mapping
      subRecipeId: null,
      quantity: spec.quantity,
      uom: spec.uom,
      salesType: spec.salesType,
      isPackaging: spec.isPackaging,
    }));
    return {
      recipeVersionId: 'rv-root',
      recipeId: 'recipe-root',
      yieldQty: 1,
      yieldUom: 'g',
      lines,
    };
  });

// Feature: recipe-bom-management, Property 12: Sales-type-scoped explosion and base invariance
describe('Feature: recipe-bom-management, Property 12: Sales-type-scoped explosion and base invariance', () => {
  it('selects exactly untagged base lines + lines tagged === salesType, and shared base contributions are identical across distinct sales types', () => {
    fc.assert(
      fc.property(flatVersionArb, distinctSalesTypePairArb, (root, [stA, stB]) => {
        // --- Sales-type SELECTION (Req 7.2, 7.4, 7.5) ---------------------------
        // The set of leaves for stA must equal exactly the ingredient refs of the
        // untagged base lines plus the lines tagged with stA.
        const resultA = explode(root, stA, () => null, fullyConvertible, resolvedIngredients);
        expect(resultA.outcome).toBe('explosion_ok');
        if (resultA.outcome !== 'explosion_ok') {
          return;
        }

        const expectedRefsA = new Set(
          root.lines
            .filter((l) => l.salesType === null || l.salesType === stA)
            .map((l) => l.ingredientRef as string),
        );
        const actualRefsA = new Set(resultA.leaves.map((leaf) => leaf.ingredientRef));
        expect(actualRefsA).toEqual(expectedRefsA);

        // No leaf may originate from a line tagged with a DIFFERENT sales type.
        for (const leaf of resultA.leaves) {
          const sourceLine = root.lines.find((l) => l.ingredientRef === leaf.ingredientRef);
          expect(sourceLine).toBeDefined();
          expect(sourceLine?.salesType === null || sourceLine?.salesType === stA).toBe(true);
        }

        // --- Base INVARIANCE across distinct sales types (Req 7.6) --------------
        const resultB = explode(root, stB, () => null, fullyConvertible, resolvedIngredients);
        expect(resultB.outcome).toBe('explosion_ok');
        if (resultB.outcome !== 'explosion_ok') {
          return;
        }

        // The contributions arising from the SHARED untagged base lines must be
        // byte-for-byte identical between the two sales-type explosions.
        const baseRefs = root.lines
          .filter((l) => l.salesType === null)
          .map((l) => l.ingredientRef as string);

        for (const ref of baseRefs) {
          const leafA = resultA.leaves.find((leaf) => leaf.ingredientRef === ref);
          const leafB = resultB.leaves.find((leaf) => leaf.ingredientRef === ref);
          expect(leafA).toBeDefined();
          expect(leafB).toBeDefined();
          expect(leafA?.quantity).toBe(leafB?.quantity);
          expect(leafA?.baseUom).toBe(leafB?.baseUom);
        }

        // The results differ ONLY by the tagged lines: any ref present in one
        // result but not the other must be a sales-type-tagged line.
        const refsA = new Set(resultA.leaves.map((leaf) => leaf.ingredientRef));
        const refsB = new Set(resultB.leaves.map((leaf) => leaf.ingredientRef));
        const symmetricDiff = [
          ...[...refsA].filter((r) => !refsB.has(r)),
          ...[...refsB].filter((r) => !refsA.has(r)),
        ];
        for (const ref of symmetricDiff) {
          const sourceLine = root.lines.find((l) => l.ingredientRef === ref);
          expect(sourceLine?.salesType).not.toBeNull();
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 15: Conjunctive BOM-line validity
// ---------------------------------------------------------------------------
// Driven against the real Zod schema `bomLineSchema`. The schema accepts a
// candidate IFF ALL conjunctive shape rules hold together:
//   - exactly one reference matching the kind
//     (ingredient => ingredient_ref only; sub_recipe => sub_recipe_id only),
//   - quantity strictly > 0 (finite),
//   - uom non-empty after trim.
// A candidate failing ANY single rule must fail parse. Refs are generated as a
// valid UUID or null so the determining shape factor is the *presence* of the
// matching reference (UUID format itself is always valid when present).
// NOTE: A2 ingredient existence + UOM convertibility (Req 4.2, 4.4) are
// re-checked server-side in `add_bom_line`, not by this client schema.
// ===========================================================================

type ComponentKindLiteral = 'ingredient' | 'sub_recipe';

interface CandidateBomLine {
  component_kind: ComponentKindLiteral;
  ingredient_ref: string | null;
  sub_recipe_id: string | null;
  quantity: number;
  uom: string;
  sales_type: SalesType | null;
  is_packaging: boolean;
}

// A reference is either a valid UUID or absent (null).
const refArb: fc.Arbitrary<string | null> = fc.option(fc.uuid(), { nil: null });

// Quantities span valid positives AND invalids (zero, negative, non-finite).
const quantityArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0.0001, max: 1_000_000, noNaN: true, noDefaultInfinity: true }),
  fc.constantFrom(0, -0, -1, -42.5, Number.NaN, Number.POSITIVE_INFINITY),
);

// UOMs span valid non-empty strings AND invalids (empty / whitespace-only).
const uomArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('g', 'kg', 'ml', 'l', 'unit', 'tbsp'),
  fc.constantFrom('', '   ', '\t', '\n'),
  fc.string(),
);

const candidateArb: fc.Arbitrary<CandidateBomLine> = fc.record({
  component_kind: fc.constantFrom<ComponentKindLiteral>('ingredient', 'sub_recipe'),
  ingredient_ref: refArb,
  sub_recipe_id: refArb,
  quantity: quantityArb,
  uom: uomArb,
  sales_type: fc.option(salesTypeArb, { nil: null }),
  is_packaging: fc.boolean(),
});

/** Independent oracle of the conjunctive shape validity (Req 4.1). */
function isConjunctivelyValid(c: CandidateBomLine): boolean {
  const hasIngredient = c.ingredient_ref !== null;
  const hasSubRecipe = c.sub_recipe_id !== null;

  // Exactly one reference, matching the kind.
  const referenceOk =
    c.component_kind === 'ingredient'
      ? hasIngredient && !hasSubRecipe
      : hasSubRecipe && !hasIngredient;

  const quantityOk = Number.isFinite(c.quantity) && c.quantity > 0;
  const uomOk = c.uom.trim().length >= 1;

  return referenceOk && quantityOk && uomOk;
}

// Feature: recipe-bom-management, Property 15: Conjunctive BOM-line validity
describe('Feature: recipe-bom-management, Property 15: Conjunctive BOM-line validity', () => {
  it('safeParse succeeds IFF (exactly one matching reference) AND (quantity > 0) AND (uom non-empty); any single failing rule fails parse', () => {
    fc.assert(
      fc.property(candidateArb, (candidate) => {
        const parsed = bomLineSchema.safeParse(candidate);
        const expectedValid = isConjunctivelyValid(candidate);

        // Forward + reverse: the schema accepts EXACTLY the conjunctively-valid
        // candidates (Req 4.1).
        expect(parsed.success).toBe(expectedValid);

        // A candidate that breaks at least one rule must be rejected.
        if (!expectedValid) {
          expect(parsed.success).toBe(false);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
