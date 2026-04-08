import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const checkPilotRolloutGateScriptPath = resolve(scriptsDir, 'checkPilotRolloutGate.mjs');

async function writeJsonFile(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('checkPilotRolloutGate CLI', () => {
  it('writes a pending approval updates template when go-no-go is still blocked', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-gate-'));

    try {
      await writeJsonFile(join(tempDir, 'packet.json'), {
        generatedAt: '2026-04-08T05:00:00.000Z',
        rollout: {
          branchSiteCode: 'BKK-SILOM-01',
          governanceSiteCode: 'BKK-HQ-01',
          marketScope: 'th',
        },
        authManifest: {
          personas: [
            { key: 'food_science', email: 'food.science.bkk-silom-01@example.com' },
            { key: 'qa_release', email: 'qa.release.bkk-silom-01@example.com' },
          ],
        },
        evidence: [],
        requiredSignOffRoles: ['operations', 'food_science', 'qa_release', 'branch_manager@BKK-SILOM-01'],
        approvals: null,
        readiness: {
          missingEvidence: [],
          missingApprovals: [
            { role: 'food_science', status: 'pending', notes: null },
            { role: 'qa_release', status: 'pending', notes: 'Waiting for final QA sign-off.' },
          ],
          readyForReview: true,
          readyForGoNoGo: false,
        },
      });

      const result = spawnSync(
        process.execPath,
        [
          checkPilotRolloutGateScriptPath,
          '--packet',
          'packet.json',
          '--mode',
          'go-no-go',
          '--updates-template-output',
          'pending-approvals.json',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(1);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Wrote pending approval updates template');
      expect(result.stdout).toContain('Pilot rollout gate: go-no-go');

      const template = JSON.parse(await readFile(join(tempDir, 'pending-approvals.json'), 'utf8'));
      expect(template.gateMode).toBe('go-no-go');
      expect(template.updates).toEqual([
        {
          role: 'food_science',
          status: 'approved',
          approvedBy: '',
          suggestedApprovedBy: 'food.science.bkk-silom-01@example.com',
          approvedAt: null,
          notes: null,
        },
        {
          role: 'qa_release',
          status: 'approved',
          approvedBy: '',
          suggestedApprovedBy: 'qa.release.bkk-silom-01@example.com',
          approvedAt: null,
          notes: 'Waiting for final QA sign-off.',
        },
      ]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});