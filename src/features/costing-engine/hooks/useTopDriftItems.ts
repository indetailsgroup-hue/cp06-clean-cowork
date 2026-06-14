// src/features/costing-engine/hooks/useTopDriftItems.ts
// Read-only hook for the top Drift_Items KPI via the Supabase RPC get_top_drift_items(
// p_brand_scope, p_site_code, p_period, p_threshold, p_limit). The RPC ranks cost_variance
// rows for the brand/site/period by abs(total_variance) descending (deterministic id
// tie-break), classifies a Drift_Item where abs(variance_percent) exceeds the threshold,
// and returns up to p_limit rows each carrying the variance components, variance_percent,
// food_cost_percent (null — selling-price seam, Req 5.4) and is_drift_item. SECURITY
// INVOKER + RLS-scoped to the principal's accessible sites/brands (Req 5.5).
// Requirements: 5.1, 5.2, 5.3, 5.4, 5.5

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { SalesType } from '../types/costing';
import { driftKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// The per-row shape returned by get_top_drift_items.
export interface DriftItem {
  id: string;
  standard_snapshot_id: string;
  actual_snapshot_id: string;
  recipe_version_id: string | null;
  menu_item_id: string | null;
  sales_type: SalesType | null;
  brand_scope: string;
  site_code: string | null;
  period: string;
  total_variance: number;
  price_variance: number;
  usage_yield_variance: number;
  variance_percent: number | null;
  food_cost_percent: number | null; // null = undefined (selling-price seam, Req 5.4)
  is_drift_item: boolean;
}

export interface TopDriftItemsArgs {
  brandScope: string;
  siteCode: string | null; // null = brand-wide (no site filter)
  period: string;
  threshold: number;
  limit: number;
}

// ===== Fetch =====

async function fetchTopDriftItems(args: TopDriftItemsArgs): Promise<DriftItem[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_top_drift_items', {
    p_brand_scope: args.brandScope,
    p_site_code: args.siteCode,
    p_period: args.period,
    p_threshold: args.threshold,
    p_limit: args.limit,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  return (data ?? []) as DriftItem[];
}

export function useTopDriftItems(
  args: TopDriftItemsArgs,
  options?: Omit<UseQueryOptions<DriftItem[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<DriftItem[]>({
    queryKey: driftKeys.list(
      args.brandScope,
      args.siteCode,
      args.period,
      args.threshold,
      args.limit,
    ),
    queryFn: () => fetchTopDriftItems(args),
    enabled: args.brandScope.length > 0 && args.period.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
