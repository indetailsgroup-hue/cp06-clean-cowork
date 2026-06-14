// src/features/costing-engine/hooks/useResolveCostRate.ts
// Read-only hook resolving the single CostRate in effect for an ingredient on a costing
// date via the Supabase RPC resolve_cost_rate(p_ingredient_ref, p_scope, p_site_code,
// p_brand_scope, p_costing_date). The RPC applies site-over-brand precedence and returns
// EITHER the resolved rate OR an explicit { error: 'no_rate_in_effect', ... } jsonb —
// NEVER a default or zero rate (Req 1.4, 1.5, 1.6). RLS on cost_rate scopes visibility,
// so an out-of-scope rate resolves to the same no_rate_in_effect result.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { CostScope } from '../types/costing';
import { resolveCostRateKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// The resolved rate shape returned by resolve_cost_rate on success.
export interface ResolvedCostRate {
  id: string;
  ingredient_ref: string;
  scope: CostScope;
  site_code: string | null;
  unit_cost: number;
  base_uom: string;
  effective_date: string;
  effective_end: string | null;
}

// The explicit "no rate in effect" outcome — a normal successful response (the data),
// never a thrown error.
export interface NoRateInEffect {
  error: 'no_rate_in_effect';
  ingredient_ref: string;
  costing_date: string;
}

export type ResolveCostRateResult = ResolvedCostRate | NoRateInEffect;

export function isNoRateInEffect(
  result: ResolveCostRateResult,
): result is NoRateInEffect {
  return (result as NoRateInEffect).error === 'no_rate_in_effect';
}

export interface ResolveCostRateArgs {
  ingredientRef: string;
  scope: CostScope;
  siteCode: string | null;
  brandScope: string;
  costingDate: string; // ISO calendar date
}

// ===== Fetch =====

async function fetchResolveCostRate(
  args: ResolveCostRateArgs,
): Promise<ResolveCostRateResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('resolve_cost_rate', {
    p_ingredient_ref: args.ingredientRef,
    p_scope: args.scope,
    p_site_code: args.siteCode,
    p_brand_scope: args.brandScope,
    p_costing_date: args.costingDate,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  return data as ResolveCostRateResult;
}

export function useResolveCostRate(
  args: ResolveCostRateArgs,
  options?: Omit<UseQueryOptions<ResolveCostRateResult>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<ResolveCostRateResult>({
    queryKey: resolveCostRateKeys.detail(
      args.ingredientRef,
      args.scope,
      args.siteCode,
      args.brandScope,
      args.costingDate,
    ),
    queryFn: () => fetchResolveCostRate(args),
    enabled:
      args.ingredientRef.length > 0 &&
      args.brandScope.length > 0 &&
      args.costingDate.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
