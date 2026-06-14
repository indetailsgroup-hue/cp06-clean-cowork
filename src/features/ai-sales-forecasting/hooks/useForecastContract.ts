// src/features/ai-sales-forecasting/hooks/useForecastContract.ts
// Read-only hook for the 14-day forecast contract (revenue base + adjusted) via Supabase RPC
// Requirements: 7.1, 7.2

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { forecastContractQuerySchema } from '../schemas/querySchema';
import type { ForecastContractDay } from '../types/forecasting';

// ===== Query Key Factory =====

export const forecastContractKeys = {
  all: ['forecast_contract'] as const,
  detail: (siteCode: string) =>
    [...forecastContractKeys.all, siteCode] as const,
};

// ===== Fetch =====

async function fetchForecastContract(
  siteCode: string,
): Promise<ForecastContractDay[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the input against the shared query schema (Req 7.1).
  const { site_code } = forecastContractQuerySchema.parse({ site_code: siteCode });

  // get_forecast_contract is SECURITY INVOKER + RLS-scoped; it returns one row
  // per Horizon_Day with the revenue base and the adjusted value (base with the
  // active day override applied) — read only, no side effects (Req 7.1, 7.2).
  const { data, error } = await supabase.rpc('get_forecast_contract', {
    p_site_code: site_code,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as ForecastContractDay[];
}

export function useForecastContract(
  siteCode: string | undefined,
  options?: Omit<
    UseQueryOptions<ForecastContractDay[]>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<ForecastContractDay[]>({
    queryKey: forecastContractKeys.detail(siteCode ?? ''),
    queryFn: () => fetchForecastContract(siteCode as string),
    enabled: Boolean(siteCode) && (options?.enabled ?? true),
    ...options,
  });
}
