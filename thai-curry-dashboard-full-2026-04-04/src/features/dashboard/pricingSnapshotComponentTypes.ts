import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';

export interface PricingSnapshotProps {
  cpItems: CurryPaste[];
  scenarios: PricingScenarioMap;
  actorName: string;
  onSelectedCpChange: (cpId: string) => void;
  onBulkSendReadyToReview: (cpIds: string[]) => { message: string; tone: 'success' | 'warning' | 'error' };
  onBulkApprovePassing: (cpIds: string[]) => { message: string; tone: 'success' | 'warning' | 'error' };
  onBulkResetToDraft: (cpIds: string[]) => { message: string; tone: 'success' | 'warning' | 'error' };
  onStatusMessage: (message: string, tone?: 'success' | 'warning' | 'error') => void;
}