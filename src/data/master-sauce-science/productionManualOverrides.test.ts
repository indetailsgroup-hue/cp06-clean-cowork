import { describe, expect, it } from 'vitest';
import {
  loadProductionManualBundle,
  loadProductionManualOverrideMap,
  persistProductionManualBundle,
  PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY,
  type ProductionManualBundle,
} from './productionManualOverrides';

const fallbackBundle: ProductionManualBundle = {
  principles: [
    {
      id: 'fallback-principle',
      title: 'Fallback Principle',
      summary: 'Fallback summary',
      details: ['Fallback detail'],
    },
  ],
  modules: [
    {
      id: 'fallback-module',
      code: 'CP-X',
      title: 'Fallback Module',
      linkedPasteIds: ['CP-X'],
      keyCompounds: ['Fallback'],
      mechanism: 'Fallback mechanism',
    },
  ],
  branchMenus: [],
};

describe('productionManualOverrides', () => {
  it('loads the fallback bundle when no override exists and persists edited bundles to localStorage', () => {
    window.localStorage.clear();

    const loadedFallback = loadProductionManualBundle('CP-X', fallbackBundle);
    expect(loadedFallback).toEqual(fallbackBundle);
    expect(loadedFallback).not.toBe(fallbackBundle);

    const editedBundle: ProductionManualBundle = {
      ...loadedFallback,
      principles: loadedFallback.principles.map((principle) => ({
        ...principle,
        summary: 'Edited summary',
      })),
    };

    persistProductionManualBundle('CP-X', editedBundle);

    expect(window.localStorage.getItem(PRODUCTION_MANUAL_OVERRIDE_STORAGE_KEY)).not.toBeNull();
    expect(loadProductionManualOverrideMap()).toMatchObject({
      'CP-X': {
        principles: [
          expect.objectContaining({ summary: 'Edited summary' }),
        ],
      },
    });

    const reloadedBundle = loadProductionManualBundle('CP-X', fallbackBundle);
    expect(reloadedBundle.principles[0]?.summary).toBe('Edited summary');
    expect(reloadedBundle).not.toBe(editedBundle);
  });

  it('merges a stored override with newer fallback documents instead of replacing the whole bundle', () => {
    window.localStorage.clear();

    persistProductionManualBundle('CP-X', {
      principles: [
        {
          id: 'fallback-principle',
          title: 'Fallback Principle',
          summary: 'Legacy edited summary',
          details: ['Legacy detail'],
        },
      ],
      modules: [
        {
          id: 'fallback-module',
          code: 'CP-X',
          title: 'Legacy Module Title',
          linkedPasteIds: ['CP-X'],
          keyCompounds: ['Legacy'],
          mechanism: 'Legacy mechanism',
        },
      ],
      branchMenus: [],
    });

    const mergedBundle = loadProductionManualBundle('CP-X', {
      principles: [
        ...fallbackBundle.principles,
        {
          id: 'new-principle',
          title: 'New Principle',
          summary: 'New summary',
          details: ['New detail'],
        },
      ],
      modules: [
        ...fallbackBundle.modules,
        {
          id: 'new-module',
          code: 'DOC-02',
          title: 'New Module',
          linkedPasteIds: ['CP-X'],
          keyCompounds: ['New'],
          mechanism: 'New mechanism',
        },
      ],
      branchMenus: [
        {
          id: 'new-branch-menu',
          name: 'New Branch Menu',
          pasteId: 'CP-X',
          assemblyWindow: '5 นาที',
          serviceGoal: 'Assemble only',
          finishStandard: 'Ready',
          packaging: 'Seal',
          components: [],
          quickRules: ['Rule'],
        },
      ],
    });

    expect(mergedBundle.principles).toEqual([
      expect.objectContaining({ id: 'fallback-principle', summary: 'Legacy edited summary' }),
      expect.objectContaining({ id: 'new-principle', summary: 'New summary' }),
    ]);
    expect(mergedBundle.modules).toEqual([
      expect.objectContaining({ id: 'fallback-module', title: 'Legacy Module Title' }),
      expect.objectContaining({ id: 'new-module', title: 'New Module' }),
    ]);
    expect(mergedBundle.branchMenus).toEqual([
      expect.objectContaining({ id: 'new-branch-menu', name: 'New Branch Menu' }),
    ]);
  });
});