import type { ChangeEvent, RefObject } from 'react';
import type {
  MostUsedPresetGroup,
  PresetKind,
  PresetUsageSummary,
} from './pricingSnapshotAnalyticsTypes';
import type {
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export interface PricingSnapshotPresetAnalyticsPanelModel {
  analyticsArchiveImportInputRef: RefObject<HTMLInputElement | null>;
  analyticsLabel: string;
  mostUsedPresetGroup: MostUsedPresetGroup;
  presetUsageSummaries: PresetUsageSummary[];
  topSelectionPreset: SelectionPreset | null;
  topViewPreset: ViewPreset | null;
  topWorkspacePreset: WorkspacePreset | null;
  totalPresetUses: number;
}

export interface PricingSnapshotPresetAnalyticsPanelActions {
  onAnalyticsLabelChange: (value: string) => void;
  onApplyPresetInsight: (kind: PresetKind, name: string) => void;
  onExportAnalyticsArchive: () => void;
  onExportPresetAnalytics: (format: 'json' | 'csv') => void;
  onImportAnalyticsArchive: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onOpenAnalyticsArchiveImportPicker: () => void;
  onPrintPresetAnalyticsSummary: () => void;
  onResetPresetUsage: () => void;
  onSaveAnalyticsSnapshot: () => void;
}

export interface PricingSnapshotPresetAnalyticsPanelProps {
  model: PricingSnapshotPresetAnalyticsPanelModel;
  actions: PricingSnapshotPresetAnalyticsPanelActions;
}