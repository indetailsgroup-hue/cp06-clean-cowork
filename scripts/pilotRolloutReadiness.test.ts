import { describe, expect, it } from 'vitest';

import {
  buildPilotRolloutReadinessSteps,
  DEFAULT_AUTH_SMOKE_REPORT_PATH,
  DEFAULT_CONTROL_PLANE_REPORT_PATH,
} from './lib/pilotRolloutReadiness.mjs';

describe('pilotRolloutReadiness', () => {
  it('builds the default full rollout readiness flow', () => {
    const plan = buildPilotRolloutReadinessSteps();

    expect(plan.authSmokeReportPath).toBe(DEFAULT_AUTH_SMOKE_REPORT_PATH);
    expect(plan.controlPlaneReportPath).toBe(DEFAULT_CONTROL_PLANE_REPORT_PATH);
    expect(plan.steps).toEqual([
      {
        key: 'bootstrap_auth_users',
        label: 'Bootstrap pilot auth users',
        command: 'npm',
        args: ['run', 'supabase:bootstrap-auth-users'],
      },
      {
        key: 'auth_smoke',
        label: 'Supabase auth smoke',
        command: 'npm',
        args: ['run', 'supabase:smoke-auth', '--', '--report-file', DEFAULT_AUTH_SMOKE_REPORT_PATH],
      },
      {
        key: 'control_plane_verification',
        label: 'Control-plane full verification',
        command: 'npm',
        args: ['run', 'verify:control-plane:full', '--', '--report-file', DEFAULT_CONTROL_PLANE_REPORT_PATH],
      },
      {
        key: 'build_rollout_packet',
        label: 'Build pilot rollout packet',
        command: 'npm',
        args: [
          'run',
          'pilot:build-rollout-packet',
          '--',
          '--auth-smoke-report',
          DEFAULT_AUTH_SMOKE_REPORT_PATH,
          '--control-plane-evidence-file',
          DEFAULT_CONTROL_PLANE_REPORT_PATH,
        ],
      },
    ]);
  });

  it('passes through optional output paths and approval ledger to packet build', () => {
    const plan = buildPilotRolloutReadinessSteps({
      authSmokeReportPath: 'custom/auth.json',
      controlPlaneReportPath: 'custom/control-plane.json',
      approvalLedgerPath: 'custom/approval-ledger.json',
      outputPath: 'custom/pilot-rollout-packet.json',
      markdownOutputPath: 'custom/pilot-rollout-packet.md',
      approvalLedgerTemplateOutputPath: 'custom/pilot-rollout-approval-ledger.template.json',
      branchSiteCode: 'BKK-ARI-02',
      governanceSiteCode: 'BKK-HQ-99',
      marketScope: 'sg',
    });

    expect(plan.steps.find((step) => step.key === 'build_rollout_packet')).toEqual({
      key: 'build_rollout_packet',
      label: 'Build pilot rollout packet',
      command: 'npm',
      args: [
        'run',
        'pilot:build-rollout-packet',
        '--',
        '--auth-smoke-report',
        'custom/auth.json',
        '--control-plane-evidence-file',
        'custom/control-plane.json',
        '--approval-ledger',
        'custom/approval-ledger.json',
        '--output',
        'custom/pilot-rollout-packet.json',
        '--markdown-output',
        'custom/pilot-rollout-packet.md',
        '--approval-ledger-template-output',
        'custom/pilot-rollout-approval-ledger.template.json',
        '--branch-site-code',
        'BKK-ARI-02',
        '--governance-site-code',
        'BKK-HQ-99',
        '--market-scope',
        'sg',
      ],
    });
  });

  it('supports rerunning packet build from existing evidence files only', () => {
    const plan = buildPilotRolloutReadinessSteps({
      skipBootstrapAuthUsers: true,
      skipAuthSmoke: true,
      skipControlPlane: true,
      authSmokeReportPath: 'artifacts/auth-smoke-summary.json',
      controlPlaneReportPath: 'artifacts/control-plane-verification-summary.json',
    });

    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]?.key).toBe('build_rollout_packet');
  });
});