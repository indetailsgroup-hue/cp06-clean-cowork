// src/features/ai-assistant-autonomy-ladder/hooks/useResolveEscalation.ts
// Mutation hook for resolve_escalation (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. A permitted human marks an escalation_record resolved (sets
// resolved_at / resolved_by = resolve_actor()); the RPC performs NO retroactive
// autonomous execution and re-checks can_manage_autonomy for the escalation's
// site (42501).
// Requirements: 5.4, 8.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  AUTONOMY_MUTATION_INVALIDATION,
  invalidateAutonomyQueries,
} from './autonomyQueryKeys';
import {
  retryAutonomyQuery,
  toAutonomyRpcError,
  type AutonomyRpcError,
} from './autonomyErrors';

export interface ResolveEscalationInput {
  escalation_id: string;
}

async function resolveEscalation(
  input: ResolveEscalationInput,
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { error } = await supabase.rpc('resolve_escalation', {
    p_escalation_id: input.escalation_id,
  });

  if (error) {
    throw toAutonomyRpcError(error);
  }

  // resolve_escalation returns void: it marks the escalation resolved with no
  // retroactive autonomous execution (Req 5.4).
}

/**
 * Mutation hook for `resolve_escalation`. On success it invalidates the
 * escalation queue (the row becomes resolved) and the KPI reads. Permission-denied
 * (42501) and validation (23514/check_violation) surface as a non-retryable
 * AutonomyRpcError.
 */
export function useResolveEscalation() {
  const queryClient = useQueryClient();

  return useMutation<void, AutonomyRpcError, ResolveEscalationInput>({
    mutationFn: resolveEscalation,
    retry: retryAutonomyQuery,
    onSuccess: () => {
      invalidateAutonomyQueries(
        queryClient,
        AUTONOMY_MUTATION_INVALIDATION.resolveEscalation,
      );
    },
  });
}
