import type { YieldStandard } from '../types';

export const LAB_ANALYSIS_GP_GUARDRAIL = 62;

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
  effectiveSellPrice: number;
  suggestedSellPriceAtGpGuardrail: number;
  foodCostPct: number;
  grossProfitPct: number;
  grossProfitPerKg: number;
  usesGuardrailSellPrice: boolean;
  meetsGpGuardrail: boolean;
  pieData: LabAnalysisSlice[];
};

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export function deriveLabAnalysisMetrics(
  calcItem: string,
  calcWeight: number,
  yieldStandards: YieldStandard[],
  sellPricePerKg = 0,
): LabAnalysisMetrics {
  const selectedYield = yieldStandards.find((item) => item.id === calcItem) || yieldStandards[0]!;
  const cookedWeight = (calcWeight * selectedYield.yieldPercent) / 100;
  const shrinkageWeight = calcWeight - cookedWeight;
  const trueCost = selectedYield.rawCost / (selectedYield.yieldPercent / 100);
  const usesGuardrailSellPrice = !(Number.isFinite(sellPricePerKg) && sellPricePerKg > 0);
  const suggestedSellPriceAtGpGuardrail = round2(trueCost / (1 - (LAB_ANALYSIS_GP_GUARDRAIL / 100)));
  const effectiveSellPrice = usesGuardrailSellPrice ? suggestedSellPriceAtGpGuardrail : round2(sellPricePerKg);
  const foodCostPct = effectiveSellPrice > 0 ? round1((trueCost / effectiveSellPrice) * 100) : 0;
  const grossProfitPct = effectiveSellPrice > 0 ? round1(((effectiveSellPrice - trueCost) / effectiveSellPrice) * 100) : 0;
  const grossProfitPerKg = round2(effectiveSellPrice - trueCost);
  const pieData = [
    { name: 'น้ำหนักสุทธิ', value: cookedWeight, color: '#2D5A27' },
    { name: 'น้ำหนักที่สูญเสีย', value: shrinkageWeight, color: '#f97316' },
  ];

  return {
    selectedYield,
    cookedWeight,
    shrinkageWeight,
    trueCost,
    effectiveSellPrice,
    suggestedSellPriceAtGpGuardrail,
    foodCostPct,
    grossProfitPct,
    grossProfitPerKg,
    usesGuardrailSellPrice,
    meetsGpGuardrail: grossProfitPct >= LAB_ANALYSIS_GP_GUARDRAIL,
    pieData,
  };
}