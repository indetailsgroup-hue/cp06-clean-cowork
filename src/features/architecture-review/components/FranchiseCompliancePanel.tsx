// src/features/architecture-review/components/FranchiseCompliancePanel.tsx
// Container panel for Franchise Execution Compliance per site.
// Dispatches loadSiteCompliance, filters by user role, and renders
// SiteComplianceTable, ComplianceDimensionBreakdown, and ExpiredResourceAlerts.

import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  useArchReviewDispatch,
  useArchReviewSelector,
} from './ArchitectureReviewStoreProvider';
import { loadSiteCompliance } from '../architectureReviewStore';
import { filterSitesByUserClaims } from '../computations/franchiseCompliance';
import { SiteComplianceTable } from './SiteComplianceTable';
import { ComplianceDimensionBreakdown } from './ComplianceDimensionBreakdown';
import { ExpiredResourceAlerts } from './ExpiredResourceAlerts';
import { GOVERNANCE_ROLES } from '../constants';
import type { SiteComplianceScore } from '../types';

// ===== Props =====

interface FranchiseCompliancePanelProps {
  /** User roles from JWT app_metadata.roles */
  userRoles?: string[];
  /** User site codes from JWT app_metadata.site_codes (for branch filtering) */
  userSiteCodes?: string[];
}

// ===== Component =====

/**
 * FranchiseCompliancePanel — main container for franchise compliance.
 *
 * Displays:
 * - Per-site compliance scores in a table
 * - Dimension breakdown for a selected site
 * - Expired resource alerts (overrides and certifications)
 *
 * Filtering:
 * - Governance roles see all sites
 * - Branch roles see only their own site_codes
 *
 * Performance: renders within 3s for up to 50 sites.
 *
 * Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6
 */
export function FranchiseCompliancePanel({
  userRoles = [],
  userSiteCodes = [],
}: FranchiseCompliancePanelProps) {
  const dispatch = useArchReviewDispatch();

  const allSites = useArchReviewSelector(
    (s) => s.architectureReview.siteCompliance,
  );
  const isLoading = useArchReviewSelector(
    (s) => s.architectureReview.loading['siteCompliance'] ?? false,
  );
  const error = useArchReviewSelector(
    (s) => s.architectureReview.errors['siteCompliance'] ?? null,
  );
  const lastRefreshedAt = useArchReviewSelector(
    (s) => s.architectureReview.lastRefreshedAt['siteCompliance'],
  );

  // Selected site for dimension breakdown detail view
  const [selectedSiteCode, setSelectedSiteCode] = useState<string | null>(null);

  // Determine if user has governance role for the filter param
  const hasGovernanceRole = useMemo(
    () => userRoles.some((role) => GOVERNANCE_ROLES.includes(role as typeof GOVERNANCE_ROLES[number])),
    [userRoles],
  );

  // Filter sites by user claims
  const visibleSites = useMemo(
    () => filterSitesByUserClaims(allSites, userRoles, userSiteCodes),
    [allSites, userRoles, userSiteCodes],
  );

  // Selected site object for dimension breakdown
  const selectedSite = useMemo(
    () => visibleSites.find((s) => s.siteCode === selectedSiteCode) ?? null,
    [visibleSites, selectedSiteCode],
  );

  // Load compliance data on mount
  useEffect(() => {
    // Pass site codes filter for branch users; null for governance (all sites)
    const siteCodes = hasGovernanceRole ? null : userSiteCodes;
    dispatch(loadSiteCompliance({ siteCodes }));
  }, [dispatch, hasGovernanceRole, userSiteCodes]);

  const handleRefresh = useCallback(() => {
    const siteCodes = hasGovernanceRole ? null : userSiteCodes;
    dispatch(loadSiteCompliance({ siteCodes }));
  }, [dispatch, hasGovernanceRole, userSiteCodes]);

  const handleSiteSelect = useCallback((siteCode: string) => {
    setSelectedSiteCode((prev) => (prev === siteCode ? null : siteCode));
  }, []);

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label="Franchise Compliance"
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">
            Franchise Execution Compliance
          </h3>
          <p className="text-xs text-gray-400">
            {hasGovernanceRole
              ? `All sites (${visibleSites.length})`
              : `Your sites (${visibleSites.length})`}
            {lastRefreshedAt && (
              <> — Last refreshed: {new Date(lastRefreshedAt).toLocaleString()}</>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isLoading}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Refresh compliance data"
        >
          {isLoading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {/* Error state */}
      {error && (
        <div
          className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Loading indicator */}
      {isLoading && visibleSites.length === 0 && (
        <div className="py-8 text-center text-sm text-gray-400">
          Loading compliance data…
        </div>
      )}

      {/* Results */}
      {visibleSites.length > 0 && (
        <div className="space-y-4">
          {/* Expired resource alerts */}
          <ExpiredResourceAlerts sites={visibleSites} />

          {/* Site compliance table */}
          <section>
            <h4 className="mb-2 text-xs font-medium text-gray-600">
              Per-Site Compliance Scores
            </h4>
            <SiteComplianceTableWithSelection
              sites={visibleSites}
              selectedSiteCode={selectedSiteCode}
              onSiteSelect={handleSiteSelect}
            />
          </section>

          {/* Dimension breakdown for selected site */}
          {selectedSite && (
            <section>
              <ComplianceDimensionBreakdown site={selectedSite} />
            </section>
          )}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && visibleSites.length === 0 && allSites.length === 0 && (
        <div className="py-8 text-center text-sm text-gray-400">
          No compliance data available. Click "Refresh" to load.
        </div>
      )}

      {/* Access-filtered empty state */}
      {!isLoading && !error && visibleSites.length === 0 && allSites.length > 0 && (
        <div className="py-8 text-center text-sm text-gray-400">
          No sites match your current role and site code assignments.
        </div>
      )}
    </div>
  );
}

// ===== Table wrapper with row selection =====

interface SiteComplianceTableWithSelectionProps {
  sites: SiteComplianceScore[];
  selectedSiteCode: string | null;
  onSiteSelect: (siteCode: string) => void;
}

function SiteComplianceTableWithSelection({
  sites,
  selectedSiteCode,
  onSiteSelect,
}: SiteComplianceTableWithSelectionProps) {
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
            <SelectableSiteRow
              key={site.siteCode}
              site={site}
              isSelected={site.siteCode === selectedSiteCode}
              onSelect={onSiteSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ===== Selectable row =====

interface SelectableSiteRowProps {
  site: SiteComplianceScore;
  isSelected: boolean;
  onSelect: (siteCode: string) => void;
}

function SelectableSiteRow({ site, isSelected, onSelect }: SelectableSiteRowProps) {
  const { siteCode, overallScore, dimensions, hasWarning, expiredActiveOverrides, expiredActiveCertifications } = site;

  const scoreBadgeClasses = overallScore >= 80
    ? 'bg-green-100 text-green-800'
    : overallScore >= 60
      ? 'bg-yellow-100 text-yellow-800'
      : 'bg-red-100 text-red-800';

  const rowClasses = [
    'border-b border-gray-100 cursor-pointer hover:bg-gray-50 transition-colors',
    hasWarning ? 'bg-amber-50 hover:bg-amber-100' : '',
    isSelected ? 'ring-2 ring-inset ring-indigo-300 bg-indigo-50' : '',
  ].filter(Boolean).join(' ');

  return (
    <tr
      className={rowClasses}
      onClick={() => onSelect(siteCode)}
      role="row"
      aria-selected={isSelected}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(siteCode);
        }
      }}
    >
      <td className="px-3 py-2 font-medium text-gray-800">{siteCode}</td>
      <td className="px-3 py-2">
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${scoreBadgeClasses}`}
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
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-200" aria-hidden="true">
              <svg className="h-3 w-3 text-amber-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86l-8.6 14.88A1 1 0 002.56 20h18.88a1 1 0 00.87-1.26l-8.6-14.88a1 1 0 00-1.72 0z" />
              </svg>
            </span>
            <span className="text-amber-700">
              {expiredActiveOverrides > 0 && `${expiredActiveOverrides} ovr`}
              {expiredActiveOverrides > 0 && expiredActiveCertifications > 0 && ', '}
              {expiredActiveCertifications > 0 && `${expiredActiveCertifications} cert`}
            </span>
          </div>
        ) : (
          <span className="text-green-600">—</span>
        )}
      </td>
    </tr>
  );
}

export default FranchiseCompliancePanel;
