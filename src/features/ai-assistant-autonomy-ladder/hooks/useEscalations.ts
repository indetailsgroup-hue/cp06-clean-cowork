// src/features/ai-assistant-autonomy-ladder/hooks/useEscalations.ts
// Read-only hook for the filterable, RLS-scoped escalation queue via Supabase RPC
// (get_escalations).
// Requirements: 9.1, 11.1, 11.2

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { EscalationRecord } from '../types/autonomy';
import { escalationsKeys } from './autonomyQueryKeys';
import { retryAutonomyQuery } from './autonomyErrors';

// ===== Parameter Types =====

export interface EscalationFilters {
  site_code?: string;
  // When true, return only unresolved escalations.
  open_only?: boolean;
  // created_at range bounds (ISO timestamps); any combination may be unset.
  from?: string;
  to?: string;
}

// ===== Fetch =====

async function fetchEscalations(
  filters: EscalationFilters,
): Promise<EscalationRecord[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_escalations is SECURITY INVOKER + RLS-scoped; it filters by site_code, an
  // open-only flag, and a created_at date range, returning only escalations for
  // permitted sites. Unset filters are passed as null so the RPC's
  // `(p_x is null or ...)` predicates leave that dimension unconstrained
  // (Req 9.1, 11.1, 11.2).
  const { data, error } = await supabase.rpc('get_escalations', {
    p_site_code: filters.site_code ?? null,
    p_open_only: filters.open_only ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as EscalationRecord[];
}

export function useEscalations(
  filters: EscalationFilters = {},
  options?: Omit<UseQueryOptions<EscalationRecord[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<EscalationRecord[]>({
    queryKey: escalationsKeys.list(filters),
    queryFn: () => fetchEscalations(filters),
    retry: retryAutonomyQuery,
    ...options,
  });
}
