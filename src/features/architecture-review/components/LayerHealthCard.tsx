// src/features/architecture-review/components/LayerHealthCard.tsx
// Displays health status for a single architecture layer with color-coded
// status indicator, layer name, and last-checked timestamp.

import type { LayerHealth, LayerHealthStatus, ArchitectureLayerId } from '../types';

// ===== Status Configuration =====

interface StatusConfig {
  color: string;
  bgColor: string;
  borderColor: string;
  label: string;
}

const STATUS_CONFIG: Record<LayerHealthStatus, StatusConfig> = {
  healthy: {
    color: 'text-green-700',
    bgColor: 'bg-green-50',
    borderColor: 'border-green-300',
    label: 'Healthy',
  },
  warning: {
    color: 'text-yellow-700',
    bgColor: 'bg-yellow-50',
    borderColor: 'border-yellow-300',
    label: 'Warning',
  },
  critical: {
    color: 'text-red-700',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-300',
    label: 'Critical',
  },
  unknown: {
    color: 'text-gray-500',
    bgColor: 'bg-gray-50',
    borderColor: 'border-gray-300',
    label: 'Unknown',
  },
};

// ===== Layer Name Formatting =====

const LAYER_DISPLAY_NAMES: Record<ArchitectureLayerId, string> = {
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

/**
 * Format a layer ID into a human-readable display name.
 */
export function formatLayerName(layerId: ArchitectureLayerId): string {
  return LAYER_DISPLAY_NAMES[layerId] ?? layerId.replace(/_/g, ' ');
}

// ===== Status Indicator Dot =====

interface StatusDotProps {
  status: LayerHealthStatus;
}

function StatusDot({ status }: StatusDotProps) {
  const dotColors: Record<LayerHealthStatus, string> = {
    healthy: 'bg-green-500',
    warning: 'bg-yellow-500',
    critical: 'bg-red-500',
    unknown: 'bg-gray-400',
  };

  return (
    <span
      className={`inline-block h-3 w-3 rounded-full ${dotColors[status]}`}
      aria-hidden="true"
    />
  );
}

// ===== Timestamp Formatting =====

function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Invalid date';
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Invalid date';
  }
}

// ===== LayerHealthCard Component =====

export interface LayerHealthCardProps {
  layer: LayerHealth;
}

/**
 * LayerHealthCard — displays a single layer's health status as a card
 * with color-coded indicator, formatted name, and last-checked timestamp.
 *
 * For unknown status, the last-checked timestamp is displayed prominently
 * to indicate when data was last successfully retrieved.
 */
export function LayerHealthCard({ layer }: LayerHealthCardProps) {
  const { layerId, status, lastCheckedAt } = layer;
  const config = STATUS_CONFIG[status];
  const displayName = formatLayerName(layerId);

  return (
    <div
      className={`rounded-lg border p-4 shadow-sm transition-colors ${config.bgColor} ${config.borderColor}`}
      role="article"
      aria-label={`${displayName} layer health: ${config.label}`}
    >
      {/* Header: status dot + layer name */}
      <div className="flex items-center gap-2 mb-2">
        <StatusDot status={status} />
        <h4 className="text-sm font-medium text-gray-800 truncate">
          {displayName}
        </h4>
      </div>

      {/* Status badge */}
      <div className="mb-2">
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${config.color} ${config.bgColor} border ${config.borderColor}`}
          role="status"
          aria-label={`Status: ${config.label}`}
        >
          {config.label}
        </span>
      </div>

      {/* Timestamp — prominent for unknown status */}
      {status === 'unknown' ? (
        <p
          className="text-xs font-semibold text-gray-600 mt-2"
          aria-label={`Last successful check: ${formatTimestamp(lastCheckedAt)}`}
        >
          Last checked: {formatTimestamp(lastCheckedAt)}
        </p>
      ) : (
        <p className="text-xs text-gray-500 mt-1">
          Checked: {formatTimestamp(lastCheckedAt)}
        </p>
      )}
    </div>
  );
}

export default LayerHealthCard;
