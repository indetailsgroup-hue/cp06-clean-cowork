import type {
  SnapshotFilter,
  SnapshotSortState,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

export function isSnapshotFilter(value: unknown): value is SnapshotFilter {
  return value === 'all' || value === 'ready' || value === 'missing' || value === 'risk';
}

export function isSnapshotSortState(value: unknown): value is SnapshotSortState {
  if (!isRecord(value)) {
    return false;
  }

  return (value.key === 'cpId'
    || value.key === 'calculatedGp'
    || value.key === 'approvalStatus'
    || value.key === 'latestActivityAt')
    && (value.direction === 'asc' || value.direction === 'desc');
}

export function isWorkspacePreset(value: unknown): value is WorkspacePreset {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<WorkspacePreset>;
  return typeof candidate.name === 'string'
    && Array.isArray(candidate.cpIds)
    && isSnapshotFilter(candidate.filter)
    && typeof candidate.query === 'string'
    && isSnapshotSortState(candidate.sortState)
    && typeof candidate.createdAt === 'string'
    && (typeof candidate.lastUsedAt === 'string' || candidate.lastUsedAt === null)
    && (typeof candidate.actorName === 'string' || candidate.actorName === null)
    && typeof candidate.pinned === 'boolean'
    && typeof candidate.useCount === 'number';
}