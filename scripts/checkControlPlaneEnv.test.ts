import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const currentFilePath = fileURLToPath(import.meta.url);
const scriptsDir = dirname(currentFilePath);
const checkControlPlaneEnvScriptPath = resolve(scriptsDir, 'checkControlPlaneEnv.mjs');

function createPilotRolloutReviewEnv(overrides: Record<string, string> = {}) {
  return {
    ...process.env,
    SUPABASE_PROJECT_URL: 'https://demo.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable-key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo',
    SUPABASE_BOOTSTRAP_USER_PASSWORD: 'bootstrap-password',
    ...overrides,
  };
}

describe('checkControlPlaneEnv CLI', () => {
  it('emits ready github-output state for pilot rollout review when core env is present', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'rollout-preflight-ready-'));

    try {
      const githubOutputPath = join(tempDir, 'github-output.txt');
      const githubSummaryPath = join(tempDir, 'github-summary.md');
      const result = spawnSync(
        process.execPath,
        [checkControlPlaneEnvScriptPath, 'pilot-rollout-review', '--format=github-output', '--soft-fail'],
        {
          encoding: 'utf8',
          env: {
            ...createPilotRolloutReviewEnv(),
            GITHUB_OUTPUT: githubOutputPath,
            GITHUB_STEP_SUMMARY: githubSummaryPath,
          },
        },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('pilot rollout review prerequisites satisfied.');

      const githubOutput = await readFile(githubOutputPath, 'utf8');
      const githubSummary = await readFile(githubSummaryPath, 'utf8');

      expect(githubOutput).toContain('ready=true');
      expect(githubOutput).toContain('should_run=true');
      expect(githubOutput).toContain('missing_keys=');
      expect(githubSummary).toContain('- result: ready');
      expect(githubSummary).toContain('- reason: pilot rollout review prerequisites satisfied.');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('emits blocked github-output state for pilot rollout review when the bootstrap password is missing', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'rollout-preflight-blocked-'));

    try {
      const githubOutputPath = join(tempDir, 'github-output.txt');
      const githubSummaryPath = join(tempDir, 'github-summary.md');
      const result = spawnSync(
        process.execPath,
        [checkControlPlaneEnvScriptPath, 'pilot-rollout-review', '--format=github-output', '--soft-fail'],
        {
          encoding: 'utf8',
          env: {
            ...createPilotRolloutReviewEnv({ SUPABASE_BOOTSTRAP_USER_PASSWORD: '' }),
            GITHUB_OUTPUT: githubOutputPath,
            GITHUB_STEP_SUMMARY: githubSummaryPath,
          },
        },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Missing SUPABASE_BOOTSTRAP_USER_PASSWORD for pilot rollout review.');

      const githubOutput = await readFile(githubOutputPath, 'utf8');
      const githubSummary = await readFile(githubSummaryPath, 'utf8');

      expect(githubOutput).toContain('ready=false');
      expect(githubOutput).toContain('should_run=false');
      expect(githubOutput).toContain('missing_keys=SUPABASE_BOOTSTRAP_USER_PASSWORD');
      expect(githubSummary).toContain('- result: blocked');
      expect(githubSummary).toContain('- missing: SUPABASE_BOOTSTRAP_USER_PASSWORD');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});