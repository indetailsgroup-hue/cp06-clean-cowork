// src/features/channel-profitability/components/ChannelKpiCards.tsx
// Channel KPI cards (A15): Channel_Food_Cost_% / Profit_% / Contribution_%.
//
// CRITICAL (Req 3.3, 3.4, 3.6): a KPI is UNDEFINED when its own denominator is zero or
// absent. A15 represents that as `null` (never 0, NaN, or Infinity). This presentation-only
// component renders a `null`/`undefined` KPI as a DISTINCT "ไม่นิยาม (undefined)" indicator
// with an em-dash value — never the number 0 — so an operator can never mistake an undefined
// KPI for a zero-percent KPI. A defined, signed percentage (including a negative one) is
// rendered verbatim (Req 3.5). It owns no data and performs no fetching.
// Validates: Requirements 3.1, 3.3, 3.4, 3.6

// A KPI value: a finite signed percentage, or null/undefined meaning UNDEFINED (Req 3.6).
type KpiValue = number | null | undefined;

const percentFormatter = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Whether a KPI is undefined per A15 semantics: null, undefined, or a non-finite number.
// We deliberately treat ONLY null/undefined/non-finite as undefined — a real 0 percent (a
// defined zero margin) is still a defined KPI and renders as "0.00%".
function isUndefinedKpi(value: KpiValue): boolean {
  return value === null || value === undefined || !Number.isFinite(value);
}

interface KpiCardProps {
  label: string;
  sublabel: string;
  value: KpiValue;
  /** Stable id used to associate the value with its label for assistive tech. */
  fieldId: string;
}

function KpiCard({ label, sublabel, value, fieldId }: KpiCardProps) {
  const undefinedKpi = isUndefinedKpi(value);
  // A defined, signed percentage — negative values render with their sign (Req 3.5).
  const formatted = undefinedKpi ? '—' : `${percentFormatter.format(value as number)}%`;

  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-stone-100 bg-stone-50/60 p-4">
      <dt id={`${fieldId}-label`} className="text-xs font-medium text-stone-500">
        {label}
        <span className="block text-[0.7rem] font-normal text-stone-400">{sublabel}</span>
      </dt>
      {undefinedKpi ? (
        <dd
          aria-labelledby={`${fieldId}-label`}
          className="flex items-baseline gap-2 text-stone-400"
        >
          <span className="text-2xl font-bold" aria-hidden="true">
            —
          </span>
          <span className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[0.7rem] font-medium text-stone-500">
            ไม่นิยาม (undefined)
          </span>
        </dd>
      ) : (
        <dd
          aria-labelledby={`${fieldId}-label`}
          className={`text-2xl font-bold ${
            (value as number) < 0 ? 'text-red-700' : 'text-stone-800'
          }`}
        >
          {formatted}
        </dd>
      )}
    </div>
  );
}

export interface ChannelKpiCardsProps {
  /** A14_Cost_Basis ÷ configured denominator × 100; null = undefined (Req 3.1, 3.3). */
  channelFoodCostPercent: KpiValue;
  /** ChannelMargin ÷ NetRevenue × 100; null = undefined (Req 3.2, 3.4). */
  profitPercent: KpiValue;
  /** ContributionMargin ÷ NetRevenue × 100; null = undefined (Req 3.2, 3.4). */
  contributionPercent: KpiValue;
}

export function ChannelKpiCards({
  channelFoodCostPercent,
  profitPercent,
  contributionPercent,
}: ChannelKpiCardsProps) {
  return (
    <dl
      className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      aria-label="ตัวชี้วัดช่องทางการขาย (Channel KPIs)"
    >
      <KpiCard
        fieldId="kpi-food-cost"
        label="Food Cost %"
        sublabel="ต้นทุนอาหารต่อช่องทาง"
        value={channelFoodCostPercent}
      />
      <KpiCard
        fieldId="kpi-profit"
        label="Profit %"
        sublabel="กำไรต่อรายได้สุทธิ"
        value={profitPercent}
      />
      <KpiCard
        fieldId="kpi-contribution"
        label="Contribution %"
        sublabel="ส่วนเกินต่อรายได้สุทธิ"
        value={contributionPercent}
      />
    </dl>
  );
}
