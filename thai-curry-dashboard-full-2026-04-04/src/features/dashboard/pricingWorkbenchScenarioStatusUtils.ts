import { appendAuditEntry, createAuditEntry, getApprovalStatusLabel, mergeAuditEntries } from '../../lib/pricing';
import type { PricingApprovalStatus, PricingAuditEntry, PricingScenario } from '../../types/pricing';

export function buildApprovalStatusScenario({
  actorName,
  scenario,
  status,
}: {
  actorName: string;
  scenario: PricingScenario;
  status: PricingApprovalStatus;
}): PricingScenario {
  return appendAuditEntry(
    {
      ...scenario,
      approvalStatus: status,
      reviewedAt: new Date().toISOString(),
    },
    createAuditEntry('status-changed', `เปลี่ยนสถานะเป็น ${getApprovalStatusLabel(status)}`, actorName),
  );
}

export function buildImportedTimelineScenario({
  actorName,
  entries,
  fileName,
  mode,
  scenario,
}: {
  actorName: string;
  entries: PricingAuditEntry[];
  fileName: string;
  mode: 'merge' | 'replace';
  scenario: PricingScenario;
}): PricingScenario {
  const mergedHistory = mode === 'replace'
    ? entries
    : mergeAuditEntries(scenario.history, entries);

  return appendAuditEntry(
    {
      ...scenario,
      history: mergedHistory,
    },
    createAuditEntry(
      'imported',
      `${mode === 'replace' ? 'แทนที่' : 'นำเข้า'} audit timeline จาก ${fileName}`,
      actorName,
    ),
  );
}