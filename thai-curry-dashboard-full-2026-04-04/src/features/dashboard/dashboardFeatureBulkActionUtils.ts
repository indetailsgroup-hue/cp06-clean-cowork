import {
  appendAuditEntry,
  calculatePricingMetrics,
  createAuditEntry,
  createEmptyScenario,
} from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type {
  PricingApprovalStatus,
  PricingScenario,
  PricingScenarioMap,
} from '../../types/pricing';
import type { DashboardToastState } from './dashboardFeatureTypes';

export function applyBulkScenarioStatusUpdate({
  actorName,
  auditMessage,
  cpIds,
  cpItems,
  currentScenarios,
  resolveNextStatus,
}: {
  actorName: string;
  auditMessage: string;
  cpIds: string[];
  cpItems: CurryPaste[];
  currentScenarios: PricingScenarioMap;
  resolveNextStatus: (scenario: PricingScenario, metrics: ReturnType<typeof calculatePricingMetrics>) => PricingApprovalStatus | null;
}): {
  nextScenarios: PricingScenarioMap;
  updatedCount: number;
} {
  let updatedCount = 0;
  const targetIds = new Set(cpIds);
  const nextScenarios: PricingScenarioMap = { ...currentScenarios };

  cpItems.forEach((cp) => {
    if (!targetIds.has(cp.id)) {
      return;
    }

    const scenario = currentScenarios[cp.id] ?? createEmptyScenario(cp.id, actorName);
    const metrics = calculatePricingMetrics(cp, scenario);
    const nextStatus = resolveNextStatus(scenario, metrics);

    if (!nextStatus) {
      return;
    }

    nextScenarios[cp.id] = appendAuditEntry(
      {
        ...scenario,
        approvalStatus: nextStatus,
        reviewedAt: new Date().toISOString(),
      },
      createAuditEntry('status-changed', auditMessage, actorName),
    );
    updatedCount += 1;
  });

  return { nextScenarios, updatedCount };
}

export function buildBulkActionToast({
  emptyMessage,
  successMessage,
  successTone,
  updatedCount,
}: {
  emptyMessage: string;
  successMessage: string;
  successTone: DashboardToastState['tone'];
  updatedCount: number;
}): DashboardToastState {
  return updatedCount > 0
    ? { message: successMessage.replace('{count}', updatedCount.toString()), tone: successTone }
    : { message: emptyMessage, tone: 'warning' };
}