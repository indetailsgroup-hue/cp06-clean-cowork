// src/features/ai-sales-forecasting/hooks/useRecordSync.ts
// Mutation hook for record_input_sync (SECURITY DEFINER RPC) via TanStack React Query + Supabase
// Requirements: 3.1, 3.3, 3.4, 10.5, 11.1

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  recordInputSyncSchema,
  type RecordInputSyncFormInput,
} from '../schemas/syncSchema';
import {
  FORECAST_MUTATION_INVALIDATION,
  invalidateForecastQueries,
} from './forecastQueryKeys';

async function recordInputSync(input: RecordInputSyncFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the sync attempt; a failed status must carry an error_detail so the
  // failure is traceable while prior successful data is preserved (Req 3.4).
  const { site_code, source, status, record_count, error_detail } =
    recordInputSyncSchema.parse(input);

  const { data, error } = await supabase.rpc('record_input_sync', {
    p_site_code: site_code,
    p_source: source,
    p_status: status,
    p_record_count: record_count,
    p_error_detail: error_detail ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  // Returns the appended sync-log row id.
  return data as string;
}

export function useRecordSync() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, RecordInputSyncFormInput>({
    mutationFn: recordInputSync,
    onSuccess: () => {
      // A sync attempt updates freshness and writes an audit entry (Req 11.1).
      invalidateForecastQueries(
        queryClient,
        FORECAST_MUTATION_INVALIDATION.sync,
      );
    },
  });
}
