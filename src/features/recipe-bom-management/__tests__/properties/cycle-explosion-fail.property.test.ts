// src/features/recipe-bom-management/__tests__/properties/cycle-explosion-fail.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Recipe / BOM Management (A3) pure cycle guard and
// explosion failure semantics.
// (Feature: recipe-bom-management)
//
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 6.5, 6.6**
//   - Property 3: Write-time acyclicity and explosion termination (Req 5.1-5.4)
//   - Property 5: Explosion hard-fail completeness — error accumulation, no
//                 partial result                                   (Req 6.5, 6.6)
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties exercise the deterministic pure core entirely IN MEMORY
// (utils/cycleGuard.ts `wouldCreateCycle`, utils/explosion.ts `explode`) with no
// database, no Supabase, and no IO. They run on every `npm test` invocation and
// MUST pass. Generators constrain to the valid recipe-graph input space and the
// suites run well above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { wouldCreateCycle } from '../../utils/cycleGuard';
import { explode, type ExplosionResult } from '../../utils/explosion';
import type {
  BomLineInput,
  ConversionTable,
  IngredientFacts,
  ResolvedVersion,
  SalesType,
} from '../../utils/types';

// Pure properties are cheap, so we run well above the 100-iteration minimum.
const PURE_RUNS = 200;

const salesTypeArb: fc.Arbitrary<SalesType> = fc.constantFrom(
  'dine_in',
  'delivery',
  'takeaway',
);

// ===========================================================================
// Independent oracles (never reuse the implementation under test)
// ===========================================================================

/**
 * Independent cycle detector over a recipe -> sub-recipe adjacency graph using a
 * three-colour DFS. Detects self-loops and any transitive cycle. This is the
 * oracle for "does the graph contain a cycle" — deliberately written differently
 * from `wouldCreateCycle` so the test does not echo the implementation.
 */
function graphHasCycle(graph: ReadonlyMap<string, Set<string>>): boolean {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const colour = new Map<string, number>();

  const nodes = new Set<string>();
  for (const [from, tos] of graph) {
    nodes.add(from);
    for (const to of tos) {
      nodes.add(to);
    }
  }

  const visit = (node: string): boolean => {
    colour.set(node, GRAY);
    const neighbours = graph.get(node);
    if (neighbours !== undefined) {
      for (const next of neighbours) {
        const c = colour.get(next) ?? WHITE;
        if (c === GRAY) {
          return true; // back-edge (includes a self-loop) => cycle
        }
        if (c === WHITE && visit(next)) {
          return true;
        }
      }
    }
    colour.set(node, BLACK);
    return false;
  };

  for (const node of nodes) {
    if ((colour.get(node) ?? WHITE) === WHITE && visit(node)) {
      return true;
    }
  }
  return false;
}

/** Deep-clone a graph and add the edge parent -> child to the clone. */
function cloneWithEdge(
  graph: ReadonlyMap<string, Set<string>>,
  parent: string,
  child: string,
): Map<string, Set<string>> {
  const clone = new Map<string, Set<string>>();
  for (const [from, tos] of graph) {
    clone.set(from, new Set(tos));
  }
  const existing = clone.get(parent);
  if (existing === undefined) {
    clone.set(parent, new Set([child]));
  } else {
    existing.add(child);
  }
  return clone;
}

// ===========================================================================
// Property 3 — generators
// ===========================================================================

// A small, stable pool of recipe ids so candidate edges overlap the graph.
const GRAPH_NODES = ['r0', 'r1', 'r2', 'r3', 'r4'] as const;

// The 10 ordered pairs (i < j) over 5 nodes — edges from a lower to a higher
// index keep a graph acyclic by construction (a topological order exists).
const ORDERED_PAIRS: Array<[number, number]> = (() => {
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < GRAPH_NODES.length; i += 1) {
    for (let j = i + 1; j < GRAPH_NODES.length; j += 1) {
      pairs.push([i, j]);
    }
  }
  return pairs;
})();

/** A DAG over GRAPH_NODES: each i<j edge is included per a boolean flag. */
const dagArb: fc.Arbitrary<Map<string, Set<string>>> = fc
  .array(fc.boolean(), {
    minLength: ORDERED_PAIRS.length,
    maxLength: ORDERED_PAIRS.length,
  })
  .map((flags) => {
    const graph = new Map<string, Set<string>>();
    for (const node of GRAPH_NODES) {
      graph.set(node, new Set<string>());
    }
    ORDERED_PAIRS.forEach(([i, j], idx) => {
      if (flags[idx]) {
        graph.get(GRAPH_NODES[i])!.add(GRAPH_NODES[j]);
      }
    });
    return graph;
  });

const nodeArb = fc.constantFrom(...GRAPH_NODES);

// ---- An acyclic resolver graph of recipe versions for the termination check.

interface VersionGraphSpec {
  edgeFlags: boolean[]; // ri -> rj sub-recipe edges, only for i < j (acyclic)
  ingCounts: number[]; // ingredient lines per node
}

const versionGraphArb: fc.Arbitrary<VersionGraphSpec> = fc.record({
  edgeFlags: fc.array(fc.boolean(), {
    minLength: ORDERED_PAIRS.length,
    maxLength: ORDERED_PAIRS.length,
  }),
  ingCounts: fc.array(fc.integer({ min: 0, max: 3 }), {
    minLength: GRAPH_NODES.length,
    maxLength: GRAPH_NODES.length,
  }),
});

/** Build an acyclic map of recipeId -> ResolvedVersion from a spec. */
function buildAcyclicVersions(
  spec: VersionGraphSpec,
): Map<string, ResolvedVersion> {
  const versions = new Map<string, ResolvedVersion>();
  for (let i = 0; i < GRAPH_NODES.length; i += 1) {
    const recipeId = GRAPH_NODES[i];
    const lines: BomLineInput[] = [];

    // Sub-recipe lines only point at higher-index recipes => acyclic.
    ORDERED_PAIRS.forEach(([from, to], idx) => {
      if (from === i && spec.edgeFlags[idx]) {
        lines.push({
          id: `${recipeId}-sub-${GRAPH_NODES[to]}`,
          componentKind: 'sub_recipe',
          ingredientRef: null,
          subRecipeId: GRAPH_NODES[to],
          quantity: 1 + (idx % 3),
          uom: 'kg',
          salesType: null,
          isPackaging: false,
        });
      }
    });

    for (let k = 0; k < spec.ingCounts[i]; k += 1) {
      lines.push({
        id: `${recipeId}-ing-${k}`,
        componentKind: 'ingredient',
        ingredientRef: `ing-${i}-${k}`,
        subRecipeId: null,
        quantity: 1 + k,
        uom: 'kg',
        salesType: null,
        isPackaging: false,
      });
    }

    versions.set(recipeId, {
      recipeVersionId: `v-${recipeId}`,
      recipeId,
      yieldQty: 1 + i,
      yieldUom: 'kg',
      lines,
    });
  }
  return versions;
}

// ---- A deliberately cyclic resolver graph (forces the explosion cycle guard).

/** Build a ring rc0 -> rc1 -> ... -> rc{k-1} -> rc0 of resolved versions. */
function buildCyclicVersions(ringSize: number): Map<string, ResolvedVersion> {
  const versions = new Map<string, ResolvedVersion>();
  for (let i = 0; i < ringSize; i += 1) {
    const recipeId = `rc${i}`;
    const nextRecipeId = `rc${(i + 1) % ringSize}`;
    versions.set(recipeId, {
      recipeVersionId: `vc-${recipeId}`,
      recipeId,
      yieldQty: 1 + i,
      yieldUom: 'kg',
      lines: [
        {
          id: `${recipeId}-ring`,
          componentKind: 'sub_recipe',
          ingredientRef: null,
          subRecipeId: nextRecipeId,
          quantity: 2,
          uom: 'kg',
          salesType: null,
          isPackaging: false,
        },
      ],
    });
  }
  return versions;
}

// Conversions + ingredient facts that always resolve (so the acyclic graph
// explodes cleanly and the ONLY possible failure is the cycle guard).
const allResolvedConversions: ConversionTable = {
  lookup: () => 2,
};
const allResolvedIngredients: IngredientFacts = {
  baseUom: () => 'kg',
  allergens: () => [],
};

// ===========================================================================
// Property 3: Write-time acyclicity and explosion termination
// ===========================================================================

// Feature: recipe-bom-management, Property 3: Write-time acyclicity and explosion termination
describe('Feature: recipe-bom-management, Property 3: Write-time acyclicity and explosion termination', () => {
  it('wouldCreateCycle accepts an edge IFF the edge keeps the graph acyclic; explode terminates on acyclic graphs and hard-fails (never loops) on a forced cycle', () => {
    fc.assert(
      fc.property(
        dagArb,
        nodeArb,
        nodeArb,
        versionGraphArb,
        fc.integer({ min: 1, max: GRAPH_NODES.length }),
        salesTypeArb,
        (graph, parent, child, versionSpec, ringSize, salesType) => {
          // ---- 3a. Cycle guard: reject IFF adding the edge closes a cycle ----
          const guardRejects = wouldCreateCycle(graph, parent, child);
          // Oracle: adding parent -> child makes the (already acyclic) graph
          // cyclic exactly when an independent detector finds a cycle in the
          // augmented graph. A direct self-reference is included.
          const augmentedHasCycle = graphHasCycle(
            cloneWithEdge(graph, parent, child),
          );
          expect(guardRejects).toBe(augmentedHasCycle);

          // The guard rejects a direct self-reference unconditionally (Req 5.1).
          if (parent === child) {
            expect(guardRejects).toBe(true);
          }

          // ---- 3b. Explosion terminates on an acyclic resolver graph --------
          const versions = buildAcyclicVersions(versionSpec);
          const resolveAcyclic = (recipeId: string): ResolvedVersion | null =>
            versions.get(recipeId) ?? null;
          const root = versions.get(GRAPH_NODES[0])!;

          // Reaching this assertion at all proves termination (no infinite
          // loop). An acyclic, fully-resolved graph never trips a failure.
          const okResult: ExplosionResult = explode(
            root,
            salesType,
            resolveAcyclic,
            allResolvedConversions,
            allResolvedIngredients,
          );
          expect(okResult.outcome).toBe('explosion_ok');
          if (okResult.outcome === 'explosion_failed') {
            // Defensive: an acyclic graph must never produce a cycle error.
            expect(
              okResult.errors.some((e) => e.kind === 'cycle'),
            ).toBe(false);
          }

          // ---- 3c. A forced cycle hard-fails with a cycle error (no loop) ---
          const cyclic = buildCyclicVersions(ringSize);
          const resolveCyclic = (recipeId: string): ResolvedVersion | null =>
            cyclic.get(recipeId) ?? null;
          const cyclicRoot = cyclic.get('rc0')!;

          const failResult: ExplosionResult = explode(
            cyclicRoot,
            salesType,
            resolveCyclic,
            allResolvedConversions,
            allResolvedIngredients,
          );
          // Termination again proven by reaching here; outcome must be the hard
          // failure carrying a cycle error and NO partial result (Req 5.4, 6.6).
          expect(failResult.outcome).toBe('explosion_failed');
          if (failResult.outcome === 'explosion_failed') {
            const cycleErrors = failResult.errors.filter(
              (e) => e.kind === 'cycle',
            );
            expect(cycleErrors.length).toBeGreaterThan(0);
            for (const err of cycleErrors) {
              if (err.kind === 'cycle') {
                expect(err.recipesInCycle.length).toBeGreaterThan(0);
              }
            }
            // The failed outcome carries NO leaves / partial quantities.
            expect('leaves' in failResult).toBe(false);
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 5 — generators
// ===========================================================================

interface FaultSpec {
  good: number; // convertible ingredient lines (no fault)
  badConv: number; // ingredient lines whose UOM has no Conversion_Rule
  missingVer: number; // sub-recipe lines with no Active_Published_Version
  salesType: SalesType;
}

const faultSpecArb: fc.Arbitrary<FaultSpec> = fc
  .record({
    good: fc.integer({ min: 0, max: 5 }),
    badConv: fc.integer({ min: 0, max: 5 }),
    missingVer: fc.integer({ min: 0, max: 5 }),
    salesType: salesTypeArb,
  })
  // At least one injected fault so the explosion is guaranteed to fail.
  .filter((s) => s.badConv + s.missingVer >= 1);

/** Build a single-root version whose lines carry exactly the injected faults. */
function buildFaultRoot(spec: FaultSpec): ResolvedVersion {
  const lines: BomLineInput[] = [];

  for (let i = 0; i < spec.good; i += 1) {
    lines.push({
      id: `good-line-${i}`,
      componentKind: 'ingredient',
      ingredientRef: `good-${i}`,
      subRecipeId: null,
      quantity: 1 + i,
      uom: 'kg',
      salesType: null, // untagged => always selected regardless of sales type
      isPackaging: false,
    });
  }
  for (let i = 0; i < spec.badConv; i += 1) {
    lines.push({
      id: `bad-line-${i}`,
      componentKind: 'ingredient',
      ingredientRef: `bad-${i}`,
      subRecipeId: null,
      quantity: 1 + i,
      uom: 'box', // no Conversion_Rule for box -> kg => missing_conversion
      salesType: null,
      isPackaging: false,
    });
  }
  for (let i = 0; i < spec.missingVer; i += 1) {
    lines.push({
      id: `missing-line-${i}`,
      componentKind: 'sub_recipe',
      ingredientRef: null,
      subRecipeId: `missing-${i}`, // resolveSubVersion returns null => error
      quantity: 1 + i,
      uom: 'kg',
      salesType: null,
      isPackaging: false,
    });
  }

  return {
    recipeVersionId: 'v-root',
    recipeId: 'r-root',
    yieldQty: 1,
    yieldUom: 'kg',
    lines,
  };
}

// Conversions resolve ONLY for good ingredients; bad ones return null.
const gappyConversions: ConversionTable = {
  lookup: (ingredientRef) => (ingredientRef.startsWith('good-') ? 2 : null),
};
// Every ingredient has a known base UOM (so a bad line fails at the conversion
// lookup, not at base-UOM resolution) and a resolved (empty) allergen set.
const baseUomResolvedIngredients: IngredientFacts = {
  baseUom: () => 'kg',
  allergens: () => [],
};
// No sub-recipe ever resolves (the only sub-recipe refs are deliberate faults).
const noActiveVersionResolver = (): ResolvedVersion | null => null;

// ===========================================================================
// Property 5: Explosion hard-fail completeness (error accumulation, no partial result)
// ===========================================================================

// Feature: recipe-bom-management, Property 5: Explosion hard-fail completeness (error accumulation, no partial result)
describe('Feature: recipe-bom-management, Property 5: Explosion hard-fail completeness (error accumulation, no partial result)', () => {
  it('explode collects EVERY injected fault (missing conversions + missing active versions) into a single explosion_failed outcome with no leaves/partial quantities', () => {
    fc.assert(
      fc.property(faultSpecArb, (spec) => {
        const root = buildFaultRoot(spec);

        const result: ExplosionResult = explode(
          root,
          spec.salesType,
          noActiveVersionResolver,
          gappyConversions,
          baseUomResolvedIngredients,
        );

        // Hard failure outcome (Req 6.6).
        expect(result.outcome).toBe('explosion_failed');
        if (result.outcome !== 'explosion_failed') {
          return; // narrow the type; the assertion above already failed
        }

        const expectedTotal = spec.badConv + spec.missingVer;

        // EVERY fault is accumulated — count matches the injected faults exactly,
        // so the user can resolve all of them in one pass (Req 6.5).
        expect(result.errors.length).toBe(expectedTotal);

        const missingConversion = result.errors.filter(
          (e) => e.kind === 'missing_conversion',
        );
        const missingActive = result.errors.filter(
          (e) => e.kind === 'missing_active_version',
        );
        expect(missingConversion.length).toBe(spec.badConv);
        expect(missingActive.length).toBe(spec.missingVer);

        // Each missing-conversion error identifies the offending ingredient and
        // the units that cannot be converted (Req 6.5).
        for (const err of missingConversion) {
          if (err.kind === 'missing_conversion') {
            expect(err.detail.ingredientRef.startsWith('bad-')).toBe(true);
            expect(err.detail.fromUom).toBe('box');
            expect(err.detail.toUom).toBe('kg');
          }
        }
        // Each missing-active-version error names the unresolved sub-recipe.
        for (const err of missingActive) {
          if (err.kind === 'missing_active_version') {
            expect(err.subRecipeId.startsWith('missing-')).toBe(true);
          }
        }

        // NO partial result: the failed outcome exposes no leaves / quantities
        // for any downstream consumer (Req 6.6).
        expect('leaves' in result).toBe(false);
        expect(
          (result as unknown as { leaves?: unknown }).leaves,
        ).toBeUndefined();
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
