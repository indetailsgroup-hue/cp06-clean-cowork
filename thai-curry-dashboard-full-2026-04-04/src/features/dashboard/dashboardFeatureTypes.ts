import type { CurryPaste } from '../../types/curryPaste';

export interface DashboardFeatureProps {
  selectedCpId: string;
  onSelectedCpChange: (cpId: string) => void;
}

export type DashboardToastTone = 'success' | 'warning' | 'error';

export interface DashboardToastState {
  message: string;
  tone: DashboardToastTone;
}

export interface DashboardGpChartEntry {
  id: string;
  gp: number;
  fill: string;
}

export interface DashboardOverviewMetrics {
  averageTargetGp: number;
  averageYield: number;
  ccpCoveredItems: number;
  gpChartData: DashboardGpChartEntry[];
  highestGpItem: CurryPaste;
  lowGpItems: number;
  protectedItems: number;
  sampleCalculatedGp: number;
  sampleRaw: number;
  sampleSelling: number;
}