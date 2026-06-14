// src/features/ai-sales-forecasting/components/ForecastHorizonRow.tsx
// A single 14-day-horizon row: revenue base vs adjusted side by side, a
// low-confidence indicator, and an expandable per-item drill-down.
// Requirements: 7.1, 7.2, 2.1

import type { ForecastContractDay } from '../types/forecasting';
import { ItemForecastDrillDown } from './ItemForecastDrillDown';

// get_forecast_contract returns the typed ForecastContractDay shape. A horizon
// generated from sparse history is flagged low-confidence at generation time;
// read that flag tolerantly since it is not part of the strict contract type.
export type ForecastHorizonRowData = ForecastContractDay & {
  low_confidence?: boolean | null;
};

export interface ForecastHorizonRowProps {
  siteCode: string;
  day: ForecastHorizonRowData;
  isExpanded: boolean;
  onToggle: (horizonDay: number) => void;
}

const currencyFormatter = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'THB',
  maximumFractionDigits: 0,
});

function formatRevenue(value: number): string {
  return currencyFormatter.format(value);
}

function formatDelta(base: number, adjusted: number): string {
  const delta = adjusted - base;
  if (delta === 0) {
    return '—';
  }
  const sign = delta > 0 ? '+' : '';
  return `${sign}${currencyFormatter.format(delta)}`;
}

export function ForecastHorizonRow({
  siteCode,
  day,
  isExpanded,
  onToggle,
}: ForecastHorizonRowProps) {
  const isAdjusted = day.revenue_adjusted !== day.revenue_base;
  const drillDownId = `item-drilldown-${day.horizon_day}`;

  return (
    <>
      <tr className={isExpanded ? 'bg-indigo-50' : undefined}>
        <td className="px-4 py-2 text-sm">
          <button
            type="button"
            onClick={() => onToggle(day.horizon_day)}
            aria-expanded={isExpanded}
            aria-controls={drillDownId}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} item forecast for day ${day.horizon_day}`}
            className="flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-900"
          >
            <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
            Day {day.horizon_day}
          </button>
        </td>
        <td className="px-4 py-2 text-sm text-gray-600">{day.target_date}</td>
        <td className="px-4 py-2 text-right text-sm tabular-nums text-gray-600">
          {formatRevenue(day.revenue_base)}
        </td>
        <td
          className={`px-4 py-2 text-right text-sm tabular-nums ${
            isAdjusted ? 'font-semibold text-indigo-700' : 'text-gray-600'
          }`}
        >
          {formatRevenue(day.revenue_adjusted)}
        </td>
        <td
          className={`px-4 py-2 text-right text-sm tabular-nums ${
            isAdjusted ? 'text-indigo-700' : 'text-gray-400'
          }`}
        >
          {formatDelta(day.revenue_base, day.revenue_adjusted)}
        </td>
        <td className="px-4 py-2 text-sm">
          {day.low_confidence ? (
            <span
              className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
              title="Forecast generated from sparse history; treat with caution."
            >
              Low confidence
            </span>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          )}
        </td>
      </tr>
      {isExpanded && (
        <tr id={drillDownId}>
          <td colSpan={6} className="p-0">
            <ItemForecastDrillDown
              siteCode={siteCode}
              horizonDay={day.horizon_day}
            />
          </td>
        </tr>
      )}
    </>
  );
}
