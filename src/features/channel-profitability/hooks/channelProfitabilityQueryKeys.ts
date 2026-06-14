// src/features/channel-profitability/hooks/channelProfitabilityQueryKeys.ts
// Centralized React Query key factories + per-mutation invalidation sets for the Channel
// Profitability (A15) feature. Both the read hooks (task 10.1: useChannelInputs /
// useResolveChannelInput / useChannelProfitability / useChannelRanking /
// useChannelProfitabilityAudit) and the mutation hooks (task 10.2: create/retire channel
// input, compute_channel_profitability, post_profitability_snapshot) import these factories
// so the invalidations on a successful mutation match the exact keys the read hooks
// subscribe with.
//
// The root strings are derived from the read RPC / table names in design.md so they stay
// stable across tasks:
//   channel_revenue_input (direct .from)  -> ['channel_inputs']
//   resolve_channel_input                 -> ['channel_resolve_input']
//   get_channel_profitability             -> ['channel_profitability']
//   get_channel_ranking                   -> ['channel_ranking']
//   get_channel_profitability_audit       -> ['channel_audit']
//
// Invalidating a root matches every nested key (TanStack Query prefix match), so a mutation
// can invalidate a whole read family without knowing its detail args.

import type { QueryKey, useQueryClient } from '@tanstack/react-query';
import type {
  ChannelInputKind,
  CostScope,
  SalesType,
  SubChannel,
} from '../types/channelProfitability';

// ===== Query Key Factories (shared with the read hooks, task 10.1) =====

// There is NO dedicated list read RPC for channel inputs; useChannelInputs drives a direct,
// RLS-scoped `.from('channel_revenue_input').select()` read keyed by menu item + brand scope.
export const channelInputKeys = {
  all: ['channel_inputs'] as const,
  lists: () => [...channelInputKeys.all, 'list'] as const,
  list: (menuItemId: string, brandScope: string) =>
    [...channelInputKeys.lists(), menuItemId, brandScope] as const,
};

// resolve_channel_input(p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope,
//                       p_site_code, p_brand_scope, p_computation_date)
export const resolveChannelInputKeys = {
  all: ['channel_resolve_input'] as const,
  details: () => [...resolveChannelInputKeys.all, 'detail'] as const,
  detail: (
    kind: ChannelInputKind,
    menuItemId: string,
    baseSalesType: SalesType,
    subChannel: SubChannel | null,
    scope: CostScope,
    siteCode: string | null,
    brandScope: string,
    computationDate: string,
  ) =>
    [
      ...resolveChannelInputKeys.details(),
      kind,
      menuItemId,
      baseSalesType,
      subChannel ?? '',
      scope,
      siteCode ?? '',
      brandScope,
      computationDate,
    ] as const,
};

// get_channel_profitability(p_menu_item_id, p_base_sales_type, p_sub_channel, p_costing_date)
export const channelProfitabilityKeys = {
  all: ['channel_profitability'] as const,
  details: () => [...channelProfitabilityKeys.all, 'detail'] as const,
  detail: (
    menuItemId: string,
    baseSalesType: SalesType,
    subChannel: SubChannel | null,
    costingDate: string,
  ) =>
    [
      ...channelProfitabilityKeys.details(),
      menuItemId,
      baseSalesType,
      subChannel ?? '',
      costingDate,
    ] as const,
};

// get_channel_ranking(p_menu_item_id, p_brand_scope, p_site_code, p_costing_date,
//                     p_viability_threshold)
export const channelRankingKeys = {
  all: ['channel_ranking'] as const,
  lists: () => [...channelRankingKeys.all, 'list'] as const,
  list: (
    menuItemId: string,
    brandScope: string,
    siteCode: string | null,
    costingDate: string | null,
    viabilityThreshold: number,
  ) =>
    [
      ...channelRankingKeys.lists(),
      menuItemId,
      brandScope,
      siteCode ?? '',
      costingDate ?? '',
      viabilityThreshold,
    ] as const,
};

// get_channel_profitability_audit(p_event_type, p_entity_ref, p_brand_scope, p_site_code,
//                                 p_channel, p_performed_by, p_from, p_to)
export const channelAuditKeys = {
  all: ['channel_audit'] as const,
  lists: () => [...channelAuditKeys.all, 'list'] as const,
  // The audit read accepts any combination of filters; the root still matches for
  // invalidation regardless of the filter object.
  list: (filters: object) => [...channelAuditKeys.lists(), filters] as const,
};

// Read-query roots. Invalidating a root matches every nested key (prefix match).
export const channelProfitabilityReadKeys = {
  channelInputs: channelInputKeys.all,
  resolveInput: resolveChannelInputKeys.all,
  profitability: channelProfitabilityKeys.all,
  ranking: channelRankingKeys.all,
  audit: channelAuditKeys.all,
} as const;

// ===== Per-mutation invalidation sets — only the reads each mutation affects =====
//
// Used by the task 10.2 mutation hooks. Every mutation appends to the
// channel_profitability_audit_log, so audit is invalidated broadly; each mutation
// additionally invalidates the entity families it mutates. A new/retired channel input
// shifts resolution and every downstream profitability/ranking read derived from it; a
// recompute or a post shifts the snapshot-derived profitability + ranking reads.

export const CHANNEL_PROFITABILITY_MUTATION_INVALIDATION = {
  // create_channel_input — a new effective-dated input; resolution + downstream results shift.
  createChannelInput: [
    channelProfitabilityReadKeys.channelInputs,
    channelProfitabilityReadKeys.resolveInput,
    channelProfitabilityReadKeys.profitability,
    channelProfitabilityReadKeys.ranking,
    channelProfitabilityReadKeys.audit,
  ],
  // retire_channel_input — closes an input's open window; resolution + downstream results shift.
  retireChannelInput: [
    channelProfitabilityReadKeys.channelInputs,
    channelProfitabilityReadKeys.resolveInput,
    channelProfitabilityReadKeys.profitability,
    channelProfitabilityReadKeys.ranking,
    channelProfitabilityReadKeys.audit,
  ],
  // compute_channel_profitability — a new draft profitability snapshot for a subject + channel.
  computeChannelProfitability: [
    channelProfitabilityReadKeys.profitability,
    channelProfitabilityReadKeys.ranking,
    channelProfitabilityReadKeys.audit,
  ],
  // post_profitability_snapshot — a draft snapshot becomes posted (immutable); reads shift.
  postProfitabilitySnapshot: [
    channelProfitabilityReadKeys.profitability,
    channelProfitabilityReadKeys.ranking,
    channelProfitabilityReadKeys.audit,
  ],
} satisfies Record<string, readonly QueryKey[]>;

// Invalidate a set of read-query roots on a successful mutation.
export function invalidateChannelProfitabilityQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}
