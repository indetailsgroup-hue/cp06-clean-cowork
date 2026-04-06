import type { Dispatch, SetStateAction } from 'react';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';
import type {
  DashboardOverviewMetrics,
  DashboardToastState,
  DashboardToastTone,
} from './dashboardFeatureTypes';

export interface UseDashboardFeatureControllerOptions {
  cpItems: CurryPaste[];
}

export interface UseDashboardFeatureControllerResult {
  actorName: string;
  bulkApprovePassing: (cpIds: string[]) => DashboardToastState;
  bulkResetToDraft: (cpIds: string[]) => DashboardToastState;
  bulkSendReadyToReview: (cpIds: string[]) => DashboardToastState;
  exportPricingAsCsv: () => void;
  exportPricingAsJson: () => void;
  handleImportFile: (file: File) => Promise<string>;
  overviewMetrics: DashboardOverviewMetrics;
  scenarios: PricingScenarioMap;
  setActorName: (value: string) => void;
  setScenarios: Dispatch<SetStateAction<PricingScenarioMap>>;
  showStatusMessage: (message: string, tone?: DashboardToastTone) => void;
  statusToast: DashboardToastState | null;
}