// src/features/ai-assistant-autonomy-ladder/hooks/useUpsertActionType.ts
// Mutation hook for upsert_action_type (SECURITY DEFINER RPC) via TanStack
// React Query + Supabase. Registers / updates an action type in the autonomy
// registry: the RPC forces risk_class=high when r02_bound and rejects a
// max_allowed_tier above the risk-class ceiling (check_violation). Governance
// write authority (admin/operations) is re-checked server-side (42501).
// Requirements: 1.6, 8.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  actionTypeSchema,
  type ActionTypeFormInput,
} from '../schemas/actionTypeSchema';
import {
  AUTONOMY_MUTATION_INVALIDATION,
  invalidateAutonomyQueries,
} from './autonomyQueryKeys';
import {
  retryAutonomyQuery,
  toAutonomyRpcError,
  type AutonomyRpcError,
} from './autonomyErrors';

async function upsertActionType(input: ActionTypeFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the registry shape + refinements (non-low ⇒ ceiling ≤ L1,
  // r02_bound ⇒ high; Req 1.6). The RPC re-derives/forces high for r02_bound and
  // re-checks the ceiling, raising check_violation on a mismatch.
  const { action_type, risk_class, max_allowed_tier, r02_bound, description } =
    actionTypeSchema.parse(input);

  const { data, error } = await supabase.rpc('upsert_action_type', {
    p_action_type: action_type,
    p_risk_class: risk_class,
    p_max_allowed_tier: max_allowed_tier,
    p_r02_bound: r02_bound,
    p_description: description,
  });

  if (error) {
    throw toAutonomyRpcError(error);
  }

  // Returns the affected action_type_registry id (uuid).
  return data as string;
}

/**
 * Mutation hook for `upsert_action_type`. On success it invalidates the registry
 * catalog plus the policy and KPI reads (a changed ceiling / risk_class /
 * r02_bound shifts the resolved effective tier). Permission-denied (42501) and
 * validation (23514/check_violation) surface as a non-retryable AutonomyRpcError.
 */
export function useUpsertActionType() {
  const queryClient = useQueryClient();

  return useMutation<string, AutonomyRpcError, ActionTypeFormInput>({
    mutationFn: upsertActionType,
    retry: retryAutonomyQuery,
    onSuccess: () => {
      invalidateAutonomyQueries(
        queryClient,
        AUTONOMY_MUTATION_INVALIDATION.upsertActionType,
      );
    },
  });
}
