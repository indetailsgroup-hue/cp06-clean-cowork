// src/features/ai-assistant-autonomy-ladder/hooks/useExecuteAutonomousAction.ts
// Mutation hook for execute_autonomous_action (SECURITY DEFINER RPC) via TanStack
// React Query + Supabase. Resolves the ceiling-clamped / R-02-locked effective
// tier, then for L0/L1 records an advisory/proposal outcome (no state change) and
// for L2/L3 runs the guardrail: on pass it performs the governed effect and
// appends exactly one autonomous_action_log row; on fail it demotes to L1 and
// writes one escalation_record with zero state change. The RPC re-checks
// can_manage_autonomy for the site (42501).
// Requirements: 4.1, 8.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  executeActionSchema,
  type ExecuteActionFormInput,
} from '../schemas/executeActionSchema';
import type { ExecuteActionOutcome } from '../types/autonomy';
import {
  AUTONOMY_MUTATION_INVALIDATION,
  invalidateAutonomyQueries,
} from './autonomyQueryKeys';
import {
  retryAutonomyQuery,
  toAutonomyRpcError,
  type AutonomyRpcError,
} from './autonomyErrors';

async function executeAutonomousAction(
  input: ExecuteActionFormInput,
): Promise<ExecuteActionOutcome> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the action_type + payload + canonical site_code (Req 4.1); the site
  // is re-validated against get_active_site_codes() inside the RPC.
  const { action_type, payload, site_code, agent_run_id } =
    executeActionSchema.parse(input);

  const { data, error } = await supabase.rpc('execute_autonomous_action', {
    p_action_type: action_type,
    p_payload: payload,
    p_site_code: site_code,
    p_agent_run_id: agent_run_id ?? null,
  });

  if (error) {
    throw toAutonomyRpcError(error);
  }

  // Returns the resolved tier, guardrail result, the appended log id (on a
  // pass / advisory record) or the escalation id (on a fail), and the L3
  // reversible window when set.
  return data as ExecuteActionOutcome;
}

/**
 * Mutation hook for `execute_autonomous_action`. On success it invalidates the
 * autonomous-actions log, the escalation queue, and the KPI reads (an execution
 * appends a log row or an escalation, both of which move the aggregates).
 * Permission-denied (42501) and validation (23514/check_violation) surface as a
 * non-retryable AutonomyRpcError.
 */
export function useExecuteAutonomousAction() {
  const queryClient = useQueryClient();

  return useMutation<
    ExecuteActionOutcome,
    AutonomyRpcError,
    ExecuteActionFormInput
  >({
    mutationFn: executeAutonomousAction,
    retry: retryAutonomyQuery,
    onSuccess: () => {
      invalidateAutonomyQueries(
        queryClient,
        AUTONOMY_MUTATION_INVALIDATION.executeAction,
      );
    },
  });
}
