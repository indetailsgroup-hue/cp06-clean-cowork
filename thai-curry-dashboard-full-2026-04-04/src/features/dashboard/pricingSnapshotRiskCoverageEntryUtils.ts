import type { DetailedRiskCoverageEntry, RiskCoverageEntry } from './pricingSnapshotAnalyticsTypes';
import type { SelectionPreset, ViewPreset, WorkspacePreset } from './pricingSnapshotPresetTypes';

function countCoveredRiskCpIds(cpIds: string[], riskCpIds: Set<string>): number {
  return cpIds.filter((cpId) => riskCpIds.has(cpId)).length;
}

export function buildDetailedRiskCoverageEntries({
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
}): DetailedRiskCoverageEntry[] {
  return [
    ...selectionPresets.map((preset) => {
      const coveredRiskCount = countCoveredRiskCpIds(preset.cpIds, riskCpIds);
      return {
        kind: 'selection' as const,
        name: preset.name,
        coveredRiskCount,
        detail: `${coveredRiskCount} สูตรเสี่ยงในชุดเลือก`,
      };
    }),
    ...viewPresets.map((preset) => ({
      kind: 'view' as const,
      name: preset.name,
      coveredRiskCount: preset.filter === 'risk' ? riskCount : 0,
      detail: preset.filter === 'risk' ? `เปิดมุมมองสูตรเสี่ยงทั้งหมด ${riskCount} สูตร` : 'ไม่ได้โฟกัสสูตรเสี่ยงโดยตรง',
    })),
    ...workspacePresets.map((preset) => {
      const scopedRiskCount = countCoveredRiskCpIds(preset.cpIds, riskCpIds);
      const coveredRiskCount = preset.filter === 'risk' && preset.cpIds.length === 0 ? riskCount : scopedRiskCount;

      return {
        kind: 'workspace' as const,
        name: preset.name,
        coveredRiskCount,
        detail: preset.filter === 'risk' && preset.cpIds.length === 0
          ? `เปิดสูตรเสี่ยงทั้งหมด ${riskCount} สูตร`
          : `${coveredRiskCount} สูตรเสี่ยงใน workspace`,
      };
    }),
  ]
    .filter((entry) => entry.coveredRiskCount > 0)
    .sort((left, right) => right.coveredRiskCount - left.coveredRiskCount);
}

export function buildRiskCoverageEntries(
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[],
): RiskCoverageEntry[] {
  return detailedRiskCoverageEntries
    .filter((entry) => entry.coveredRiskCount > 0)
    .slice(0, 3);
}