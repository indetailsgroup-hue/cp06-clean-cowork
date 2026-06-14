// src/features/channel-profitability/components/index.ts
// Public barrel for the Channel Profitability (A15) UI composition layer. Exports the full
// component surface — the channel-input form/list, the profitability compute/view panel, the
// reusable fail-closed notice, the KPI cards, the ranking table, the snapshot list (draft vs
// posted + post + correction-append), the audit viewer, and the top-level
// ChannelProfitabilityScreen. ChannelProfitabilityScreen is also re-exported as the default
// feature entry. This barrel neither imports nor modifies the legacy
// src/utils/appDataCosting.ts (Req 8.5).

// ===== Channel-revenue inputs =====
export { ChannelInputForm } from './ChannelInputForm';
export { ChannelInputList } from './ChannelInputList';

// ===== Profitability compute/view + KPIs + fail-closed notice =====
export { ProfitabilityPanel } from './ProfitabilityPanel';
export { ChannelKpiCards } from './ChannelKpiCards';
export type { ChannelKpiCardsProps } from './ChannelKpiCards';
export { ChannelCostUnavailableNotice } from './ChannelCostUnavailableNotice';
export type { ChannelCostUnavailableNoticeProps } from './ChannelCostUnavailableNotice';

// ===== Ranking =====
export { ChannelRankingTable } from './ChannelRankingTable';
export type { ChannelRankingTableProps } from './ChannelRankingTable';

// ===== Snapshots (draft/posted + post + correction-append) & audit =====
export { SnapshotList } from './SnapshotList';
export { ProfitabilityAuditViewer } from './ProfitabilityAuditViewer';

// ===== Top-level screen =====
export { ChannelProfitabilityScreen } from './ChannelProfitabilityScreen';

// Default feature entry point.
export { ChannelProfitabilityScreen as default } from './ChannelProfitabilityScreen';
