import type {
  PresetMetadata,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import {
  isSnapshotFilter,
  isSnapshotSortState,
  isWorkspacePreset,
} from './pricingSnapshotPresetValidationUtils';

export function normalizePresetMetadata(value: Record<string, unknown>, fallbackActorName?: string): PresetMetadata {
  const now = new Date().toISOString();

  return {
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : now,
    lastUsedAt: typeof value.lastUsedAt === 'string' ? value.lastUsedAt : null,
    actorName: typeof value.actorName === 'string'
      ? value.actorName
      : fallbackActorName && fallbackActorName.trim().length > 0
        ? fallbackActorName.trim()
        : null,
    pinned: value.pinned === true,
    useCount: typeof value.useCount === 'number' && Number.isFinite(value.useCount) ? value.useCount : 0,
  };
}

export function normalizeSelectionPreset(value: unknown, fallbackActorName?: string): SelectionPreset | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const record = value as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name : null;
  const cpIds = Array.isArray(record.cpIds)
    ? Array.from(new Set(record.cpIds.filter((cpId: unknown): cpId is string => typeof cpId === 'string')))
    : null;

  if (!name || !cpIds) {
    return null;
  }

  return {
    name: name.trim(),
    cpIds,
    ...normalizePresetMetadata(record, fallbackActorName),
  };
}

export function normalizeViewPreset(value: unknown, fallbackActorName?: string): ViewPreset | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const record = value as Record<string, unknown>;

  if (typeof record.name !== 'string' || !isSnapshotFilter(record.filter) || typeof record.query !== 'string' || !isSnapshotSortState(record.sortState)) {
    return null;
  }

  return {
    name: record.name.trim(),
    filter: record.filter,
    query: record.query,
    sortState: record.sortState,
    ...normalizePresetMetadata(record, fallbackActorName),
  };
}

export function normalizeWorkspacePreset(value: unknown, fallbackActorName?: string): WorkspacePreset | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const record = value as Record<string, unknown>;

  if (typeof record.name !== 'string' || !Array.isArray(record.cpIds) || !isSnapshotFilter(record.filter) || typeof record.query !== 'string' || !isSnapshotSortState(record.sortState)) {
    return null;
  }

  const cpIds = Array.from(new Set(record.cpIds.filter((cpId: unknown): cpId is string => typeof cpId === 'string')));

  const normalizedPreset = {
    name: record.name.trim(),
    cpIds,
    filter: record.filter,
    query: record.query,
    sortState: record.sortState,
    ...normalizePresetMetadata(record, fallbackActorName),
  } satisfies WorkspacePreset;

  return isWorkspacePreset(normalizedPreset) ? normalizedPreset : null;
}