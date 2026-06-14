// src/features/architecture-review/components/SiteComplianceTable.tsx
// Table displaying per-site compliance scores with overall score,
// dimension breakdown summary, and warning indicators.

import type { SiteComplianceScore } from '../types';

// ===== Props =====

interface SiteComplianceTableProps {
  sites: SiteComplianceScore[];
}

// ===== Score badge color mapping =====

function getScoreBadgeClasses(score: number): string {
  if (score >= 80) return 'bg-green-100 text-green-800';
  if (score >= 60) return 'bg-yellow-100 text-yellow-800';
  return 'bg-red-100 text-red-800';
}

// ===== Component =====

/**
 * SiteComplianceTable — renders a row per site showing:
 * - Site code
 * - Overall score (0-100) with color-coded badge
 * - Warning icon if hasWarning is true
 * - Expired overrides count
 * - Expired certifications count
 *
 * Designed to render within 3s for up to 50 sites.
 *
 * Validates: Requirements 8.1, 8.4, 8.5
 */
export function SiteComplianceTable({ sites }: SiteComplianceTableProps) {
  if (sites.length === 0) {
    return (
      <div className="py-4 text-center text-sm text-gray-400">
        No site compliance data available.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-xs" role="table" aria-label="Site Compliance Scores">
        <thead>
          <tr className="border-b border-gray-200 text-left text-gray-500">
            <th className="px-3 py-2 font-medium">Site Code</th>
            <th className="px-3 py-2 font-medium">Overall Score</th>
            <th className="px-3 py-2 font-medium">Override Health</th>
            <th className="px-3 py-2 font-medium">Training</th>
            <th className="px-3 py-2 font-medium">Certification</th>
            <th className="px-3 py-2 font-medium">Dispatch</th>
            <th className="px-3 py-2 font-medium">Warnings</th>
          </tr>
        </thead>
        <tbody>
          {sites.map((site) => (
            <SiteRow key={site.siteCode} site={site} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ===== Row sub-component =====

interface SiteRowProps {
  site: SiteComplianceScore;
}

function SiteRow({ site }: SiteRowProps) {
  const { siteCode, overallScore, dimensions, hasWarning, expiredActiveOverrides, expiredActiveCertifications } = site;

  return (
    <tr className={`border-b border-gray-100 ${hasWarning ? 'bg-amber-50' : ''}`}>
      <td className="px-3 py-2 font-medium text-gray-800">{siteCode}</td>
      <td className="px-3 py-2">
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${getScoreBadgeClasses(overallScore)}`}
        >
          {overallScore}
        </span>
      </td>
      <td className="px-3 py-2 text-gray-600">{dimensions.overrideHealth}%</td>
      <td className="px-3 py-2 text-gray-600">{dimensions.trainingCompletion}%</td>
      <td className="px-3 py-2 text-gray-600">{dimensions.certificationValidity}%</td>
      <td className="px-3 py-2 text-gray-600">{dimensions.dispatchCompliance}%</td>
      <td className="px-3 py-2">
        {hasWarning ? (
          <div className="flex items-center gap-1">
            <WarningIcon />
            <span className="text-amber-700">
              {expiredActiveOverrides > 0 && `${expiredActiveOverrides} override${expiredActiveOverrides > 1 ? 's' : ''}`}
              {expiredActiveOverrides > 0 && expiredActiveCertifications > 0 && ', '}
              {expiredActiveCertifications > 0 && `${expiredActiveCertifications} cert${expiredActiveCertifications > 1 ? 's' : ''}`}
            </span>
          </div>
        ) : (
          <span className="text-green-600">—</span>
        )}
      </td>
    </tr>
  );
}

// ===== Warning icon =====

function WarningIcon() {
  return (
    <svg
      className="h-4 w-4 text-amber-500"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v2m0 4h.01M10.29 3.86l-8.6 14.88A1 1 0 002.56 20h18.88a1 1 0 00.87-1.26l-8.6-14.88a1 1 0 00-1.72 0z"
      />
    </svg>
  );
}

export default SiteComplianceTable;
