// src/features/architecture-review/components/DependencyGraphCanvas.tsx
// SVG-based canvas rendering the 10 architecture layer nodes with directed edges.
// Handles node click selection with upstream/downstream highlighting,
// edge hover tooltips with dependency type + entity names,
// and promotion boundary edge styling (dashed + purple).

import { useState, useCallback, useMemo, type MouseEvent } from 'react';
import type { ArchitectureLayerId, DependencyEdge, DependencyGraph } from '../types';
import { MAX_EDGE_ENTITIES } from '../constants';

// ===== Layout Configuration =====

/** Display labels for each architecture layer */
const LAYER_LABELS: Record<ArchitectureLayerId, string> = {
  governance_authoring: 'Governance / Authoring',
  knowledge_package: 'Knowledge Package',
  review_approval: 'Review / Approval',
  release_projection: 'Release Projection',
  runtime_operator: 'Runtime / Operator',
  quality_evidence: 'Quality Evidence',
  franchise_execution: 'Franchise Execution',
  agent_orchestration: 'Agent Orchestration',
  external_brain: 'External Brain',
  master_data: 'Master Data',
};

/** Fixed positions for each node — arranged in a meaningful 2-column layout */
const NODE_POSITIONS: Record<ArchitectureLayerId, { x: number; y: number }> = {
  governance_authoring: { x: 150, y: 60 },
  knowledge_package: { x: 450, y: 60 },
  review_approval: { x: 150, y: 160 },
  release_projection: { x: 450, y: 160 },
  runtime_operator: { x: 150, y: 260 },
  quality_evidence: { x: 450, y: 260 },
  franchise_execution: { x: 150, y: 360 },
  agent_orchestration: { x: 450, y: 360 },
  external_brain: { x: 150, y: 460 },
  master_data: { x: 450, y: 460 },
};

const NODE_WIDTH = 160;
const NODE_HEIGHT = 40;
const SVG_WIDTH = 680;
const SVG_HEIGHT = 540;

// ===== Edge Color Configuration =====

const EDGE_COLORS: Record<string, string> = {
  data_flow: '#6B7280',       // gray-500
  auth_dependency: '#2563EB', // blue-600
  release_gate: '#D97706',    // amber-600
  promotion_boundary: '#7C3AED', // violet-600 (dashed)
};

const HIGHLIGHT_COLOR = '#10B981'; // emerald-500
const SELECTED_NODE_FILL = '#DBEAFE'; // blue-100
const HIGHLIGHTED_NODE_STROKE = '#2563EB'; // blue-600
const DEFAULT_NODE_FILL = '#F9FAFB'; // gray-50
const DEFAULT_NODE_STROKE = '#D1D5DB'; // gray-300

// ===== Types =====

export interface DependencyGraphCanvasProps {
  graph: DependencyGraph;
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  edge: DependencyEdge | null;
}

// ===== Helper Functions =====

function getUpstreamNodes(
  selectedNode: ArchitectureLayerId,
  edges: DependencyEdge[],
): Set<ArchitectureLayerId> {
  const upstream = new Set<ArchitectureLayerId>();
  for (const edge of edges) {
    if (edge.targetLayer === selectedNode) {
      upstream.add(edge.sourceLayer);
    }
  }
  return upstream;
}

function getDownstreamNodes(
  selectedNode: ArchitectureLayerId,
  edges: DependencyEdge[],
): Set<ArchitectureLayerId> {
  const downstream = new Set<ArchitectureLayerId>();
  for (const edge of edges) {
    if (edge.sourceLayer === selectedNode) {
      downstream.add(edge.targetLayer);
    }
  }
  return downstream;
}

function isEdgeHighlighted(
  edge: DependencyEdge,
  selectedNode: ArchitectureLayerId,
): boolean {
  return edge.sourceLayer === selectedNode || edge.targetLayer === selectedNode;
}

/**
 * Compute edge path from source node center-bottom to target node center-top.
 * Uses a simple cubic bezier for visual clarity.
 */
function computeEdgePath(
  source: ArchitectureLayerId,
  target: ArchitectureLayerId,
): string {
  const s = NODE_POSITIONS[source];
  const t = NODE_POSITIONS[target];

  const sx = s.x + NODE_WIDTH / 2;
  const sy = s.y + NODE_HEIGHT;
  const tx = t.x + NODE_WIDTH / 2;
  const ty = t.y;

  const midY = (sy + ty) / 2;

  return `M ${sx} ${sy} C ${sx} ${midY}, ${tx} ${midY}, ${tx} ${ty}`;
}

/**
 * Compute arrowhead marker position at the target end of the edge.
 */
function computeArrowPosition(target: ArchitectureLayerId): { x: number; y: number } {
  const t = NODE_POSITIONS[target];
  return { x: t.x + NODE_WIDTH / 2, y: t.y };
}

// ===== Component =====

/**
 * DependencyGraphCanvas — renders the SVG graph with interactive nodes and edges.
 *
 * Behaviors:
 * - Node click: selects/deselects node, highlights upstream/downstream (Requirement 2.2)
 * - Edge hover: tooltip with dep type + entities (Requirement 2.4)
 * - Promotion boundary edges: dashed + purple (Requirement 2.5)
 * - No upstream/downstream: inline labels (Requirement 2.3)
 */
export function DependencyGraphCanvas({ graph }: DependencyGraphCanvasProps) {
  const [selectedNode, setSelectedNode] = useState<ArchitectureLayerId | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    edge: null,
  });

  // Compute highlighted sets when a node is selected
  const { upstreamNodes, downstreamNodes } = useMemo(() => {
    if (!selectedNode) return { upstreamNodes: new Set<ArchitectureLayerId>(), downstreamNodes: new Set<ArchitectureLayerId>() };
    return {
      upstreamNodes: getUpstreamNodes(selectedNode, graph.edges),
      downstreamNodes: getDownstreamNodes(selectedNode, graph.edges),
    };
  }, [selectedNode, graph.edges]);

  const handleNodeClick = useCallback((layerId: ArchitectureLayerId) => {
    setSelectedNode((prev) => (prev === layerId ? null : layerId));
  }, []);

  const handleEdgeMouseEnter = useCallback(
    (e: MouseEvent<SVGPathElement>, edge: DependencyEdge) => {
      const svgRect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
      setTooltip({
        visible: true,
        x: e.clientX - svgRect.left,
        y: e.clientY - svgRect.top - 10,
        edge,
      });
    },
    [],
  );

  const handleEdgeMouseMove = useCallback(
    (e: MouseEvent<SVGPathElement>) => {
      const svgRect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
      setTooltip((prev) => ({
        ...prev,
        x: e.clientX - svgRect.left,
        y: e.clientY - svgRect.top - 10,
      }));
    },
    [],
  );

  const handleEdgeMouseLeave = useCallback(() => {
    setTooltip({ visible: false, x: 0, y: 0, edge: null });
  }, []);

  // Determine node styling based on selection state
  const getNodeStyle = (layerId: ArchitectureLayerId) => {
    if (layerId === selectedNode) {
      return { fill: SELECTED_NODE_FILL, stroke: HIGHLIGHTED_NODE_STROKE, strokeWidth: 2.5 };
    }
    if (selectedNode && (upstreamNodes.has(layerId) || downstreamNodes.has(layerId))) {
      return { fill: SELECTED_NODE_FILL, stroke: HIGHLIGHTED_NODE_STROKE, strokeWidth: 2 };
    }
    return { fill: DEFAULT_NODE_FILL, stroke: DEFAULT_NODE_STROKE, strokeWidth: 1.5 };
  };

  // Determine edge styling
  const getEdgeStyle = (edge: DependencyEdge) => {
    const isHighlighted = selectedNode ? isEdgeHighlighted(edge, selectedNode) : false;
    const baseColor = edge.isPromotionBoundary
      ? EDGE_COLORS.promotion_boundary
      : (EDGE_COLORS[edge.dependencyType] ?? EDGE_COLORS.data_flow);

    return {
      stroke: isHighlighted ? HIGHLIGHT_COLOR : baseColor,
      strokeWidth: isHighlighted ? 2.5 : 1.5,
      strokeDasharray: edge.isPromotionBoundary ? '6 3' : undefined,
      opacity: selectedNode && !isHighlighted ? 0.3 : 1,
    };
  };

  // Inline labels for "no upstream" / "no downstream" (Requirement 2.3)
  const noUpstreamLabel = selectedNode && upstreamNodes.size === 0;
  const noDownstreamLabel = selectedNode && downstreamNodes.size === 0;

  return (
    <div className="relative">
      <svg
        width={SVG_WIDTH}
        height={SVG_HEIGHT}
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        className="w-full h-auto"
        role="img"
        aria-label="Architecture layer dependency graph"
      >
        {/* Arrow marker definition */}
        <defs>
          <marker
            id="arrowhead"
            markerWidth="8"
            markerHeight="6"
            refX="8"
            refY="3"
            orient="auto"
          >
            <polygon points="0 0, 8 3, 0 6" fill="#6B7280" />
          </marker>
          <marker
            id="arrowhead-highlight"
            markerWidth="8"
            markerHeight="6"
            refX="8"
            refY="3"
            orient="auto"
          >
            <polygon points="0 0, 8 3, 0 6" fill={HIGHLIGHT_COLOR} />
          </marker>
          <marker
            id="arrowhead-promotion"
            markerWidth="8"
            markerHeight="6"
            refX="8"
            refY="3"
            orient="auto"
          >
            <polygon points="0 0, 8 3, 0 6" fill={EDGE_COLORS.promotion_boundary} />
          </marker>
        </defs>

        {/* Edges */}
        {graph.edges.map((edge, idx) => {
          const style = getEdgeStyle(edge);
          const isHighlighted = selectedNode ? isEdgeHighlighted(edge, selectedNode) : false;
          const markerId = edge.isPromotionBoundary
            ? 'url(#arrowhead-promotion)'
            : isHighlighted
              ? 'url(#arrowhead-highlight)'
              : 'url(#arrowhead)';

          return (
            <path
              key={`edge-${idx}`}
              d={computeEdgePath(edge.sourceLayer, edge.targetLayer)}
              fill="none"
              stroke={style.stroke}
              strokeWidth={style.strokeWidth}
              strokeDasharray={style.strokeDasharray}
              opacity={style.opacity}
              markerEnd={markerId}
              className="cursor-pointer transition-opacity duration-150"
              onMouseEnter={(e) => handleEdgeMouseEnter(e, edge)}
              onMouseMove={handleEdgeMouseMove}
              onMouseLeave={handleEdgeMouseLeave}
              aria-label={`Edge from ${LAYER_LABELS[edge.sourceLayer]} to ${LAYER_LABELS[edge.targetLayer]}`}
            />
          );
        })}

        {/* Nodes */}
        {graph.nodes.map((layerId) => {
          const pos = NODE_POSITIONS[layerId];
          const style = getNodeStyle(layerId);
          const label = LAYER_LABELS[layerId];

          return (
            <g
              key={layerId}
              className="cursor-pointer"
              onClick={() => handleNodeClick(layerId)}
              role="button"
              aria-label={`Select layer: ${label}`}
              aria-pressed={selectedNode === layerId}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleNodeClick(layerId);
                }
              }}
            >
              <rect
                x={pos.x}
                y={pos.y}
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx={6}
                ry={6}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth={style.strokeWidth}
                className="transition-all duration-150"
              />
              <text
                x={pos.x + NODE_WIDTH / 2}
                y={pos.y + NODE_HEIGHT / 2 + 4}
                textAnchor="middle"
                className="text-[10px] font-medium fill-gray-700 pointer-events-none select-none"
              >
                {label}
              </text>
            </g>
          );
        })}

        {/* Inline "no upstream" / "no downstream" labels (Requirement 2.3) */}
        {selectedNode && noUpstreamLabel && (
          <text
            x={NODE_POSITIONS[selectedNode].x + NODE_WIDTH / 2}
            y={NODE_POSITIONS[selectedNode].y - 12}
            textAnchor="middle"
            className="text-[9px] fill-gray-400 italic"
          >
            no upstream
          </text>
        )}
        {selectedNode && noDownstreamLabel && (
          <text
            x={NODE_POSITIONS[selectedNode].x + NODE_WIDTH / 2}
            y={NODE_POSITIONS[selectedNode].y + NODE_HEIGHT + 16}
            textAnchor="middle"
            className="text-[9px] fill-gray-400 italic"
          >
            no downstream
          </text>
        )}
      </svg>

      {/* Edge Hover Tooltip (Requirement 2.4) */}
      {tooltip.visible && tooltip.edge && (
        <div
          className="absolute z-10 px-3 py-2 bg-gray-900 text-white text-xs rounded-md shadow-lg pointer-events-none max-w-[240px]"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: 'translate(-50%, -100%)',
          }}
          role="tooltip"
        >
          <p className="font-semibold mb-1">
            {tooltip.edge.dependencyType.replace(/_/g, ' ')}
          </p>
          {tooltip.edge.entities.length > 0 && (
            <ul className="space-y-0.5">
              {tooltip.edge.entities.slice(0, MAX_EDGE_ENTITIES).map((entity, i) => (
                <li key={i} className="text-gray-300">
                  • {entity}
                </li>
              ))}
            </ul>
          )}
          {tooltip.edge.isPromotionBoundary && (
            <p className="mt-1 text-violet-300 text-[10px]">
              Promotion boundary
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default DependencyGraphCanvas;
