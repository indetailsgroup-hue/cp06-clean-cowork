// src/features/ai-assistant-autonomy-ladder/hooks/useSetAutonomyPolicy.ts
// Mutation hooks for set_autonomy_policy / retire_autonomy_policy (SECURITY
// DEFINER RPCs) via TanStack React Query + Supabase. set_autonomy_policy creates
// a scoped tier configuration within the registry ceiling + effective window;
// retire_autonomy_policy ends a policy's window. The RPCs re-check
// can_manage_autonomy (site scope) / is_autonomy_admin (global+role) and reject a
// tier above the action type's ceiling (check_violation).
// Requirements: 2.3, 8.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { policySchema, type PolicyFormInput } from '../schemas/policySchema';
import {
  AUTONOMY_MUTATION_INVALIDATION,
  invalidateAutonomyQueries,
} from './autonomyQueryKeys';
import {
  retryAutonomyQuery,
  toAutonomyRpcError,
  type AutonomyRpcError,
} from './autonomyErrors';

export interface RetirePolicyInput {
  policy_id: string;
}

// ===== set_autonomy_policy =====

async function setAutonomyPolicy(input: PolicyFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the scope/scope_ref shape (global ⇒ no ref; role|site ⇒ ref present;
  // Req 2.1). The RPC re-validates a site scope_ref against get_active_site_codes()
  // and rejects a tier above the registry ceiling (Req 2.2, 2.3; check_violation).
  const { action_type, scope, scope_ref, tier, effective_from, effective_to } =
    policySchema.parse(input);

  // Only forward the effective window when supplied so the RPC's SQL defaults
  // (p_effective_from default now(), p_effective_to default null) apply when the
  // form omits them — passing an explicit null would override now() and break the
  // effective-window resolution.
  const params: Record<string, unknown> = {
    p_action_type: action_type,
    p_scope: scope,
    p_scope_ref: scope_ref ?? null,
    p_tier: tier,
  };
  if (effective_from !== undefined) {
    params.p_effective_from = effective_from;
  }
  if (effective_to !== undefined) {
    params.p_effective_to = effective_to;
  }

  const { data, error } = await supabase.rpc('set_autonomy_policy', params);

  if (error) {
    throw toAutonomyRpcError(error);
  }

  // Returns the new autonomy_policy id (uuid).
  return data as string;
}

// ===== retire_autonomy_policy =====

async function retireAutonomyPolicy(input: RetirePolicyInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('retire_autonomy_policy', {
    p_policy_id: input.policy_id,
  });

  if (error) {
    throw toAutonomyRpcError(error);
  }

  // Returns the retired autonomy_policy id (uuid); its effective_to is set to now().
  return data as string;
}

/**
 * Exposes both scoped-policy mutations:
 * - `setPolicy`    -> set_autonomy_policy (create a scoped tier within the ceiling
 *   + effective window)
 * - `retirePolicy` -> retire_autonomy_policy (end a policy's effective window)
 * Both invalidate the policy + KPI reads on success (the effective tier changes).
 * Permission-denied (42501) and validation (23514/check_violation) surface as a
 * non-retryable AutonomyRpcError.
 */
export function useSetAutonomyPolicy() {
  const queryClient = useQueryClient();

  const setPolicy = useMutation<string, AutonomyRpcError, PolicyFormInput>({
    mutationFn: setAutonomyPolicy,
    retry: retryAutonomyQuery,
    onSuccess: () => {
      invalidateAutonomyQueries(
        queryClient,
        AUTONOMY_MUTATION_INVALIDATION.setPolicy,
      );
    },
  });

  const retirePolicy = useMutation<string, AutonomyRpcError, RetirePolicyInput>({
    mutationFn: retireAutonomyPolicy,
    retry: retryAutonomyQuery,
    onSuccess: () => {
      invalidateAutonomyQueries(
        queryClient,
        AUTONOMY_MUTATION_INVALIDATION.retirePolicy,
      );
    },
  });

  return { setPolicy, retirePolicy };
}
