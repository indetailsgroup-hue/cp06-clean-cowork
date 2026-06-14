// src/features/channel-profitability/hooks/useChannelRanking.ts
// Read-only hook for a MenuItem's channel ranking via the Supabase RPC get_channel_ranking(
// p_menu_item_id, p_brand_scope, p_site_code, p_costing_date, p_viability_threshold). The RPC
// ranks every offered Channel ASCENDING by ChannelMargin (least to most profitable) with a
// canonical channel-identifier tie-break, carries ChannelMargin / ContributionMargin /
// Profit_% / Channel_Food_Cost_% and the viability flag, returns any offered Channel whose A14
// basis was unavailable at compute time with a channel_cost_unavailable marker and NO rank
// position, and returns an EMPTY ranking (not an error) when the MenuItem offers no Channels.
// SECURITY INVOKER + RLS-scoped to the principal's accessible Site_Codes. Requirements:
// 4.1-4.7.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { SalesType, SubChannel } from '../types/channelProfitability';
import { channelRankingKeys } from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

// A single ranked Channel row (ascending by ChannelMargin; KPI percents null when their own
// denominator is zero/absent — Req 3.x, 4.3).
export interface ChannelRankingEntry {
  rank: number;
  channel: string; // canonical channel id: '{base_sales_type}:{sub_channel}'
  base_sales_type: SalesType;
  sub_channel: SubChannel | null;
  channel_margin: number;
  contribution_margin: number;
  profit_percent: number | null;
  channel_food_cost_percent: number | null;
  viability: boolean;
}

// An offered Channel with no computed snapshot (its A14 basis was unavailable, so compute
// failed closed and wrote no snapshot) — returned WITHOUT a rank position (Req 4.5).
export interface ChannelRankingUnavailableEntry {
  channel: string;
  base_sales_type: SalesType;
  sub_channel: SubChannel | null;
  marker: 'channel_cost_unavailable';
}

// The full ranking payload returned by get_channel_ranking.
export interface ChannelRankingResult {
  menu_item_id: string;
  brand_scope: string;
  site_code: string | null;
  costing_date: string | null;
  viability_threshold: number;
  ranking: ChannelRankingEntry[];
  unavailable: ChannelRankingUnavailableEntry[];
  least_profitable: string | null;
  most_profitable: string | null;
}

export interface ChannelRankingArgs {
  menuItemId: string;
  brandScope: string;
  siteCode?: string | null;
  costingDate?: string | null;
  viabilityThreshold?: number;
}

// ===== Fetch =====

async function fetchChannelRanking(
  args: ChannelRankingArgs,
): Promise<ChannelRankingResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_channel_ranking', {
    p_menu_item_id: args.menuItemId,
    p_brand_scope: args.brandScope,
    p_site_code: args.siteCode ?? null,
    p_costing_date: args.costingDate ?? null,
    p_viability_threshold: args.viabilityThreshold ?? 0,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  return data as ChannelRankingResult;
}

export function useChannelRanking(
  args: ChannelRankingArgs,
  options?: Omit<UseQueryOptions<ChannelRankingResult>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<ChannelRankingResult>({
    queryKey: channelRankingKeys.list(
      args.menuItemId,
      args.brandScope,
      args.siteCode ?? null,
      args.costingDate ?? null,
      args.viabilityThreshold ?? 0,
    ),
    queryFn: () => fetchChannelRanking(args),
    enabled: args.menuItemId.length > 0 && args.brandScope.length > 0,
    retry: retryChannelProfitabilityQuery,
    ...options,
  });
}
