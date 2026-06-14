// src/features/channel-profitability/hooks/useChannelInputs.ts
// Read-only hook listing the effective-dated channel-revenue inputs (ChannelPrice /
// AggregatorCommission / PlatformFee) for a menu item + brand scope.
//
// ADAPTATION: the A15 read surface exposes resolve_channel_input (the single input in effect
// on a date) but NO dedicated list/browse RPC for channel inputs (see the read-RPC migration
// 20260609000006_channel_rpc_reads — only resolve_channel_input, get_channel_profitability,
// get_channel_ranking, and get_channel_profitability_audit are defined). To support a
// channel-input history listing UI (effective windows by menu item / channel / kind with a
// retire action), this hook reads the channel_revenue_input table DIRECTLY via an RLS-scoped
// `.from('channel_revenue_input').select()` — the same read policy
// (`(is_finance_reader() or is_costing_role()) and (is_governance_role() or
// has_brand_site_access(brand_scope))`, migration 20260609000002_channel_rls.sql) applied to
// the read RPCs gates these rows, so the client cannot widen access. Writes still flow ONLY
// through the SECURITY DEFINER RPCs (the create/retire mutations are appended to this file in
// task 10.2).
// Requirements: 1.7

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { ChannelRevenueInputRow } from '../types/channelProfitability';
import {
  channelInputSchema,
  type ChannelInputFormInput,
} from '../schemas/channelInputSchema';
import {
  channelInputKeys,
  CHANNEL_PROFITABILITY_MUTATION_INVALIDATION,
  invalidateChannelProfitabilityQueries,
} from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
  type ChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

// ===== Fetch =====

async function fetchChannelInputs(
  menuItemId: string,
  brandScope: string,
): Promise<ChannelRevenueInputRow[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Direct, RLS-scoped read of the effective-dated input history for this menu item +
  // brand scope, newest window first. RLS (channel_revenue_input_read) restricts visibility.
  const { data, error } = await supabase
    .from('channel_revenue_input')
    .select('*')
    .eq('menu_item_id', menuItemId)
    .eq('brand_scope', brandScope)
    .order('effective_date', { ascending: false });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  return (data ?? []) as ChannelRevenueInputRow[];
}

export function useChannelInputs(
  menuItemId: string,
  brandScope: string,
  options?: Omit<UseQueryOptions<ChannelRevenueInputRow[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<ChannelRevenueInputRow[]>({
    queryKey: channelInputKeys.list(menuItemId, brandScope),
    queryFn: () => fetchChannelInputs(menuItemId, brandScope),
    enabled: menuItemId.length > 0 && brandScope.length > 0,
    retry: retryChannelProfitabilityQuery,
    ...options,
  });
}

// ===== Mutations (task 10.2) =====
//
// Both writes route through the SECURITY DEFINER write RPCs (migration 20260609000003).
// The RPCs re-check the Costing_Role (42501), re-validate the MenuItem / site / brand and
// per-row window order (check_violation), and reject an overlapping effective-dated window
// via the `exclude using gist` constraint + explicit pre-check (unique_violation). On
// success each invalidates the channel-input, resolve-input, profitability, ranking, and
// audit reads so resolution + every downstream result re-fetches.

async function createChannelInput(input: ChannelInputFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate shape + per-kind range + window order + scope/site + VAT coherence (Req 1.1,
  // 1.4, 1.5, 1.6, 2.3). The RPC re-validates the MenuItem / site / brand and rejects
  // overlapping windows server-side.
  const channelInput = channelInputSchema.parse(input);

  const { data, error } = await supabase.rpc('create_channel_input', {
    p_kind: channelInput.kind,
    p_menu_item_id: channelInput.menu_item_id,
    p_base_sales_type: channelInput.base_sales_type,
    p_sub_channel: channelInput.sub_channel,
    p_scope: channelInput.scope,
    p_site_code: channelInput.site_code,
    p_brand_scope: channelInput.brand_scope,
    p_value: channelInput.value,
    p_vat_handling: channelInput.vat_handling,
    p_effective_date: channelInput.effective_date,
    p_effective_end: channelInput.effective_end,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  // Returns the new channel_revenue_input id (uuid).
  return data as string;
}

/**
 * Mutation hook for `create_channel_input`. On success it invalidates the channel-input,
 * resolve-input, profitability, ranking, and audit reads. Permission-denied (42501) and
 * validation (check_violation / unique_violation) surface as a non-retryable
 * ChannelProfitabilityRpcError.
 * Requirements: 1.1, 7.3, 7.4
 */
export function useCreateChannelInput() {
  const queryClient = useQueryClient();

  return useMutation<string, ChannelProfitabilityRpcError, ChannelInputFormInput>({
    mutationFn: createChannelInput,
    retry: retryChannelProfitabilityQuery,
    onSuccess: () => {
      invalidateChannelProfitabilityQueries(
        queryClient,
        CHANNEL_PROFITABILITY_MUTATION_INVALIDATION.createChannelInput,
      );
    },
  });
}

export interface RetireChannelInputInput {
  input_id: string;
  effective_end: string;
}

async function retireChannelInput(input: RetireChannelInputInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('retire_channel_input', {
    p_input_id: input.input_id,
    p_effective_end: input.effective_end,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  // Returns the retired channel_revenue_input id (uuid).
  return data as string;
}

/**
 * Mutation hook for `retire_channel_input`. Closes an input's open window at an effective
 * end date (append-style end; never deletes history). On success it invalidates the
 * channel-input, resolve-input, profitability, ranking, and audit reads. Permission-denied
 * (42501) and validation (check_violation) surface as a non-retryable
 * ChannelProfitabilityRpcError.
 * Requirements: 1.1, 7.3, 7.4
 */
export function useRetireChannelInput() {
  const queryClient = useQueryClient();

  return useMutation<string, ChannelProfitabilityRpcError, RetireChannelInputInput>({
    mutationFn: retireChannelInput,
    retry: retryChannelProfitabilityQuery,
    onSuccess: () => {
      invalidateChannelProfitabilityQueries(
        queryClient,
        CHANNEL_PROFITABILITY_MUTATION_INVALIDATION.retireChannelInput,
      );
    },
  });
}
