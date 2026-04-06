import { CP_DATABASE } from '../../data/cpDatabase';
import { ExecutiveReport } from './ExecutiveReport';
import { DashboardOverview } from './DashboardOverview';
import { DashboardStatusToast } from './DashboardStatusToast';
import { PricingWorkbench } from './PricingWorkbench';
import { PricingSnapshot } from './PricingSnapshot';
import type { DashboardFeatureProps } from './dashboardFeatureTypes';
import { useDashboardFeatureController } from './useDashboardFeatureController';

const cpItems = Object.values(CP_DATABASE);

export function DashboardFeature({ selectedCpId, onSelectedCpChange }: DashboardFeatureProps) {
  const {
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
  } = useDashboardFeatureController({ cpItems });

  return (
    <div className="space-y-4">
      {statusToast && (
        <DashboardStatusToast message={statusToast.message} tone={statusToast.tone} />
      )}

      <DashboardOverview cpItems={cpItems} metrics={overviewMetrics} />

      <PricingWorkbench
        cpItems={cpItems}
        selectedCpId={selectedCpId}
        onSelectedCpChange={onSelectedCpChange}
        scenarios={scenarios}
        setScenarios={setScenarios}
        actorName={actorName}
        onActorNameChange={setActorName}
        onStatusMessage={showStatusMessage}
        onImportFile={handleImportFile}
        onExportJson={exportPricingAsJson}
        onExportCsv={exportPricingAsCsv}
      />

      <PricingSnapshot
        cpItems={cpItems}
        scenarios={scenarios}
        actorName={actorName}
        onSelectedCpChange={onSelectedCpChange}
        onBulkSendReadyToReview={bulkSendReadyToReview}
        onBulkApprovePassing={bulkApprovePassing}
        onBulkResetToDraft={bulkResetToDraft}
        onStatusMessage={showStatusMessage}
      />

      <ExecutiveReport cpItems={cpItems} scenarios={scenarios} />
    </div>
  );
}
