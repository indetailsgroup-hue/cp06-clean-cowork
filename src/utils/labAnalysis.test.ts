import { describe, expect, it } from 'vitest';
import type { YieldStandard } from '../types';
import { deriveLabAnalysisMetrics } from './labAnalysis';

const yieldStandards: YieldStandard[] = [
  { id: 'Y-01', ingredient: 'อกไก่', process: 'Trim + Portion', rawCost: 100, yieldPercent: 80 },
  { id: 'Y-02', ingredient: 'หมูสันนอก', process: 'Trim + Grill', rawCost: 120, yieldPercent: 75 },
];

describe('labAnalysis helpers', () => {
  it('derives cooked weight, shrinkage, true cost, and chart slices from the selected yield standard', () => {
    expect(deriveLabAnalysisMetrics('Y-02', 10, yieldStandards)).toEqual({
      selectedYield: yieldStandards[1],
      cookedWeight: 7.5,
      shrinkageWeight: 2.5,
      trueCost: 160,
      pieData: [
        { name: 'น้ำหนักสุทธิ', value: 7.5, color: '#2D5A27' },
        { name: 'น้ำหนักที่สูญเสีย', value: 2.5, color: '#f97316' },
      ],
    });
  });

  it('falls back to the first yield standard when the selected id is not found', () => {
    expect(deriveLabAnalysisMetrics('UNKNOWN', 5, yieldStandards).selectedYield).toEqual(yieldStandards[0]);
  });
});