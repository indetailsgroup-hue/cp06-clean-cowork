// src/features/enterprise-structure/utils/topologyHelpers.ts
// Topology completeness computation and hierarchy tree utilities for Enterprise Structure (Module A1)

import type { KitchenNodeType, LocationHierarchyNode } from '../types/enterprise';

/**
 * Required node types for each kitchen-based location type.
 * - central_kitchen requires: prep_station, cook_station, assembly_station, storage_zone
 * - branch_kitchen requires: prep_station, cook_station, assembly_station
 */
export const REQUIRED_NODE_TYPES: Record<
  'central_kitchen' | 'branch_kitchen',
  KitchenNodeType[]
> = {
  central_kitchen: ['prep_station', 'cook_station', 'assembly_station', 'storage_zone'],
  branch_kitchen: ['prep_station', 'cook_station', 'assembly_station'],
};

/**
 * Computes the topology completeness for a kitchen-type location.
 * Returns the percentage of required node types that are present,
 * and the list of missing node types.
 */
export function computeTopologyCompleteness(
  locationType: 'central_kitchen' | 'branch_kitchen',
  presentNodeTypes: KitchenNodeType[]
): { completeness_pct: number; missing_node_types: KitchenNodeType[] } {
  const required = REQUIRED_NODE_TYPES[locationType];
  const presentSet = new Set(presentNodeTypes);

  const missing: KitchenNodeType[] = [];
  let presentCount = 0;

  for (const nodeType of required) {
    if (presentSet.has(nodeType)) {
      presentCount++;
    } else {
      missing.push(nodeType);
    }
  }

  const completeness_pct =
    required.length === 0 ? 100 : Math.round((presentCount / required.length) * 1000) / 10;

  return {
    completeness_pct,
    missing_node_types: missing,
  };
}

/**
 * Hierarchy tree node with nested children.
 */
export type HierarchyTreeNode = LocationHierarchyNode & {
  children: HierarchyTreeNode[];
};

/**
 * Converts a flat array of LocationHierarchyNode into a nested tree structure
 * using parent_location_id relationships.
 * Returns the root-level nodes (those with parent_location_id = null).
 */
export function buildHierarchyTree(
  flatNodes: LocationHierarchyNode[]
): HierarchyTreeNode[] {
  // Map for O(1) lookup by location_id
  const nodeMap = new Map<string, HierarchyTreeNode>();

  // Initialize each node with an empty children array
  for (const node of flatNodes) {
    nodeMap.set(node.location_id, { ...node, children: [] });
  }

  const roots: HierarchyTreeNode[] = [];

  // Build the tree by linking children to their parents
  for (const node of flatNodes) {
    const treeNode = nodeMap.get(node.location_id)!;

    if (node.parent_location_id === null) {
      roots.push(treeNode);
    } else {
      const parent = nodeMap.get(node.parent_location_id);
      if (parent) {
        parent.children.push(treeNode);
      } else {
        // If parent is not in the flat array, treat as root
        roots.push(treeNode);
      }
    }
  }

  return roots;
}
