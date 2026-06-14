// src/features/ai-sales-forecasting/hooks/useItemForecast.ts
// Read-only hook for the per-horizon item drill-down (qty base + adjusted) via Supabase RPC
// Requirements: 7.1, 7.2

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { itemForecastQuerySchema } from '../schemas/querySchema';
import type { ForecastContractItem } from '../types/forecasting';

// ===== Parameter Types =====

export interface ItemForecastParams {
  site_code: string;
  horizon_day: number;
}

// ===== Query Key Factory =====

export const itemForecastKeys = {
  all: ['item_forecast'] as const,
  detail: (siteCode: string, horizonDay: number) =>
    [...itemForecastKeys.all, siteCode, horizonDay] as const,
};

// ===== Fetch =====

async function fetchItemForecast(
  params: ItemForecastParams,
): Promise<ForecastContractItem[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate site_code format + horizon_day range (1–14) (Req 7.2).
  const { site_code, horizon_day } = itemForecastQuerySchema.parse(params);

  // get_item_forecast is SECURITY INVOKER + RLS-scoped; it returns one row per
  // Menu_Item_Ref with qty base and qty adjusted (base with the active item
  // override applied) for the selected horizon day (Req 7.2).
  const { data, error } = await supabase.rpc('get_item_forecast', {
    p_site_code: site_code,
    p_horizon_day: horizon_day,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as ForecastContractItem[];
}

export function useItemForecast(
  params: Partial<ItemForecastParams>,
  options?: Omit<
    UseQueryOptions<ForecastContractItem[]>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled =
    Boolean(params.site_code) &&
    typeof params.horizon_day === 'number' &&
    (options?.enabled ?? true);

  return useQuery<ForecastContractItem[]>({
    queryKey: itemForecastKeys.detail(
      params.site_code ?? '',
      params.horizon_day ?? 0,
    ),
    queryFn: () => fetchItemForecast(params as ItemForecastParams),
    enabled,
    ...options,
  });
}
