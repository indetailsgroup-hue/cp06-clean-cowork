// src/features/architecture-review/components/ExpiredResourceAlerts.tsx
// Displays warning alerts for sites with expired-but-active overrides
// and/or certifications. Visual warning indicators distinguish flagged sites.

import type { SiteComplianceScore } from '../types';

// ===== Props =====

interface ExpiredResourceAlertsProps {
  /** All sites (already filtered by role) — component highlights those with warnings. */
  sites: SiteComplianceScore[];
}

// ===== Component =====

/**
 * ExpiredResourceAlerts — lists sites that have expired-but-active resources.
 *
 * Requirement 8.4: If any operational_override_request has effective_until in the past
 * but request_status remains "active", display a warning indicator and the count.
 *
 * Requirement 8.5: If any station_certification has valid_until in the past but
 * certification_status remains "active", display a warning indicator and the count.
 *
 * Validates: Requirements 8.4, 8.5
 */
export function ExpiredResourceAlerts({ sites }: ExpiredResourceAlertsProps) {
  const flaggedSites = sites.filter((site) => site.hasWarning);

  if (flaggedSites.length === 0) {
    return (
      <div className="rounded-md border border-green-200 bg-green-50 p-3 text-xs text-green-700">
        <span className="font-medium">All clear</span> — no expired active resources detected.
      </div>
    );
  }

  return (
    <div
      className="space-y-2"
      role="alert"
      aria-label="Expired resource alerts"
    >
      <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
        <p className="mb-2 text-xs font-medium text-amber-800">
          ⚠ {flaggedSites.length} site{flaggedSites.length > 1 ? 's' : ''} with expired active resources
        </p>
        <ul className="space-y-1">
          {flaggedSites.map((site) => (
            <ExpiredSiteRow key={site.siteCode} site={site} />
          ))}
        </ul>
      </div>
    </div>
  );
}

// ===== Row sub-component =====

interface ExpiredSiteRowProps {
  site: SiteComplianceScore;
}

function ExpiredSiteRow({ site }: ExpiredSiteRowProps) {
  const alerts: string[] = [];

  if (site.expiredActiveOverrides > 0) {
    alerts.push(
      `${site.expiredActiveOverrides} expired override${site.expiredActiveOverrides > 1 ? 's' : ''}`
    );
  }
  if (site.expiredActiveCertifications > 0) {
    alerts.push(
      `${site.expiredActiveCertifications} expired certification${site.expiredActiveCertifications > 1 ? 's' : ''}`
    );
  }

  return (
    <li className="flex items-center gap-2 text-xs text-amber-700">
      <WarningBadge />
      <span className="font-medium">{site.siteCode}</span>
      <span className="text-amber-600">— {alerts.join(', ')}</span>
    </li>
  );
}

// ===== Warning badge =====

function WarningBadge() {
  return (
    <span
      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-200"
      aria-hidden="true"
    >
      <svg
        className="h-3 w-3 text-amber-700"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 9v2m0 4h.01M10.29 3.86l-8.6 14.88A1 1 0 002.56 20h18.88a1 1 0 00.87-1.26l-8.6-14.88a1 1 0 00-1.72 0z"
        />
      </svg>
    </span>
  );
}

export default ExpiredResourceAlerts;
