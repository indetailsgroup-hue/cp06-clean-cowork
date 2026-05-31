import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

type ScenarioFileMap = {
  capture_log: string;
  exit_criteria: string;
  json_report: string;
  markdown_summary: string;
  slack_post: string;
};

type Scenario = {
  id: string;
  water_hardness: 'soft' | 'hard';
  files: ScenarioFileMap;
};

type Manifest = {
  example_only: boolean;
  decision_grade: boolean;
  do_not_mix_session_payloads: boolean;
  panel_lead_pseudo_id: string;
  scenarios: Scenario[];
  preview_fixture: string;
  usage_guide: string;
  support_docs: {
    reviewer_packet_index: string;
    e2e_integration: string;
  };
};

type RawSessionFixture = {
  _disclaimer: string;
  pilot_metadata: {
    decision_grade: boolean;
    n_panelists: number;
    sessions_executed: string[];
  };
  session_level: {
    water_hardness: 'soft' | 'hard';
  };
};

const currentFile = fileURLToPath(import.meta.url);
const fixtureDir = path.resolve(path.dirname(currentFile), '../../e2e/fixtures/cp06');

function readJsonFixture<T>(fileName: string): T {
  return JSON.parse(readFileSync(path.join(fixtureDir, fileName), 'utf8')) as T;
}

function readTextFixture(fileName: string): string {
  return readFileSync(path.join(fixtureDir, fileName), 'utf8');
}

function getSessionKey(scenarioId: string): 'soft' | 'hard' {
  return scenarioId.startsWith('soft') ? 'soft' : 'hard';
}

describe('CP-06 repo-local fixture bridge', () => {
  const manifest = readJsonFixture<Manifest>('examples-manifest.json');

  it('keeps the local examples manifest aligned with the copied fixture package', () => {
    expect(manifest.example_only).toBe(true);
    expect(manifest.decision_grade).toBe(false);
    expect(manifest.do_not_mix_session_payloads).toBe(true);
    expect(manifest.panel_lead_pseudo_id).toBe('P-LEAD-HQ-FOODSCI-01');
    expect(manifest.scenarios.map((scenario) => scenario.id)).toEqual([
      'soft-session',
      'hard-session',
    ]);

    for (const scenario of manifest.scenarios) {
      const scenarioFiles = Object.values(scenario.files);
      expect(scenarioFiles).toHaveLength(5);

      for (const fileName of scenarioFiles) {
        expect(existsSync(path.join(fixtureDir, fileName))).toBe(true);
      }
    }

    expect(existsSync(path.join(fixtureDir, manifest.preview_fixture))).toBe(true);
    expect(existsSync(path.join(fixtureDir, manifest.usage_guide))).toBe(true);
    expect(existsSync(path.join(fixtureDir, manifest.support_docs.reviewer_packet_index))).toBe(true);
    expect(existsSync(path.join(fixtureDir, manifest.support_docs.e2e_integration))).toBe(true);
  });

  it('preserves raw JSON pilot invariants per session', () => {
    for (const scenario of manifest.scenarios) {
      const sessionKey = getSessionKey(scenario.id);
      const rawFixture = readJsonFixture<RawSessionFixture>(scenario.files.json_report);

      expect(rawFixture.pilot_metadata.decision_grade).toBe(false);
      expect(rawFixture.pilot_metadata.n_panelists).toBe(6);
      expect(rawFixture.session_level.water_hardness).toBe(scenario.water_hardness);
      expect(rawFixture.pilot_metadata.sessions_executed).toEqual([sessionKey]);
      expect(rawFixture._disclaimer).toContain('DRY-RUN PILOT — non-decision-grade');
      expect(rawFixture._disclaimer).toContain('NOT evidence for CP-06 citrate overlay go/no-go');
    }
  });

  it('keeps deliverable markdown files bannered and verdict-free', () => {
    const forbiddenVerdictLabels = [
      'ship_0_15',
      'ship_0_30_offset',
      'escalate_option_c',
      'reformulate',
    ];

    for (const scenario of manifest.scenarios) {
      const deliverables = [
        scenario.files.capture_log,
        scenario.files.exit_criteria,
        scenario.files.markdown_summary,
        scenario.files.slack_post,
      ];

      for (const fileName of deliverables) {
        const content = readTextFixture(fileName);
        const normalizedContent = content.replace(/`[^`]+`/g, '');
        expect(content).toContain('DRY-RUN PILOT — non-decision-grade');
        expect(content).toContain('EXAMPLE ONLY');

        for (const forbiddenLabel of forbiddenVerdictLabels) {
          expect(normalizedContent).not.toContain(forbiddenLabel);
        }
      }
    }
  });
});