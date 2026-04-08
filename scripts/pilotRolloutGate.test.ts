import { describe, expect, it } from 'vitest';

import {
  buildPilotRolloutApprovalUpdatesTemplate,
  evaluatePilotRolloutGate,
  renderPilotRolloutGateSummary,
} from './lib/pilotRolloutGate.mjs';

function createPacket(overrides = {}) {
  return {
    generatedAt: '2026-04-08T02:30:00.000Z',
    rollout: {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    },
    authManifest: {
      personas: [
        { key: 'operations', email: 'operations.bkk-silom-01@example.com' },
        { key: 'food_science', email: 'food.science.bkk-silom-01@example.com' },
        { key: 'qa_release', email: 'qa.release.bkk-silom-01@example.com' },
        { key: 'branch_manager', email: 'branch.manager.bkk-silom-01@example.com' },
      ],
    },
    evidence: [],
    requiredSignOffRoles: ['operations', 'food_science', 'qa_release', 'branch_manager@BKK-SILOM-01'],
    approvals: null,
    readiness: {
      missingEvidence: [],
      missingApprovals: [],
      readyForReview: true,
      readyForGoNoGo: true,
    },
    ...overrides,
  };
}

describe('pilotRolloutGate', () => {
  it('passes review gate when the packet is review-ready even if go-no-go is still blocked', () => {
    const packet = createPacket({
      readiness: {
        missingEvidence: [],
        missingApprovals: [{ role: 'operations', status: 'pending', notes: null }],
        readyForReview: true,
        readyForGoNoGo: false,
      },
    });

    const result = evaluatePilotRolloutGate(packet, { mode: 'review' });

    expect(result.ready).toBe(true);
    expect(result.missingApprovals).toHaveLength(1);
  });

  it('fails go-no-go gate when approvals are still pending', () => {
    const packet = createPacket({
      readiness: {
        missingEvidence: [],
        missingApprovals: [{ role: 'qa_release', status: 'pending', notes: null }],
        readyForReview: true,
        readyForGoNoGo: false,
      },
    });

    const result = evaluatePilotRolloutGate(packet, { mode: 'go-no-go' });

    expect(result.ready).toBe(false);
    expect(renderPilotRolloutGateSummary(result)).toContain('Missing approvals: qa_release');
  });

  it('fails review gate when evidence is missing', () => {
    const packet = createPacket({
      readiness: {
        missingEvidence: [{ key: 'auth_smoke', label: 'Auth Smoke Summary', status: 'missing' }],
        missingApprovals: [],
        readyForReview: false,
        readyForGoNoGo: false,
      },
    });

    const result = evaluatePilotRolloutGate(packet, { mode: 'review' });

    expect(result.ready).toBe(false);
    expect(renderPilotRolloutGateSummary(result)).toContain('Missing evidence: Auth Smoke Summary');
  });

  it('builds a batch approval template from the current missing approvals', () => {
    const result = evaluatePilotRolloutGate(createPacket({
      readiness: {
        missingEvidence: [],
        missingApprovals: [
          { role: 'food_science', status: 'pending', notes: null },
          { role: 'qa_release', status: 'pending', notes: 'Waiting for QA duty roster.' },
        ],
        readyForReview: true,
        readyForGoNoGo: false,
      },
    }), { mode: 'go-no-go' });

    expect(buildPilotRolloutApprovalUpdatesTemplate(result, { generatedAt: '2026-04-08T05:10:00.000Z' })).toEqual({
      generatedAt: '2026-04-08T05:10:00.000Z',
      gateMode: 'go-no-go',
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
      updates: [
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
          notes: 'Waiting for QA duty roster.',
        },
      ],
    });
  });
});