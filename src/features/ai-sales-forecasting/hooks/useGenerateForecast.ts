// src/features/ai-sales-forecasting/hooks/useGenerateForecast.ts
// Mutation hook for generate_forecast (SECURITY DEFINER RPC) via TanStack React Query + Supabase
// Requirements: 1.1, 1.3, 1.4, 2.3, 10.5, 11.1

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { generateForecastSchema } from '../schemas/generateForecastSchema';
import {
  FORECAST_MUTATION_INVALIDATION,
  invalidateForecastQueries,
} from './forecastQueryKeys';

// Item line supplied to the generation RPC, keyed by horizon day. The pure
// baselineModel core computes these; the RPC re-checks item-sum coherence
// against the per-horizon revenue base before persisting (Req 2.3).
export interface GenerateForecastItemInput {
  horizon_day: number;
  menu_item_ref: string;
  qty: number;
  revenue: number;
}

export interface GenerateForecastInput {
  site_code: string;
  forecast_date: string;
  model_version?: string;
  // Deterministic digest of the input window + model_version (Req 1.4).
  input_hash?: string | null;
  // Per-horizon revenue base, index 0 => horizon_day 1 ... index 13 => horizon_day 14.
  revenue_by_horizon: number[];
  items: GenerateForecastItemInput[];
  tolerance?: number;
}

async function generateForecast(input: GenerateForecastInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the site_code / forecast_date / model_version portion (Req 1.5);
  // the site is re-validated against get_active_site_codes() inside the RPC.
  const { site_code, forecast_date, model_version } = generateForecastSchema.parse({
    site_code: input.site_code,
    forecast_date: input.forecast_date,
    model_version: input.model_version,
  });

  const { data, error } = await supabase.rpc('generate_forecast', {
    p_site_code: site_code,
    p_forecast_date: forecast_date,
    p_model_version: model_version,
    p_input_hash: input.input_hash ?? null,
    p_revenue_by_horizon: input.revenue_by_horizon,
    p_items: input.items,
    p_tolerance: input.tolerance ?? 0.01,
  });

  if (error) {
    throw new Error(error.message);
  }

  // The RPC returns the generation_run_id of the new immutable snapshot.
  return data as string;
}

export function useGenerateForecast() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, GenerateForecastInput>({
    mutationFn: generateForecast,
    onSuccess: () => {
      // A new run changes the contract + item forecasts and adds an audit entry;
      // accuracy comparisons also pick up the new snapshot (Req 11.1).
      invalidateForecastQueries(
        queryClient,
        FORECAST_MUTATION_INVALIDATION.generate,
      );
    },
  });
}
