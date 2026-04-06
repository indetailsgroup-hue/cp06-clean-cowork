import type { PresetKind, PresetUsageSummary } from './pricingSnapshotAnalyticsTypes';
import type { SelectionPreset, ViewPreset, WorkspacePreset } from './pricingSnapshotPresetTypes';
import { PRESET_KIND_LABELS } from './pricingSnapshotPresetAnalyticsSharedUtils';

function getPresetSummary<TPreset extends { useCount: number }>(
  kind: PresetKind,
  presets: TPreset[],
): PresetUsageSummary {
  return {
    kind,
    label: PRESET_KIND_LABELS[kind],
    totalUses: presets.reduce((sum, preset) => sum + preset.useCount, 0),
    presetCount: presets.length,
  };
}

export function buildPresetUsageSummaries({
  selectionPresets,
  viewPresets,
  workspacePresets,
}: {
  selectionPresets: SelectionPreset[];
  viewPresets: ViewPreset[];
  workspacePresets: WorkspacePreset[];
}): PresetUsageSummary[] {
  return [
    getPresetSummary('selection', selectionPresets),
    getPresetSummary('view', viewPresets),
    getPresetSummary('workspace', workspacePresets),
  ];
}

export function buildMostUsedPresetGroup(presetUsageSummaries: PresetUsageSummary[]): PresetUsageSummary {
  return [...presetUsageSummaries].sort((left, right) => right.totalUses - left.totalUses)[0];
}

export function buildTotalPresetUses(presetUsageSummaries: PresetUsageSummary[]): number {
  return presetUsageSummaries.reduce((sum, group) => sum + group.totalUses, 0);
}