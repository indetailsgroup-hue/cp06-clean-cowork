// src/features/ai-sales-forecasting/components/AccuracyChart.tsx
// Accuracy chart: plots AI forecasted vs manager_adjusted vs actual sales over a
// date range for a single branch, using recharts (project dependency).
// Reads the aligned series via the RLS-scoped get_accuracy_series RPC.
// Requirements: 5.5

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { useAccuracySeries } from '../hooks/useAccuracySeries';
import type { AccuracySeriesPoint } from '../types/forecasting';

// ===== Props =====

export interface AccuracyChartProps {
  /** Branch site_code (A1 `{CITY}-{AREA}-{SEQ}` format). */
  siteCode: string;
  /** Inclusive start of the comparison range (ISO date, `YYYY-MM-DD`). */
  from: string;
  /** Inclusive end of the comparison range (ISO date, `YYYY-MM-DD`). */
  to: string;
}

// ===== Series colors =====
// forecasted = AI base, manager_adjusted = manager override, actual = recorded sales.
const SERIES = [
  { key: 'forecasted', label: 'AI Forecast', color: '#7c3aed' },
  { key: 'manager_adjusted', label: 'Manager Adjusted', color: '#2563eb' },
  { key: 'actual', label: 'Actual', color: '#059669' },
] as const;

// ===== Custom tooltip =====

interface CustomTooltipProps {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}

function CustomChartTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-2 shadow-md text-xs">
      <p className="font-medium text-gray-800">{label}</p>
      {payload.map((entry) => (
        <p key={entry.name} style={{ color: entry.color }}>
          {entry.name}: {entry.value.toLocaleString()}
        </p>
      ))}
    </div>
  );
}

// ===== Main component =====

/**
 * AccuracyChart — line chart comparing AI forecasted, manager-adjusted, and
 * actual sales across a date range for one branch (Req 5.5).
 */
export function AccuracyChart({ siteCode, from, to }: AccuracyChartProps) {
  const { data, isLoading, error } = useAccuracySeries({
    site_code: siteCode,
    from,
    to,
  });

  if (isLoading) {
    return (
      <p className="text-sm text-gray-500" role="status">
        Loading accuracy series…
      </p>
    );
  }

  if (error) {
    return (
      <p className="text-sm text-red-600" role="alert">
        Error loading accuracy series: {error.message}
      </p>
    );
  }

  const points: AccuracySeriesPoint[] = data ?? [];

  if (points.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-gray-500" role="status">
        No accuracy data available for this range.
      </div>
    );
  }

  return (
    <div
      className="w-full h-72"
      role="img"
      aria-label={`Forecast accuracy chart for ${siteCode}: AI forecast versus manager adjusted versus actual sales`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={points}
          margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis
            dataKey="target_date"
            tick={{ fontSize: 11 }}
            angle={-30}
            textAnchor="end"
            height={60}
          />
          <YAxis
            tick={{ fontSize: 11 }}
            label={{
              value: 'Revenue',
              angle: -90,
              position: 'insideLeft',
              style: { fontSize: 11 },
            }}
          />
          <Tooltip content={<CustomChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {SERIES.map((series) => (
            <Line
              key={series.key}
              type="monotone"
              dataKey={series.key}
              name={series.label}
              stroke={series.color}
              strokeWidth={2}
              dot={{ r: 2 }}
              activeDot={{ r: 4 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default AccuracyChart;
