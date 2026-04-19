/**
 * Unit tests for FEATURE_FLAGS + getCurryPaste() router.
 *
 * Covers:
 *  - Default-OFF posture of CP06_CITRATE_OVERLAY
 *  - Base <-> overlay swap when flag is toggled (async dynamic import)
 *  - Non-CP-06 passthrough (overlay must NOT affect other CPs)
 *  - Unknown CP id resolves to undefined without throwing
 *
 * Note: `getCurryPaste` is async because both curry-paste databases are
 * loaded via dynamic `import()` for code-splitting (experimental overlay
 * is NEVER fetched when flag is OFF).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadFeatureFlagsModule(flagValue?: string) {
  vi.resetModules();
  vi.stubEnv('VITE_CP06_CITRATE_OVERLAY', flagValue);

  const featureFlagsModule = await import('./featureFlags');
  const { CP_DATABASE } = await import('../data/master-sauce-science/curryPasteData');

  return {
    ...featureFlagsModule,
    CP_DATABASE,
  };
}

describe('FEATURE_FLAGS', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('1. CP06_CITRATE_OVERLAY defaults to false', async () => {
    const { FEATURE_FLAGS } = await loadFeatureFlagsModule(undefined);

    expect(FEATURE_FLAGS.CP06_CITRATE_OVERLAY).toBe(false);
  });

  describe('getCurryPaste() — CP-06 routing', () => {
    it('2. returns base CP_DATABASE["CP-06"] when flag OFF (no citrate ingredient)', async () => {
      const { CP_DATABASE, getCurryPaste } = await loadFeatureFlagsModule('false');
      const paste = await getCurryPaste('CP-06');

      expect(paste).toBeDefined();
      expect(paste).toBe(CP_DATABASE['CP-06']); // referential equality with base
      expect(paste?.name_en).toBe('Green Curry Paste');

      const hasCitrate = paste?.ingredients.some((ing) =>
        ing.name.includes('ไตรโซเดียมซิเตรต'),
      );
      expect(hasCitrate).toBe(false);
    });

    it('3. returns experimental overlay when flag ON (citrate 30 g present)', async () => {
      const { CP_DATABASE, getCurryPaste } = await loadFeatureFlagsModule('true');
      const paste = await getCurryPaste('CP-06');

      expect(paste).toBeDefined();
      expect(paste).not.toBe(CP_DATABASE['CP-06']); // distinct object — the overlay
      expect(paste?.name_en).toBe('Green Curry Paste (experimental)');

      const citrate = paste?.ingredients.find(
        (ing) => ing.name === 'ไตรโซเดียมซิเตรต (E331(iii))',
      );
      expect(citrate).toBeDefined();
      expect(citrate?.weight_g).toBe(30);
    });
  });

  describe('getCurryPaste() — passthrough & error handling', () => {
    it('4a. CP-01 returns base when flag OFF', async () => {
      const { CP_DATABASE, getCurryPaste } = await loadFeatureFlagsModule('false');
      const paste = await getCurryPaste('CP-01');
      expect(paste).toBe(CP_DATABASE['CP-01']);
    });

    it('4b. CP-01 still returns base even when flag ON (overlay only applies to CP-06)', async () => {
      const { CP_DATABASE, getCurryPaste } = await loadFeatureFlagsModule('true');
      const paste = await getCurryPaste('CP-01');
      expect(paste).toBe(CP_DATABASE['CP-01']);
    });

    it('5. INVALID-ID resolves to undefined without throwing (flag OFF)', async () => {
      const { getCurryPaste } = await loadFeatureFlagsModule('false');
      await expect(getCurryPaste('INVALID-ID')).resolves.toBeUndefined();
    });

    it('5b. INVALID-ID resolves to undefined without throwing (flag ON)', async () => {
      const { getCurryPaste } = await loadFeatureFlagsModule('true');
      await expect(getCurryPaste('INVALID-ID')).resolves.toBeUndefined();
    });
  });
});
