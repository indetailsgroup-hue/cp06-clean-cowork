// src/features/costing-engine/hooks/useActualPrices.ts
// Read-only hook listing the effective-dated Actual_Purchase_Prices for an ingredient +
// brand scope.
//
// ADAPTATION: like cost rates, the A14 read surface has NO dedicated list RPC for the
// actual_purchase_price input table (the A11 upgrade-point seam). To back the
// ActualPriceEditor / actual-cost UI, this hook reads the table DIRECTLY via a
// RLS-scoped `.from('actual_purchase_price').select()` — the same read policy applied to
// the read RPCs gates these rows (migration 20260608000002_costing_rls.sql), so the
// client cannot widen access. Writes still flow ONLY through the SECURITY DEFINER
// set_actual_purchase_price RPC (task 15.2). When A11 Procurement ships, this table
// becomes a read-through projection of A11-owned purchase orders / receipts / credit
// notes and this hook continues to work unchanged.
// Requirements: 3.6

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { ActualPurchasePrice } from '../types/costing';
import { actualPriceKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// ===== Fetch =====

async function fetchActualPrices(
  ingredientRef: string,
  brandScope: string,
): Promise<ActualPurchasePrice[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase
    .from('actual_purchase_price')
    .select('*')
    .eq('ingredient_ref', ingredientRef)
    .eq('brand_scope', brandScope)
    .order('effective_date', { ascending: false });

  if (error) {
    throw toCostingRpcError(error);
  }

  return (data ?? []) as ActualPurchasePrice[];
}

export function useActualPrices(
  ingredientRef: string,
  brandScope: string,
  options?: Omit<UseQueryOptions<ActualPurchasePrice[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<ActualPurchasePrice[]>({
    queryKey: actualPriceKeys.list(ingredientRef, brandScope),
    queryFn: () => fetchActualPrices(ingredientRef, brandScope),
    enabled: ingredientRef.length > 0 && brandScope.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
