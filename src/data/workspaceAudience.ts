export type WorkspaceAudience = 'central' | 'branch';

export const WORKSPACE_AUDIENCE_STORAGE_KEY = 'thai-curry-workspace-audience';

export function isWorkspaceAudience(value: string): value is WorkspaceAudience {
  return value === 'central' || value === 'branch';
}

export function loadWorkspaceAudience(): WorkspaceAudience {
  if (typeof window === 'undefined') {
    return 'central';
  }

  const storedValue = window.localStorage.getItem(WORKSPACE_AUDIENCE_STORAGE_KEY);
  return storedValue && isWorkspaceAudience(storedValue) ? storedValue : 'central';
}

export function persistWorkspaceAudience(audience: WorkspaceAudience) {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(WORKSPACE_AUDIENCE_STORAGE_KEY, audience);
  }
}

export function getWorkspaceAudienceLabel(audience: WorkspaceAudience) {
  return audience === 'branch' ? 'ครัวสาขา' : 'ครัวกลาง';
}