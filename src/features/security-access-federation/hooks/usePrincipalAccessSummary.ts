// src/features/security-access-federation/hooks/usePrincipalAccessSummary.ts
// Read-only hook for a principal's partial-tolerant access summary via Supabase RPC
// Requirements: 10.4, 11.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { PrincipalAccessSummary } from '../types/federation';

// ===== Query Key Factory =====

export const principalAccessSummaryKeys = {
  all: ['principal_access_summary'] as const,
  detail: (principalId: string) =>
    [...principalAccessSummaryKeys.all, principalId] as const,
};

// ===== Fetch =====

async function fetchPrincipalAccessSummary(
  principalId: string,
): Promise<PrincipalAccessSummary> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_principal_access_summary returns a JSON object assembled from
  // independent sub-queries. A failure in any single component yields that
  // component as null with partial = true rather than failing the whole
  // request (Req 10.4).
  const { data, error } = await supabase.rpc('get_principal_access_summary', {
    p_principal_id: principalId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const summary = (data ?? null) as Partial<PrincipalAccessSummary> | null;

  // Normalize the partial-tolerant shape: components are nullable and the
  // partial flag defaults to true when the response is missing entirely.
  return {
    active_grants: summary?.active_grants ?? null,
    projection: summary?.projection ?? null,
    latest_decisions: summary?.latest_decisions ?? null,
    partial: summary?.partial ?? summary == null,
  };
}

export function usePrincipalAccessSummary(
  principalId: string | undefined,
  options?: Omit<
    UseQueryOptions<PrincipalAccessSummary>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<PrincipalAccessSummary>({
    queryKey: principalAccessSummaryKeys.detail(principalId ?? ''),
    queryFn: () => fetchPrincipalAccessSummary(principalId as string),
    enabled: Boolean(principalId) && (options?.enabled ?? true),
    ...options,
  });
}
