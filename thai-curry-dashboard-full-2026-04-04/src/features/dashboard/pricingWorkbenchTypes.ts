import type { Dispatch, SetStateAction } from 'react';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';

export interface PricingWorkbenchProps {
  cpItems: CurryPaste[];
  selectedCpId: string;
  onSelectedCpChange: (cpId: string) => void;
  scenarios: PricingScenarioMap;
  setScenarios: Dispatch<SetStateAction<PricingScenarioMap>>;
  actorName: string;
  onActorNameChange: (value: string) => void;
  onStatusMessage: (message: string, tone?: PricingStatusTone) => void;
  onImportFile: (file: File) => Promise<string>;
  onExportJson: () => void;
  onExportCsv: () => void;
}

export type PricingEditableField = 'rawCost' | 'sellingPrice' | 'portionSizeG';

export type PricingStatusTone = 'success' | 'warning' | 'error';

export interface PricingDraftValues {
  rawCost: string;
  sellingPrice: string;
  portionSizeG: string;
  reviewNote: string;
}

export interface PricingDirtyState {
  rawCost: boolean;
  sellingPrice: boolean;
  portionSizeG: boolean;
  reviewNote: boolean;
  count: number;
}

export interface PricingReadinessEntry {
  id: string;
  name: string;
  completedFields: number;
  isReady: boolean;
}

export interface PricingNumericFieldConfig {
  field: PricingEditableField;
  label: string;
  placeholder: string;
  step: string;
}