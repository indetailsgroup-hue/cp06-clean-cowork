// src/features/channel-profitability/hooks/useResolveChannelInput.ts
// Read-only hook resolving the single channel-revenue input in effect for a MenuItem +
// Channel + scope on a computation date via the Supabase RPC resolve_channel_input(p_kind,
// p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope,
// p_computation_date). The RPC applies site-over-brand precedence and returns EITHER the
// resolved input OR an explicit { error: 'no_input_in_effect', kind, channel,
// computation_date } jsonb — NEVER a default or zero value (Req 1.7, 1.8, 1.9). RLS on
// channel_revenue_input scopes visibility, so an out-of-scope input resolves to the same
// no_input_in_effect result.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  ChannelInputKind,
  CostScope,
  SalesType,
  SubChannel,
  VatHandling,
} from '../types/channelProfitability';
import { resolveChannelInputKeys } from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

// The resolved input shape returned by resolve_channel_input on success.
export interface ResolvedChannelInput {
  id: string;
  kind: ChannelInputKind;
  menu_item_id: string;
  base_sales_type: SalesType;
  sub_channel: SubChannel | null;
  scope: CostScope;
  site_code: string | null;
  brand_scope: string;
  value: number;
  vat_handling: VatHandling | null;
  effective_date: string;
  effective_end: string | null;
}

// The explicit "no input in effect" outcome — a normal successful response (the data),
// never a thrown error.
export interface NoInputInEffect {
  error: 'no_input_in_effect';
  kind: ChannelInputKind;
  channel: string; // canonical channel id: '{base_sales_type}:{sub_channel}'
  computation_date: string;
}

export type ResolveChannelInputResult = ResolvedChannelInput | NoInputInEffect;

export function isNoInputInEffect(
  result: ResolveChannelInputResult,
): result is NoInputInEffect {
  return (result as NoInputInEffect).error === 'no_input_in_effect';
}

export interface ResolveChannelInputArgs {
  kind: ChannelInputKind;
  menuItemId: string;
  baseSalesType: SalesType;
  subChannel: SubChannel | null;
  scope: CostScope;
  siteCode: string | null;
  brandScope: string;
  computationDate: string; // ISO calendar date
}

// ===== Fetch =====

async function fetchResolveChannelInput(
  args: ResolveChannelInputArgs,
): Promise<ResolveChannelInputResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('resolve_channel_input', {
    p_kind: args.kind,
    p_menu_item_id: args.menuItemId,
    p_base_sales_type: args.baseSalesType,
    p_sub_channel: args.subChannel,
    p_scope: args.scope,
    p_site_code: args.siteCode,
    p_brand_scope: args.brandScope,
    p_computation_date: args.computationDate,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  return data as ResolveChannelInputResult;
}

export function useResolveChannelInput(
  args: ResolveChannelInputArgs,
  options?: Omit<UseQueryOptions<ResolveChannelInputResult>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<ResolveChannelInputResult>({
    queryKey: resolveChannelInputKeys.detail(
      args.kind,
      args.menuItemId,
      args.baseSalesType,
      args.subChannel,
      args.scope,
      args.siteCode,
      args.brandScope,
      args.computationDate,
    ),
    queryFn: () => fetchResolveChannelInput(args),
    enabled:
      args.menuItemId.length > 0 &&
      args.brandScope.length > 0 &&
      args.computationDate.length > 0,
    retry: retryChannelProfitabilityQuery,
    ...options,
  });
}
