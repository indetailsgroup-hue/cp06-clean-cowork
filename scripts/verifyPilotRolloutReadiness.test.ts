import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const verifyPilotRolloutReadinessScriptPath = resolve(scriptsDir, 'verifyPilotRolloutReadiness.mjs');

async function writeJsonFile(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function writeFileWithDirectories(filePath, content) {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
}

describe('verifyPilotRolloutReadiness CLI', () => {
  it('invalidates stale readiness outputs before a rerun that fails before later steps rebuild them', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-readiness-fail-'));

    try {
      await writeJsonFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), {
        stale: true,
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), {
        stale: true,
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'runtime-tabs-smoke-summary.json'), {
        stale: true,
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'supplier-compliance-readiness-summary.json'), {
        stale: true,
      });
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-packet.json'), {
        stale: true,
      });
      await writeFileWithDirectories(join(tempDir, 'artifacts', 'pilot-rollout-packet.md'), '# stale packet\n');
      await writeJsonFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.template.json'), {
        stale: true,
      });

      await writeFileWithDirectories(join(tempDir, 'package.json'), JSON.stringify({
        name: 'pilot-readiness-test',
        private: true,
        scripts: {
          'supabase:bootstrap-auth-users': 'node bootstrap.js',
          'supabase:smoke-auth': 'node auth-smoke.js',
          'e2e:runtime-smoke': 'node runtime-smoke.js',
          'verify:control-plane:full': 'node control-plane.js',
          'pilot:build-rollout-packet': 'node build-packet.js',
        },
      }, null, 2));

      await writeFileWithDirectories(join(tempDir, 'bootstrap.js'), 'process.exit(0);\n');
      await writeFileWithDirectories(join(tempDir, 'auth-smoke.js'), `
const { mkdirSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');
const reportFlagIndex = process.argv.indexOf('--report-file');
const reportPath = reportFlagIndex >= 0 ? process.argv[reportFlagIndex + 1] : null;
if (!reportPath) {
  process.exit(1);
}
mkdirSync(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, JSON.stringify({
  generatedAt: '2026-04-09T07:00:00.000Z',
  smokeRunCode: 'test-run',
  personaCount: 1,
  personas: [{ role: 'operations' }],
}, null, 2));
process.exit(0);
`);
      await writeFileWithDirectories(join(tempDir, 'runtime-smoke.js'), 'process.exit(1);\n');
      await writeFileWithDirectories(join(tempDir, 'control-plane.js'), 'process.exit(0);\n');
      await writeFileWithDirectories(join(tempDir, 'build-packet.js'), `
const { mkdirSync, writeFileSync } = require('node:fs');
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/pilot-rollout-packet.json', JSON.stringify({ rebuilt: true }, null, 2));
writeFileSync('artifacts/pilot-rollout-packet.md', '# rebuilt\\n');
writeFileSync('artifacts/pilot-rollout-approval-ledger.template.json', JSON.stringify({ rebuilt: true }, null, 2));
process.exit(0);
`);

      const result = spawnSync(
        process.execPath,
        [verifyPilotRolloutReadinessScriptPath],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(1);
      const authSmokeReport = JSON.parse(await readFile(join(tempDir, 'artifacts', 'auth-smoke-summary.json'), 'utf8'));
      expect(authSmokeReport.smokeRunCode).toBe('test-run');
      await expect(readFile(join(tempDir, 'artifacts', 'control-plane-verification-summary.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(tempDir, 'artifacts', 'runtime-tabs-smoke-summary.json'), 'utf8')).rejects.toThrow();
      expect(JSON.parse(await readFile(join(tempDir, 'artifacts', 'supplier-compliance-readiness-summary.json'), 'utf8'))).toEqual({ stale: true });
      await expect(readFile(join(tempDir, 'artifacts', 'pilot-rollout-packet.json'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(tempDir, 'artifacts', 'pilot-rollout-packet.md'), 'utf8')).rejects.toThrow();
      await expect(readFile(join(tempDir, 'artifacts', 'pilot-rollout-approval-ledger.template.json'), 'utf8')).rejects.toThrow();
      expect(result.stdout).toContain('Invalidated stale pilot rollout outputs before rerun:');
      expect(result.stderr).toContain('Runtime browser smoke failed with exit code 1');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('can evaluate the freshly rebuilt packet gate and emit an updates template in the same readiness run', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pilot-rollout-readiness-gate-'));

    try {
      await writeFileWithDirectories(join(tempDir, 'package.json'), JSON.stringify({
        name: 'pilot-readiness-gate-test',
        private: true,
        scripts: {
          'supabase:bootstrap-auth-users': 'node bootstrap.js',
          'supabase:smoke-auth': 'node auth-smoke.js',
          'e2e:runtime-smoke': 'node runtime-smoke.js',
          'verify:control-plane:full': 'node control-plane.js',
          'pilot:build-rollout-packet': 'node build-packet.js',
        },
      }, null, 2));

      await writeFileWithDirectories(join(tempDir, 'bootstrap.js'), 'process.exit(0);\n');
      await writeFileWithDirectories(join(tempDir, 'auth-smoke.js'), 'process.exit(0);\n');
      await writeFileWithDirectories(join(tempDir, 'runtime-smoke.js'), 'process.exit(0);\n');
      await writeFileWithDirectories(join(tempDir, 'control-plane.js'), 'process.exit(0);\n');
      await writeFileWithDirectories(join(tempDir, 'build-packet.js'), `
const { mkdirSync, writeFileSync } = require('node:fs');
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/pilot-rollout-packet.json', JSON.stringify({
  generatedAt: '2026-04-09T08:00:00.000Z',
  rollout: {
    branchSiteCode: 'BKK-SILOM-01',
    governanceSiteCode: 'BKK-HQ-01',
    marketScope: 'th'
  },
  authManifest: {
    personas: [
      { key: 'operations', email: 'ops.lead@example.com' },
      { key: 'food_science', email: 'food.science@example.com' }
    ]
  },
  evidence: [],
  requiredSignOffRoles: ['operations', 'food_science'],
  approvals: {
    requiredApprovals: [
      { role: 'operations', status: 'pending', approvedBy: null, approvedAt: null, notes: null, ready: false },
      { role: 'food_science', status: 'approved', approvedBy: 'food.science@example.com', approvedAt: '2026-04-09T08:00:00.000Z', notes: null, ready: true }
    ],
    missingRequiredApprovals: [
      { role: 'operations', status: 'pending', notes: null }
    ]
  },
  readiness: {
    missingEvidence: [],
    missingApprovals: [
      { role: 'operations', status: 'pending', notes: null }
    ],
    readyForReview: true,
    readyForGoNoGo: false
  }
}, null, 2));
writeFileSync('artifacts/pilot-rollout-packet.md', '# rebuilt\\n');
writeFileSync('artifacts/pilot-rollout-approval-ledger.template.json', JSON.stringify({ rebuilt: true }, null, 2));
process.exit(0);
`);

      const result = spawnSync(
        process.execPath,
        [
          verifyPilotRolloutReadinessScriptPath,
          '--check-gate',
          '--updates-template-output',
          'artifacts/pending-approval-updates.json',
        ],
        {
          cwd: tempDir,
          encoding: 'utf8',
        },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Pilot rollout gate: review');
      expect(result.stdout).toContain('Ready: yes');

      const updatesTemplate = JSON.parse(await readFile(join(tempDir, 'artifacts', 'pending-approval-updates.json'), 'utf8'));
      expect(updatesTemplate.gateMode).toBe('review');
      expect(updatesTemplate.updates).toEqual([
        {
          role: 'operations',
          status: 'approved',
          approvedBy: '',
          suggestedApprovedBy: 'ops.lead@example.com',
          approvedAt: null,
          notes: null,
        },
      ]);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});