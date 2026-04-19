/**
 * Unit tests for navigation menu — feature-flag gating of the CP-06 citrate
 * experimental sensory panel entry.
 *
 * Covers:
 *  - (a) FEATURE_FLAGS.CP06_CITRATE_OVERLAY defaults to false (env var unset in test).
 *  - (b) getMenuItemsForAudience('central') excludes sensory_panel_cp06 when flag OFF.
 *  - (c) getMenuItemsForAudience('central') includes sensory_panel_cp06 when flag ON.
 *  - Branch audience NEVER sees the experimental tab, regardless of the flag state.
 *
 * Tests isolate the env per case because Vitest loads `.env.local` for this
 * project, and local machine flag values must not affect deterministic results.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadNavigationModule(flagValue?: string) {
  vi.resetModules();
  vi.stubEnv('VITE_CP06_CITRATE_OVERLAY', flagValue);

  const [{ FEATURE_FLAGS }, navigationModule] = await Promise.all([
    import('../lib/featureFlags'),
    import('./navigation'),
  ]);

  return {
    FEATURE_FLAGS,
    ...navigationModule,
  };
}

describe('navigation — CP-06 citrate experimental tab gating', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('(a) CP06_CITRATE_OVERLAY defaults to false when VITE_CP06_CITRATE_OVERLAY env var is unset', async () => {
    const { FEATURE_FLAGS } = await loadNavigationModule(undefined);

    expect(FEATURE_FLAGS.CP06_CITRATE_OVERLAY).toBe(false);
  });

  it('(b) central menu excludes sensory_panel_cp06 when flag OFF', async () => {
    const {
      EXPERIMENTAL_SENSORY_PANEL_CP06_ID,
      getMenuItemsForAudience,
    } = await loadNavigationModule('false');

    const items = getMenuItemsForAudience('central');
    const ids = items.map((item) => item.id);

    expect(ids).not.toContain(EXPERIMENTAL_SENSORY_PANEL_CP06_ID);
    expect(ids).toContain('dashboard');
    expect(ids).toContain('master_sauce');
  });

  it('(c) central menu includes sensory_panel_cp06 when flag ON', async () => {
    const {
      EXPERIMENTAL_SENSORY_PANEL_CP06_ID,
      getMenuItemsForAudience,
    } = await loadNavigationModule('true');

    const items = getMenuItemsForAudience('central');
    const ids = items.map((item) => item.id);

    expect(ids).toContain(EXPERIMENTAL_SENSORY_PANEL_CP06_ID);

    const experimental = items.find(
      (item) => item.id === EXPERIMENTAL_SENSORY_PANEL_CP06_ID,
    );
    expect(experimental?.label).toMatch(/CP-06/);
    expect(experimental?.label).toMatch(/ทดลอง/);
  });

  it('branch audience never sees sensory_panel_cp06, even when flag ON', async () => {
    const {
      EXPERIMENTAL_SENSORY_PANEL_CP06_ID,
      branchMenuItems,
      getMenuItemsForAudience,
    } = await loadNavigationModule('true');

    const items = getMenuItemsForAudience('branch');
    const ids = items.map((item) => item.id);

    expect(ids).not.toContain(EXPERIMENTAL_SENSORY_PANEL_CP06_ID);
    expect(ids).toEqual(['master_sauce']);
    expect(branchMenuItems.map((item) => item.id)).toEqual(['master_sauce']);
  });
});
