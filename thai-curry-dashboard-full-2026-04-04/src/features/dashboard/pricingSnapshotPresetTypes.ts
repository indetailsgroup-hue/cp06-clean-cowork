export type SnapshotFilter = 'all' | 'ready' | 'missing' | 'risk';

export type SnapshotSortKey = 'cpId' | 'calculatedGp' | 'approvalStatus' | 'latestActivityAt';

export interface SnapshotSortState {
  key: SnapshotSortKey;
  direction: 'asc' | 'desc';
}

export interface PresetMetadata {
  createdAt: string;
  lastUsedAt: string | null;
  actorName: string | null;
  pinned: boolean;
  useCount: number;
}

export interface SelectionPreset extends PresetMetadata {
  name: string;
  cpIds: string[];
}

export interface ViewPreset extends PresetMetadata {
  name: string;
  filter: SnapshotFilter;
  query: string;
  sortState: SnapshotSortState;
}

export interface WorkspacePreset extends PresetMetadata {
  name: string;
  cpIds: string[];
  filter: SnapshotFilter;
  query: string;
  sortState: SnapshotSortState;
}

export interface PresetInsightEntry {
  kind: 'selection' | 'view' | 'workspace';
  name: string;
  meta: PresetMetadata;
  detail: string;
}

export interface EditingPresetState {
  kind: 'selection' | 'view' | 'workspace';
  originalName: string;
  draftName: string;
}