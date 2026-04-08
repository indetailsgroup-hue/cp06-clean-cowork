import { describe, expect, it } from 'vitest';

import {
  ensurePilotApprovalLedger,
  resolvePilotApprovalLedgerRole,
  updatePilotApprovalLedgerEntries,
  updatePilotApprovalLedgerEntry,
} from './lib/pilotApprovalLedger.mjs';

describe('pilotApprovalLedger', () => {
  it('creates a ledger from the template when one does not exist yet', () => {
    const ledger = ensurePilotApprovalLedger(null, {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(ledger.approvals.map((entry) => entry.role)).toEqual([
      'operations',
      'food_science',
      'qa_release',
      'branch_manager@BKK-SILOM-01',
    ]);
  });

  it('records an approved sign-off and resolves branch manager shorthand automatically', () => {
    const ledger = ensurePilotApprovalLedger(null, {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    expect(resolvePilotApprovalLedgerRole(ledger, 'branch_manager')).toBe('branch_manager@BKK-SILOM-01');

    const result = updatePilotApprovalLedgerEntry(ledger, {
      role: 'branch_manager',
      status: 'approved',
      approvedBy: 'branch.manager.bkk-silom-01@example.com',
      approvedAt: '2026-04-08T02:15:00.000Z',
      notes: 'Branch go-live readiness reviewed.',
    });

    expect(result.resolvedRole).toBe('branch_manager@BKK-SILOM-01');
    expect(result.updatedEntry).toEqual({
      role: 'branch_manager@BKK-SILOM-01',
      status: 'approved',
      approvedBy: 'branch.manager.bkk-silom-01@example.com',
      approvedAt: '2026-04-08T02:15:00.000Z',
      notes: 'Branch go-live readiness reviewed.',
    });
  });

  it('can move an approval back to pending and clear approval fields', () => {
    const approvedLedger = updatePilotApprovalLedgerEntry(ensurePilotApprovalLedger(null), {
      role: 'operations',
      status: 'approved',
      approvedBy: 'ops.lead@example.com',
      approvedAt: '2026-04-08T02:20:00.000Z',
      notes: 'Initial approval granted.',
    }).ledger;

    const result = updatePilotApprovalLedgerEntry(approvedLedger, {
      role: 'operations',
      status: 'pending',
      notes: 'Approval reopened after scope change.',
    });

    expect(result.updatedEntry).toEqual({
      role: 'operations',
      status: 'pending',
      approvedBy: null,
      approvedAt: null,
      notes: 'Approval reopened after scope change.',
    });
  });

  it('applies multiple approval updates in one batch and resolves shorthand roles', () => {
    const ledger = ensurePilotApprovalLedger(null, {
      branchSiteCode: 'BKK-SILOM-01',
      governanceSiteCode: 'BKK-HQ-01',
      marketScope: 'th',
    });

    const result = updatePilotApprovalLedgerEntries(ledger, [
      {
        role: 'operations',
        approvedBy: 'ops.lead@example.com',
      },
      {
        role: 'branch_manager',
        approvedBy: 'branch.manager.bkk-silom-01@example.com',
        notes: 'Branch schedule locked.',
      },
    ]);

    expect(result.updates).toHaveLength(2);
    expect(result.updates.map((update) => update.resolvedRole)).toEqual([
      'operations',
      'branch_manager@BKK-SILOM-01',
    ]);
    expect(result.ledger.approvals.find((entry) => entry.role === 'operations')).toMatchObject({
      status: 'approved',
      approvedBy: 'ops.lead@example.com',
    });
    expect(result.ledger.approvals.find((entry) => entry.role === 'branch_manager@BKK-SILOM-01')).toMatchObject({
      status: 'approved',
      approvedBy: 'branch.manager.bkk-silom-01@example.com',
      notes: 'Branch schedule locked.',
    });
  });
});