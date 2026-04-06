import type { Dispatch, SetStateAction } from 'react';
import type { PricingScenario, PricingScenarioMap } from '../../types/pricing';
import type { PricingDraftValues, PricingStatusTone } from './pricingWorkbenchTypes';

export type DraftValuesSetter = Dispatch<SetStateAction<PricingDraftValues>>;
export type ImportMessageSetter = Dispatch<SetStateAction<string>>;
export type ScenarioMapSetter = Dispatch<SetStateAction<PricingScenarioMap>>;
export type StatusReporter = (message: string, tone?: PricingStatusTone) => void;
export type UpdateSelectedScenario = (updater: (scenario: PricingScenario) => PricingScenario | null) => void;