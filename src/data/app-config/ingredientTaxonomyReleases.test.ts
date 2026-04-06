import { describe, expect, it } from 'vitest';
import type { TaxonomyFrameworkRow } from '../../types';
import {
  buildFallbackIngredientTaxonomyBundle,
  loadIngredientTaxonomyReleaseSource,
  type IngredientTaxonomyReleaseClient,
  type IngredientTaxonomyReleaseRow,
} from './ingredientTaxonomyReleases';

function createReleaseClient(
  result: { data: IngredientTaxonomyReleaseRow | null; error: { message: string } | null },
): IngredientTaxonomyReleaseClient {
  const query = {
    select() {
      return query;
    },
    eq() {
      return query;
    },
    async maybeSingle() {
      return result;
    },
  };

  return {
    from() {
      return query;
    },
  };
}

const fallbackTaxonomyFramework: TaxonomyFrameworkRow[] = [
  {
    storage: 'แช่เย็น',
    main: 'เนื้อสัตว์',
    subs: ['ไก่'],
    examples: ['อกไก่'],
  },
  {
    storage: 'อุณหภูมิห้อง',
    main: 'เครื่องปรุง',
    subs: ['ซอส'],
    examples: ['น้ำปลา'],
  },
];

const fallbackIntegrationRoadmap = [
  'Map storage classes',
  'Link codes to ERP',
];

describe('ingredientTaxonomyReleases', () => {
  it('builds the fallback taxonomy bundle from local reference data', () => {
    const bundle = buildFallbackIngredientTaxonomyBundle(fallbackTaxonomyFramework, fallbackIntegrationRoadmap);

    expect(bundle.taxonomyFramework).toHaveLength(2);
    expect(bundle.taxonomyFramework[0]).toMatchObject({ storage: 'แช่เย็น', main: 'เนื้อสัตว์' });
    expect(bundle.integrationRoadmap).toEqual(['Map storage classes', 'Link codes to ERP']);
  });

  it('falls back to local taxonomy data when Supabase is not configured', async () => {
    const result = await loadIngredientTaxonomyReleaseSource(fallbackTaxonomyFramework, fallbackIntegrationRoadmap, null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(result.bundle.taxonomyFramework).toHaveLength(2);
  });

  it('returns the active release bundle when Supabase has a valid taxonomy projection', async () => {
    const result = await loadIngredientTaxonomyReleaseSource(
      fallbackTaxonomyFramework,
      fallbackIntegrationRoadmap,
      createReleaseClient({
        data: {
          id: 'ingredient-taxonomy-r1',
          released_at: '2026-04-05T00:00:00Z',
          bundle_snapshot: {
            taxonomyFramework: [
              {
                storage: 'Released Storage',
                main: 'Released Main',
                subs: ['Released Sub'],
                examples: ['Released Example'],
              },
            ],
            integrationRoadmap: ['Released Roadmap'],
          },
        },
        error: null,
      }),
    );

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('ingredient-taxonomy-r1');
    expect(result.bundle.taxonomyFramework[0]).toMatchObject({ storage: 'Released Storage', main: 'Released Main' });
    expect(result.bundle.integrationRoadmap).toEqual(['Released Roadmap']);
  });

  it('falls back to local taxonomy data when the snapshot is invalid or the query errors', async () => {
    const invalidSnapshot = await loadIngredientTaxonomyReleaseSource(
      fallbackTaxonomyFramework,
      fallbackIntegrationRoadmap,
      createReleaseClient({
        data: {
          id: 'ingredient-taxonomy-invalid',
          released_at: '2026-04-05T00:00:00Z',
          bundle_snapshot: { hello: 'world' },
        },
        error: null,
      }),
    );

    expect(invalidSnapshot.status).toBe('local-fallback');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadIngredientTaxonomyReleaseSource(
      fallbackTaxonomyFramework,
      fallbackIntegrationRoadmap,
      createReleaseClient({
        data: null,
        error: { message: 'permission denied' },
      }),
    );

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });
});