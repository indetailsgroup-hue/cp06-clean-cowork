import type { PricingWorkbenchProps } from './pricingWorkbenchTypes';
import { PricingWorkbenchContent } from './PricingWorkbenchContent';

export function PricingWorkbench({
  cpItems,
  selectedCpId,
  onSelectedCpChange,
  scenarios,
  setScenarios,
  actorName,
  onActorNameChange,
  onStatusMessage,
  onImportFile,
  onExportJson,
  onExportCsv,
}: PricingWorkbenchProps) {
  const selectedCp = cpItems.find((cp) => cp.id === selectedCpId) ?? cpItems[0];

  if (!selectedCp) {
    return null;
  }

  return (
    <PricingWorkbenchContent
      actorName={actorName}
      cpItems={cpItems}
      onActorNameChange={onActorNameChange}
      onExportCsv={onExportCsv}
      onExportJson={onExportJson}
      onImportFile={onImportFile}
      onSelectedCpChange={onSelectedCpChange}
      onStatusMessage={onStatusMessage}
      scenarios={scenarios}
      selectedCp={selectedCp}
      selectedCpId={selectedCpId}
      setScenarios={setScenarios}
    />
  );
}
