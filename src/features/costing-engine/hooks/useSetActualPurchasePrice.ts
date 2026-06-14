// src/features/costing-engine/hooks/useSetActualPurchasePrice.ts
// Mutation hook for set_actual_purchase_price (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Records a realized Actual_Purchase_Price into the A14-owned input
// table (the A11 upgrade point). The RPC re-checks the Costing_Role (42501),
// re-validates Ingredient/site/brand + per-row window order (check_violation), and
// rejects an overlapping window via the exclusion constraint (unique_violation). On
// success it invalidates the actual-price, actual-cost, menu-cost, and audit reads.
// Requirements: 3.1, 10.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  actualPriceSchema,
  type ActualPriceFormInput,
} from '../schemas/actualPriceSchema';
import {
  COSTING_MUTATION_INVALIDATION,
  invalidateCostingQueries,
} from './costingQueryKeys';
import {
  retryCostingQuery,
  toCostingRpcError,
  type CostingRpcError,
} from './costingErrors';

async function setActualPurchasePrice(
  input: ActualPriceFormInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate shape + window order + scope/site coherence (Req 3.4). The RPC
  // re-validates Ingredient/site/brand and rejects overlapping windows server-side.
  const price = actualPriceSchema.parse(input);

  const { data, error } = await supabase.rpc('set_actual_purchase_price', {
    p_ingredient_ref: price.ingredient_ref,
    p_scope: price.scope,
    p_site_code: price.site_code,
    p_brand_scope: price.brand_scope,
    p_unit_price: price.unit_price,
    p_base_uom: price.base_uom,
    p_effective_date: price.effective_date,
    p_effective_end: price.effective_end,
    p_a11_source_ref: price.a11_source_ref ?? null,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the new actual_purchase_price id (uuid).
  return data as string;
}

/**
 * Mutation hook for `set_actual_purchase_price`. On success it invalidates the
 * actual-price, actual-cost, menu-cost, and audit reads. Permission-denied (42501) and
 * validation (check_violation / unique_violation) surface as a non-retryable
 * CostingRpcError.
 */
export function useSetActualPurchasePrice() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, ActualPriceFormInput>({
    mutationFn: setActualPurchasePrice,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.setActualPurchasePrice,
      );
    },
  });
}
