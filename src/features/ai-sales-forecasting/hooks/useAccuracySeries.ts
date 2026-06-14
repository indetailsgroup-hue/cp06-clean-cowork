// src/features/ai-sales-forecasting/hooks/useAccuracySeries.ts
// Read-only hook for the AI-vs-Manager-vs-Actual accuracy series (chart) via Supabase RPC
// Requirements: 5.5

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { accuracySeriesQuerySchema } from '../schemas/querySchema';
import type { AccuracySeriesPoint } from '../types/forecasting';

// ===== Parameter Types =====

export interface AccuracySeriesParams {
  site_code: string;
  from: string;
  to: string;
}

// ===== Query Key Factory =====

export const accuracySeriesKeys = {
  all: ['accuracy_series'] as const,
  range: (siteCode: string, from: string, to: string) =>
    [...accuracySeriesKeys.all, siteCode, from, to] as const,
};

// ===== Fetch =====

async function fetchAccuracySeries(
  params: AccuracySeriesParams,
): Promise<AccuracySeriesPoint[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate site_code format and the ordered date range (Req 5.5).
  const { site_code, from, to } = accuracySeriesQuerySchema.parse(params);

  // get_accuracy_series is SECURITY INVOKER + RLS-scoped; it returns the aligned
  // forecasted / manager_adjusted / actual series for the date range (Req 5.5).
  const { data, error } = await supabase.rpc('get_accuracy_series', {
    p_site_code: site_code,
    p_from: from,
    p_to: to,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as AccuracySeriesPoint[];
}

export function useAccuracySeries(
  params: Partial<AccuracySeriesParams>,
  options?: Omit<
    UseQueryOptions<AccuracySeriesPoint[]>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled =
    Boolean(params.site_code) &&
    Boolean(params.from) &&
    Boolean(params.to) &&
    (options?.enabled ?? true);

  return useQuery<AccuracySeriesPoint[]>({
    queryKey: accuracySeriesKeys.range(
      params.site_code ?? '',
      params.from ?? '',
      params.to ?? '',
    ),
    queryFn: () => fetchAccuracySeries(params as AccuracySeriesParams),
    enabled,
    ...options,
  });
}
