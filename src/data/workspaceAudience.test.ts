import { describe, expect, it } from 'vitest';
import {
  WORKSPACE_AUDIENCE_STORAGE_KEY,
  loadWorkspaceAudience,
  persistWorkspaceAudience,
} from './workspaceAudience';

describe('workspaceAudience', () => {
  it('loads and persists the workspace audience in localStorage', () => {
    window.localStorage.clear();

    expect(loadWorkspaceAudience()).toBe('central');

    persistWorkspaceAudience('branch');

    expect(window.localStorage.getItem(WORKSPACE_AUDIENCE_STORAGE_KEY)).toBe('branch');
    expect(loadWorkspaceAudience()).toBe('branch');
  });
});