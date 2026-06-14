/**
 * Feature flags — runtime experimental toggles.
 *
 * All flags default to OFF and are driven by Vite env vars (read at
 * dev-server-start / build time, NOT at request time — restart `npm run dev`
 * after editing `.env.local`). Flip locally for dev/QA review only.
 *
 * Do not enable CONDITIONAL flags in production without sign-off from
 * food-science-reviewer + sensory test PASS.
 *
 * Env vars:
 *  - VITE_CP06_CITRATE_OVERLAY ("true" to enable CONDITIONAL-GO overlay)
 *
 * Performance note (2026-04-19, performance-reviewer Medium finding):
 * Both curry-paste databases are now loaded via dynamic `import()` so the
 * CONDITIONAL experimental overlay (~3 KB) is NEVER fetched by the client
 * when the flag is OFF. Code-splitting keeps the hot path lean.
 */
import type { CurryPaste } from '../types';

/**
 * String-literal union of ImportMetaEnv keys whose values are "true"/"false"
 * string-encoded booleans owned by this app. Intentionally excludes Vite
 * built-ins (`DEV`, `PROD`, `MODE`, `SSR`, `BASE_URL`) — those are real
 * booleans / strings and would silently misread through `raw === 'true'`.
 *
 * Extensibility: add future boolean-string flags to this union (e.g.
 * `| 'VITE_CP07_FUTURE_OVERLAY'`). Do NOT widen back to `keyof ImportMetaEnv`
 * — narrow typing here is the compile-time guard that prevents passing
 * wrong-shape env vars into `readBooleanEnvFlag`.
 */
type BooleanEnvFlagKey = 'VITE_CP06_CITRATE_OVERLAY' | 'VITE_ARCHITECTURE_REVIEW_DASHBOARD';

/**
 * Read a Vite env var and coerce to boolean. Treats only the literal string
 * `"true"` as enabled — any other value (incl. `undefined`, `"false"`, `"1"`,
 * empty string) resolves to `false`. Keeps flag flips explicit + audit-safe.
 */
function readBooleanEnvFlag(key: BooleanEnvFlagKey): boolean {
  // In test (vitest) or non-Vite contexts `import.meta.env` is still defined,
  // just without our project-specific keys populated — safe to read.
  const raw = import.meta.env?.[key];
  return raw === 'true';
}

/**
 * Frozen-at-init feature-flag snapshot. Values are resolved exactly once,
 * at module load, from Vite env vars. The object is typed `Readonly<>` to
 * prevent runtime mutation — flipping a flag at runtime does NOT propagate
 * to consumers that already cached the value (e.g. code-split modules).
 *
 * Tests MUST NOT mutate this object (even via a `-readonly` cast). Instead:
 *   1. `vi.resetModules()`
 *   2. `vi.stubEnv('VITE_<FLAG>', 'true' | 'false' | undefined)`
 *   3. dynamic `await import('../lib/featureFlags')` to re-read env
 *
 * See `src/data/navigation.test.ts` for the canonical test pattern.
 */
export const FEATURE_FLAGS: Readonly<{
  CP06_CITRATE_OVERLAY: boolean;
  ARCHITECTURE_REVIEW_DASHBOARD: boolean;
}> = {
  /**
   * CP-06 + Trisodium citrate 0.3% w/w color-stability overlay.
   * Status: CONDITIONAL-GO — awaiting ISO 4120 triangle test.
   * Env: VITE_CP06_CITRATE_OVERLAY="true" (default OFF)
   * See: Node Patch Proposals/CP-06-2026-04-19-citrate.md
   */
  CP06_CITRATE_OVERLAY: readBooleanEnvFlag('VITE_CP06_CITRATE_OVERLAY'),

  /**
   * System Architecture Review Dashboard.
   * Status: progressive rollout — governance roles only.
   * Env: VITE_ARCHITECTURE_REVIEW_DASHBOARD="true" (default OFF)
   */
  ARCHITECTURE_REVIEW_DASHBOARD: readBooleanEnvFlag('VITE_ARCHITECTURE_REVIEW_DASHBOARD'),
};

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

/**
 * Returns the base CurryPaste for `cpId`, or the experimental overlay when
 * the matching feature flag is enabled. Resolves to `undefined` if the CP
 * does not exist in either database (caller should guard).
 *
 * Async so that neither database module is statically imported — the
 * experimental overlay only hits the network when the flag is ON.
 */
export async function getCurryPaste(cpId: string): Promise<CurryPaste | undefined> {
  if (cpId === 'CP-06' && FEATURE_FLAGS.CP06_CITRATE_OVERLAY) {
    const { CP_DATABASE_EXPERIMENTAL } = await import(
      '../data/master-sauce-science/curryPasteExperimental'
    );
    const overlay = CP_DATABASE_EXPERIMENTAL[cpId];
    if (overlay) return overlay;
  }
  const { CP_DATABASE } = await import(
    '../data/master-sauce-science/curryPasteData'
  );
  return CP_DATABASE[cpId];
}
