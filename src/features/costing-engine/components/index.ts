// src/features/costing-engine/components/index.ts
// Public barrel for the Costing Engine (A14) UI composition layer. Exports the full
// component surface — the cost-rate / actual-price editors, the standard / actual cost
// panels, the snapshot list, the variance / drift / menu-cost panels, the retroactive
// adjustment panel, the reusable fail-closed notice, the audit viewer, and the top-level
// CostingEngineScreen. CostingEngineScreen is also re-exported as the default feature
// entry. This barrel neither imports nor modifies the legacy src/utils/appDataCosting.ts
// (Req 11.5).

// ===== Cost rates + actual prices =====
export { CostRateForm } from './CostRateForm';
export { CostRateList } from './CostRateList';
export { ActualPriceEditor } from './ActualPriceEditor';

// ===== Standard / actual cost computation + snapshots =====
export { StandardCostPanel } from './StandardCostPanel';
export { ActualCostPanel } from './ActualCostPanel';
export { SnapshotList } from './SnapshotList';

// ===== Variance, drift KPI & menu cost =====
export { VariancePanel } from './VariancePanel';
export { TopDriftItems } from './TopDriftItems';
export { MenuCostPanel } from './MenuCostPanel';

// ===== Retroactive adjustments, fail-closed notice & audit =====
export { RetroAdjustmentPanel } from './RetroAdjustmentPanel';
export { ExplosionFailedNotice } from './ExplosionFailedNotice';
export type { ExplosionFailedNoticeProps } from './ExplosionFailedNotice';
export { CostAuditViewer } from './CostAuditViewer';

// ===== Top-level screen =====
export { CostingEngineScreen } from './CostingEngineScreen';

// Default feature entry point.
export { CostingEngineScreen as default } from './CostingEngineScreen';
