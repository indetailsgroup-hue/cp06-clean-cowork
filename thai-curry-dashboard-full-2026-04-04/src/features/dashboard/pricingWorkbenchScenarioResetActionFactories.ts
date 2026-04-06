import { createEmptyScenario } from '../../lib/pricing';
import type { PricingApprovalStatus } from '../../types/pricing';
import { buildApprovalStatusScenario } from './pricingWorkbenchControllerUtils';
import type {
  ScenarioMapSetter,
  StatusReporter,
  UpdateSelectedScenario,
} from './pricingWorkbenchControllerActionTypes';

export function createResetSelectedScenarioHandler({
  actorName,
  selectedCpId,
  setScenarios,
  showStatusMessage,
}: {
  actorName: string;
  selectedCpId: string;
  setScenarios: ScenarioMapSetter;
  showStatusMessage: StatusReporter;
}): () => void {
  return () => {
    setScenarios((current) => ({
      ...current,
      [selectedCpId]: createEmptyScenario(selectedCpId, actorName),
    }));
    showStatusMessage('รีเซ็ตข้อมูลสูตรนี้แล้ว', 'warning');
  };
}

export function createApprovalStatusHandler({
  actorName,
  updateSelectedScenario,
}: {
  actorName: string;
  updateSelectedScenario: UpdateSelectedScenario;
}): (status: PricingApprovalStatus) => void {
  return (status: PricingApprovalStatus) => {
    updateSelectedScenario((currentScenario) => buildApprovalStatusScenario({
      actorName,
      scenario: currentScenario,
      status,
    }));
  };
}