// src/features/ai-sales-forecasting/components/OverrideBadge.tsx
// Presentational badge that ALWAYS shows the Base_Forecast and the
// Adjusted_Forecast side by side, plus who set the active override and when.
// This surfaces P2: the base forecast is never mutated — base and adjusted are
// always both visible (Req 4.2, 4.3).

import type { ForecastOverride, OverrideType } from '../types/forecasting';

interface OverrideBadgeProps {
  /** The immutable Base_Forecast value (never mutated). */
  base: number;
  /** The Adjusted_Forecast (base with active overrides applied). */
  adjusted: number;
  /** The active override providing who/when context, when one exists. */
  override?: ForecastOverride | null;
  /**
   * Optional formatter for the numeric values (e.g. currency or quantity).
   * Defaults to a localized number with up to 2 fraction digits.
   */
  formatValue?: (value: number) => string;
  /** Optional unit suffix appended after each formatted value (e.g. "฿"). */
  unitLabel?: string;
  className?: string;
}

const defaultFormat = (value: number): string =>
  value.toLocaleString('th-TH', { maximumFractionDigits: 2 });

function describeOverride(type: OverrideType, value: number): string {
  if (type === 'pct') {
    const sign = value >= 0 ? '+' : '';
    return `${sign}${value}%`;
  }
  const sign = value >= 0 ? '+' : '';
  return `${sign}${defaultFormat(value)}`;
}

/**
 * Renders the base vs adjusted pair. When an active override is present, it also
 * shows the override delta and the who/when attribution; otherwise it makes
 * clear that no override is applied (base === adjusted).
 */
export function OverrideBadge({
  base,
  adjusted,
  override,
  formatValue = defaultFormat,
  unitLabel,
  className,
}: OverrideBadgeProps) {
  const hasActiveOverride = Boolean(override && override.is_active);
  const suffix = unitLabel ? ` ${unitLabel}` : '';

  return (
    <div
      className={`flex flex-col gap-1 rounded-xl border border-stone-100 bg-stone-50/60 px-3 py-2 text-sm ${
        className ?? ''
      }`}
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="flex items-baseline gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
            Base
          </span>
          <span className="font-mono text-stone-700">
            {formatValue(base)}
            {suffix}
          </span>
        </span>

        <span aria-hidden="true" className="text-stone-300">
          →
        </span>

        <span className="flex items-baseline gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-400">
            Adjusted
          </span>
          <span
            className={`font-mono font-semibold ${
              hasActiveOverride ? 'text-[#2D5A27]' : 'text-stone-700'
            }`}
          >
            {formatValue(adjusted)}
            {suffix}
          </span>
        </span>

        {hasActiveOverride && override && (
          <span className="rounded-full bg-[#2D5A27]/10 px-2 py-0.5 text-xs font-medium text-[#2D5A27]">
            {describeOverride(override.override_type, override.value)}
          </span>
        )}
      </div>

      {hasActiveOverride && override ? (
        <p className="text-xs text-stone-500">
          ปรับโดย <span className="font-mono">{override.set_by}</span> เมื่อ{' '}
          {new Date(override.set_at).toLocaleString('th-TH')}
          <span className="ml-1 text-stone-400">
            (ฐาน AI ไม่ถูกแก้ไข)
          </span>
        </p>
      ) : (
        <p className="text-xs text-stone-400">ยังไม่มีการปรับค่า (ใช้ค่าฐาน AI)</p>
      )}
    </div>
  );
}
