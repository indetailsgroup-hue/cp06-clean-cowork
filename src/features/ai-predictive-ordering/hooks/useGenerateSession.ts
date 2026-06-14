// src/features/ai-predictive-ordering/hooks/useGenerateSession.ts
// Mutation hook for generate_ordering_session (SECURITY DEFINER RPC) via
// TanStack React Query + Supabase. Reads the forecast contract, explodes to
// ingredient demand, nets against on-hand + projected, groups one PO per
// supplier in `draft`, and returns the new ordering_session id.
// Requirements: 5.1, 6.1, 6.3, 8.2, 9.1 (task scope); generation: 1.x–4.x

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { sessionSchema } from '../schemas/sessionSchema';
import {
  ORDERING_MUTATION_INVALIDATION,
  invalidateOrderingQueries,
} from './orderingQueryKeys';
import {
  retryOrderingMutation,
  toOrderingRpcError,
  type OrderingRpcError,
} from './orderingErrors';

// Per-ingredient on-hand / projected inputs supplied to the generation RPC.
// On-hand is the manager's starting count for the session; projected is stock
// already arriving within the coverage window. Both are keyed by ingredient_id.
export interface OnHandInput {
  ingredient_id: string;
  on_hand: number;
}

export interface ProjectedInput {
  ingredient_id: string;
  projected_on_delivery: number;
}

export interface GenerateSessionInput {
  site_code: string;
  coverage_start_day: number;
  coverage_days: number;
  on_hand: OnHandInput[];
  projected: ProjectedInput[];
}

async function generateOrderingSession(
  input: GenerateSessionInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the site_code + coverage window fits the 14-day horizon (Req 2.1,
  // 2.3); the site is re-validated against get_active_site_codes() in the RPC.
  const { site_code, coverage_start_day, coverage_days } = sessionSchema.parse({
    site_code: input.site_code,
    coverage_start_day: input.coverage_start_day,
    coverage_days: input.coverage_days,
  });

  const { data, error } = await supabase.rpc('generate_ordering_session', {
    p_site_code: site_code,
    p_coverage_start_day: coverage_start_day,
    p_coverage_days: coverage_days,
    p_on_hand: input.on_hand,
    p_projected: input.projected,
  });

  if (error) {
    throw toOrderingRpcError(error);
  }

  // The RPC returns the new ordering_session id (uuid).
  return data as string;
}

export function useGenerateSession() {
  const queryClient = useQueryClient();

  return useMutation<string, OrderingRpcError, GenerateSessionInput>({
    mutationFn: generateOrderingSession,
    retry: retryOrderingMutation,
    onSuccess: () => {
      // A new session adds the session header, one PO per supplier, their lines,
      // and a session_generated audit entry.
      invalidateOrderingQueries(
        queryClient,
        ORDERING_MUTATION_INVALIDATION.generate,
      );
    },
  });
}
