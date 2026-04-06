import type {
  ChangeEvent,
  Dispatch,
  KeyboardEvent,
  RefObject,
  SetStateAction,
} from 'react';
import { calculatePricingMetrics } from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type {
  PricingApprovalStatus,
  PricingAuditEntry,
  PricingScenario,
  PricingScenarioMap,
} from '../../types/pricing';
import type {
  PricingDraftValues,
  PricingEditableField,
  PricingReadinessEntry,
  PricingStatusTone,
} from './pricingWorkbenchTypes';
import { derivePricingDirtyState } from './pricingWorkbenchUtils';

export interface UsePricingWorkbenchControllerOptions {
  actorName: string;
  cpItems: CurryPaste[];
  onImportFile: (file: File) => Promise<string>;
  onStatusMessage: (message: string, tone?: PricingStatusTone) => void;
  scenarios: PricingScenarioMap;
  selectedCp: CurryPaste;
  setScenarios: Dispatch<SetStateAction<PricingScenarioMap>>;
}

export interface PricingWorkbenchControllerResult {
  cpReadiness: PricingReadinessEntry[];
  dirtyState: ReturnType<typeof derivePricingDirtyState>;
  draftValues: PricingDraftValues;
  fileInputRef: RefObject<HTMLInputElement | null>;
  handleDraftChange: (field: PricingEditableField, value: string) => void;
  handleFieldKeyDown: (field: PricingEditableField, event: KeyboardEvent<HTMLInputElement>) => void;
  handleImportFile: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleImportTimeline: (entries: PricingAuditEntry[], fileName: string, mode: 'merge' | 'replace') => void;
  handleReviewNoteKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  importMessage: string;
  latestAudit: PricingAuditEntry | null;
  openImportPicker: () => void;
  pricingMetrics: ReturnType<typeof calculatePricingMetrics>;
  resetSelectedScenario: () => void;
  selectedScenario: PricingScenario;
  updateApprovalStatus: (status: PricingApprovalStatus) => void;
  updateReviewNote: (value: string) => void;
  commitAllDraftFields: () => void;
  commitReviewNote: () => void;
  commitScenarioField: (field: PricingEditableField) => void;
}