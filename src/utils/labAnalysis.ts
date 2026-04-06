import type { YieldStandard } from '../types';

export type LabAnalysisSlice = {
  name: string;
  value: number;
  color: string;
};

export type LabAnalysisMetrics = {
  selectedYield: YieldStandard;
  cookedWeight: number;
  shrinkageWeight: number;
  trueCost: number;
  pieData: LabAnalysisSlice[];
};

export function deriveLabAnalysisMetrics(calcItem: string, calcWeight: number, yieldStandards: YieldStandard[]): LabAnalysisMetrics {
  const selectedYield = yieldStandards.find((item) => item.id === calcItem) || yieldStandards[0]!;
  const cookedWeight = (calcWeight * selectedYield.yieldPercent) / 100;
  const shrinkageWeight = calcWeight - cookedWeight;
  const trueCost = selectedYield.rawCost / (selectedYield.yieldPercent / 100);
  const pieData = [
    { name: 'น้ำหนักสุทธิ', value: cookedWeight, color: '#2D5A27' },
    { name: 'น้ำหนักที่สูญเสีย', value: shrinkageWeight, color: '#f97316' },
  ];

  return {
    selectedYield,
    cookedWeight,
    shrinkageWeight,
    trueCost,
    pieData,
  };
}