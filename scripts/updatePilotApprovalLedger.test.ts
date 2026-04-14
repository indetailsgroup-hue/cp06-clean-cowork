import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const updatePilotApprovalLedgerScriptPath = resolve(scriptsDir, 'updatePilotApprovalLedger.mjs');

async function writeJsonFile(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('updatePilotApprovalLedger CLI', () => {
  it('rebuilds the rollout packet with default auth and control-plane evidence preserved', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-approval-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), {
        generatedAt: '2026-04-08T04:00:00.000Z',
        smokeRunCode: 'approval-rebuild',
        personaCount: 10,
        rlsRehearsalEnabled: true,
        cleanup: {
          fixturesSeeded: true,
          fixturesCleanedUp: true,
        },
        personas: Array.from({ length: 10 }, (_, index) => ({ role: `role-${index + 1}` })),
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), {
        generatedAt: '2026-04-08T04:05:00.000Z',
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
        generatedAt: '2026-04-08T04:04:00.000Z',
        overallStatus: 'passed',
        project: 'chromium',
        spec: 'e2e/runtimeTabs.smoke.spec.ts',
        command: 'npx playwright test e2e/runtimeTabs.smoke.spec.ts --project=chromium',
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.json'), {
        generatedAt: '2026-04-08T04:10:00.000Z',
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

      const result = spawnSync(
        process.execPath,
        [
          updatePilotApprovalLedgerScriptPath,
          '--role',
          'operations',
          '--approved-by',
          'ops.lead@example.com',
          '--rebuild-packet',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');

      const packet = JSON.parse(await readFile(join(tempDir, 'artifacts', 'pilot-rollout-packet.json'), 'utf8'));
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
      expect(packet.approvals.requiredApprovals.find((entry) => entry.role === 'operations')).toMatchObject({
        status: 'approved',
        approvedBy: 'ops.lead@example.com',
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('returns a nonzero exit code when gate checking after a partial approval update still leaves go-no-go blocked', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-approval-gate-fail-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), {
        generatedAt: '2026-04-08T04:12:00.000Z',
        smokeRunCode: 'approval-gate-fail',
        personaCount: 10,
        rlsRehearsalEnabled: true,
        cleanup: {
          fixturesSeeded: true,
          fixturesCleanedUp: true,
        },
        personas: Array.from({ length: 10 }, (_, index) => ({ role: `role-${index + 1}` })),
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), {
        generatedAt: '2026-04-08T04:13:00.000Z',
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
        generatedAt: '2026-04-08T04:13:30.000Z',
        overallStatus: 'passed',
        project: 'chromium',
        spec: 'e2e/runtimeTabs.smoke.spec.ts',
        command: 'npx playwright test e2e/runtimeTabs.smoke.spec.ts --project=chromium',
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.json'), {
        generatedAt: '2026-04-08T04:14:00.000Z',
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

      const result = spawnSync(
        process.execPath,
        [
          updatePilotApprovalLedgerScriptPath,
          '--role',
          'operations',
          '--approved-by',
          'ops.lead@example.com',
          '--check-gate',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(1);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Pilot rollout gate: go-no-go');
      expect(result.stdout).toContain('Ready: no');

      const packet = JSON.parse(await readFile(join(tempDir, 'artifacts', 'pilot-rollout-packet.json'), 'utf8'));
      expect(packet.evidence.find((item) => item.key === 'auth_smoke')).toMatchObject({
        status: 'ready',
        path: 'artifacts/auth-smoke-summary.json',
      });
      expect(packet.approvals.requiredApprovals.find((entry) => entry.role === 'operations')).toMatchObject({
        status: 'approved',
        approvedBy: 'ops.lead@example.com',
      });
      expect(packet.readiness.readyForGoNoGo).toBe(false);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('applies a batch approval file and makes the packet go-no-go ready in one rebuild', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-approval-batch-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), {
        generatedAt: '2026-04-08T04:20:00.000Z',
        smokeRunCode: 'approval-batch',
        personaCount: 10,
        rlsRehearsalEnabled: true,
        cleanup: {
          fixturesSeeded: true,
          fixturesCleanedUp: true,
        },
        personas: Array.from({ length: 10 }, (_, index) => ({ role: `role-${index + 1}` })),
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), {
        generatedAt: '2026-04-08T04:25:00.000Z',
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
        generatedAt: '2026-04-08T04:24:00.000Z',
        overallStatus: 'passed',
        project: 'chromium',
        spec: 'e2e/runtimeTabs.smoke.spec.ts',
        command: 'npx playwright test e2e/runtimeTabs.smoke.spec.ts --project=chromium',
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.json'), {
        generatedAt: '2026-04-08T04:30:00.000Z',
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
      await writeJsonFile(join(tempDir, 'approval-updates.json'), {
        updates: [
          { role: 'operations', approvedBy: 'ops.lead@example.com' },
          { role: 'food_science', approvedBy: 'food.science@example.com' },
          { role: 'qa_release', approvedBy: 'qa.release@example.com' },
          { role: 'branch_manager', approvedBy: 'branch.manager.bkk-silom-01@example.com' },
        ],
      });

      const result = spawnSync(
        process.execPath,
        [
          updatePilotApprovalLedgerScriptPath,
          '--updates-file',
          'approval-updates.json',
          '--check-gate',
          '--gate-mode',
          'go-no-go',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
  expect(result.stdout).toContain('Pilot rollout gate: go-no-go');
  expect(result.stdout).toContain('Ready: yes');

      const packet = JSON.parse(await readFile(join(tempDir, 'artifacts', 'pilot-rollout-packet.json'), 'utf8'));
      expect(packet.readiness.readyForGoNoGo).toBe(true);
      expect(packet.readiness.missingApprovals).toEqual([]);
      expect(packet.approvals.requiredApprovals.every((entry) => entry.status === 'approved')).toBe(true);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('accepts a UTF-8 BOM approval updates file in dry-run mode', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-approval-bom-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.json'), {
        generatedAt: '2026-04-08T04:40:00.000Z',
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
      await mkdir(join(tempDir, 'artifacts'), { recursive: true });
      await writeFile(
        join(tempDir, 'artifacts', 'approval-updates-bom.json'),
        `\uFEFF${JSON.stringify({
          updates: [
            { role: 'operations', approvedBy: 'ops.lead@example.com' },
            { role: 'food_science', approvedBy: 'food.science@example.com' },
          ],
        })}`,
        'utf8',
      );

      const result = spawnSync(
        process.execPath,
        [
          updatePilotApprovalLedgerScriptPath,
          '--updates-file',
          'artifacts/approval-updates-bom.json',
          '--dry-run',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Dry run only. No files were written.');
      expect(result.stdout).toContain('"resolvedRole": "operations"');
      expect(result.stdout).toContain('"resolvedRole": "food_science"');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});