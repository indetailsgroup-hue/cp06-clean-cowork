// src/features/channel-profitability/utils/index.ts
// Barrel for the pure, DB-decoupled Channel Profitability (A15) core: channel-input
// resolution, revenue math, margin decomposition, KPI computation, and channel ranking,
// plus the camelCase compute types they operate on. These functions are deterministic and
// property-tested in-memory.
//
// NOTE: the compute types here (SalesType, SubChannel, A14BasisSource, ...) intentionally
// SHARE names with the snake_case API shapes in ../types/channelProfitability. The
// feature-root barrel re-exports this module under a namespace so the two never collide.

export * from './types';
export * from './channelInputResolution';
export * from './revenueMath';
export * from './marginDecomposition';
export * from './kpi';
export * from './ranking';
