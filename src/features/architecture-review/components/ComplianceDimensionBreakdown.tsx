// src/features/architecture-review/components/ComplianceDimensionBreakdown.tsx
// Displays the 4 weighted compliance dimensions as a visual breakdown.
// Each dimension contributes 25% to the overall site compliance score.

import type { SiteComplianceScore } from '../types';

// ===== Props =====

interface ComplianceDimensionBreakdownProps {
  /** A single site's compliance data to show the dimension breakdown for. */
  site: SiteComplianceScore;
}

// ===== Dimension metadata =====

interface DimensionMeta {
  key: keyof SiteComplianceScore['dimensions'];
  label: string;
  description: string;
  weight: string;
}

const DIMENSIONS: DimensionMeta[] = [
  {
    key: 'overrideHealth',
    label: 'Override Health',
    description: 'Active overrides not past effective_until',
    weight: '25%',
  },
  {
    key: 'trainingCompletion',
    label: 'Training Completion',
    description: 'Passed training verifications for site operators',
    weight: '25%',
  },
  {
    key: 'certificationValidity',
    label: 'Certification Validity',
    description: 'Active certifications still within valid_until',
    weight: '25%',
  },
  {
    key: 'dispatchCompliance',
    label: 'Dispatch Compliance',
    description: 'Dispatches with pass seal check and temp within threshold',
    weight: '25%',
  },
];

// ===== Bar color by score =====

function getBarColor(score: number): string {
  if (score >= 80) return 'bg-green-500';
  if (score >= 60) return 'bg-yellow-500';
  return 'bg-red-500';
}

// ===== Component =====

/**
 * ComplianceDimensionBreakdown — shows the 4 equally weighted dimensions
 * contributing to the overall franchise compliance score.
 *
 * Each dimension is displayed as a labeled bar with score percentage.
 * The weighted formula: overall = (dim1 × 0.25 + dim2 × 0.25 + dim3 × 0.25 + dim4 × 0.25)
 *
 * Validates: Requirements 8.1
 */
export function ComplianceDimensionBreakdown({ site }: ComplianceDimensionBreakdownProps) {
  return (
    <div
      className="space-y-3"
      role="region"
      aria-label={`Compliance dimension breakdown for ${site.siteCode}`}
    >
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-medium text-gray-600">
          Dimension Breakdown — {site.siteCode}
        </h4>
        <span className="text-xs text-gray-400">
          Overall: {site.overallScore}/100
        </span>
      </div>

      <div className="space-y-2">
        {DIMENSIONS.map((dim) => {
          const value = site.dimensions[dim.key];
          return (
            <DimensionBar
              key={dim.key}
              label={dim.label}
              description={dim.description}
              weight={dim.weight}
              value={value}
            />
          );
        })}
      </div>
    </div>
  );
}

// ===== DimensionBar sub-component =====

interface DimensionBarProps {
  label: string;
  description: string;
  weight: string;
  value: number;
}

function DimensionBar({ label, description, weight, value }: DimensionBarProps) {
  const clampedValue = Math.max(0, Math.min(100, value));

  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-700">
          {label}{' '}
          <span className="text-gray-400">({weight})</span>
        </span>
        <span className="text-xs font-medium text-gray-800">{value}%</span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-gray-200"
        role="progressbar"
        aria-valuenow={clampedValue}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${label}: ${value}%`}
        title={description}
      >
        <div
          className={`h-full rounded-full transition-all ${getBarColor(clampedValue)}`}
          style={{ width: `${clampedValue}%` }}
        />
      </div>
    </div>
  );
}

export default ComplianceDimensionBreakdown;
