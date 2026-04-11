import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const buildPilotRolloutPacketScriptPath = resolve(scriptsDir, 'buildPilotRolloutPacket.mjs');

async function writeJsonFile(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('buildPilotRolloutPacket CLI', () => {
  it('auto-discovers only the required default evidence artifacts when rebuilding the packet with no explicit evidence args', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-build-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), {
        generatedAt: '2026-04-08T03:00:00.000Z',
        smokeRunCode: 'auto-build',
        personaCount: 10,
        rlsRehearsalEnabled: true,
        cleanup: {
          fixturesSeeded: true,
          fixturesCleanedUp: true,
        },
        personas: Array.from({ length: 10 }, (_, index) => ({ role: `role-${index + 1}` })),
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), {
        generatedAt: '2026-04-08T03:05:00.000Z',
        mode: 'full',
        includeSmoke: true,
        overallStatus: 'passed',
        steps: [
          { key: 'typescript_check', status: 'passed' },
          { key: 'focused_regressions', status: 'passed' },
          { key: 'browser_e2e', status: 'passed' },
        ],
        cleanup: {
          attempted: true,
          status: 'passed',
        },
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'runtime-tabs-smoke-summary.json'), {
        generatedAt: '2026-04-08T03:04:00.000Z',
        overallStatus: 'passed',
        project: 'chromium',
        spec: 'e2e/runtimeTabs.smoke.spec.ts',
        command: 'npx playwright test e2e/runtimeTabs.smoke.spec.ts --project=chromium',
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.json'), {
        generatedAt: '2026-04-08T03:10:00.000Z',
        branchSiteCode: 'BKK-SILOM-01',
        governanceSiteCode: 'BKK-HQ-01',
        marketScope: 'th',
        approvals: [
          { role: 'operations', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
          { role: 'food_science', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
          { role: 'qa_release', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
          { role: 'branch_manager@BKK-SILOM-01', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
        ],
        optionalApprovals: [],
        notes: [],
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'supplier-compliance-readiness-summary.json'), {
        generatedAt: '2026-04-09T06:00:00.000Z',
        evaluationWindowSize: 12,
        overallStatus: 'passed',
        summary: {
          sourceLotCount: 4,
          readySourceLotCount: 4,
          blockingSourceLotCount: 0,
        },
      });

      const result = spawnSync(
        process.execPath,
        [
          buildPilotRolloutPacketScriptPath,
          '--output',
          'out/pilot-rollout-packet.json',
          '--markdown-output',
          'out/pilot-rollout-packet.md',
          '--approval-ledger-template-output',
          'out/pilot-rollout-approval-ledger.template.json',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const packet = JSON.parse(await readFile(join(tempDir, 'out', 'pilot-rollout-packet.json'), 'utf8'));
      expect(packet.evidence.find((item) => item.key === 'auth_smoke')).toMatchObject({
        status: 'ready',
        path: 'artifacts/auth-smoke-summary.json',
      });
      expect(packet.evidence.find((item) => item.key === 'control_plane')).toMatchObject({
        status: 'ready',
        path: 'artifacts/control-plane-verification-summary.json',
      });
      expect(packet.evidence.find((item) => item.key === 'runtime_smoke')).toMatchObject({
        status: 'ready',
        path: 'artifacts/runtime-tabs-smoke-summary.json',
      });
      expect(packet.evidence.find((item) => item.key === 'approval_ledger')).toMatchObject({
        status: 'ready',
        path: 'artifacts/pilot-rollout-approval-ledger.json',
      });
      expect(packet.evidence.find((item) => item.key === 'supplier_compliance')).toBeUndefined();
      expect(packet.readiness.readyForReview).toBe(true);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('includes supplier compliance evidence only when the file is passed explicitly', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-build-supplier-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), {
        generatedAt: '2026-04-08T03:00:00.000Z',
        smokeRunCode: 'supplier-explicit',
        personaCount: 10,
        rlsRehearsalEnabled: true,
        cleanup: {
          fixturesSeeded: true,
          fixturesCleanedUp: true,
        },
        personas: Array.from({ length: 10 }, (_, index) => ({ role: `role-${index + 1}` })),
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), {
        generatedAt: '2026-04-08T03:05:00.000Z',
        mode: 'full',
        includeSmoke: true,
        overallStatus: 'passed',
        steps: [
          { key: 'typescript_check', status: 'passed' },
          { key: 'focused_regressions', status: 'passed' },
          { key: 'browser_e2e', status: 'passed' },
        ],
        cleanup: {
          attempted: true,
          status: 'passed',
        },
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'runtime-tabs-smoke-summary.json'), {
        generatedAt: '2026-04-08T03:04:00.000Z',
        overallStatus: 'passed',
        project: 'chromium',
        spec: 'e2e/runtimeTabs.smoke.spec.ts',
        command: 'npx playwright test e2e/runtimeTabs.smoke.spec.ts --project=chromium',
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.json'), {
        generatedAt: '2026-04-08T03:10:00.000Z',
        branchSiteCode: 'BKK-SILOM-01',
        governanceSiteCode: 'BKK-HQ-01',
        marketScope: 'th',
        approvals: [
          { role: 'operations', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
          { role: 'food_science', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
          { role: 'qa_release', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
          { role: 'branch_manager@BKK-SILOM-01', status: 'pending', approvedBy: null, approvedAt: null, notes: null },
        ],
        optionalApprovals: [],
        notes: [],
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'supplier-compliance-readiness-summary.json'), {
        generatedAt: '2026-04-09T06:00:00.000Z',
        evaluationWindowSize: 12,
        overallStatus: 'passed',
        summary: {
          sourceLotCount: 4,
          readySourceLotCount: 4,
          blockingSourceLotCount: 0,
        },
      });

      const result = spawnSync(
        process.execPath,
        [
          buildPilotRolloutPacketScriptPath,
          '--supplier-compliance-evidence-file',
          'artifacts/supplier-compliance-readiness-summary.json',
          '--output',
          'out/pilot-rollout-packet.json',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const packet = JSON.parse(await readFile(join(tempDir, 'out', 'pilot-rollout-packet.json'), 'utf8'));
      expect(packet.evidence.find((item) => item.key === 'supplier_compliance')).toMatchObject({
        status: 'ready',
        path: 'artifacts/supplier-compliance-readiness-summary.json',
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});