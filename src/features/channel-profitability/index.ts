// src/features/channel-profitability/index.ts
// Public feature barrel for Channel Profitability (A15). Re-exports the full feature surface
// — the UI components + top-level ChannelProfitabilityScreen, the React Query hooks (reads +
// mutations) with their query keys and typed errors, the API entity types, the Zod
// validation schemas, and the pure DB-decoupled compute core — so consumers import from one
// place: `import { ChannelProfitabilityScreen } from '@/features/channel-profitability'`.
//
// A15 does revenue/commission math, not cost math: it consumes the A14 cost basis VERBATIM
// and never recomputes it. This feature neither imports nor modifies the legacy
// src/utils/appDataCosting.ts, which is superseded (Req 8.5).
//
// The snake_case API types (./types) and the camelCase pure-core types (./utils)
// intentionally share names; the pure core is therefore re-exported under the
// `channelProfitabilityCore` namespace to keep both available without collision.

// ===== UI components + top-level screen =====
export * from './components';
export { ChannelProfitabilityScreen as default } from './components';

// ===== API entity types (snake_case RPC / DB shapes) =====
export type * from './types/channelProfitability';

// ===== React Query hooks — reads =====
export * from './hooks/useChannelInputs';
export * from './hooks/useResolveChannelInput';
export * from './hooks/useChannelProfitability';
export * from './hooks/useChannelRanking';
export * from './hooks/useChannelProfitabilityAudit';

// ===== React Query hooks — mutations =====
export * from './hooks/useComputeChannelProfitability';
export * from './hooks/usePostProfitabilitySnapshot';

// ===== Query keys + typed RPC errors =====
export * from './hooks/channelProfitabilityQueryKeys';
export * from './hooks/channelProfitabilityErrors';

// ===== Zod validation schemas =====
export * from './schemas/channelInputSchema';
export * from './schemas/computeProfitabilitySchema';
export * from './schemas/postSnapshotSchema';

// ===== Pure, DB-decoupled compute core (namespaced to avoid type-name collisions) =====
export * as channelProfitabilityCore from './utils';
