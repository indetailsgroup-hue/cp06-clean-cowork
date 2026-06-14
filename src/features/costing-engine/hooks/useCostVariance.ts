// src/features/costing-engine/hooks/useCostVariance.ts
// Read-only hook for the CostVariance rows of a subject in a period via the Supabase RPC
// get_cost_variance(p_subject, p_period). The subject is matched against the standard
// snapshot's recipe_version_id / menu_item_id. Each row carries the total, price, and
// usage/yield variance components plus variance_percent (null = undefined when
// StandardCost was zero — Req 4.4). The RPC returns a jsonb array (possibly empty) and is
// SECURITY INVOKER + RLS-scoped.
// Requirements: 4.1, 4.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { SalesType } from '../types/costing';
import { varianceKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// The per-row shape returned by get_cost_variance (augments the stored cost_variance row
// with the resolved standard-snapshot subject identity).
export interface CostVarianceReadRow {
  id: string;
  subject: string;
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
}

// ===== Fetch =====

async function fetchCostVariance(
  subject: string,
  period: string,
): Promise<CostVarianceReadRow[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_cost_variance', {
    p_subject: subject,
    p_period: period,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  return (data ?? []) as CostVarianceReadRow[];
}

export function useCostVariance(
  subject: string,
  period: string,
  options?: Omit<UseQueryOptions<CostVarianceReadRow[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<CostVarianceReadRow[]>({
    queryKey: varianceKeys.list(subject, period),
    queryFn: () => fetchCostVariance(subject, period),
    enabled: subject.length > 0 && period.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
