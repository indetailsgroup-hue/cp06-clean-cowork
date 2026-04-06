import { describe, expect, it } from 'vitest';
import { ASSEMBLY_PHASES } from './assemblyData';
import { CP_DATABASE } from './curryPasteData';
import { CHILI_SPECIES, SWEETENERS } from './ingredientReferenceData';
import {
  buildFallbackMasterSauceReferenceBundle,
  loadMasterSauceReferenceReleaseSource,
  type MasterSauceReferenceReleaseClient,
  type MasterSauceReferenceReleaseRow,
} from './referenceReleases';

function createReleaseClient(
  result: { data: MasterSauceReferenceReleaseRow | null; error: { message: string } | null },
): MasterSauceReferenceReleaseClient {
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

const fallbackBundle = {
  cpDatabase: {
    'CP-01': CP_DATABASE['CP-01'],
  },
  assemblyPhases: [ASSEMBLY_PHASES[0], ASSEMBLY_PHASES[1]],
  sweeteners: [SWEETENERS[0]],
  chiliSpecies: [CHILI_SPECIES[0]],
};

describe('referenceReleases', () => {
  it('builds the fallback bundle from local Master Sauce reference data', () => {
    const bundle = buildFallbackMasterSauceReferenceBundle(fallbackBundle);

    expect(Object.keys(bundle.cpDatabase)).toEqual(['CP-01']);
    expect(bundle.assemblyPhases).toHaveLength(2);
    expect(bundle.sweeteners[0].name).toBe('น้ำตาลมะพร้าวแม่กลอง');
    expect(bundle.chiliSpecies[0].name).toBe('พริกขี้หนูสวน');
  });

  it('falls back to local data when Supabase is not configured', async () => {
    const result = await loadMasterSauceReferenceReleaseSource(fallbackBundle, null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(Object.keys(result.bundle.cpDatabase)).toEqual(['CP-01']);
  });

  it('returns the active release bundle when Supabase has a valid Master Sauce projection', async () => {
    const result = await loadMasterSauceReferenceReleaseSource(fallbackBundle, createReleaseClient({
      data: {
        id: 'master-sauce-reference-1',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: {
          cpDatabase: {
            'CP-06': CP_DATABASE['CP-06'],
          },
          assemblyPhases: [ASSEMBLY_PHASES[2]],
          sweeteners: [SWEETENERS[2]],
          chiliSpecies: [CHILI_SPECIES[2]],
        },
      },
      error: null,
    }));

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('master-sauce-reference-1');
    expect(Object.keys(result.bundle.cpDatabase)).toEqual(['CP-06']);
    expect(result.bundle.sweeteners[0].name).toBe('น้ำตาลจาก (Nipah)');
  });

  it('falls back to local data when the snapshot is invalid or the query errors', async () => {
    const invalidSnapshot = await loadMasterSauceReferenceReleaseSource(fallbackBundle, createReleaseClient({
      data: {
        id: 'master-sauce-invalid',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: { hello: 'world' },
      },
      error: null,
    }));

    expect(invalidSnapshot.status).toBe('local-fallback');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadMasterSauceReferenceReleaseSource(fallbackBundle, createReleaseClient({
      data: null,
      error: { message: 'permission denied' },
    }));

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });
});