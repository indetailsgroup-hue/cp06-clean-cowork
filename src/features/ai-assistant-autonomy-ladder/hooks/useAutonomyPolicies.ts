// src/features/ai-assistant-autonomy-ladder/hooks/useAutonomyPolicies.ts
// Read-only hook for the scoped autonomy policies (effective tier windows) via
// Supabase RPC (get_autonomy_policies). Optionally filtered by action_type.
// Requirements: 11.1, 11.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { AutonomyPolicy } from '../types/autonomy';
import { autonomyPoliciesKeys } from './autonomyQueryKeys';
import { retryAutonomyQuery } from './autonomyErrors';

// ===== Fetch =====

async function fetchAutonomyPolicies(
  actionType: string | null,
): Promise<AutonomyPolicy[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_autonomy_policies is SECURITY INVOKER + RLS-scoped; it returns the scoped
  // tier configurations (global / role / site) with their effective windows. The
  // optional action_type is passed as null so the RPC's `(p_action_type is null or
  // ...)` predicate leaves that dimension unconstrained (Req 11.1, 11.3).
  const { data, error } = await supabase.rpc('get_autonomy_policies', {
    p_action_type: actionType ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as AutonomyPolicy[];
}

export function useAutonomyPolicies(
  actionType?: string | null,
  options?: Omit<UseQueryOptions<AutonomyPolicy[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<AutonomyPolicy[]>({
    queryKey: autonomyPoliciesKeys.list(actionType ?? null),
    queryFn: () => fetchAutonomyPolicies(actionType ?? null),
    retry: retryAutonomyQuery,
    ...options,
  });
}
