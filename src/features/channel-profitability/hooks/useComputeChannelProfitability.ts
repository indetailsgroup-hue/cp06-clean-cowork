// src/features/channel-profitability/hooks/useComputeChannelProfitability.ts
// Mutation hook for compute_channel_profitability (SECURITY DEFINER RPC, migration
// 20260609000004) via TanStack React Query + Supabase. Resolves the in-effect ChannelPrice /
// AggregatorCommission / PlatformFee, obtains the A14_Cost_Basis VERBATIM, derives
// NetRevenue / margins / KPIs / viability, and writes a `draft` profitability_snapshot with
// full provenance.
//
// The RPC FAILS CLOSED when the required A14 cost basis is missing, unposted, or otherwise
// unavailable: it raises `channel_cost_unavailable` `using errcode = 'check_violation'`
// (Req 2.7). That surfaces here as a non-retryable ChannelProfitabilityRpcError whose
// `channelCostUnavailable` flag lets the UI render its dedicated fail-closed banner rather
// than a generic validation error. The RPC also re-checks the Costing_Role (42501) and
// re-validates scope/site/brand (check_violation). On success it invalidates the
// profitability, ranking, and audit reads.
// Requirements: 1.1, 2.7, 7.3, 7.4

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  computeProfitabilitySchema,
  type ComputeProfitabilityInput,
} from '../schemas/computeProfitabilitySchema';
import {
  CHANNEL_PROFITABILITY_MUTATION_INVALIDATION,
  invalidateChannelProfitabilityQueries,
} from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
  type ChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

async function computeChannelProfitability(
  input: ComputeProfitabilityInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate request shape + Cost_Basis_Selector + food-cost denominator + VAT/promo +
  // viability threshold + scope/site coherence (Req 2.1, 2.3). The VERBATIM A14 cost basis
  // consumption and the fail-closed channel_cost_unavailable outcome are enforced
  // server-side.
  const req = computeProfitabilitySchema.parse(input);

  const { data, error } = await supabase.rpc('compute_channel_profitability', {
    p_menu_item_id: req.menu_item_id,
    p_recipe_version_id: req.recipe_version_id,
    p_base_sales_type: req.base_sales_type,
    p_sub_channel: req.sub_channel,
    p_scope: req.scope,
    p_site_code: req.site_code,
    p_brand_scope: req.brand_scope,
    p_costing_date: req.costing_date,
    p_cost_basis: req.cost_basis,
    p_food_cost_denominator: req.food_cost_denominator,
    p_promo_discount: req.promo_discount,
    p_promo_discount_is_fixed: req.promo_discount_is_fixed,
    p_vat_rate: req.vat_rate,
    p_viability_threshold: req.viability_threshold,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  // Returns the new draft profitability_snapshot id (uuid).
  return data as string;
}

/**
 * Mutation hook for `compute_channel_profitability`. On success it invalidates the
 * profitability, ranking, and audit reads. Permission-denied (42501) and validation
 * (check_violation), INCLUDING the fail-closed `channel_cost_unavailable` outcome (Req 2.7),
 * surface as a non-retryable ChannelProfitabilityRpcError — use `isChannelCostUnavailableError`
 * from the error helper to render the dedicated fail-closed banner.
 */
export function useComputeChannelProfitability() {
  const queryClient = useQueryClient();

  return useMutation<string, ChannelProfitabilityRpcError, ComputeProfitabilityInput>({
    mutationFn: computeChannelProfitability,
    retry: retryChannelProfitabilityQuery,
    onSuccess: () => {
      invalidateChannelProfitabilityQueries(
        queryClient,
        CHANNEL_PROFITABILITY_MUTATION_INVALIDATION.computeChannelProfitability,
      );
    },
  });
}
