import type {
  PricingSnapshotAnalyticsHighlightsModel,
  PricingSnapshotAnalyticsHighlightsProps,
} from './PricingSnapshotAnalyticsHighlights';
import type {
  PricingSnapshotArchivePanelModel,
  PricingSnapshotArchivePanelProps,
} from './PricingSnapshotArchivePanel';
import type {
  PricingSnapshotComparePanelActions,
  PricingSnapshotComparePanelModel,
  PricingSnapshotComparePanelProps,
} from './PricingSnapshotComparePanel';
import type {
  PricingSnapshotPresetAnalyticsPanelModel,
  PricingSnapshotPresetAnalyticsPanelProps,
} from './PricingSnapshotPresetAnalyticsPanel';
import type {
  PricingSnapshotPresetManagementPanelModel,
  PricingSnapshotPresetManagementPanelProps,
} from './PricingSnapshotPresetManagementPanel';
import type {
  AnalyticsArchiveSnapshot,
  ArchiveFilter,
  ArchiveSortKey,
} from './pricingSnapshotAnalyticsTypes';
import type { PresetKind } from './pricingSnapshotAnalyticsTypes';
import type { EditingPresetState } from './pricingSnapshotPresetTypes';

type ArchivePanelInputModel = Omit<PricingSnapshotArchivePanelModel, 'analyticsArchiveCount'> & {
  analyticsArchive: AnalyticsArchiveSnapshot[];
};

interface PresetManagementPanelInputActions {
  applySelectionPreset: (name: string) => void;
  applyViewPreset: (name: string) => void;
  applyWorkspacePreset: (name: string) => void;
  cancelPresetRename: () => void;
  commitPresetRename: () => void;
  deleteSelectionPreset: (name: string) => void;
  deleteViewPreset: (name: string) => void;
  deleteWorkspacePreset: (name: string) => void;
  exportSelectionPresets: () => void;
  exportViewPresets: () => void;
  exportWorkspacePreset: () => void;
  importSelectionPresets: PricingSnapshotPresetManagementPanelProps['actions']['onImportSelectionPresets'];
  importViewPresets: PricingSnapshotPresetManagementPanelProps['actions']['onImportViewPresets'];
  importWorkspacePreset: PricingSnapshotPresetManagementPanelProps['actions']['onImportWorkspacePreset'];
  openPresetImportPicker: () => void;
  openViewPresetImportPicker: () => void;
  openWorkspacePresetImportPicker: () => void;
  saveSelectionPreset: () => void;
  saveViewPreset: () => void;
  saveWorkspacePreset: () => void;
  setPresetName: (value: string) => void;
  setViewPresetName: (value: string) => void;
  setWorkspacePresetName: (value: string) => void;
  startPresetRename: (kind: EditingPresetState['kind'], name: string) => void;
  togglePinSelectionPreset: (name: string) => void;
  togglePinViewPreset: (name: string) => void;
  togglePinWorkspacePreset: (name: string) => void;
  updateEditingPresetName: (value: string) => void;
}

interface PresetAnalyticsPanelInputActions {
  applyPresetInsight: (kind: PresetKind, name: string) => void;
  exportAnalyticsArchive: () => void;
  exportPresetAnalytics: (format: 'json' | 'csv') => void;
  importAnalyticsArchive: PricingSnapshotPresetAnalyticsPanelProps['actions']['onImportAnalyticsArchive'];
  openAnalyticsArchiveImportPicker: () => void;
  printPresetAnalyticsSummary: () => void;
  resetPresetUsage: () => void;
  saveAnalyticsSnapshot: () => void;
  setAnalyticsLabel: (value: string) => void;
}

interface ArchivePanelInputActions {
  cancelAnalyticsArchiveImport: () => void;
  clearSelectedAnalyticsComparison: () => void;
  confirmAnalyticsArchiveImport: () => void;
  deleteAnalyticsSnapshot: (id: string) => void;
  exportAnalyticsArchive: () => void;
  openAnalyticsArchiveImportPicker: () => void;
  selectAnalyticsComparisonSnapshot: (id: string) => void;
  setArchiveFilter: (value: ArchiveFilter) => void;
  setArchiveQuery: (value: string) => void;
  setArchiveSortKey: (value: ArchiveSortKey) => void;
  setPendingAnalyticsArchiveImportMode: (mode: 'merge' | 'replace') => void;
  toggleAnalyticsBaseline: (id: string) => void;
}

interface AnalyticsHighlightsInputActions {
  applyPresetInsight: (kind: PresetKind, name: string) => void;
}

export interface PresetManagementPanelInput {
  model: PricingSnapshotPresetManagementPanelModel;
  actions: PresetManagementPanelInputActions;
}

export interface PresetAnalyticsPanelInput {
  model: PricingSnapshotPresetAnalyticsPanelModel;
  actions: PresetAnalyticsPanelInputActions;
}

export interface ArchivePanelInput {
  model: ArchivePanelInputModel;
  actions: ArchivePanelInputActions;
}

export interface ComparePanelInput {
  model: PricingSnapshotComparePanelModel;
  actions: PricingSnapshotComparePanelActions;
}

export interface AnalyticsHighlightsInput {
  model: PricingSnapshotAnalyticsHighlightsModel;
  actions: AnalyticsHighlightsInputActions;
}

export interface UsePricingSnapshotStickyPanelPropsOptions {
  analyticsHighlights: AnalyticsHighlightsInput;
  archive: ArchivePanelInput;
  compare: ComparePanelInput;
  presetAnalytics: PresetAnalyticsPanelInput;
  presetManagement: PresetManagementPanelInput;
}

export interface UsePricingSnapshotStickyPanelPropsResult {
  analyticsHighlightsProps: PricingSnapshotAnalyticsHighlightsProps;
  archivePanelProps: PricingSnapshotArchivePanelProps;
  comparePanelProps: PricingSnapshotComparePanelProps;
  presetAnalyticsPanelProps: PricingSnapshotPresetAnalyticsPanelProps;
  presetManagementPanelProps: PricingSnapshotPresetManagementPanelProps;
}