// src/features/ai-sales-forecasting/hooks/useSyncFreshness.ts
// Read-only hook for the latest successful sync per source (freshness panel) via Supabase RPC
// Requirements: 3.5

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { syncFreshnessQuerySchema } from '../schemas/querySchema';
import type { SyncFreshness } from '../types/forecasting';

// ===== Query Key Factory =====

export const syncFreshnessKeys = {
  all: ['sync_freshness'] as const,
  detail: (siteCode: string) =>
    [...syncFreshnessKeys.all, siteCode] as const,
};

// ===== Fetch =====

async function fetchSyncFreshness(
  siteCode: string,
): Promise<SyncFreshness[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the input against the shared query schema (Req 3.5).
  const { site_code } = syncFreshnessQuerySchema.parse({ site_code: siteCode });

  // get_sync_freshness is SECURITY INVOKER + RLS-scoped; it returns the latest
  // successful synced_at per Sync_Source for the site (Req 3.5).
  const { data, error } = await supabase.rpc('get_sync_freshness', {
    p_site_code: site_code,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as SyncFreshness[];
}

export function useSyncFreshness(
  siteCode: string | undefined,
  options?: Omit<UseQueryOptions<SyncFreshness[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<SyncFreshness[]>({
    queryKey: syncFreshnessKeys.detail(siteCode ?? ''),
    queryFn: () => fetchSyncFreshness(siteCode as string),
    enabled: Boolean(siteCode) && (options?.enabled ?? true),
    ...options,
  });
}
