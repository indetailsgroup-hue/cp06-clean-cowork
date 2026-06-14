// src/features/architecture-review/components/ArtifactStatusSummary.tsx
// Displays counts for each of the 6 artifact statuses (proposed/attached/approved/rejected/superseded/emitted).

import type { ArtifactStatusGroup } from '../types';

// ===== Status Configuration =====

interface StatusConfig {
  label: string;
  color: string;
  bgColor: string;
}

const STATUS_CONFIG: Record<ArtifactStatusGroup, StatusConfig> = {
  proposed: { label: 'Proposed', color: 'text-blue-700', bgColor: 'bg-blue-50' },
  attached: { label: 'Attached', color: 'text-indigo-700', bgColor: 'bg-indigo-50' },
  approved: { label: 'Approved', color: 'text-green-700', bgColor: 'bg-green-50' },
  rejected: { label: 'Rejected', color: 'text-red-700', bgColor: 'bg-red-50' },
  superseded: { label: 'Superseded', color: 'text-amber-700', bgColor: 'bg-amber-50' },
  emitted: { label: 'Emitted', color: 'text-purple-700', bgColor: 'bg-purple-50' },
};

const STATUS_ORDER: ArtifactStatusGroup[] = [
  'proposed',
  'attached',
  'approved',
  'rejected',
  'superseded',
  'emitted',
];

// ===== Component =====

export interface ArtifactStatusSummaryProps {
  statusCounts: Record<ArtifactStatusGroup, number>;
}

/**
 * ArtifactStatusSummary — shows counts for each of the 6 artifact statuses.
 * Renders a grid of status cards with count badges.
 */
export function ArtifactStatusSummary({ statusCounts }: ArtifactStatusSummaryProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3" role="list" aria-label="Artifact status counts">
      {STATUS_ORDER.map((status) => {
        const config = STATUS_CONFIG[status];
        const count = statusCounts[status] ?? 0;

        return (
          <div
            key={status}
            className={`rounded-lg p-3 ${config.bgColor} border border-gray-100`}
            role="listitem"
            aria-label={`${config.label}: ${count}`}
          >
            <p className={`text-xs font-medium ${config.color}`}>
              {config.label}
            </p>
            <p className={`text-2xl font-bold ${config.color} mt-1`}>
              {count.toLocaleString()}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export default ArtifactStatusSummary;
