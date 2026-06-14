// src/features/ai-sales-forecasting/components/BranchForecastTable.tsx
// Rolling 14-day per-branch forecast table: revenue base AND adjusted both
// visible (P2), a branch selector, a low-confidence indicator per day, and an
// expandable per-day item drill-down. Advisory read surface only.
// Requirements: 7.1, 7.2, 2.1

import { useState } from 'react';
import { useForecastContract } from '../hooks/useForecastContract';
import {
  ForecastHorizonRow,
  type ForecastHorizonRowData,
} from './ForecastHorizonRow';

export interface BranchForecastTableProps {
  // The Site_Codes the caller may pick from (RLS still scopes the reads).
  siteCodes: string[];
  // Optional controlled selection; when omitted the component manages its own.
  selectedSiteCode?: string;
  onSelectSiteCode?: (siteCode: string) => void;
}

export function BranchForecastTable({
  siteCodes,
  selectedSiteCode,
  onSelectSiteCode,
}: BranchForecastTableProps) {
  // Support both controlled and uncontrolled branch selection; default to the
  // first available Site_Code when uncontrolled.
  const [internalSite, setInternalSite] = useState<string>(
    selectedSiteCode ?? siteCodes[0] ?? '',
  );
  const activeSite = selectedSiteCode ?? internalSite;

  // Track which horizon day's item drill-down is currently expanded (one at a
  // time keeps the table compact); null means all collapsed.
  const [expandedDay, setExpandedDay] = useState<number | null>(null);

  const { data, isLoading, error } = useForecastContract(activeSite || undefined);

  const handleSelectSite = (next: string) => {
    setExpandedDay(null);
    if (onSelectSiteCode) {
      onSelectSiteCode(next);
    } else {
      setInternalSite(next);
    }
  };

  const handleToggleDay = (horizonDay: number) => {
    setExpandedDay((current) => (current === horizonDay ? null : horizonDay));
  };

  const days = (data ?? []) as ForecastHorizonRowData[];

  return (
    <div className="space-y-4" aria-label="Branch forecast table">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">14-Day Branch Forecast</h2>

        {/* Branch selector */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="branch-forecast-site"
            className="text-sm font-medium text-gray-700"
          >
            Branch
          </label>
          <select
            id="branch-forecast-site"
            value={activeSite}
            onChange={(event) => handleSelectSite(event.target.value)}
            disabled={siteCodes.length === 0}
            className="rounded border border-gray-300 px-3 py-1 text-sm font-mono disabled:opacity-50"
          >
            {siteCodes.length === 0 ? (
              <option value="">No branches available</option>
            ) : (
              siteCodes.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          Error loading forecast: {error.message}
        </p>
      )}

      {isLoading && (
        <p className="text-sm text-gray-500">Loading forecast…</p>
      )}

      {!isLoading && !error && (
        <div className="overflow-x-auto">
          <table
            className="min-w-full divide-y divide-gray-200"
            aria-label={`14-day forecast for ${activeSite || 'selected branch'}`}
          >
            <thead className="bg-gray-50">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-2 text-left text-xs font-medium uppercase text-gray-500"
                >
                  Horizon
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-left text-xs font-medium uppercase text-gray-500"
                >
                  Target Date
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-medium uppercase text-gray-500"
                >
                  Revenue (Base)
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-medium uppercase text-gray-500"
                >
                  Revenue (Adjusted)
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-medium uppercase text-gray-500"
                >
                  Δ
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-left text-xs font-medium uppercase text-gray-500"
                >
                  Confidence
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {days.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-4 text-center text-sm text-gray-500"
                  >
                    No forecast available for this branch.
                  </td>
                </tr>
              ) : (
                days.map((day) => (
                  <ForecastHorizonRow
                    key={day.horizon_day}
                    siteCode={activeSite}
                    day={day}
                    isExpanded={expandedDay === day.horizon_day}
                    onToggle={handleToggleDay}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
