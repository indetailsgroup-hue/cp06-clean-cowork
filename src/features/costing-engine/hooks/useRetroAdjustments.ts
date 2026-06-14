// src/features/costing-engine/hooks/useRetroAdjustments.ts
// Read-only hook for the retroactive-adjustment chain of a posted snapshot via the
// Supabase RPC get_retroactive_adjustments(p_original_snapshot_id). The RPC returns a
// jsonb object { original: <cost_snapshot|null>, adjustments: [...] } where every
// retroactive_adjustment referencing the original Posted_Snapshot is ordered by
// created_at ascending (chronological — Req 8.4); the original is never mutated. SECURITY
// INVOKER + RLS-scoped — a forbidden snapshot yields a null original and an empty
// adjustments array.
// Requirements: 8.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { CostSnapshot, RetroactiveAdjustment } from '../types/costing';
import { retroKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

export interface RetroAdjustmentChain {
  original: CostSnapshot | null;
  adjustments: RetroactiveAdjustment[];
}

// ===== Fetch =====

async function fetchRetroAdjustments(
  originalSnapshotId: string,
): Promise<RetroAdjustmentChain> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_retroactive_adjustments', {
    p_original_snapshot_id: originalSnapshotId,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  const chain = (data ?? { original: null, adjustments: [] }) as RetroAdjustmentChain;
  return {
    original: chain.original ?? null,
    adjustments: chain.adjustments ?? [],
  };
}

export function useRetroAdjustments(
  originalSnapshotId: string,
  options?: Omit<UseQueryOptions<RetroAdjustmentChain>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<RetroAdjustmentChain>({
    queryKey: retroKeys.detail(originalSnapshotId),
    queryFn: () => fetchRetroAdjustments(originalSnapshotId),
    enabled: originalSnapshotId.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
