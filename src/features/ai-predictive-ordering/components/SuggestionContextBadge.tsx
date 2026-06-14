// src/features/ai-predictive-ordering/components/SuggestionContextBadge.tsx
// Presentational decision-support badge: shows the branch's Last_Order quantity
// and N_Week_Average order quantity next to the AI suggestion so the manager can
// sanity-check it against real ordering history. When either context value is
// absent (no prior submitted order), it is shown as "—" rather than 0 (Req 7.3).
// Validates: Requirements 7.1, 7.2, 7.3

interface SuggestionContextBadgeProps {
  /** The most recent prior submitted Order_Quantity, or null when none exists. */
  lastOrderQty: number | null;
  /** The trailing N-week average submitted Order_Quantity, or null when none. */
  nWeekAverageQty: number | null;
  /** Optional formatter for the numeric values. */
  formatValue?: (value: number) => string;
  /** Optional unit suffix appended after each formatted value (e.g. "แพ็ค"). */
  unitLabel?: string;
  className?: string;
}

const defaultFormat = (value: number): string =>
  value.toLocaleString('th-TH', { maximumFractionDigits: 2 });

// Absent context (null/undefined) is rendered as an em dash, never as 0 (Req 7.3).
function formatContext(
  value: number | null,
  formatValue: (value: number) => string,
  suffix: string,
): string {
  if (value == null) {
    return '—';
  }
  return `${formatValue(value)}${suffix}`;
}

/**
 * Renders the Last_Order and N_Week_Average context as a small inline badge.
 * Absent values display "—" so a missing history is never confused with a real
 * zero-quantity order (Req 7.3).
 */
export function SuggestionContextBadge({
  lastOrderQty,
  nWeekAverageQty,
  formatValue = defaultFormat,
  unitLabel,
  className,
}: SuggestionContextBadgeProps) {
  const suffix = unitLabel ? ` ${unitLabel}` : '';
  const hasLastOrder = lastOrderQty != null;
  const hasAverage = nWeekAverageQty != null;

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-stone-100 bg-stone-50/60 px-3 py-1.5 text-xs ${
        className ?? ''
      }`}
    >
      <span className="flex items-baseline gap-1">
        <span className="font-medium uppercase tracking-wide text-stone-400">
          Last order
        </span>
        <span
          className={`font-mono ${hasLastOrder ? 'text-stone-700' : 'text-stone-400'}`}
          aria-label={
            hasLastOrder
              ? `Last order quantity ${lastOrderQty}`
              : 'No prior order'
          }
        >
          {formatContext(lastOrderQty, formatValue, suffix)}
        </span>
      </span>

      <span aria-hidden="true" className="text-stone-300">
        ·
      </span>

      <span className="flex items-baseline gap-1">
        <span className="font-medium uppercase tracking-wide text-stone-400">
          N-week avg
        </span>
        <span
          className={`font-mono ${hasAverage ? 'text-stone-700' : 'text-stone-400'}`}
          aria-label={
            hasAverage
              ? `N-week average quantity ${nWeekAverageQty}`
              : 'No prior order history'
          }
        >
          {formatContext(nWeekAverageQty, formatValue, suffix)}
        </span>
      </span>
    </div>
  );
}
