import type { Quadrant } from '../types/persona';

export const defaultQuadrant: Quadrant = 'reference_chat';

export const screenToQuadrant: Record<string, Quadrant> = {
  '/dashboard': 'chatgpt',
  '/protocols/triangle-test-cp06-citrate-v1': 'reference_chat',
  '/expert/persona': 'reference_chat',
  '/recipe/mirs': 'reference_chat',
  '/franchise/pilot': 'cowork',
};

export function resolveQuadrant(screenId: string): Quadrant {
  return screenToQuadrant[screenId] ?? defaultQuadrant;
}

export function resolvePersonaScreenId(pathname: string, activeTab: string): string {
  if (pathname && pathname !== '/') {
    return pathname;
  }

  if (activeTab === 'dashboard') {
    return '/dashboard';
  }

  if (activeTab === 'mirs') {
    return '/recipe/mirs';
  }

  return `/tab/${activeTab}`;
}