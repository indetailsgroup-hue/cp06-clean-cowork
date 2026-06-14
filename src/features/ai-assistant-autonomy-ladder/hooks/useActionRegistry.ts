// src/features/ai-assistant-autonomy-ladder/hooks/useActionRegistry.ts
// Read-only hook for the AI-action type registry (risk_class, ceiling, r02_bound)
// via Supabase RPC (get_action_registry).
// Requirements: 9.1, 11.1, 11.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { ActionTypeRegistryEntry } from '../types/autonomy';
import { actionRegistryKeys } from './autonomyQueryKeys';
import { retryAutonomyQuery } from './autonomyErrors';

// ===== Fetch =====

async function fetchActionRegistry(): Promise<ActionTypeRegistryEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_action_registry is SECURITY INVOKER + RLS-scoped; it returns the governance
  // config catalog (one row per AI-actionable action type) with its risk_class,
  // max_allowed_tier ceiling, and r02_bound flag — read only, no side effects
  // (Req 9.1, 11.1, 11.3).
  const { data, error } = await supabase.rpc('get_action_registry');

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as ActionTypeRegistryEntry[];
}

export function useActionRegistry(
  options?: Omit<
    UseQueryOptions<ActionTypeRegistryEntry[]>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<ActionTypeRegistryEntry[]>({
    queryKey: actionRegistryKeys.list(),
    queryFn: fetchActionRegistry,
    retry: retryAutonomyQuery,
    ...options,
  });
}
