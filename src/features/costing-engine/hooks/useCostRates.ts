// src/features/costing-engine/hooks/useCostRates.ts
// Read-only hook listing the effective-dated CostRates for an ingredient + brand scope.
//
// ADAPTATION: the A14 read surface exposes resolve_cost_rate (the single rate in effect
// on a date) but NO dedicated list/browse RPC for cost rates (see the read-RPC
// migrations 20260608000009 / 20260608000010 / 20260608000011 — only resolve_cost_rate,
// get_standard_cost, get_actual_cost, get_cost_variance, get_top_drift_items,
// get_menu_cost, get_cost_audit, get_retroactive_adjustments are defined). To support a
// rate-history listing UI (effective windows by ingredient/scope with a retire action),
// this hook reads the cost_rate table DIRECTLY via a RLS-scoped
// `.from('cost_rate').select()` — the same read policy
// (`(is_finance_reader() or is_costing_role()) and (is_governance_role() or
// has_brand_site_access(brand_scope))`, migration 20260608000002_costing_rls.sql)
// applied to the read RPCs gates these rows, so the client cannot widen access. Writes
// still flow ONLY through the SECURITY DEFINER RPCs (task 15.2).
// Requirements: 1.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { CostRateRow } from '../types/costing';
import { costRateKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// ===== Fetch =====

async function fetchCostRates(
  ingredientRef: string,
  brandScope: string,
): Promise<CostRateRow[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Direct, RLS-scoped read of the effective-dated rate history for this ingredient +
  // brand scope, newest window first. RLS (cost_rate_read) restricts visibility.
  const { data, error } = await supabase
    .from('cost_rate')
    .select('*')
    .eq('ingredient_ref', ingredientRef)
    .eq('brand_scope', brandScope)
    .order('effective_date', { ascending: false });

  if (error) {
    throw toCostingRpcError(error);
  }

  return (data ?? []) as CostRateRow[];
}

export function useCostRates(
  ingredientRef: string,
  brandScope: string,
  options?: Omit<UseQueryOptions<CostRateRow[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<CostRateRow[]>({
    queryKey: costRateKeys.list(ingredientRef, brandScope),
    queryFn: () => fetchCostRates(ingredientRef, brandScope),
    enabled: ingredientRef.length > 0 && brandScope.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
