import type { PresetUsageEntry } from './pricingSnapshotAnalyticsTypes';
import type {
  PresetInsightEntry,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import { sortPresetUsageEntries } from './pricingSnapshotAnalyticsUtils';
import { getFilterLabel } from './pricingSnapshotPresetUtils';

export function buildPresetUsageEntries({
  selectionPresets,
  viewPresets,
  workspacePresets,
}: {
  selectionPresets: SelectionPreset[];
  viewPresets: ViewPreset[];
  workspacePresets: WorkspacePreset[];
}): PresetUsageEntry[] {
  return sortPresetUsageEntries([
    ...selectionPresets.map((preset) => ({
      kind: 'selection' as const,
      name: preset.name,
      useCount: preset.useCount,
      detail: `${preset.cpIds.length} สูตร`,
      pinned: preset.pinned,
      lastUsedAt: preset.lastUsedAt,
    })),
    ...viewPresets.map((preset) => ({
      kind: 'view' as const,
      name: preset.name,
      useCount: preset.useCount,
      detail: getFilterLabel(preset.filter),
      pinned: preset.pinned,
      lastUsedAt: preset.lastUsedAt,
    })),
    ...workspacePresets.map((preset) => ({
      kind: 'workspace' as const,
      name: preset.name,
      useCount: preset.useCount,
      detail: `${preset.cpIds.length} สูตร • ${getFilterLabel(preset.filter)}`,
      pinned: preset.pinned,
      lastUsedAt: preset.lastUsedAt,
    })),
  ].filter((entry) => entry.useCount > 0));
}

export function buildRecentPresetEntries({
  selectionPresets,
  viewPresets,
  workspacePresets,
}: {
  selectionPresets: SelectionPreset[];
  viewPresets: ViewPreset[];
  workspacePresets: WorkspacePreset[];
}): PresetInsightEntry[] {
  return [
    ...selectionPresets.map((preset) => ({
      kind: 'selection' as const,
      name: preset.name,
      meta: preset,
      detail: `${preset.cpIds.length} สูตร`,
    })),
    ...viewPresets.map((preset) => ({
      kind: 'view' as const,
      name: preset.name,
      meta: preset,
      detail: getFilterLabel(preset.filter),
    })),
    ...workspacePresets.map((preset) => ({
      kind: 'workspace' as const,
      name: preset.name,
      meta: preset,
      detail: `${preset.cpIds.length} สูตร • ${getFilterLabel(preset.filter)}`,
    })),
  ]
    .filter((preset) => preset.meta.lastUsedAt)
    .sort((left, right) => (right.meta.lastUsedAt ?? '').localeCompare(left.meta.lastUsedAt ?? ''))
    .slice(0, 4);
}