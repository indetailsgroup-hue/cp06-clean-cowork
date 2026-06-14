// src/features/channel-profitability/hooks/useChannelProfitability.ts
// Read-only hook for the computed/posted channel profitability result + provenance for a
// MenuItem + Channel on a costing date via the Supabase RPC get_channel_profitability(
// p_menu_item_id, p_base_sales_type, p_sub_channel, p_costing_date). The RPC returns the most
// relevant profitability_snapshot (posted over draft, then most-recently-created) as jsonb,
// including the derived margins, KPIs (null when their own denominator is zero/absent),
// provenance, and a14_cost_basis_source — or null when no matching snapshot is visible to the
// caller. SECURITY INVOKER + RLS-scoped (the Finance/Costing gate over the C12 governance
// UNION). Requirements: 2.9, 3.x.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  ProfitabilitySnapshot,
  SalesType,
  SubChannel,
} from '../types/channelProfitability';
import { channelProfitabilityKeys } from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

// The RPC returns the full snapshot row as jsonb, or null when nothing is visible.
export type ChannelProfitabilityResult = ProfitabilitySnapshot | null;

export interface ChannelProfitabilityArgs {
  menuItemId: string;
  baseSalesType: SalesType;
  subChannel: SubChannel | null;
  costingDate: string; // ISO calendar date
}

// ===== Fetch =====

async function fetchChannelProfitability(
  args: ChannelProfitabilityArgs,
): Promise<ChannelProfitabilityResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_channel_profitability', {
    p_menu_item_id: args.menuItemId,
    p_base_sales_type: args.baseSalesType,
    p_sub_channel: args.subChannel,
    p_costing_date: args.costingDate,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  return (data ?? null) as ChannelProfitabilityResult;
}

export function useChannelProfitability(
  args: ChannelProfitabilityArgs,
  options?: Omit<UseQueryOptions<ChannelProfitabilityResult>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<ChannelProfitabilityResult>({
    queryKey: channelProfitabilityKeys.detail(
      args.menuItemId,
      args.baseSalesType,
      args.subChannel,
      args.costingDate,
    ),
    queryFn: () => fetchChannelProfitability(args),
    enabled: args.menuItemId.length > 0 && args.costingDate.length > 0,
    retry: retryChannelProfitabilityQuery,
    ...options,
  });
}
