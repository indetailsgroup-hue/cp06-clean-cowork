import { useEffect, useRef, useState } from 'react';
import { calculatePricingMetrics, createEmptyScenario, getLatestAuditEntry } from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenario, PricingScenarioMap } from '../../types/pricing';
import type {
  PricingDraftValues,
  PricingReadinessEntry,
} from './pricingWorkbenchTypes';
import {
  buildPricingReadiness,
  derivePricingDirtyState,
  getDraftValues,
} from './pricingWorkbenchUtils';

export function usePricingWorkbenchDraftState({
  actorName,
  cpItems,
  scenarios,
  selectedCp,
}: {
  actorName: string;
  cpItems: CurryPaste[];
  scenarios: PricingScenarioMap;
  selectedCp: CurryPaste;
}): {
  cpReadiness: PricingReadinessEntry[];
  dirtyState: ReturnType<typeof derivePricingDirtyState>;
  draftValues: PricingDraftValues;
  latestAudit: ReturnType<typeof getLatestAuditEntry>;
  pricingMetrics: ReturnType<typeof calculatePricingMetrics>;
  selectedScenario: PricingScenario;
  setDraftValues: React.Dispatch<React.SetStateAction<PricingDraftValues>>;
} {
  const selectedScenario = scenarios[selectedCp.id] ?? createEmptyScenario(selectedCp.id, actorName);
  const [draftValues, setDraftValues] = useState<PricingDraftValues>(() => getDraftValues(selectedScenario));

  useEffect(() => {
    setDraftValues(getDraftValues(selectedScenario));
  }, [
    selectedCp.id,
    selectedScenario.portionSizeG,
    selectedScenario.rawCost,
    selectedScenario.reviewNote,
    selectedScenario.sellingPrice,
  ]);

  return {
    cpReadiness: buildPricingReadiness(cpItems, scenarios, actorName),
    dirtyState: derivePricingDirtyState(draftValues, selectedScenario),
    draftValues,
    latestAudit: getLatestAuditEntry(selectedScenario),
    pricingMetrics: calculatePricingMetrics(selectedCp, selectedScenario),
    selectedScenario,
    setDraftValues,
  };
}

export function usePricingWorkbenchImportState(): {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  importMessage: string;
  setImportMessage: React.Dispatch<React.SetStateAction<string>>;
} {
  const [importMessage, setImportMessage] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return {
    fileInputRef,
    importMessage,
    setImportMessage,
  };
}