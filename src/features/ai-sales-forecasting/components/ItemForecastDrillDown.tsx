// src/features/ai-sales-forecasting/components/ItemForecastDrillDown.tsx
// Per-item qty drill-down (base vs adjusted) for a selected branch + horizon day.
// Reads via the RLS-scoped get_item_forecast contract; advisory data only.
// Requirements: 7.2, 2.1

import { useItemForecast } from '../hooks/useItemForecast';
import type { ForecastContractItem } from '../types/forecasting';

export interface ItemForecastDrillDownProps {
  siteCode: string;
  horizonDay: number;
}

// Quantities are whole-item counts; render with thousands separators but no
// fractional digits so the drill-down reads like a prep sheet.
const qtyFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

function formatQty(value: number): string {
  return qtyFormatter.format(value);
}

// The adjusted value is the base with the active item override applied; surface
// the signed delta so a manager can see the size of the nudge at a glance.
function formatDelta(base: number, adjusted: number): string {
  const delta = adjusted - base;
  if (delta === 0) {
    return '—';
  }
  const sign = delta > 0 ? '+' : '';
  return `${sign}${qtyFormatter.format(delta)}`;
}

export function ItemForecastDrillDown({
  siteCode,
  horizonDay,
}: ItemForecastDrillDownProps) {
  const { data, isLoading, error } = useItemForecast({
    site_code: siteCode,
    horizon_day: horizonDay,
  });

  const items = (data ?? []) as ForecastContractItem[];

  if (isLoading) {
    return (
      <p className="px-4 py-3 text-sm text-gray-500">Loading item forecast…</p>
    );
  }

  if (error) {
    return (
      <p className="px-4 py-3 text-sm text-red-600" role="alert">
        Error loading item forecast: {error.message}
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <p className="px-4 py-3 text-sm text-gray-500">
        No item forecast available for day {horizonDay}.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto bg-gray-50 px-4 py-3">
      <table
        className="min-w-full divide-y divide-gray-200"
        aria-label={`Item forecast for horizon day ${horizonDay}`}
      >
        <thead>
          <tr>
            <th
              scope="col"
              className="px-3 py-2 text-left text-xs font-medium uppercase text-gray-500"
            >
              Menu Item
            </th>
            <th
              scope="col"
              className="px-3 py-2 text-right text-xs font-medium uppercase text-gray-500"
            >
              Qty (Base)
            </th>
            <th
              scope="col"
              className="px-3 py-2 text-right text-xs font-medium uppercase text-gray-500"
            >
              Qty (Adjusted)
            </th>
            <th
              scope="col"
              className="px-3 py-2 text-right text-xs font-medium uppercase text-gray-500"
            >
              Δ
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {items.map((item) => {
            const isAdjusted = item.qty_adjusted !== item.qty_base;
            return (
              <tr key={item.menu_item_ref}>
                <td className="px-3 py-1.5 text-sm font-mono text-gray-900">
                  {item.menu_item_ref}
                </td>
                <td className="px-3 py-1.5 text-right text-sm tabular-nums text-gray-600">
                  {formatQty(item.qty_base)}
                </td>
                <td
                  className={`px-3 py-1.5 text-right text-sm tabular-nums ${
                    isAdjusted ? 'font-semibold text-indigo-700' : 'text-gray-600'
                  }`}
                >
                  {formatQty(item.qty_adjusted)}
                </td>
                <td
                  className={`px-3 py-1.5 text-right text-sm tabular-nums ${
                    isAdjusted ? 'text-indigo-700' : 'text-gray-400'
                  }`}
                >
                  {formatDelta(item.qty_base, item.qty_adjusted)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
