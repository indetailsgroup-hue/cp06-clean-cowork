import { beforeEach, describe, expect, it } from 'vitest';
import {
  DASHBOARD_SNAPSHOT_WORKSPACE_PRESETS_KEY,
  deleteDashboardSnapshotWorkspacePreset,
  loadDashboardSnapshotWorkspacePresets,
  markDashboardSnapshotWorkspacePresetUsed,
  persistDashboardSnapshotWorkspacePresets,
  togglePinDashboardSnapshotWorkspacePreset,
  upsertDashboardSnapshotWorkspacePreset,
} from './dashboardSnapshotWorkspacePresets';

describe('dashboardSnapshotWorkspacePresets', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('stores, loads, updates, pins, and deletes workspace presets in localStorage', () => {
    const presets = upsertDashboardSnapshotWorkspacePreset([], {
      name: 'เมนูเสี่ยงรอบเช้า',
      filter: 'at-risk',
      sort: 'gp-asc',
      query: 'แกง',
      selectedRowIds: ['MN-001', 'MN-002'],
    });

    persistDashboardSnapshotWorkspacePresets(presets);

    const loaded = loadDashboardSnapshotWorkspacePresets();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({
      name: 'เมนูเสี่ยงรอบเช้า',
      filter: 'at-risk',
      sort: 'gp-asc',
      query: 'แกง',
      selectedRowIds: ['MN-001', 'MN-002'],
      pinned: false,
      usageCount: 0,
    });

    const marked = markDashboardSnapshotWorkspacePresetUsed(loaded, loaded[0].id);
    const pinned = togglePinDashboardSnapshotWorkspacePreset(marked, loaded[0].id);
    const updated = upsertDashboardSnapshotWorkspacePreset(pinned, {
      name: 'เมนูเสี่ยงรอบเช้า',
      filter: 'missing-recipe',
      sort: 'name',
      query: '',
      selectedRowIds: ['MN-003'],
    });

    expect(updated[0]).toMatchObject({
      name: 'เมนูเสี่ยงรอบเช้า',
      filter: 'missing-recipe',
      sort: 'name',
      selectedRowIds: ['MN-003'],
      pinned: true,
      usageCount: 1,
    });

    const deleted = deleteDashboardSnapshotWorkspacePreset(updated, updated[0].id);
    persistDashboardSnapshotWorkspacePresets(deleted);

    expect(window.localStorage.getItem(DASHBOARD_SNAPSHOT_WORKSPACE_PRESETS_KEY)).toBe('[]');
    expect(loadDashboardSnapshotWorkspacePresets()).toEqual([]);
  });
});