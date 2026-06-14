// src/features/ai-sales-forecasting/hooks/useRecordAccuracy.ts
// Mutation hook for record_day_close_accuracy (SECURITY DEFINER RPC) via TanStack React Query + Supabase
// Requirements: 5.2, 5.3, 5.4, 10.5, 11.1

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  recordAccuracySchema,
  type RecordAccuracyFormInput,
} from '../schemas/accuracySchema';
import {
  FORECAST_MUTATION_INVALIDATION,
  invalidateForecastQueries,
} from './forecastQueryKeys';

async function recordDayCloseAccuracy(
  input: RecordAccuracyFormInput,
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the Day_Close actuals (non-negative). The forecasted /
  // manager-adjusted values and abs/pct error are resolved and computed
  // server-side; pct_error is omitted when actual is zero (Req 5.3, 5.4).
  const { site_code, target_date, actual, item_actuals } =
    recordAccuracySchema.parse(input);

  // p_actuals carries the branch revenue actual plus optional per-item actuals.
  // The RPC reads the branch actual from `p_actuals->>'revenue'`, so the form's
  // `actual` field is mapped to the `revenue` key to match that jsonb contract.
  const { error } = await supabase.rpc('record_day_close_accuracy', {
    p_site_code: site_code,
    p_target_date: target_date,
    p_actuals: {
      revenue: actual,
      item_actuals: item_actuals ?? {},
    },
  });

  if (error) {
    throw new Error(error.message);
  }
}

export function useRecordAccuracy() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, RecordAccuracyFormInput>({
    mutationFn: recordDayCloseAccuracy,
    onSuccess: () => {
      // Recording actuals updates the accuracy series and writes an audit entry.
      invalidateForecastQueries(
        queryClient,
        FORECAST_MUTATION_INVALIDATION.accuracy,
      );
    },
  });
}
