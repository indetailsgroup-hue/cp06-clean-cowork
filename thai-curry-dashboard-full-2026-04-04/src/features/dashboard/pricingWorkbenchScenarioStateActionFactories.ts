import { updatePricingScenarioMap } from './pricingWorkbenchControllerUtils';
import type {
  ScenarioMapSetter,
  StatusReporter,
  UpdateSelectedScenario,
} from './pricingWorkbenchControllerActionTypes';
import type { PricingStatusTone } from './pricingWorkbenchTypes';

export function createStatusMessageReporter(
  onStatusMessage: (message: string, tone?: PricingStatusTone) => void,
): StatusReporter {
  return (message: string, tone: PricingStatusTone = 'success') => {
    onStatusMessage(message, tone);
  };
}

export function createSelectedScenarioUpdater({
  actorName,
  selectedCpId,
  setScenarios,
}: {
  actorName: string;
  selectedCpId: string;
  setScenarios: ScenarioMapSetter;
}): UpdateSelectedScenario {
  return (updater) => {
    setScenarios((current) => updatePricingScenarioMap({
      actorName,
      current,
      selectedCpId,
      updater,
    }));
  };
}