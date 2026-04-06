import { createEmptyScenario } from '../../lib/pricing';
import type { PricingScenario, PricingScenarioMap } from '../../types/pricing';

export function updatePricingScenarioMap({
  actorName,
  current,
  selectedCpId,
  updater,
}: {
  actorName: string;
  current: PricingScenarioMap;
  selectedCpId: string;
  updater: (scenario: PricingScenario) => PricingScenario | null;
}): PricingScenarioMap {
  const currentScenario = current[selectedCpId] ?? createEmptyScenario(selectedCpId, actorName);
  const nextScenario = updater(currentScenario);

  if (!nextScenario) {
    return current;
  }

  return {
    ...current,
    [selectedCpId]: nextScenario,
  };
}