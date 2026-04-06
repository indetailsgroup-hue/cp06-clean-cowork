import type { RiskCoverageSummary } from './pricingSnapshotAnalyticsTypes';
import type { SelectionPreset, ViewPreset, WorkspacePreset } from './pricingSnapshotPresetTypes';
import { PRESET_KIND_LABELS } from './pricingSnapshotPresetAnalyticsSharedUtils';

function countCoveredRiskCpIds(cpIds: string[], riskCpIds: Set<string>): number {
  return cpIds.filter((cpId) => riskCpIds.has(cpId)).length;
}

export function buildRiskCoverageSummaries({
  riskCount,
  riskCpIds,
  selectionPresets,
  viewPresets,
  workspacePresets,
}: {
  riskCount: number;
  riskCpIds: Set<string>;
  selectionPresets: SelectionPreset[];
  viewPresets: ViewPreset[];
  workspacePresets: WorkspacePreset[];
}): RiskCoverageSummary[] {
  return [
    {
      kind: 'selection',
      label: PRESET_KIND_LABELS.selection,
      coveredRiskCount: selectionPresets.reduce(
        (highest, preset) => Math.max(highest, countCoveredRiskCpIds(preset.cpIds, riskCpIds)),
        0,
      ),
    },
    {
      kind: 'view',
      label: PRESET_KIND_LABELS.view,
      coveredRiskCount: viewPresets.some((preset) => preset.filter === 'risk') ? riskCount : 0,
    },
    {
      kind: 'workspace',
      label: PRESET_KIND_LABELS.workspace,
      coveredRiskCount: workspacePresets.reduce((highest, preset) => {
        const coveredRiskCount = preset.filter === 'risk' && preset.cpIds.length === 0
          ? riskCount
          : countCoveredRiskCpIds(preset.cpIds, riskCpIds);
        return Math.max(highest, coveredRiskCount);
      }, 0),
    },
  ];
}