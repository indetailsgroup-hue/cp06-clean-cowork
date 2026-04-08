import { describe, expect, it } from 'vitest';

import {
  buildPilotApprovalLedgerTemplate,
  buildPilotRolloutPacket,
  renderPilotRolloutPacketMarkdown,
} from './lib/pilotRolloutPacket.mjs';

describe('pilotRolloutPacket', () => {
  it('builds a packet skeleton with generated auth manifest and missing evidence markers', () => {
    const packet = buildPilotRolloutPacket({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(packet.authManifest.personaCount).toBe(10);
    expect(packet.evidence.find((item) => item.key === 'auth_manifest')?.status).toBe('ready');
    expect(packet.evidence.find((item) => item.key === 'auth_smoke')?.status).toBe('missing');
    expect(packet.evidence.find((item) => item.key === 'approval_ledger')?.status).toBe('missing');
    expect(packet.readiness.readyForReview).toBe(false);
    expect(packet.readiness.readyForGoNoGo).toBe(false);
    expect(packet.readiness.missingEvidence.map((item) => item.key)).toEqual(['auth_smoke', 'control_plane', 'approval_ledger']);
    expect(packet.readiness.missingApprovals.map((item) => item.role)).toEqual([
      'operations',
      'food_science',
      'qa_release',
      'branch_manager@BKK-SILOM-01',
    ]);
  });

  it('marks the packet ready when auth smoke and control-plane evidence are attached', () => {
    const approvalLedger = buildPilotApprovalLedgerTemplate({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });
    approvalLedger.approvals = approvalLedger.approvals.map((entry) => ({
      ...entry,
      status: 'approved',
      approvedBy: `owner:${entry.role}`,
      approvedAt: '2026-04-08T01:10:00.000Z',
    }));

    const packet = buildPilotRolloutPacket({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
      authSmokeReportPath: 'artifacts/auth-smoke-summary.json',
      authSmokeReport: {
        generatedAt: '2026-04-08T01:00:00.000Z',
        smokeRunCode: 'abc123',
        personaCount: 10,
        rlsRehearsalEnabled: true,
        cleanup: {
          fixturesSeeded: true,
          fixturesCleanedUp: true,
        },
      },
      approvalLedgerPath: 'artifacts/pilot-rollout-approval-ledger.json',
      approvalLedger,
      controlPlaneEvidencePath: 'artifacts/control-plane-verification-summary.json',
      controlPlaneReport: {
        generatedAt: '2026-04-08T01:05:00.000Z',
        mode: 'full',
        includeSmoke: true,
        overallStatus: 'passed',
        steps: [
          { key: 'typescript_check', status: 'passed' },
          { key: 'focused_regressions', status: 'passed' },
          { key: 'smoke_preflight', status: 'passed' },
          { key: 'live_smoke', status: 'passed' },
          { key: 'browser_e2e_preflight', status: 'passed' },
          { key: 'browser_e2e', status: 'passed' },
        ],
        cleanup: {
          attempted: true,
          status: 'passed',
        },
      },
    });

    expect(packet.evidence.find((item) => item.key === 'auth_smoke')?.status).toBe('ready');
    expect(packet.evidence.find((item) => item.key === 'control_plane')?.status).toBe('ready');
    expect(packet.evidence.find((item) => item.key === 'approval_ledger')?.status).toBe('ready');
    expect(packet.evidence.find((item) => item.key === 'control_plane')?.summary).toEqual({
      cleanupStatus: 'passed',
      failedStepCount: 0,
      generatedAt: '2026-04-08T01:05:00.000Z',
      includeSmoke: true,
      mode: 'full',
      overallStatus: 'passed',
      passedStepCount: 6,
      totalStepCount: 7,
    });
    expect(packet.readiness.readyForReview).toBe(true);
    expect(packet.readiness.readyForGoNoGo).toBe(true);
    expect(packet.readiness.missingEvidence).toEqual([]);
    expect(packet.readiness.missingApprovals).toEqual([]);
  });

  it('keeps the packet not ready when control-plane verification evidence reports failure', () => {
    const packet = buildPilotRolloutPacket({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
      controlPlaneEvidencePath: 'artifacts/control-plane-verification-summary.json',
      controlPlaneReport: {
        generatedAt: '2026-04-08T01:05:00.000Z',
        mode: 'browser-e2e',
        includeSmoke: false,
        overallStatus: 'failed',
        steps: [
          { key: 'typescript_check', status: 'passed' },
          { key: 'focused_regressions', status: 'passed' },
          { key: 'browser_e2e_preflight', status: 'failed' },
        ],
        cleanup: {
          attempted: true,
          status: 'passed',
        },
      },
    });

    expect(packet.evidence.find((item) => item.key === 'control_plane')?.status).toBe('failed');
    expect(packet.readiness.readyForReview).toBe(false);
    expect(packet.readiness.missingEvidence.map((item) => item.key)).toContain('control_plane');
  });

  it('renders a markdown packet summary with evidence and sign-off roles', () => {
    const packet = buildPilotRolloutPacket({
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    const markdown = renderPilotRolloutPacketMarkdown(packet);

    expect(markdown).toContain('# Pilot Rollout Packet');
    expect(markdown).toContain('| Auth Manifest Packet | ready |');
    expect(markdown).toContain('- [ ] operations');
    expect(markdown).toContain('## Approval Status');
    expect(markdown).toContain('docs/PILOT_SIGNOFF_CHECKLIST_TH.md');
  });
});