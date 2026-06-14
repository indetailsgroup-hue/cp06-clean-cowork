// src/features/enterprise-structure/components/LocationList.tsx
// Paginated location list with filtering and deactivate action
// Requirements: 3.1, 3.4, 9.2

import { useState } from 'react';
import { useLocations, useDeactivateLocation } from '../hooks/useLocations';
import { useCompanies } from '../hooks/useCompanies';
import type { LocationType } from '../types/enterprise';

const LOCATION_TYPE_OPTIONS: { value: LocationType; label: string }[] = [
  { value: 'central_kitchen', label: 'Central Kitchen' },
  { value: 'branch_kitchen', label: 'Branch Kitchen' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'hub', label: 'Hub' },
];

export function LocationList() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<LocationType | ''>('');
  const [activeFilter, setActiveFilter] = useState<boolean | undefined>(undefined);
  const pageSize = 20;

  const { data, isLoading, error } = useLocations({
    page,
    page_size: pageSize,
    search: search || undefined,
    company_id: companyFilter || undefined,
    location_type: (typeFilter as LocationType) || undefined,
    is_active: activeFilter,
  });

  const { data: companiesData } = useCompanies({ is_active: true, page_size: 100 });
  const companies = companiesData?.data ?? [];

  const deactivateLocation = useDeactivateLocation();

  const locations = data?.data ?? [];
  const totalCount = data?.total_count ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  const handleDeactivate = async (locationId: string, locationName: string) => {
    if (!window.confirm(`Deactivate location "${locationName}"? This will cascade to assignments and kitchen nodes.`)) {
      return;
    }
    await deactivateLocation.mutateAsync(locationId);
  };

  return (
    <div className="space-y-4" aria-label="Location list">
      <h2 className="text-lg font-semibold">Locations</h2>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        {/* Text search */}
        <div>
          <label htmlFor="location-search" className="sr-only">
            Search locations
          </label>
          <input
            id="location-search"
            type="search"
            placeholder="Search name or site code…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Company filter */}
        <div>
          <label htmlFor="location-company-filter" className="sr-only">
            Filter by company
          </label>
          <select
            id="location-company-filter"
            value={companyFilter}
            onChange={(e) => {
              setCompanyFilter(e.target.value);
              setPage(1);
            }}
            className="rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          >
            <option value="">All Companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.company_name}
              </option>
            ))}
          </select>
        </div>

        {/* Location type filter */}
        <div>
          <label htmlFor="location-type-filter" className="sr-only">
            Filter by location type
          </label>
          <select
            id="location-type-filter"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as LocationType | '');
              setPage(1);
            }}
            className="rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          >
            <option value="">All Types</option>
            {LOCATION_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Active status filter */}
        <div>
          <label htmlFor="location-active-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="location-active-filter"
            value={activeFilter === undefined ? '' : String(activeFilter)}
            onChange={(e) => {
              const val = e.target.value;
              setActiveFilter(val === '' ? undefined : val === 'true');
              setPage(1);
            }}
            className="rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          >
            <option value="">All Status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>
      </div>

      {/* Error */}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          Error loading locations: {error.message}
        </p>
      )}

      {/* Loading */}
      {isLoading && <p className="text-sm text-gray-500">Loading locations…</p>}

      {/* Table */}
      {!isLoading && !error && (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200" aria-label="Locations table">
              <thead className="bg-gray-50">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Location Name
                  </th>
                  <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Site Code
                  </th>
                  <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Type
                  </th>
                  <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {locations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-center text-sm text-gray-500">
                      No locations found.
                    </td>
                  </tr>
                ) : (
                  locations.map((loc) => (
                    <tr key={loc.id}>
                      <td className="px-4 py-2 text-sm text-gray-900">{loc.location_name}</td>
                      <td className="px-4 py-2 text-sm text-gray-600 font-mono">{loc.site_code}</td>
                      <td className="px-4 py-2 text-sm text-gray-600">
                        {LOCATION_TYPE_OPTIONS.find((o) => o.value === loc.location_type)?.label ?? loc.location_type}
                      </td>
                      <td className="px-4 py-2 text-sm">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            loc.is_active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {loc.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-sm">
                        {loc.is_active && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(loc.id, loc.location_name)}
                            disabled={deactivateLocation.isPending}
                            aria-label={`Deactivate ${loc.location_name}`}
                            className="text-red-600 hover:text-red-800 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            Deactivate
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
            <nav aria-label="Location list pagination" className="flex items-center justify-between">
              <p className="text-sm text-gray-600">
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount}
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

          {/* Deactivation error */}
          {deactivateLocation.error && (
            <p className="text-sm text-red-600" role="alert">
              Deactivation failed: {deactivateLocation.error.message}
            </p>
          )}
        </>
      )}
    </div>
  );
}
