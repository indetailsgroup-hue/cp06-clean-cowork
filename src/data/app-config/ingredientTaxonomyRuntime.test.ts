import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyIngredientTaxonomyReleaseSource,
  ensureIngredientTaxonomyRuntimeSource,
  getIngredientTaxonomyDefinitions,
  getIngredientTaxonomyRuntimeSource,
  refreshIngredientTaxonomyRuntimeSource,
  resetIngredientTaxonomyRuntimeSource,
} from './ingredientTaxonomyRuntime';
import {
  buildFallbackIngredientTaxonomyBundle,
  type IngredientTaxonomyReleaseClient,
  type IngredientTaxonomyReleaseRow,
} from './ingredientTaxonomyReleases';

function createReleaseClient(
  maybeSingle: () => Promise<{ data: IngredientTaxonomyReleaseRow | null; error: { message: string } | null }>,
): IngredientTaxonomyReleaseClient {
  const query = {
    select() {
      return query;
    },
    eq() {
      return query;
    },
    maybeSingle,
  };

  return {
    from() {
      return query;
    },
  };
}

describe('ingredientTaxonomyRuntime', () => {
  beforeEach(() => {
    resetIngredientTaxonomyRuntimeSource();
  });

  afterEach(() => {
    resetIngredientTaxonomyRuntimeSource();
  });

  it('hydrates and caches the active runtime taxonomy release source', async () => {
    const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
    const releasedBundle = {
      ...fallbackBundle,
      taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
        definition.specificTypeCode === 'chilled_chicken_parts'
          ? {
            ...definition,
            mainCategoryLabel: 'Runtime Cache Poultry',
          }
          : definition
      )),
    };
    const maybeSingle = vi.fn(async () => ({
      data: {
        id: 'ingredient-runtime-r1',
        released_at: '2026-04-09T00:00:00Z',
        bundle_snapshot: releasedBundle,
      },
      error: null,
    }));
    const client = createReleaseClient(maybeSingle);

    const firstSource = await ensureIngredientTaxonomyRuntimeSource(client);
    const secondSource = await ensureIngredientTaxonomyRuntimeSource(client);

    expect(firstSource.status).toBe('release-projection');
    expect(secondSource.projectionId).toBe('ingredient-runtime-r1');
    expect(getIngredientTaxonomyRuntimeSource().projectionId).toBe('ingredient-runtime-r1');
    expect(getIngredientTaxonomyDefinitions().find((definition) => definition.specificTypeCode === 'chilled_chicken_parts')).toMatchObject({
      mainCategoryLabel: 'Runtime Cache Poultry',
    });
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });

  it('refreshes an already hydrated runtime source when a newer release projection becomes active', async () => {
    const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
    const maybeSingle = vi.fn()
      .mockResolvedValueOnce({
        data: {
          id: 'ingredient-runtime-r1',
          released_at: '2026-04-09T00:00:00Z',
          bundle_snapshot: {
            ...fallbackBundle,
            taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
              definition.specificTypeCode === 'chilled_chicken_parts'
                ? {
                  ...definition,
                  mainCategoryLabel: 'Projection R1 Poultry',
                }
                : definition
            )),
          },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'ingredient-runtime-r2',
          released_at: '2026-04-09T05:00:00Z',
          bundle_snapshot: {
            ...fallbackBundle,
            taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
              definition.specificTypeCode === 'chilled_chicken_parts'
                ? {
                  ...definition,
                  mainCategoryLabel: 'Projection R2 Poultry',
                }
                : definition
            )),
          },
        },
        error: null,
      });
    const client = createReleaseClient(maybeSingle);

    const firstSource = await ensureIngredientTaxonomyRuntimeSource(client);
    const refreshedSource = await refreshIngredientTaxonomyRuntimeSource(client);

    expect(firstSource.projectionId).toBe('ingredient-runtime-r1');
    expect(refreshedSource.projectionId).toBe('ingredient-runtime-r2');
    expect(getIngredientTaxonomyRuntimeSource().projectionId).toBe('ingredient-runtime-r2');
    expect(getIngredientTaxonomyDefinitions().find((definition) => definition.specificTypeCode === 'chilled_chicken_parts')).toMatchObject({
      mainCategoryLabel: 'Projection R2 Poultry',
    });
    expect(maybeSingle).toHaveBeenCalledTimes(2);
  });

  it('retries hydration after a transient Supabase error instead of caching the fallback for the whole session', async () => {
    const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
    const maybeSingle = vi.fn()
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'temporary outage' },
      })
      .mockResolvedValueOnce({
        data: {
          id: 'ingredient-runtime-r1',
          released_at: '2026-04-09T06:00:00Z',
          bundle_snapshot: {
            ...fallbackBundle,
            taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
              definition.specificTypeCode === 'chilled_chicken_parts'
                ? {
                  ...definition,
                  mainCategoryLabel: 'Recovered Poultry',
                }
                : definition
            )),
          },
        },
        error: null,
      });
    const client = createReleaseClient(maybeSingle);

    const firstSource = await ensureIngredientTaxonomyRuntimeSource(client);
    const secondSource = await ensureIngredientTaxonomyRuntimeSource(client);

    expect(firstSource.status).toBe('supabase-error');
    expect(secondSource.status).toBe('release-projection');
    expect(secondSource.projectionId).toBe('ingredient-runtime-r1');
    expect(getIngredientTaxonomyRuntimeSource().projectionId).toBe('ingredient-runtime-r1');
    expect(getIngredientTaxonomyDefinitions().find((definition) => definition.specificTypeCode === 'chilled_chicken_parts')).toMatchObject({
      mainCategoryLabel: 'Recovered Poultry',
    });
    expect(maybeSingle).toHaveBeenCalledTimes(2);
  });

  it('rechecks a cached no-active-release fallback after the retry window and adopts a newly active release', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-09T06:00:00Z'));

    try {
      const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
      const maybeSingle = vi.fn()
        .mockResolvedValueOnce({
          data: null,
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            id: 'ingredient-runtime-r3',
            released_at: '2026-04-09T06:01:00Z',
            bundle_snapshot: {
              ...fallbackBundle,
              taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
                definition.specificTypeCode === 'chilled_chicken_parts'
                  ? {
                    ...definition,
                    mainCategoryLabel: 'Activated Poultry',
                  }
                  : definition
              )),
            },
          },
          error: null,
        });
      const client = createReleaseClient(maybeSingle);

      const firstSource = await ensureIngredientTaxonomyRuntimeSource(client);
      const cachedSource = await ensureIngredientTaxonomyRuntimeSource(client);

      expect(firstSource.status).toBe('local-fallback');
      expect(firstSource.detail).toBe('no-active-release');
      expect(cachedSource.detail).toBe('no-active-release');
      expect(maybeSingle).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(60_000);

      const refreshedSource = await ensureIngredientTaxonomyRuntimeSource(client);

      expect(refreshedSource.status).toBe('release-projection');
      expect(refreshedSource.projectionId).toBe('ingredient-runtime-r3');
      expect(getIngredientTaxonomyDefinitions().find((definition) => definition.specificTypeCode === 'chilled_chicken_parts')).toMatchObject({
        mainCategoryLabel: 'Activated Poultry',
      });
      expect(maybeSingle).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rechecks a cached invalid-release fallback after the retry window and adopts a repaired release', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-09T07:00:00Z'));

    try {
      const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
      const maybeSingle = vi.fn()
        .mockResolvedValueOnce({
          data: {
            id: 'ingredient-runtime-invalid',
            released_at: '2026-04-09T07:00:00Z',
            bundle_snapshot: { invalid: true },
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            id: 'ingredient-runtime-r4',
            released_at: '2026-04-09T07:01:00Z',
            bundle_snapshot: {
              ...fallbackBundle,
              taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
                definition.specificTypeCode === 'chilled_chicken_parts'
                  ? {
                    ...definition,
                    mainCategoryLabel: 'Recovered Invalid Projection Poultry',
                  }
                  : definition
              )),
            },
          },
          error: null,
        });
      const client = createReleaseClient(maybeSingle);

      const firstSource = await ensureIngredientTaxonomyRuntimeSource(client);
      const cachedSource = await ensureIngredientTaxonomyRuntimeSource(client);

      expect(firstSource.status).toBe('local-fallback');
      expect(firstSource.detail).toBe('invalid-bundle-snapshot');
      expect(cachedSource.detail).toBe('invalid-bundle-snapshot');
      expect(maybeSingle).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(60_000);

      const refreshedSource = await ensureIngredientTaxonomyRuntimeSource(client);

      expect(refreshedSource.status).toBe('release-projection');
      expect(refreshedSource.projectionId).toBe('ingredient-runtime-r4');
      expect(getIngredientTaxonomyDefinitions().find((definition) => definition.specificTypeCode === 'chilled_chicken_parts')).toMatchObject({
        mainCategoryLabel: 'Recovered Invalid Projection Poultry',
      });
      expect(maybeSingle).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores stale hydration results after a newer runtime source is applied manually', async () => {
    const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
    let resolveMaybeSingle: ((value: {
      data: IngredientTaxonomyReleaseRow | null;
      error: { message: string } | null;
    }) => void) | null = null;

    const client = createReleaseClient(() => new Promise((resolve) => {
      resolveMaybeSingle = resolve;
    }));

    const pendingHydration = ensureIngredientTaxonomyRuntimeSource(client);

    applyIngredientTaxonomyReleaseSource({
      status: 'release-projection',
      bundle: {
        ...fallbackBundle,
        taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
          definition.specificTypeCode === 'chilled_chicken_parts'
            ? {
              ...definition,
              mainCategoryLabel: 'Pinned Poultry',
            }
            : definition
        )),
      },
      projectionId: 'ingredient-runtime-pinned',
      releasedAt: '2026-04-09T04:00:00Z',
      detail: 'manual-override',
    });

    resolveMaybeSingle?.({
      data: {
        id: 'ingredient-runtime-stale',
        released_at: '2026-04-09T05:00:00Z',
        bundle_snapshot: {
          ...fallbackBundle,
          taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
            definition.specificTypeCode === 'chilled_chicken_parts'
              ? {
                ...definition,
                mainCategoryLabel: 'Stale Poultry',
              }
              : definition
          )),
        },
      },
      error: null,
    });

    const resolvedSource = await pendingHydration;

    expect(resolvedSource.projectionId).toBe('ingredient-runtime-pinned');
    expect(getIngredientTaxonomyRuntimeSource().projectionId).toBe('ingredient-runtime-pinned');
    expect(getIngredientTaxonomyDefinitions().find((definition) => definition.specificTypeCode === 'chilled_chicken_parts')).toMatchObject({
      mainCategoryLabel: 'Pinned Poultry',
    });
  });
});