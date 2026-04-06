import type { CurryPaste } from '../../types/curryPaste';
import type {
  DashboardToastTone,
} from './dashboardFeatureTypes';
import type {
  UseDashboardFeatureControllerOptions,
  UseDashboardFeatureControllerResult,
} from './dashboardFeatureControllerTypes';
import {
  createBulkScenarioStatusHandler,
  createExportPricingAsCsvHandler,
  createExportPricingAsJsonHandler,
  createHandleImportFileHandler,
  createShowStatusMessageHandler,
} from './dashboardFeatureControllerActionFactories';
import {
  useDashboardFeatureControllerState,
} from './dashboardFeatureControllerStateHooks';
import {
  buildDashboardOverviewMetrics,
} from './dashboardFeatureControllerUtils';

export function useDashboardFeatureController({
  cpItems,
}: UseDashboardFeatureControllerOptions): UseDashboardFeatureControllerResult {
  const {
    actorName,
    scenarios,
    setActorName,
    setScenarios,
    setStatusToast,
    statusToast,
  } = useDashboardFeatureControllerState(cpItems);

  const showStatusMessage = createShowStatusMessageHandler(setStatusToast) as (
    message: string,
    tone?: DashboardToastTone,
  ) => void;

  const overviewMetrics = buildDashboardOverviewMetrics(cpItems);

  const handleImportFile = createHandleImportFileHandler({
    actorName,
    cpItems,
    setScenarios,
  });

  const exportPricingAsJson = createExportPricingAsJsonHandler(cpItems, scenarios);
  const exportPricingAsCsv = createExportPricingAsCsvHandler(cpItems, scenarios);

  const bulkSendReadyToReview = createBulkScenarioStatusHandler({
    actorName,
    auditMessage: 'ส่งตรวจทานจาก bulk action',
    cpItems,
    emptyMessage: 'ไม่มีสูตรที่พร้อมส่งตรวจทานเพิ่ม',
    resolveNextStatus: (scenario, metrics) => (
      metrics.isReady && scenario.approvalStatus === 'draft' ? 'review' : null
    ),
    setScenarios,
    successMessage: 'ส่งตรวจทานแล้ว {count} สูตร',
    successTone: 'success',
  });

  const bulkApprovePassing = createBulkScenarioStatusHandler({
    actorName,
    auditMessage: 'อนุมัติราคาจาก bulk action',
    cpItems,
    emptyMessage: 'ไม่มีสูตรที่ผ่านเกณฑ์ให้อนุมัติเพิ่ม',
    resolveNextStatus: (scenario, metrics) => (
      metrics.isReady && metrics.calculatedGp !== null && metrics.calculatedGp >= 62 && scenario.approvalStatus !== 'approved'
        ? 'approved'
        : null
    ),
    setScenarios,
    successMessage: 'อนุมัติแล้ว {count} สูตร',
    successTone: 'success',
  });

  const bulkResetToDraft = createBulkScenarioStatusHandler({
    actorName,
    auditMessage: 'ย้อนสถานะเป็นร่างจาก bulk action',
    cpItems,
    emptyMessage: 'ไม่มีสูตรที่ต้องย้อนกลับเป็นร่าง',
    resolveNextStatus: (scenario) => (scenario.approvalStatus !== 'draft' ? 'draft' : null),
    setScenarios,
    successMessage: 'ตั้งเป็นร่างแล้ว {count} สูตร',
    successTone: 'warning',
  });

  return {
    actorName,
    bulkApprovePassing,
    bulkResetToDraft,
    bulkSendReadyToReview,
    exportPricingAsCsv,
    exportPricingAsJson,
    handleImportFile,
    overviewMetrics,
    scenarios,
    setActorName,
    setScenarios,
    showStatusMessage,
    statusToast,
  };
}