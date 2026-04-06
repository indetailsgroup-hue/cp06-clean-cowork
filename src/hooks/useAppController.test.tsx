import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { branchMenuItems, getTabTitle, menuItems } from '../data/navigation';
import { WORKSPACE_AUDIENCE_STORAGE_KEY } from '../data/workspaceAudience';
import { useAppController } from './useAppController';

const preloadAppTabMock = vi.fn();
const preloadAppDataCrudMock = vi.fn();
const scheduleAppTabPrefetchMock = vi.fn<(tabIds: string[], delayMs?: number) => () => void>(() => vi.fn());
const preloadAppRecordModalMock = vi.fn();
const scheduleAppRecordModalPrefetchMock = vi.fn<(delayMs?: number) => () => void>(() => vi.fn());

vi.mock('../utils/lazyTabs', () => ({
  preloadAppTab: (tabId: string) => preloadAppTabMock(tabId),
  scheduleAppTabPrefetch: (tabIds: string[], delayMs?: number) => (
    delayMs === undefined ? scheduleAppTabPrefetchMock(tabIds) : scheduleAppTabPrefetchMock(tabIds, delayMs)
  ),
}));

vi.mock('../utils/lazyCrud', () => ({
  preloadAppDataCrud: (...args: unknown[]) => preloadAppDataCrudMock(...args),
}));

vi.mock('../utils/lazyUi', () => ({
  preloadAppRecordModal: () => preloadAppRecordModalMock(),
  scheduleAppRecordModalPrefetch: (delayMs?: number) => (
    delayMs === undefined ? scheduleAppRecordModalPrefetchMock() : scheduleAppRecordModalPrefetchMock(delayMs)
  ),
}));

describe('useAppController', () => {
  beforeEach(() => {
    window.localStorage.clear();
    preloadAppTabMock.mockReset();
    preloadAppDataCrudMock.mockReset();
    scheduleAppTabPrefetchMock.mockClear();
    preloadAppRecordModalMock.mockReset();
    scheduleAppRecordModalPrefetchMock.mockClear();
  });

  it('builds default dashboard shell props from the current app state', () => {
    const { result } = renderHook(() => useAppController());

    expect(result.current.activeTab).toBe('dashboard');
    expect(result.current.sidebarProps.menuItems).toEqual(menuItems);
    expect(result.current.sidebarProps.activeTab).toBe('dashboard');
    expect(result.current.sidebarProps.onPrefetchTab).toBeDefined();
    expect(result.current.headerProps.title).toBe(getTabTitle('dashboard'));
    expect(result.current.headerProps.workspaceAudience).toBe('central');
    expect(result.current.headerProps.workspaceAudienceLabel).toBe('ครัวกลาง');
    expect(result.current.headerProps.canCreateRecord).toBe(false);
    expect(result.current.headerProps.onPrefetchCreateModal).toBeDefined();
    expect(result.current.supplierSyncNoticeProps.status).toEqual({ type: 'idle', message: '' });
    expect(result.current.appContentProps.view.activeTab).toBe('dashboard');
    expect(result.current.appContentProps.view.workspaceAudience).toBe('central');
    expect(result.current.modalProps.activeTab).toBe('dashboard');
    expect(scheduleAppTabPrefetchMock).toHaveBeenCalledWith(['menu', 'master_sauce', 'ai_sop', 'lab_analysis', 'reports']);
    expect(scheduleAppRecordModalPrefetchMock).not.toHaveBeenCalled();
  });

  it('updates tab-dependent props and forwards modal handlers from the composed hooks', () => {
    const { result } = renderHook(() => useAppController());

    act(() => {
      result.current.headerProps.onWorkspaceAudienceChange('branch');
    });

    expect(result.current.activeTab).toBe('master_sauce');
    expect(result.current.sidebarProps.menuItems).toEqual(branchMenuItems);
    expect(result.current.sidebarProps.activeTab).toBe('master_sauce');
    expect(result.current.headerProps.workspaceAudience).toBe('branch');
    expect(result.current.headerProps.workspaceAudienceLabel).toBe('ครัวสาขา');
    expect(result.current.headerProps.title).toBe(getTabTitle('master_sauce'));
    expect(result.current.headerProps.canCreateRecord).toBe(false);
    expect(result.current.appContentProps.view.workspaceAudience).toBe('branch');
    expect(result.current.appContentProps.view.activeTab).toBe('master_sauce');
    expect(result.current.modalProps.activeTab).toBe('master_sauce');
    expect(result.current.modalProps.isOpen).toBe(false);
    expect(window.localStorage.getItem(WORKSPACE_AUDIENCE_STORAGE_KEY)).toBe('branch');
    expect(scheduleAppTabPrefetchMock).toHaveBeenLastCalledWith(['master_sauce']);

    act(() => {
      result.current.sidebarProps.onSelectTab('inventory');
    });

    expect(result.current.activeTab).toBe('master_sauce');

    act(() => {
      result.current.sidebarProps.onPrefetchTab?.('inventory');
    });

    expect(preloadAppTabMock).not.toHaveBeenCalledWith('inventory');

    act(() => {
      result.current.headerProps.onWorkspaceAudienceChange('central');
    });

    expect(result.current.headerProps.workspaceAudience).toBe('central');
    expect(result.current.headerProps.workspaceAudienceLabel).toBe('ครัวกลาง');
    expect(result.current.sidebarProps.menuItems).toEqual(menuItems);
    expect(scheduleAppTabPrefetchMock).toHaveBeenLastCalledWith(['menu', 'master_sauce', 'ai_sop', 'lab_analysis', 'reports']);

    act(() => {
      result.current.sidebarProps.onSelectTab('inventory');
    });

    expect(result.current.activeTab).toBe('inventory');
    expect(result.current.headerProps.title).toBe(getTabTitle('inventory'));
    expect(result.current.headerProps.canCreateRecord).toBe(true);
    expect(result.current.appContentProps.view.activeTab).toBe('inventory');
    expect(result.current.modalProps.activeTab).toBe('inventory');
    expect(scheduleAppRecordModalPrefetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.headerProps.onOpenCreateModal();
    });

    expect(result.current.modalProps.isOpen).toBe(true);
    expect(preloadAppRecordModalMock).toHaveBeenCalledTimes(1);
    expect(preloadAppDataCrudMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.modalProps.onClose();
    });

    expect(result.current.modalProps.isOpen).toBe(false);

    act(() => {
      result.current.sidebarProps.onPrefetchTab?.('master_sauce');
    });

    expect(preloadAppTabMock).toHaveBeenCalledWith('master_sauce');

    act(() => {
      result.current.headerProps.onPrefetchCreateModal?.();
    });

    expect(preloadAppRecordModalMock).toHaveBeenCalledTimes(2);
    expect(preloadAppDataCrudMock).toHaveBeenCalledTimes(2);
  });
});