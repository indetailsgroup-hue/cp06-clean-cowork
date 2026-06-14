// src/features/architecture-review/components/DriftFindingsList.tsx
// Displays drift findings with severity filtering and a detail drawer.
// Each finding shows source → target layer, entityId, severity badge, and description.

import { useState, useCallback, useMemo } from 'react';
import type { DriftFinding, DriftSeverity } from '../types';

// ===== Severity Styles =====

const SEVERITY_STYLES: Record<DriftSeverity, { badge: string; label: string }> = {
  critical: {
    badge: 'bg-red-100 text-red-800 border-red-200',
    label: 'Critical',
  },
  warning: {
    badge: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    label: 'Warning',
  },
  info: {
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    label: 'Info',
  },
};

type SeverityFilter = DriftSeverity | 'all';

const FILTER_OPTIONS: { value: SeverityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

// ===== Helper: format layer ID for display =====

function formatLayerId(layerId: string): string {
  return layerId
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// ===== Detail Drawer =====

interface DriftDetailDrawerProps {
  finding: DriftFinding;
  onClose: () => void;
}

function DriftDetailDrawer({ finding, onClose }: DriftDetailDrawerProps) {
  const severity = SEVERITY_STYLES[finding.severity];

  return (
    <div
      className="fixed inset-y-0 right-0 w-96 bg-white shadow-xl border-l border-gray-200 z-50 flex flex-col"
      role="dialog"
      aria-label="Drift finding detail"
      aria-modal="true"
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200">
        <h3 className="text-sm font-semibold text-gray-800">Finding Detail</h3>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-600 transition-colors"
          aria-label="Close detail panel"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Severity */}
        <div>
          <span className="text-xs font-medium text-gray-500 uppercase">Severity</span>
          <div className="mt-1">
            <span
              className={`inline-block px-2 py-0.5 text-xs font-medium rounded border ${severity.badge}`}
            >
              {severity.label}
            </span>
          </div>
        </div>

        {/* Entity */}
        <div>
          <span className="text-xs font-medium text-gray-500 uppercase">Entity ID</span>
          <p className="mt-1 text-sm text-gray-800 font-mono">{finding.entityId}</p>
        </div>

        {/* Source → Target */}
        <div>
          <span className="text-xs font-medium text-gray-500 uppercase">Layers</span>
          <p className="mt-1 text-sm text-gray-800">
            {formatLayerId(finding.sourceLayer)}
            <span className="mx-2 text-gray-400">→</span>
            {formatLayerId(finding.targetLayer)}
          </p>
        </div>

        {/* Drift Type */}
        <div>
          <span className="text-xs font-medium text-gray-500 uppercase">Drift Type</span>
          <p className="mt-1 text-sm text-gray-800">
            {finding.driftType.replace(/_/g, ' ')}
          </p>
        </div>

        {/* Description */}
        <div>
          <span className="text-xs font-medium text-gray-500 uppercase">Description</span>
          <p className="mt-1 text-sm text-gray-700 leading-relaxed">
            {finding.description}
          </p>
        </div>
      </div>
    </div>
  );
}

// ===== DriftFindingsList =====

export interface DriftFindingsListProps {
  findings: DriftFinding[];
}

/**
 * Displays drift findings with severity filtering.
 * Clicking a finding opens a detail drawer on the right side.
 */
export function DriftFindingsList({ findings }: DriftFindingsListProps) {
  const [activeFilter, setActiveFilter] = useState<SeverityFilter>('all');
  const [selectedFinding, setSelectedFinding] = useState<DriftFinding | null>(null);

  const filteredFindings = useMemo(() => {
    if (activeFilter === 'all') return findings;
    return findings.filter((f) => f.severity === activeFilter);
  }, [findings, activeFilter]);

  const handleFilterChange = useCallback((filter: SeverityFilter) => {
    setActiveFilter(filter);
  }, []);

  const handleFindingClick = useCallback((finding: DriftFinding) => {
    setSelectedFinding(finding);
  }, []);

  const handleDrawerClose = useCallback(() => {
    setSelectedFinding(null);
  }, []);

  if (findings.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-gray-500">No drift findings detected.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Severity filter buttons */}
      <div className="flex gap-2" role="group" aria-label="Filter findings by severity">
        {FILTER_OPTIONS.map((option) => (
          <button
            key={option.value}
            onClick={() => handleFilterChange(option.value)}
            className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors ${
              activeFilter === option.value
                ? 'bg-gray-800 text-white border-gray-800'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
            }`}
            aria-pressed={activeFilter === option.value}
            aria-label={`Filter by ${option.label}`}
          >
            {option.label}
            {option.value !== 'all' && (
              <span className="ml-1 opacity-75">
                ({findings.filter((f) => f.severity === option.value).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Findings list */}
      <ul className="divide-y divide-gray-100" role="list" aria-label="Drift findings">
        {filteredFindings.map((finding, index) => {
          const severity = SEVERITY_STYLES[finding.severity];
          return (
            <li key={`${finding.sourceLayer}-${finding.targetLayer}-${finding.entityId}-${index}`}>
              <button
                onClick={() => handleFindingClick(finding)}
                className="w-full text-left px-3 py-3 hover:bg-gray-50 transition-colors rounded"
                aria-label={`View detail: ${finding.entityId} drift from ${formatLayerId(finding.sourceLayer)} to ${formatLayerId(finding.targetLayer)}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    {/* Layer flow */}
                    <p className="text-xs text-gray-500">
                      {formatLayerId(finding.sourceLayer)}
                      <span className="mx-1">→</span>
                      {formatLayerId(finding.targetLayer)}
                    </p>
                    {/* Entity ID */}
                    <p className="text-sm font-medium text-gray-800 truncate mt-0.5">
                      {finding.entityId}
                    </p>
                    {/* Description */}
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                      {finding.description}
                    </p>
                  </div>
                  {/* Severity badge */}
                  <span
                    className={`shrink-0 px-2 py-0.5 text-xs font-medium rounded border ${severity.badge}`}
                  >
                    {severity.label}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {filteredFindings.length === 0 && (
        <p className="text-center text-sm text-gray-400 py-4">
          No findings match the selected filter.
        </p>
      )}

      {/* Detail Drawer */}
      {selectedFinding && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/20 z-40"
            onClick={handleDrawerClose}
            aria-hidden="true"
          />
          <DriftDetailDrawer finding={selectedFinding} onClose={handleDrawerClose} />
        </>
      )}
    </div>
  );
}

export default DriftFindingsList;
