// src/features/enterprise-structure/components/LocationHierarchyTree.tsx
// Recursive location hierarchy tree with expand/collapse, set parent action, and type indicators
// Requirements: 6.4, 6.1

import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocationHierarchy, locationHierarchyKeys } from '../hooks/useLocationHierarchy';
import { useSetLocationParent } from '../hooks/useLocations';
import { buildHierarchyTree, type HierarchyTreeNode } from '../utils/topologyHelpers';
import type { LocationType } from '../types/enterprise';

// ===== Location Type Badge Configuration =====

const LOCATION_TYPE_CONFIG: Record<LocationType, { label: string; colorClass: string }> = {
  central_kitchen: { label: 'Central Kitchen', colorClass: 'bg-purple-100 text-purple-800' },
  branch_kitchen: { label: 'Branch Kitchen', colorClass: 'bg-blue-100 text-blue-800' },
  warehouse: { label: 'Warehouse', colorClass: 'bg-amber-100 text-amber-800' },
  hub: { label: 'Hub', colorClass: 'bg-teal-100 text-teal-800' },
};

// ===== Set Parent Dialog Props =====

interface SetParentDialogProps {
  locationId: string;
  locationName: string;
  currentParentId: string | null;
  onSubmit: (parentId: string | null) => void;
  onCancel: () => void;
  isPending: boolean;
}

function SetParentDialog({
  locationId,
  locationName,
  currentParentId,
  onSubmit,
  onCancel,
  isPending,
}: SetParentDialogProps) {
  const [parentId, setParentId] = useState(currentParentId ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(parentId === '' ? null : parentId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`set-parent-title-${locationId}`}
    >
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
        <h3 id={`set-parent-title-${locationId}`} className="text-lg font-semibold text-gray-900">
          Set Parent Location
        </h3>
        <p className="mt-1 text-sm text-gray-600">
          Set parent for <span className="font-medium">{locationName}</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor={`parent-id-input-${locationId}`} className="block text-sm font-medium text-gray-700">
              Parent Location ID
            </label>
            <input
              id={`parent-id-input-${locationId}`}
              type="text"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              placeholder="Enter parent location UUID (empty to remove parent)"
              className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-gray-500">
              Leave empty to remove parent (set as root). Parent must be central_kitchen, warehouse, or hub.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isPending}
              className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPending ? 'Saving…' : 'Set Parent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ===== Tree Node Props =====

interface TreeNodeProps {
  node: HierarchyTreeNode;
  expandedNodes: Set<string>;
  onToggle: (nodeId: string) => void;
  onSetParent: (locationId: string, locationName: string, currentParentId: string | null) => void;
}

function TreeNode({ node, expandedNodes, onToggle, onSetParent }: TreeNodeProps) {
  const isExpanded = expandedNodes.has(node.location_id);
  const hasChildren = node.children.length > 0;
  const typeConfig = LOCATION_TYPE_CONFIG[node.location_type];

  return (
    <li role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined}>
      <div className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-gray-50">
        {/* Expand/collapse toggle */}
        <button
          type="button"
          onClick={() => onToggle(node.location_id)}
          disabled={!hasChildren}
          aria-label={hasChildren ? (isExpanded ? `Collapse ${node.location_name}` : `Expand ${node.location_name}`) : undefined}
          className={`flex h-5 w-5 items-center justify-center rounded text-xs ${
            hasChildren
              ? 'text-gray-600 hover:bg-gray-200 cursor-pointer'
              : 'text-transparent cursor-default'
          }`}
        >
          {hasChildren && (
            <svg
              className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          )}
        </button>

        {/* Location name */}
        <span className="text-sm font-medium text-gray-900">{node.location_name}</span>

        {/* Site code */}
        <span className="text-xs font-mono text-gray-500">{node.site_code}</span>

        {/* Location type badge */}
        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${typeConfig.colorClass}`}>
          {typeConfig.label}
        </span>

        {/* Depth level indicator */}
        <span className="text-xs text-gray-400" title={`Depth level: ${node.depth_level}`}>
          L{node.depth_level}
        </span>

        {/* Set Parent action */}
        <button
          type="button"
          onClick={() => onSetParent(node.location_id, node.location_name, node.parent_location_id)}
          aria-label={`Set parent for ${node.location_name}`}
          className="ml-auto text-xs text-blue-600 hover:text-blue-800 hover:underline"
        >
          Set Parent
        </button>
      </div>

      {/* Render children recursively */}
      {hasChildren && isExpanded && (
        <ul role="group" className="ml-6 border-l border-gray-200 pl-2">
          {node.children.map((child) => (
            <TreeNode
              key={child.location_id}
              node={child}
              expandedNodes={expandedNodes}
              onToggle={onToggle}
              onSetParent={onSetParent}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

// ===== Main Component =====

export interface LocationHierarchyTreeProps {
  rootId?: string | null;
}

export function LocationHierarchyTree({ rootId }: LocationHierarchyTreeProps = {}) {
  const queryClient = useQueryClient();
  const { data: flatNodes, isLoading, error } = useLocationHierarchy(rootId);
  const setParentMutation = useSetLocationParent();

  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [setParentTarget, setSetParentTarget] = useState<{
    locationId: string;
    locationName: string;
    currentParentId: string | null;
  } | null>(null);

  const treeRoots = flatNodes ? buildHierarchyTree(flatNodes) : [];

  const handleToggle = useCallback((nodeId: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    if (!flatNodes) return;
    setExpandedNodes(new Set(flatNodes.map((n) => n.location_id)));
  }, [flatNodes]);

  const handleCollapseAll = useCallback(() => {
    setExpandedNodes(new Set());
  }, []);

  const handleSetParent = useCallback(
    (locationId: string, locationName: string, currentParentId: string | null) => {
      setSetParentTarget({ locationId, locationName, currentParentId });
    },
    [],
  );

  const handleSetParentSubmit = async (parentId: string | null) => {
    if (!setParentTarget) return;
    try {
      await setParentMutation.mutateAsync({
        location_id: setParentTarget.locationId,
        parent_location_id: parentId,
      });
      // Invalidate hierarchy cache so the tree re-fetches
      queryClient.invalidateQueries({ queryKey: locationHierarchyKeys.all });
      setSetParentTarget(null);
    } catch {
      // Error is available via setParentMutation.error
    }
  };

  const handleSetParentCancel = () => {
    setSetParentTarget(null);
  };

  return (
    <div className="space-y-4" aria-label="Location hierarchy">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Location Hierarchy</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExpandAll}
            disabled={!flatNodes || flatNodes.length === 0}
            className="rounded border border-gray-300 px-3 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={handleCollapseAll}
            disabled={expandedNodes.size === 0}
            className="rounded border border-gray-300 px-3 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          Error loading hierarchy: {error.message}
        </p>
      )}

      {/* Loading */}
      {isLoading && <p className="text-sm text-gray-500">Loading hierarchy…</p>}

      {/* Empty state */}
      {!isLoading && !error && treeRoots.length === 0 && (
        <p className="text-sm text-gray-500">No locations found in the hierarchy.</p>
      )}

      {/* Tree */}
      {!isLoading && !error && treeRoots.length > 0 && (
        <ul role="tree" aria-label="Location hierarchy tree" className="space-y-1">
          {treeRoots.map((root) => (
            <TreeNode
              key={root.location_id}
              node={root}
              expandedNodes={expandedNodes}
              onToggle={handleToggle}
              onSetParent={handleSetParent}
            />
          ))}
        </ul>
      )}

      {/* Set Parent Mutation Error */}
      {setParentMutation.error && (
        <p className="text-sm text-red-600" role="alert">
          Set parent failed: {setParentMutation.error.message}
        </p>
      )}

      {/* Set Parent Dialog */}
      {setParentTarget && (
        <SetParentDialog
          locationId={setParentTarget.locationId}
          locationName={setParentTarget.locationName}
          currentParentId={setParentTarget.currentParentId}
          onSubmit={handleSetParentSubmit}
          onCancel={handleSetParentCancel}
          isPending={setParentMutation.isPending}
        />
      )}
    </div>
  );
}
