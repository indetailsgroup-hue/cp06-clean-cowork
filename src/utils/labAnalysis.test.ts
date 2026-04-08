import { describe, expect, it } from 'vitest';
import type { YieldStandard } from '../types';
import { deriveLabAnalysisMetrics } from './labAnalysis';

const yieldStandards: YieldStandard[] = [
  { id: 'Y-01', ingredient: 'อกไก่', process: 'Trim + Portion', rawCost: 100, yieldPercent: 80 },
  { id: 'Y-02', ingredient: 'หมูสันนอก', process: 'Trim + Grill', rawCost: 120, yieldPercent: 75 },
];

describe('labAnalysis helpers', () => {
  it('derives cooked weight, shrinkage, true cost, and GP guardrail defaults from the selected yield standard', () => {
    expect(deriveLabAnalysisMetrics('Y-02', 10, yieldStandards)).toEqual({
      selectedYield: yieldStandards[1],
      cookedWeight: 7.5,
      shrinkageWeight: 2.5,
      trueCost: 160,
      effectiveSellPrice: 421.05,
      suggestedSellPriceAtGpGuardrail: 421.05,
      foodCostPct: 38,
      grossProfitPct: 62,
      grossProfitPerKg: 261.05,
      usesGuardrailSellPrice: true,
      meetsGpGuardrail: true,
      pieData: [
        { name: 'น้ำหนักสุทธิ', value: 7.5, color: '#2D5A27' },
        { name: 'น้ำหนักที่สูญเสีย', value: 2.5, color: '#f97316' },
      ],
    });
  });

  it('uses manual sell price when provided and recalculates GP signal', () => {
    expect(deriveLabAnalysisMetrics('Y-01', 10, yieldStandards, 180)).toMatchObject({
      effectiveSellPrice: 180,
      suggestedSellPriceAtGpGuardrail: 328.95,
      foodCostPct: 69.4,
      grossProfitPct: 30.6,
      grossProfitPerKg: 55,
      usesGuardrailSellPrice: false,
      meetsGpGuardrail: false,
    });
  });

  it('falls back to the first yield standard when the selected id is not found', () => {
    expect(deriveLabAnalysisMetrics('UNKNOWN', 5, yieldStandards).selectedYield).toEqual(yieldStandards[0]);
  });
});