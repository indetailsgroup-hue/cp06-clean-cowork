// src/features/ai-assistant-autonomy-ladder/hooks/useAutonomousActions.ts
// Read-only hook for the filterable, RLS-scoped append-only autonomous action log
// via Supabase RPC (get_autonomous_actions).
// Requirements: 9.1, 9.2, 9.3, 11.1, 11.2

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { AutonomousActionLogEntry } from '../types/autonomy';
import { autonomousActionsKeys } from './autonomyQueryKeys';
import { retryAutonomyQuery } from './autonomyErrors';

// ===== Parameter Types =====

export interface AutonomousActionFilters {
  action_type?: string;
  site_code?: string;
  // executed_at range bounds (ISO timestamps); any combination may be unset.
  from?: string;
  to?: string;
}

// ===== Fetch =====

async function fetchAutonomousActions(
  filters: AutonomousActionFilters,
): Promise<AutonomousActionLogEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_autonomous_actions is SECURITY INVOKER + RLS-scoped; it filters by any
  // combination of action_type, site_code, and an executed_at date range, returning
  // only rows for permitted sites. Unset filters are passed as null so the RPC's
  // `(p_x is null or ...)` predicates leave that dimension unconstrained
  // (Req 9.1, 9.2, 9.3, 11.1, 11.2).
  const { data, error } = await supabase.rpc('get_autonomous_actions', {
    p_action_type: filters.action_type ?? null,
    p_site_code: filters.site_code ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as AutonomousActionLogEntry[];
}

export function useAutonomousActions(
  filters: AutonomousActionFilters = {},
  options?: Omit<
    UseQueryOptions<AutonomousActionLogEntry[]>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<AutonomousActionLogEntry[]>({
    queryKey: autonomousActionsKeys.list(filters),
    queryFn: () => fetchAutonomousActions(filters),
    retry: retryAutonomyQuery,
    ...options,
  });
}
