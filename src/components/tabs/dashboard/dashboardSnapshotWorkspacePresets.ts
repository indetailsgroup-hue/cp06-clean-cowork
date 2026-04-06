import type { DashboardPortfolioStatus } from './dashboardPortfolioSnapshot';

export type DashboardSnapshotFilter = 'all' | DashboardPortfolioStatus;
export type DashboardSnapshotSort = 'risk' | 'gp-asc' | 'gp-desc' | 'name';

export interface DashboardSnapshotWorkspacePreset {
  id: string;
  name: string;
  filter: DashboardSnapshotFilter;
  sort: DashboardSnapshotSort;
  query: string;
  selectedRowIds: string[];
  pinned: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export const DASHBOARD_SNAPSHOT_WORKSPACE_PRESETS_KEY = 'thai-curry-dashboard-portfolio-workspace-presets';

const MAX_PRESETS = 12;

function createPresetId() {
  return `dsp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSelectedIds(value: unknown) {
  if (!Array.isArray(value)) return [];

  return Array.from(new Set(
    value
      .map((item) => String(item || '').trim())
      .filter(Boolean),
  ));
}

function isSnapshotFilter(value: string): value is DashboardSnapshotFilter {
  return ['all', 'passing', 'at-risk', 'missing-recipe'].includes(value);
}

function isSnapshotSort(value: string): value is DashboardSnapshotSort {
  return ['risk', 'gp-asc', 'gp-desc', 'name'].includes(value);
}

function normalizePreset(value: unknown): DashboardSnapshotWorkspacePreset | null {
  if (!value || typeof value !== 'object') return null;

  const record = value as Record<string, unknown>;
  const name = String(record.name || '').trim();
  const filter = String(record.filter || 'all');
  const sort = String(record.sort || 'risk');
  const createdAt = String(record.createdAt || '');
  const updatedAt = String(record.updatedAt || createdAt || '');

  if (!name || !isSnapshotFilter(filter) || !isSnapshotSort(sort)) {
    return null;
  }

  return {
    id: String(record.id || createPresetId()),
    name,
    filter,
    sort,
    query: String(record.query || ''),
    selectedRowIds: normalizeSelectedIds(record.selectedRowIds),
    pinned: Boolean(record.pinned),
    usageCount: Number(record.usageCount || 0) || 0,
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: updatedAt || new Date().toISOString(),
  };
}

function sortPresets(presets: DashboardSnapshotWorkspacePreset[]) {
  return [...presets]
    .sort((left, right) => {
      if (left.pinned !== right.pinned) {
        return Number(right.pinned) - Number(left.pinned);
      }

      const timeDelta = new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
      if (timeDelta !== 0) {
        return timeDelta;
      }

      return left.name.localeCompare(right.name, 'th');
    })
    .slice(0, MAX_PRESETS);
}

export function getDashboardSnapshotFilterLabel(filter: DashboardSnapshotFilter) {
  switch (filter) {
    case 'passing':
      return 'ผ่านเกณฑ์';
    case 'at-risk':
      return 'ต่ำกว่า 62%';
    case 'missing-recipe':
      return 'ยังไม่เชื่อมสูตร';
    default:
      return 'ทั้งหมด';
  }
}

export function loadDashboardSnapshotWorkspacePresets() {
  if (typeof window === 'undefined') {
    return [] as DashboardSnapshotWorkspacePreset[];
  }

  const storedValue = window.localStorage.getItem(DASHBOARD_SNAPSHOT_WORKSPACE_PRESETS_KEY);
  if (!storedValue) {
    return [] as DashboardSnapshotWorkspacePreset[];
  }

  try {
    const parsed = JSON.parse(storedValue) as unknown;
    if (!Array.isArray(parsed)) {
      return [] as DashboardSnapshotWorkspacePreset[];
    }

    return sortPresets(
      parsed
        .map((preset) => normalizePreset(preset))
        .filter((preset): preset is DashboardSnapshotWorkspacePreset => preset !== null),
    );
  } catch {
    return [] as DashboardSnapshotWorkspacePreset[];
  }
}

export function persistDashboardSnapshotWorkspacePresets(presets: DashboardSnapshotWorkspacePreset[]) {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(
      DASHBOARD_SNAPSHOT_WORKSPACE_PRESETS_KEY,
      JSON.stringify(sortPresets(presets)),
    );
  }
}

export function upsertDashboardSnapshotWorkspacePreset(
  presets: DashboardSnapshotWorkspacePreset[],
  value: Pick<DashboardSnapshotWorkspacePreset, 'name' | 'filter' | 'sort' | 'query' | 'selectedRowIds'>,
) {
  const now = new Date().toISOString();
  const normalizedName = value.name.trim().toLowerCase();
  const existingPreset = presets.find((preset) => preset.name.trim().toLowerCase() === normalizedName);

  if (existingPreset) {
    return sortPresets(presets.map((preset) => (
      preset.id === existingPreset.id
        ? {
            ...preset,
            name: value.name.trim(),
            filter: value.filter,
            sort: value.sort,
            query: value.query,
            selectedRowIds: normalizeSelectedIds(value.selectedRowIds),
            updatedAt: now,
          }
        : preset
    )));
  }

  return sortPresets([
    {
      id: createPresetId(),
      name: value.name.trim(),
      filter: value.filter,
      sort: value.sort,
      query: value.query,
      selectedRowIds: normalizeSelectedIds(value.selectedRowIds),
      pinned: false,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    },
    ...presets,
  ]);
}

export function togglePinDashboardSnapshotWorkspacePreset(
  presets: DashboardSnapshotWorkspacePreset[],
  presetId: string,
) {
  return sortPresets(presets.map((preset) => (
    preset.id === presetId
      ? { ...preset, pinned: !preset.pinned, updatedAt: new Date().toISOString() }
      : preset
  )));
}

export function markDashboardSnapshotWorkspacePresetUsed(
  presets: DashboardSnapshotWorkspacePreset[],
  presetId: string,
) {
  return sortPresets(presets.map((preset) => (
    preset.id === presetId
      ? { ...preset, usageCount: preset.usageCount + 1, updatedAt: new Date().toISOString() }
      : preset
  )));
}

export function deleteDashboardSnapshotWorkspacePreset(
  presets: DashboardSnapshotWorkspacePreset[],
  presetId: string,
) {
  return sortPresets(presets.filter((preset) => preset.id !== presetId));
}