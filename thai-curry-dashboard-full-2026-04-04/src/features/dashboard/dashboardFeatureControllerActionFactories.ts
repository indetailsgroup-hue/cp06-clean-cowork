import type { Dispatch, SetStateAction } from 'react';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';
import type {
  DashboardToastState,
  DashboardToastTone,
} from './dashboardFeatureTypes';
import {
  applyBulkScenarioStatusUpdate,
  buildBulkActionToast,
  exportPricingRowsAsCsv,
  exportPricingRowsAsJson,
  importPricingFileWithAudit,
} from './dashboardFeatureControllerUtils';

type PricingScenarioSetter = Dispatch<SetStateAction<PricingScenarioMap>>;
type DashboardToastSetter = Dispatch<SetStateAction<DashboardToastState | null>>;

export function createShowStatusMessageHandler(
  setStatusToast: DashboardToastSetter,
): (message: string, tone?: DashboardToastTone) => void {
  return (message: string, tone: DashboardToastTone = 'success') => {
    setStatusToast({ message, tone });
  };
}

export function createHandleImportFileHandler({
  actorName,
  cpItems,
  setScenarios,
}: {
  actorName: string;
  cpItems: CurryPaste[];
  setScenarios: PricingScenarioSetter;
}): (file: File) => Promise<string> {
  return async (file: File) => {
    const result = await importPricingFileWithAudit({
      actorName,
      cpItems,
      file,
    });
    setScenarios(result.scenarios);
    return result.message;
  };
}

export function createExportPricingAsJsonHandler(
  cpItems: CurryPaste[],
  scenarios: PricingScenarioMap,
): () => void {
  return () => {
    exportPricingRowsAsJson(cpItems, scenarios);
  };
}

export function createExportPricingAsCsvHandler(
  cpItems: CurryPaste[],
  scenarios: PricingScenarioMap,
): () => void {
  return () => {
    exportPricingRowsAsCsv(cpItems, scenarios);
  };
}

export function createBulkScenarioStatusHandler({
  actorName,
  auditMessage,
  cpItems,
  emptyMessage,
  resolveNextStatus,
  setScenarios,
  successMessage,
  successTone,
}: {
  actorName: string;
  auditMessage: string;
  cpItems: CurryPaste[];
  emptyMessage: string;
  resolveNextStatus: Parameters<typeof applyBulkScenarioStatusUpdate>[0]['resolveNextStatus'];
  setScenarios: PricingScenarioSetter;
  successMessage: string;
  successTone: DashboardToastState['tone'];
}): (cpIds: string[]) => DashboardToastState {
  return (cpIds: string[]) => {
    let updatedCount = 0;

    setScenarios((current) => {
      const result = applyBulkScenarioStatusUpdate({
        actorName,
        auditMessage,
        cpIds,
        cpItems,
        currentScenarios: current,
        resolveNextStatus,
      });
      updatedCount = result.updatedCount;
      return result.nextScenarios;
    });

    return buildBulkActionToast({
      emptyMessage,
      successMessage,
      successTone,
      updatedCount,
    });
  };
}