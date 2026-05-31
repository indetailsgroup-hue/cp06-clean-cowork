/**
 * Normalized populated-state fixture for SensoryPanelResultsTab browser coverage.
 *
 * The raw dry-run pilot payloads live in this same directory as repo-local copies,
 * but the component requires a richer result shape than those example reports emit.
 * Keep this fixture separate so the test suite does not imply the raw pilot JSON is
 * directly decision-grade or already normalized for UI rendering.
 */

export const CP06_SENSORY_PANEL_PREVIEW_META = {
  sourceFixtures: [
    'json-report-example.soft-session.json',
    'json-report-example.hard-session.json',
  ],
  decisionGrade: false,
  purpose: 'normalized populated preview for SensoryPanelResultsTab rendering',
} as const;

export const CP06_SENSORY_PANEL_POPULATED_RESULT = {
  panel_id: 'CP06-CITRATE-2026-04-25',
  cp_series: 'CP-06',
  session_date: '2026-04-25',
  panel_lead: 'Somchai R.',
  panelist_count: 24,
  water_hardness: 'soft' as const,
  arms: [
    {
      arm_name: 'Control vs 0.15%',
      citrate_pct: 0.15,
      salt_offset_pct: 0,
      correct_responses: 10,
      total_panelists: 24,
      p_value: 0.12,
      verdict: 'PASS' as const,
    },
    {
      arm_name: 'Control vs 0.30% + offset',
      citrate_pct: 0.3,
      salt_offset_pct: -0.125,
      correct_responses: 11,
      total_panelists: 24,
      p_value: 0.08,
      verdict: 'PASS' as const,
    },
    {
      arm_name: 'Control vs 0.30% (no offset)',
      citrate_pct: 0.3,
      salt_offset_pct: 0,
      correct_responses: 17,
      total_panelists: 24,
      p_value: 0.003,
      verdict: 'FAIL' as const,
    },
  ],
  qda: {
    'Control vs 0.15%': {
      heat: 6.0,
      salinity: 5.2,
      bitterness: 2.1,
      metallic: 0.4,
      sweet_creamy: 6.8,
      color_vividness: 8.7,
    },
    'Control vs 0.30% + offset': {
      heat: 6.0,
      salinity: 5.1,
      bitterness: 2.2,
      metallic: 0.6,
      sweet_creamy: 6.9,
      color_vividness: 9.4,
    },
    'Control vs 0.30% (no offset)': {
      heat: 6.0,
      salinity: 6.1,
      bitterness: 2.3,
      metallic: 0.9,
      sweet_creamy: 6.3,
      color_vividness: 9.4,
    },
  },
  hedonic: {
    'Control vs 0.15%': {
      mean_delta: -0.12,
      ci_lower: -0.42,
      ci_upper: 0.18,
      verdict: 'PASS' as const,
    },
    'Control vs 0.30% + offset': {
      mean_delta: 0.05,
      ci_lower: -0.22,
      ci_upper: 0.32,
      verdict: 'PASS' as const,
    },
    'Control vs 0.30% (no offset)': {
      mean_delta: -0.72,
      ci_lower: -1.05,
      ci_upper: -0.39,
      verdict: 'FAIL' as const,
    },
  },
  recommendation: 'ship_0_30_offset' as const,
};
