// src/features/ai-assistant-autonomy-ladder/hooks/useAutonomyKpis.ts
// Read-only hook for the RLS-scoped autonomy KPI aggregates (proposal acceptance,
// reversal rate, time-to-action, guardrail catch rate, and the zero-r02_bound
// safety invariant) via Supabase RPC (get_autonomy_kpis).
// Requirements: 10.1, 10.2, 10.3, 11.2

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { AutonomyKpis } from '../types/autonomy';
import { autonomyKpisKeys } from './autonomyQueryKeys';
import { retryAutonomyQuery } from './autonomyErrors';

// ===== Parameter Types =====

export interface AutonomyKpiFilters {
  site_code?: string;
  // performed window bounds (ISO timestamps); any combination may be unset.
  from?: string;
  to?: string;
}

// ===== Fetch =====

async function fetchAutonomyKpis(
  filters: AutonomyKpiFilters,
): Promise<AutonomyKpis | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_autonomy_kpis is SECURITY INVOKER + RLS-scoped; it returns a single KPI row
  // (rates null when their denominator is zero, r02_bound_autonomous_executions
  // always zero) for permitted sites. Unset filters are passed as null so the RPC's
  // `(p_x is null or ...)` predicates leave that dimension unconstrained
  // (Req 10.1, 10.2, 10.3, 11.2).
  const { data, error } = await supabase.rpc('get_autonomy_kpis', {
    p_site_code: filters.site_code ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as AutonomyKpis[];
  return rows[0] ?? null;
}

export function useAutonomyKpis(
  filters: AutonomyKpiFilters = {},
  options?: Omit<UseQueryOptions<AutonomyKpis | null>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<AutonomyKpis | null>({
    queryKey: autonomyKpisKeys.detail(filters),
    queryFn: () => fetchAutonomyKpis(filters),
    retry: retryAutonomyQuery,
    ...options,
  });
}
