import type { ChangeEvent, KeyboardEvent, RefObject } from 'react';
import type { CurryPaste } from '../../types/curryPaste';
import type {
  PricingDirtyState,
  PricingDraftValues,
  PricingEditableField,
} from './pricingWorkbenchTypes';

export interface PricingWorkbenchHeaderSectionProps {
  actorName: string;
  cpItems: CurryPaste[];
  onActorNameChange: (value: string) => void;
  onSelectedCpChange: (cpId: string) => void;
  rawWeightG: number;
  selectedCp: CurryPaste;
}

export interface PricingWorkbenchDraftFieldsSectionProps {
  dirtyState: PricingDirtyState;
  draftValues: PricingDraftValues;
  onDraftChange: (field: PricingEditableField, value: string) => void;
  onFieldBlur: (field: PricingEditableField) => void;
  onFieldKeyDown: (field: PricingEditableField, event: KeyboardEvent<HTMLInputElement>) => void;
}

export interface PricingWorkbenchActionsSectionProps {
  dirtyFieldCount: number;
  fileInputRef: RefObject<HTMLInputElement | null>;
  importMessage: string;
  onCommitAllDraftFields: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onImportFile: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onOpenImportPicker: () => void;
  onResetSelectedScenario: () => void;
}