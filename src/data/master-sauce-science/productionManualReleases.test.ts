import { describe, expect, it } from 'vitest';
import {
  buildFallbackProductionManualBundle,
  loadProductionManualReleaseSource,
  type ProductionManualReleaseClient,
  type ProductionManualReleaseRow,
} from './productionManualReleases';

function createReleaseClient(
  result: { data: ProductionManualReleaseRow | null; error: { message: string } | null },
): ProductionManualReleaseClient {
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

describe('productionManualReleases', () => {
  it('builds the fallback production manual bundle from local data', () => {
    const bundle = buildFallbackProductionManualBundle('CP-02');

    expect(bundle.principles.length).toBeGreaterThan(0);
    expect(bundle.modules.length).toBeGreaterThan(0);
    expect(bundle.branchMenus.length).toBeGreaterThan(0);
  });

  it('falls back to local data when Supabase is not configured', async () => {
    const result = await loadProductionManualReleaseSource('CP-02', null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(result.bundle.modules.length).toBeGreaterThan(0);
  });

  it('returns the active release bundle when Supabase has a valid production manual projection', async () => {
    const result = await loadProductionManualReleaseSource('CP-02', createReleaseClient({
      data: {
        id: 'projection-1',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: {
          principles: [
            { id: 'released-principle', title: 'Released Principle', summary: 'Released summary', details: ['Released detail'] },
          ],
          modules: [
            {
              id: 'released-module',
              code: 'DOC-REL',
              title: 'Released Module',
              linkedPasteIds: ['CP-02'],
              keyCompounds: ['Released'],
              mechanism: 'Released mechanism',
            },
          ],
          branchMenus: [],
        },
      },
      error: null,
    }));

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('projection-1');
    expect(result.bundle.principles[0]?.title).toBe('Released Principle');
  });

  it('falls back to local data when the release snapshot is invalid or the query errors', async () => {
    const invalidSnapshot = await loadProductionManualReleaseSource('CP-02', createReleaseClient({
      data: {
        id: 'projection-invalid',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: { hello: 'world' },
      },
      error: null,
    }));

    expect(invalidSnapshot.status).toBe('local-fallback');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadProductionManualReleaseSource('CP-02', createReleaseClient({
      data: null,
      error: { message: 'permission denied' },
    }));

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });
});