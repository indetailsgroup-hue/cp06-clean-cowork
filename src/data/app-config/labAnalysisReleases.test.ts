import { describe, expect, it } from 'vitest';
import type { YieldStandard } from '../../types';
import {
  buildFallbackLabAnalysisBundle,
  loadLabAnalysisReleaseSource,
  type LabAnalysisReleaseClient,
  type LabAnalysisReleaseRow,
} from './labAnalysisReleases';

function createReleaseClient(
  result: { data: LabAnalysisReleaseRow | null; error: { message: string } | null },
): LabAnalysisReleaseClient {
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

const fallbackYieldStandards: YieldStandard[] = [
  { id: 'Y-01', ingredient: 'อกไก่', process: 'Sous Vide', rawCost: 100, yieldPercent: 80 },
  { id: 'Y-02', ingredient: 'หมูสันนอก', process: 'Trim + Grill', rawCost: 120, yieldPercent: 75 },
];

describe('labAnalysisReleases', () => {
  it('builds the fallback lab-analysis bundle from local data', () => {
    const bundle = buildFallbackLabAnalysisBundle(fallbackYieldStandards);

    expect(bundle.yieldStandards).toHaveLength(2);
    expect(bundle.yieldStandards[0]).toMatchObject({ ingredient: 'อกไก่', rawCost: 100 });
  });

  it('falls back to local data when Supabase is not configured', async () => {
    const result = await loadLabAnalysisReleaseSource(fallbackYieldStandards, null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(result.bundle.yieldStandards).toHaveLength(2);
  });

  it('returns the active release bundle when Supabase has a valid lab-analysis projection', async () => {
    const result = await loadLabAnalysisReleaseSource(fallbackYieldStandards, createReleaseClient({
      data: {
        id: 'lab-projection-1',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: {
          yieldStandards: [
            { id: 'Y-REL', ingredient: 'กุ้ง', process: 'Sous Vide', rawCost: 220, yieldPercent: 92 },
          ],
        },
      },
      error: null,
    }));

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('lab-projection-1');
    expect(result.bundle.yieldStandards[0]).toMatchObject({ id: 'Y-REL', rawCost: 220, yieldPercent: 92 });
  });

  it('falls back to local data when the release snapshot is invalid or the query errors', async () => {
    const invalidSnapshot = await loadLabAnalysisReleaseSource(fallbackYieldStandards, createReleaseClient({
      data: {
        id: 'lab-invalid',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: { hello: 'world' },
      },
      error: null,
    }));

    expect(invalidSnapshot.status).toBe('local-fallback');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadLabAnalysisReleaseSource(fallbackYieldStandards, createReleaseClient({
      data: null,
      error: { message: 'permission denied' },
    }));

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });
});