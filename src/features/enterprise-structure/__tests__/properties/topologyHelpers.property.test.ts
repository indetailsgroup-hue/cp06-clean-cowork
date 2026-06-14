// src/features/enterprise-structure/__tests__/properties/topologyHelpers.property.test.ts
// Property-based tests for Enterprise Structure topology utility functions.
// **Validates: Requirements 5.6, 6.4**

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  REQUIRED_NODE_TYPES,
  computeTopologyCompleteness,
  buildHierarchyTree,
  type HierarchyTreeNode,
} from '../../utils/topologyHelpers';
import type { KitchenNodeType, LocationHierarchyNode } from '../../types/enterprise';

// All kitchen node types in the domain (includes non-required types like wash_station).
const ALL_NODE_TYPES: KitchenNodeType[] = [
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone',
];

/**
 * Property 18: Topology completeness computation
 *
 * For any kitchen-based location type and any combination of present node types,
 * computeTopologyCompleteness SHALL return:
 *   - completeness_pct = (count of required types present / total required types) * 100,
 *     rounded to one decimal place
 *   - missing_node_types = exactly the required types that are not present, in required order
 */
describe('Feature: enterprise-structure-topology, Property 18: Topology completeness computation', () => {
  const locationTypeArb = fc.constantFrom<'central_kitchen' | 'branch_kitchen'>(
    'central_kitchen',
    'branch_kitchen',
  );

  // Random subset of all node types (any combination of present/missing).
  const presentNodeTypesArb = fc.uniqueArray(fc.constantFrom(...ALL_NODE_TYPES), {
    minLength: 0,
    maxLength: ALL_NODE_TYPES.length,
  });

  it('computes completeness_pct as the rounded ratio of present required types to total required types', () => {
    fc.assert(
      fc.property(locationTypeArb, presentNodeTypesArb, (locationType, present) => {
        const required = REQUIRED_NODE_TYPES[locationType];
        const presentSet = new Set(present);

        const presentRequiredCount = required.filter((r) => presentSet.has(r)).length;
        const expectedPct =
          Math.round((presentRequiredCount / required.length) * 1000) / 10;

        const result = computeTopologyCompleteness(locationType, present);

        expect(result.completeness_pct).toBe(expectedPct);
      }),
      { numRuns: 200 },
    );
  });

  it('returns exactly the required node types that are missing, preserving required order', () => {
    fc.assert(
      fc.property(locationTypeArb, presentNodeTypesArb, (locationType, present) => {
        const required = REQUIRED_NODE_TYPES[locationType];
        const presentSet = new Set(present);

        const expectedMissing = required.filter((r) => !presentSet.has(r));

        const result = computeTopologyCompleteness(locationType, present);

        // Exactly the missing required types, in the same order as the required list.
        expect(result.missing_node_types).toEqual(expectedMissing);

        // None of the present required types appear in missing.
        for (const nodeType of result.missing_node_types) {
          expect(presentSet.has(nodeType)).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('reports 100% with no missing types when all required types are present', () => {
    fc.assert(
      fc.property(
        locationTypeArb,
        // Always include every required type, plus an arbitrary subset of extras.
        fc.uniqueArray(fc.constantFrom(...ALL_NODE_TYPES)),
        (locationType, extras) => {
          const required = REQUIRED_NODE_TYPES[locationType];
          const present = Array.from(new Set<KitchenNodeType>([...required, ...extras]));

          const result = computeTopologyCompleteness(locationType, present);

          expect(result.completeness_pct).toBe(100);
          expect(result.missing_node_types).toEqual([]);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('reports 0% with all required types missing when no required types are present', () => {
    fc.assert(
      fc.property(locationTypeArb, (locationType) => {
        const required = REQUIRED_NODE_TYPES[locationType];
        // Present only the non-required type(s).
        const present = ALL_NODE_TYPES.filter((t) => !required.includes(t));

        const result = computeTopologyCompleteness(locationType, present);

        expect(result.completeness_pct).toBe(0);
        expect(result.missing_node_types).toEqual(required);
      }),
      { numRuns: 100 },
    );
  });
});

/**
 * Property 21: Hierarchy query correctness
 *
 * For any flat array of location nodes with valid parent relationships, buildHierarchyTree
 * SHALL produce a tree that:
 *   - has roots whose parent_location_id is null
 *   - preserves parent-child relationships (each child's parent_location_id points to its tree parent)
 *   - places every node at a tree depth equal to its depth_level
 *   - contains every input node exactly once
 */
describe('Feature: enterprise-structure-topology, Property 21: Hierarchy query correctness', () => {
  /**
   * Build a flat array of hierarchy nodes from a parent-index specification.
   * parents[i] is the index of node i's parent, or -1 if node i is a root.
   * Invariant from the generator: parents[i] < i, so the array is acyclic and
   * depth_level can be computed in a single forward pass.
   */
  function buildFlatNodes(parents: number[]): LocationHierarchyNode[] {
    const n = parents.length;
    const ids = Array.from({ length: n }, (_, i) => `loc-${i}`);
    const depth = new Array<number>(n).fill(0);
    const nodes: LocationHierarchyNode[] = [];

    for (let i = 0; i < n; i++) {
      const p = parents[i];
      depth[i] = p === -1 ? 0 : depth[p] + 1;
      nodes.push({
        location_id: ids[i],
        site_code: `BKK-AREA-${String(i % 100).padStart(2, '0')}`,
        location_name: `Location ${i}`,
        location_type: 'hub',
        parent_location_id: p === -1 ? null : ids[p],
        depth_level: depth[i],
      });
    }

    return nodes;
  }

  // Generates a valid flat node array (with correct depth_level) in a randomly shuffled order,
  // so buildHierarchyTree must not depend on input ordering.
  const flatNodesArb: fc.Arbitrary<LocationHierarchyNode[]> = fc
    .integer({ min: 1, max: 25 })
    .chain((n) =>
      fc.tuple(
        ...Array.from({ length: n }, (_, i) =>
          i === 0 ? fc.constant(-1) : fc.integer({ min: -1, max: i - 1 }),
        ),
      ),
    )
    .map((parents) => buildFlatNodes(parents))
    .chain((nodes) =>
      fc.shuffledSubarray(nodes, { minLength: nodes.length, maxLength: nodes.length }),
    );

  it('assigns correct depth and preserves parent-child relationships across the whole tree', () => {
    fc.assert(
      fc.property(flatNodesArb, (nodes) => {
        const tree = buildHierarchyTree(nodes);

        // All roots correspond to nodes with no parent.
        for (const root of tree) {
          expect(root.parent_location_id).toBeNull();
        }

        const seen = new Set<string>();

        const visit = (node: HierarchyTreeNode, expectedDepth: number): void => {
          // depth_level value matches the node's actual depth in the rebuilt tree.
          expect(node.depth_level).toBe(expectedDepth);

          // Each node appears exactly once.
          expect(seen.has(node.location_id)).toBe(false);
          seen.add(node.location_id);

          for (const child of node.children) {
            // Parent-child relationship preserved.
            expect(child.parent_location_id).toBe(node.location_id);
            visit(child, expectedDepth + 1);
          }
        };

        for (const root of tree) {
          visit(root, 0);
        }

        // Every input node is present in the tree exactly once.
        expect(seen.size).toBe(nodes.length);
      }),
      { numRuns: 200 },
    );
  });

  it('preserves every node and never duplicates or drops one (tree node count equals input count)', () => {
    fc.assert(
      fc.property(flatNodesArb, (nodes) => {
        const tree = buildHierarchyTree(nodes);

        const countNodes = (treeNodes: HierarchyTreeNode[]): number =>
          treeNodes.reduce((sum, node) => sum + 1 + countNodes(node.children), 0);

        expect(countNodes(tree)).toBe(nodes.length);

        // Roots are exactly the nodes whose parent_location_id is null.
        const expectedRootCount = nodes.filter((nd) => nd.parent_location_id === null).length;
        expect(tree.length).toBe(expectedRootCount);
      }),
      { numRuns: 200 },
    );
  });
});
