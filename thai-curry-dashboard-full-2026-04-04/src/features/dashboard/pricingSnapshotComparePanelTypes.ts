import type {
  AnalyticsArchiveSnapshot,
  DetailedPresetUsageDeltaItem,
  DetailedRiskCoverageDeltaItem,
  GroupRiskDeltaItem,
  GroupUsageDeltaItem,
  MostUsedPresetGroup,
} from './pricingSnapshotAnalyticsTypes';

export interface PricingSnapshotComparePanelModel {
  analyticsLabel: string;
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  detailedPresetUsageDeltas: DetailedPresetUsageDeltaItem[];
  detailedRiskCoverageDeltas: DetailedRiskCoverageDeltaItem[];
  groupRiskDeltas: GroupRiskDeltaItem[];
  groupUsageDeltas: GroupUsageDeltaItem[];
  isAutoBaselineCompare: boolean;
  mostUsedPresetGroup: MostUsedPresetGroup;
  riskCount: number;
  riskDelta: number | null;
  selectedAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  selectedArchiveId: string;
  totalPresetUses: number;
  usageDelta: number | null;
}

export interface PricingSnapshotComparePanelActions {
  onClearSelectedAnalyticsComparison: () => void;
}

export interface PricingSnapshotComparePanelProps {
  model: PricingSnapshotComparePanelModel;
  actions: PricingSnapshotComparePanelActions;
}