/**
 * TCCK brand palette — single source of truth for hex literals that need to
 * live in JS (e.g. chart fills, Recharts color props). Prefer Tailwind utility
 * classes in JSX wherever the color is static. Only use these constants when
 * the color is data-dependent or must be passed to a non-Tailwind API.
 *
 * Canonical brand tokens (per TCCK design system):
 *   - FOREST        #2D5A27   primary brand green (CP-06 citrate UI, buttons)
 *   - FOREST_HOVER  #1f3f1b   forest-green hover state
 *   - PANEL_BG      #F8F9F5   app background (matches body background)
 *
 * Chart arm colors — forest-family gradient for QDA BarChart distinguishability
 * while staying within the brand family.
 */

export const BRAND_FOREST = '#2D5A27';
export const BRAND_FOREST_HOVER = '#1f3f1b';
export const BRAND_PANEL_BG = '#F8F9F5';

/**
 * ARM_COLORS — palette used by the QDA BarChart to distinguish up to 4 triangle
 * test arms. Index 0 is always the canonical brand forest green. Indices 1-3
 * are progressively lighter green tints for adjacent arms.
 *
 * Used by: src/components/tabs/SensoryPanelResultsTab.tsx (QdaChartCard)
 */
export const ARM_COLORS = ['#2D5A27', '#5A8C3C', '#8FB861', '#C2D9A0'] as const;

export type ArmColor = (typeof ARM_COLORS)[number];

/**
 * Hedonic CI-band and mean-marker colors. Data-dependent (PASS vs FAIL), so
 * these remain as hex literals consumed by inline style (non-Tailwind because
 * the value is chosen at render time from the verdict).
 */
export const HEDONIC_CI_BAND_PASS = '#a7f3d0'; // emerald-200
export const HEDONIC_CI_BAND_FAIL = '#fecaca'; // red-200
export const HEDONIC_MARKER_PASS = '#059669'; // emerald-600
export const HEDONIC_MARKER_FAIL = '#b91c1c'; // red-700
