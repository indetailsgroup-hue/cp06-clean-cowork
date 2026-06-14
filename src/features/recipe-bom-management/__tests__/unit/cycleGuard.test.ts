// src/features/recipe-bom-management/__tests__/unit/cycleGuard.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure write-time cycle guard
// (utils/cycleGuard.ts). In-memory, no DB. Covers the recipe -> sub-recipe
// reference-graph acyclicity rule applied before persisting a Sub_Recipe line:
//   - direct self-reference rejected (Req 5.1)
//   - simple transitive cycle rejected (Req 5.2, 5.3)
//   - a safe forward edge accepted
//   - a disjoint graph accepted
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { wouldCreateCycle } from '../../utils/cycleGuard';

/** Helper to build an adjacency map from a plain object. */
function graphOf(edges: Record<string, string[]>): Map<string, Set<string>> {
  const g = new Map<string, Set<string>>();
  for (const [from, tos] of Object.entries(edges)) {
    g.set(from, new Set(tos));
  }
  return g;
}

describe('wouldCreateCycle — direct self-reference (Req 5.1)', () => {
  it('rejects a recipe referencing itself', () => {
    expect(wouldCreateCycle(graphOf({}), 'r1', 'r1')).toBe(true);
  });

  it('rejects a self-reference even when other edges exist', () => {
    const g = graphOf({ r1: ['r2'], r2: ['r3'] });
    expect(wouldCreateCycle(g, 'r2', 'r2')).toBe(true);
  });
});

describe('wouldCreateCycle — transitive cycle (Req 5.2, 5.3)', () => {
  it('rejects an edge that closes a simple two-node cycle', () => {
    // r1 -> r2 already exists; adding r2 -> r1 would loop.
    const g = graphOf({ r1: ['r2'] });
    expect(wouldCreateCycle(g, 'r2', 'r1')).toBe(true);
  });

  it('rejects an edge that closes a longer transitive cycle', () => {
    // r1 -> r2 -> r3 already exists; adding r3 -> r1 would loop.
    const g = graphOf({ r1: ['r2'], r2: ['r3'] });
    expect(wouldCreateCycle(g, 'r3', 'r1')).toBe(true);
  });
});

describe('wouldCreateCycle — safe edges accepted', () => {
  it('accepts a forward edge that deepens an acyclic chain', () => {
    // r1 -> r2 -> r3; adding r3 -> r4 stays acyclic.
    const g = graphOf({ r1: ['r2'], r2: ['r3'] });
    expect(wouldCreateCycle(g, 'r3', 'r4')).toBe(false);
  });

  it('accepts a diamond (shared sub-recipe) that is not a cycle', () => {
    // r1 -> r2, r1 -> r3; adding r2 -> r4 and r3 -> r4 share r4 but never loop.
    const g = graphOf({ r1: ['r2', 'r3'], r2: ['r4'] });
    expect(wouldCreateCycle(g, 'r3', 'r4')).toBe(false);
  });

  it('accepts the first edge in an empty graph', () => {
    expect(wouldCreateCycle(graphOf({}), 'r1', 'r2')).toBe(false);
  });
});

describe('wouldCreateCycle — disjoint graph', () => {
  it('accepts an edge between two unrelated components', () => {
    // Component A: a1 -> a2. Component B: b1 -> b2. Linking a2 -> b1 is safe.
    const g = graphOf({ a1: ['a2'], b1: ['b2'] });
    expect(wouldCreateCycle(g, 'a2', 'b1')).toBe(false);
  });

  it('accepts an edge into a node with no outgoing references', () => {
    const g = graphOf({ a1: ['a2'] });
    expect(wouldCreateCycle(g, 'a1', 'standalone')).toBe(false);
  });
});
