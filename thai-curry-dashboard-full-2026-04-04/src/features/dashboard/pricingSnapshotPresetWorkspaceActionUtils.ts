import type { SnapshotFilter, SnapshotSortState, WorkspacePreset } from './pricingSnapshotPresetTypes';
import { resolvePresetActorName } from './pricingSnapshotPresetCrudActionUtils';

export function buildWorkspacePresetExportPayload({
  actorName,
  filter,
  query,
  selectedCpIds,
  sortState,
  workspacePresetName,
}: {
  actorName: string;
  filter: SnapshotFilter;
  query: string;
  selectedCpIds: string[];
  sortState: SnapshotSortState;
  workspacePresetName: string;
}): WorkspacePreset | null {
  if (workspacePresetName.trim().length === 0) {
    return null;
  }

  return {
    name: workspacePresetName.trim(),
    cpIds: selectedCpIds,
    filter,
    query,
    sortState,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    actorName: resolvePresetActorName(actorName),
    pinned: false,
    useCount: 0,
  } satisfies WorkspacePreset;
}