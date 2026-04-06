import type { PricingScenario } from '../../types/pricing';
import type { PricingStatusTone } from './pricingWorkbenchTypes';

export type PricingStatusMessage = {
  message: string;
  tone: PricingStatusTone;
};

export type ScenarioUpdateResult = {
  nextScenario: PricingScenario | null;
  status?: PricingStatusMessage;
};

export type FieldCommitResult = ScenarioUpdateResult & {
  draftResetValue?: string;
};