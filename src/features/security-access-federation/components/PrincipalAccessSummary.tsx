// src/features/security-access-federation/components/PrincipalAccessSummary.tsx
// Partial-tolerant access summary for a single principal:
// active grants, app_metadata projection, and latest review decision per grant.
// Requirements: 10.4

import { usePrincipalAccessSummary } from '../hooks/usePrincipalAccessSummary';

export interface PrincipalAccessSummaryProps {
  principalId: string;
}

const sectionClass = 'rounded border border-gray-200 bg-white p-4 space-y-2';
const headingClass = 'text-sm font-semibold text-gray-900';

// Small helper for rendering a component that could not be retrieved in a
// partial response (Req 10.4).
function Unavailable({ label }: { label: string }) {
  return (
    <p className="text-sm text-gray-500" role="status">
      {label} is currently unavailable.
    </p>
  );
}

export function PrincipalAccessSummary({
  principalId,
}: PrincipalAccessSummaryProps) {
  const { data, isLoading, error } = usePrincipalAccessSummary(principalId);

  if (isLoading) {
    return <p className="text-sm text-gray-500">Loading access summary…</p>;
  }

  if (error) {
    return (
      <p className="text-sm text-red-600" role="alert">
        Error loading access summary: {error.message}
      </p>
    );
  }

  if (!data) {
    return (
      <p className="text-sm text-gray-500">No access summary available.</p>
    );
  }

  const { active_grants, projection, latest_decisions, partial } = data;

  return (
    <div className="space-y-4" aria-label="Principal access summary">
      <h2 className="text-lg font-semibold">Access Summary</h2>

      {/* Partial-response notice (Req 10.4) */}
      {partial && (
        <p
          className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
          role="alert"
        >
          Some components of this summary could not be retrieved. The
          unavailable sections are noted below.
        </p>
      )}

      {/* Active grants */}
      <section className={sectionClass} aria-label="Active grants">
        <h3 className={headingClass}>Active Grants</h3>
        {active_grants === null ? (
          <Unavailable label="Active grants" />
        ) : active_grants.length === 0 ? (
          <p className="text-sm text-gray-500">No active grants.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {active_grants.map((grant) => (
              <li
                key={grant.id}
                className="flex flex-wrap items-center gap-2 py-1.5 text-sm"
              >
                <span className="font-mono text-gray-900">
                  {grant.role_key}
                </span>
                <span className="text-gray-500">
                  {grant.site_code ? `@ ${grant.site_code}` : '(no site)'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* App metadata projection */}
      <section className={sectionClass} aria-label="App metadata projection">
        <h3 className={headingClass}>Projection</h3>
        {projection === null ? (
          <Unavailable label="Projection" />
        ) : (
          <div className="space-y-1 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-gray-500">Roles:</span>
              {projection.roles.length === 0 ? (
                <span className="text-gray-400">none</span>
              ) : (
                projection.roles.map((role) => (
                  <span
                    key={role}
                    className="inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800"
                  >
                    {role}
                  </span>
                ))
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-gray-500">Site codes:</span>
              {projection.site_codes.length === 0 ? (
                <span className="text-gray-400">none</span>
              ) : (
                projection.site_codes.map((site) => (
                  <span
                    key={site}
                    className="inline-flex rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-mono font-medium text-indigo-800"
                  >
                    {site}
                  </span>
                ))
              )}
            </div>
            {projection.is_stale && (
              <p className="text-xs text-amber-700">
                Projection is stale (last computed{' '}
                {new Date(projection.computed_at).toLocaleString()}).
              </p>
            )}
          </div>
        )}
      </section>

      {/* Latest review decisions */}
      <section className={sectionClass} aria-label="Latest review decisions">
        <h3 className={headingClass}>Latest Decisions</h3>
        {latest_decisions === null ? (
          <Unavailable label="Latest decisions" />
        ) : latest_decisions.length === 0 ? (
          <p className="text-sm text-gray-500">No review decisions.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {latest_decisions.map((decision) => (
              <li
                key={decision.id}
                className="flex flex-wrap items-center gap-2 py-1.5 text-sm"
              >
                <span className="font-mono text-gray-900">
                  {decision.grant_snapshot.role_key}
                </span>
                <span className="text-gray-500">
                  {decision.grant_snapshot.site_code
                    ? `@ ${decision.grant_snapshot.site_code}`
                    : '(no site)'}
                </span>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                    decision.decision === 'certified'
                      ? 'bg-green-100 text-green-800'
                      : decision.decision === 'revoked'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {decision.decision ?? 'undecided'}
                </span>
                {decision.decided_at && (
                  <span className="text-xs text-gray-400">
                    {new Date(decision.decided_at).toLocaleString()}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
