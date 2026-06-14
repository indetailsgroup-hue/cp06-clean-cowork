// src/features/architecture-review/components/TimeToPromotionChart.tsx
// Bar chart showing average time-to-promotion in hours per artifact_type.
// Uses recharts BarChart. Shows "Insufficient data" label for types with < 3 samples.

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { TimeToPromotionMetric } from '../types';
import { MIN_PROMOTION_SAMPLE_COUNT } from '../constants';

// ===== Chart Data Type =====

interface ChartDataPoint {
  artifactType: string;
  averageHours: number;
  insufficientData: boolean;
  sampleCount: number;
}

// ===== Custom Tooltip =====

interface CustomTooltipProps {
  active?: boolean;
  payload?: { payload: ChartDataPoint }[];
  label?: string;
}

function CustomChartTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const data = payload[0].payload;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-2 shadow-md text-xs">
      <p className="font-medium text-gray-800">{data.artifactType}</p>
      {data.insufficientData ? (
        <p className="text-amber-600">Insufficient data (&lt; {MIN_PROMOTION_SAMPLE_COUNT} samples)</p>
      ) : (
        <>
          <p className="text-gray-600">Avg: {data.averageHours}h</p>
          <p className="text-gray-400">Samples: {data.sampleCount}</p>
        </>
      )}
    </div>
  );
}

// ===== Custom Bar Label =====

interface BarLabelProps {
  x?: number;
  y?: number;
  width?: number;
  value?: number;
  payload?: ChartDataPoint;
  index?: number;
}

function InsufficientDataLabel({ x, y, width, index, ...rest }: BarLabelProps & { data: ChartDataPoint[] }) {
  const dataPoint = rest.data[index ?? 0];
  if (!dataPoint?.insufficientData) return null;

  return (
    <text
      x={(x ?? 0) + (width ?? 0) / 2}
      y={(y ?? 0) - 5}
      textAnchor="middle"
      className="text-xs fill-amber-600"
      fontSize={10}
    >
      Insufficient data
    </text>
  );
}

// ===== Main Component =====

export interface TimeToPromotionChartProps {
  metrics: TimeToPromotionMetric[];
}

/**
 * TimeToPromotionChart — bar chart showing average hours per artifact_type.
 * Shows "Insufficient data" label for types with < 3 samples.
 */
export function TimeToPromotionChart({ metrics }: TimeToPromotionChartProps) {
  if (metrics.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-gray-500" role="status">
        No time-to-promotion data available
      </div>
    );
  }

  const chartData: ChartDataPoint[] = metrics.map((metric) => ({
    artifactType: metric.artifactType,
    averageHours: metric.averageHours ?? 0,
    insufficientData: metric.sampleCount < MIN_PROMOTION_SAMPLE_COUNT,
    sampleCount: metric.sampleCount,
  }));

  return (
    <div
      className="w-full h-64"
      role="img"
      aria-label="Average time-to-promotion chart by artifact type"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
        >
          <XAxis
            dataKey="artifactType"
            tick={{ fontSize: 11 }}
            angle={-30}
            textAnchor="end"
            height={60}
          />
          <YAxis
            tick={{ fontSize: 11 }}
            label={{
              value: 'Hours',
              angle: -90,
              position: 'insideLeft',
              style: { fontSize: 11 },
            }}
          />
          <Tooltip content={<CustomChartTooltip />} />
          <Bar
            dataKey="averageHours"
            fill="#7c3aed"
            radius={[4, 4, 0, 0]}
            label={<InsufficientDataLabel data={chartData} />}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default TimeToPromotionChart;
