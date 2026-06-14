// src/features/security-access-federation/hooks/useEffectiveAccess.ts
// Read-only hook resolving the current principal's effective access via Supabase RPC
// Requirements: 5.1, 11.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { EffectiveAccess } from '../types/federation';

// ===== Query Key Factory =====

export const effectiveAccessKeys = {
  all: ['effective_access'] as const,
  resolve: () => [...effectiveAccessKeys.all, 'resolve'] as const,
};

// ===== Fetch =====

async function fetchEffectiveAccess(): Promise<EffectiveAccess> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // resolve_effective_access() takes no argument and resolves the principal
  // from the JWT (Req 5.4). It is declared `returns table (...)`, so the SDK
  // returns an array of rows; we read the single resolved row.
  const { data, error } = await supabase.rpc('resolve_effective_access');

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as EffectiveAccess[];
  const row = rows[0];

  // Empty result means the principal has no active grants.
  return (
    row ?? {
      roles: [],
      site_codes: [],
      is_governance: false,
    }
  );
}

export function useEffectiveAccess(
  options?: Omit<UseQueryOptions<EffectiveAccess>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<EffectiveAccess>({
    queryKey: effectiveAccessKeys.resolve(),
    queryFn: fetchEffectiveAccess,
    ...options,
  });
}
