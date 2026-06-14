// src/features/security-access-federation/components/GrantList.tsx
// Paginated, filterable grant list with revoke action (last-admin guard aware)
// Requirements: 10.1, 10.2, 10.3

import { useState } from 'react';
import { useGrants } from '../hooks/useGrants';
import { useRevokeGrant } from '../hooks/useGrantMutations';
import type { AccessGrant, GrantStatus } from '../types/federation';
import { GrantFilters, type GrantFilterValues } from './GrantFilters';

const PAGE_SIZE = 20;

// list_grants joins auth.users so each row carries the principal's email even
// though the typed AccessGrant shape does not surface it. Read it tolerantly.
type GrantRow = AccessGrant & { principal_email?: string | null };

const STATUS_BADGE: Record<GrantStatus, string> = {
  active: 'bg-green-100 text-green-800',
  revoked: 'bg-gray-100 text-gray-600',
};

export function GrantList() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<GrantFilterValues>({});

  const { data, isLoading, error } = useGrants({
    ...filters,
    page,
    page_size: PAGE_SIZE,
  });

  const revokeGrant = useRevokeGrant();

  const grants = (data?.data ?? []) as GrantRow[];
  const totalCount = data?.total_count ?? 0;
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  // Resetting to page 1 whenever filters change keeps pagination consistent
  // with the freshly filtered result set.
  const handleFiltersChange = (next: GrantFilterValues) => {
    setFilters(next);
    setPage(1);
  };

  const handleRevoke = (grant: GrantRow) => {
    const label = grant.principal_email ?? grant.principal_id;
    if (
      !window.confirm(
        `Revoke ${grant.role_key} grant for "${label}"${
          grant.site_code ? ` at ${grant.site_code}` : ''
        }?`,
      )
    ) {
      return;
    }
    revokeGrant.mutate(grant.id);
  };

  return (
    <div className="space-y-4" aria-label="Grant list">
      <h2 className="text-lg font-semibold">Access Grants</h2>

      <GrantFilters value={filters} onChange={handleFiltersChange} />

      {/* Error */}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          Error loading grants: {error.message}
        </p>
      )}

      {/* Loading */}
      {isLoading && <p className="text-sm text-gray-500">Loading grants…</p>}

      {/* Table */}
      {!isLoading && !error && (
        <>
          <div className="overflow-x-auto">
            <table
              className="min-w-full divide-y divide-gray-200"
              aria-label="Grants table"
            >
              <thead className="bg-gray-50">
                <tr>
                  <th
                    scope="col"
                    className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase"
                  >
                    Principal
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase"
                  >
                    Role
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase"
                  >
                    Site Code
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {grants.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-4 text-center text-sm text-gray-500"
                    >
                      No grants found.
                    </td>
                  </tr>
                ) : (
                  grants.map((grant) => (
                    <tr key={grant.id}>
                      <td className="px-4 py-2 text-sm text-gray-900">
                        {grant.principal_email ?? (
                          <span className="font-mono text-gray-600">
                            {grant.principal_id}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-sm text-gray-600 font-mono">
                        {grant.role_key}
                      </td>
                      <td className="px-4 py-2 text-sm text-gray-600 font-mono">
                        {grant.site_code ?? '—'}
                      </td>
                      <td className="px-4 py-2 text-sm">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[grant.status]}`}
                        >
                          {grant.status === 'active' ? 'Active' : 'Revoked'}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-sm">
                        {grant.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(grant)}
                            disabled={revokeGrant.isPending}
                            aria-label={`Revoke ${grant.role_key} grant for ${
                              grant.principal_email ?? grant.principal_id
                            }`}
                            className="text-red-600 hover:text-red-800 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <nav
              aria-label="Grant list pagination"
              className="flex items-center justify-between"
            >
              <p className="text-sm text-gray-600">
                Showing {(page - 1) * PAGE_SIZE + 1}–
                {Math.min(page * PAGE_SIZE, totalCount)} of {totalCount}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  aria-label="Previous page"
                  className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  Previous
                </button>
                <span className="px-2 py-1 text-sm text-gray-700">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  aria-label="Next page"
                  className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  Next
                </button>
              </div>
            </nav>
          )}

          {/* Revoke error — surfaces the last-admin guard message from the RPC */}
          {revokeGrant.error && (
            <p className="text-sm text-red-600" role="alert">
              Revocation failed: {revokeGrant.error.message}
            </p>
          )}
        </>
      )}
    </div>
  );
}
