// src/features/recipe-bom-management/__tests__/edge/cycleGuard.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the write-time cycle guard (utils/cycleGuard.ts). PURE,
// in-memory (no DB). The in-memory mirror of the `recipe_dependency` traversal
// add_bom_line (20260607000006) runs before persisting a Sub_Recipe BomLine:
// adding parent -> child must never close a Cycle (Req 5.1, 5.2, 5.3). This pins
// the two rejection boundaries:
//   - a DIRECT self-reference (parent === child)            (Req 5.1)
//   - a TRANSITIVE cycle (parent reachable from child)      (Req 5.2, 5.3)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { wouldCreateCycle } from '../../utils/cycleGuard';

describe('direct self-reference rejected (Req 5.1)', () => {
  it('flags a recipe referencing itself as a cycle on an empty graph', () => {
    const graph = new Map<string, Set<string>>();
    expect(wouldCreateCycle(graph, 'r1', 'r1')).toBe(true);
  });

  it('flags a self-reference even when the recipe already has other dependencies', () => {
    const graph = new Map<string, Set<string>>([['r1', new Set(['r2'])]]);
    expect(wouldCreateCycle(graph, 'r1', 'r1')).toBe(true);
  });
});

describe('transitive cycle rejected (Req 5.2, 5.3)', () => {
  it('flags a 2-hop back-edge (a->b exists; adding b->a closes the loop)', () => {
    const graph = new Map<string, Set<string>>([['a', new Set(['b'])]]);
    expect(wouldCreateCycle(graph, 'b', 'a')).toBe(true);
  });

  it('flags a deep transitive cycle (a->b->c->d; adding d->a closes it)', () => {
    const graph = new Map<string, Set<string>>([
      ['a', new Set(['b'])],
      ['b', new Set(['c'])],
      ['c', new Set(['d'])],
    ]);
    expect(wouldCreateCycle(graph, 'd', 'a')).toBe(true);
  });

  it('allows a forward edge that does not close a cycle (a->b->c; adding a->c is a DAG)', () => {
    const graph = new Map<string, Set<string>>([
      ['a', new Set(['b'])],
      ['b', new Set(['c'])],
    ]);
    expect(wouldCreateCycle(graph, 'a', 'c')).toBe(false);
  });

  it('allows an edge into a sibling subtree (no path back to the parent)', () => {
    const graph = new Map<string, Set<string>>([
      ['a', new Set(['b'])],
      ['x', new Set(['y'])],
    ]);
    expect(wouldCreateCycle(graph, 'a', 'x')).toBe(false);
  });

  it('terminates and reports a cycle even when the graph is already (defensively) cyclic', () => {
    // Pre-existing cycle b<->c; adding c->a must still terminate. c cannot reach
    // a, so the edge itself does not close a NEW cycle through a.
    const graph = new Map<string, Set<string>>([
      ['b', new Set(['c'])],
      ['c', new Set(['b'])],
    ]);
    expect(wouldCreateCycle(graph, 'c', 'a')).toBe(false);
    // But adding b->c again where c reaches b is a cycle.
    expect(wouldCreateCycle(graph, 'b', 'c')).toBe(true);
  });
});
