import {
  calculatePricingMetrics,
  createEmptyScenario,
  formatCurrency,
} from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenario, PricingScenarioMap } from '../../types/pricing';
import type {
  PricingDirtyState,
  PricingDraftValues,
  PricingEditableField,
  PricingNumericFieldConfig,
  PricingReadinessEntry,
} from './pricingWorkbenchTypes';

export const WORKBENCH_EDITABLE_FIELDS: PricingEditableField[] = ['rawCost', 'sellingPrice', 'portionSizeG'];

export const PRICING_NUMERIC_FIELD_CONFIGS: PricingNumericFieldConfig[] = [
  {
    field: 'rawCost',
    label: 'Raw Cost ต่อ batch (฿)',
    placeholder: 'เช่น 1,850',
    step: '0.01',
  },
  {
    field: 'sellingPrice',
    label: 'ราคาขายต่อหน่วย (฿)',
    placeholder: 'เช่น 129',
    step: '0.01',
  },
  {
    field: 'portionSizeG',
    label: 'ขนาดต่อหน่วย (g)',
    placeholder: 'เช่น 250',
    step: '1',
  },
];

export function getDraftValues(scenario: PricingScenario): PricingDraftValues {
  return {
    rawCost: scenario.rawCost?.toString() ?? '',
    sellingPrice: scenario.sellingPrice?.toString() ?? '',
    portionSizeG: scenario.portionSizeG?.toString() ?? '',
    reviewNote: scenario.reviewNote,
  };
}

export function getFieldLabel(field: PricingEditableField): string {
  if (field === 'rawCost') {
    return 'Raw Cost ต่อ batch';
  }

  if (field === 'sellingPrice') {
    return 'ราคาขายต่อหน่วย';
  }

  return 'ขนาดต่อหน่วย';
}

export function formatAuditFieldValue(field: PricingEditableField, value: number | null): string {
  if (value === null) {
    return 'ว่าง';
  }

  if (field === 'portionSizeG') {
    return `${value.toLocaleString('th-TH')} g`;
  }

  return formatCurrency(value, 2);
}

export function isDraftDirty(
  field: PricingEditableField,
  draftValues: PricingDraftValues,
  scenario: PricingScenario,
): boolean {
  return draftValues[field].trim() !== (scenario[field]?.toString() ?? '');
}

export function derivePricingDirtyState(
  draftValues: PricingDraftValues,
  scenario: PricingScenario,
): PricingDirtyState {
  const rawCost = isDraftDirty('rawCost', draftValues, scenario);
  const sellingPrice = isDraftDirty('sellingPrice', draftValues, scenario);
  const portionSizeG = isDraftDirty('portionSizeG', draftValues, scenario);
  const reviewNote = draftValues.reviewNote !== scenario.reviewNote;

  return {
    rawCost,
    sellingPrice,
    portionSizeG,
    reviewNote,
    count: [rawCost, sellingPrice, portionSizeG, reviewNote].filter(Boolean).length,
  };
}

export function buildPricingReadiness(
  cpItems: CurryPaste[],
  scenarios: PricingScenarioMap,
  actorName: string,
): PricingReadinessEntry[] {
  return cpItems.map((cp) => {
    const scenario = scenarios[cp.id] ?? createEmptyScenario(cp.id, actorName);
    const metrics = calculatePricingMetrics(cp, scenario);

    return {
      id: cp.id,
      name: cp.name_th,
      completedFields: metrics.completedFields,
      isReady: metrics.isReady,
    };
  });
}