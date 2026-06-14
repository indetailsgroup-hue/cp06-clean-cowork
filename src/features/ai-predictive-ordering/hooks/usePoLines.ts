// src/features/ai-predictive-ordering/hooks/usePoLines.ts
// Read-only hook for the per-line PO review (AI suggestion + override + effective qty
// + Last_Order + N_Week_Average context) via Supabase RPC (get_po_lines).
// Requirements: 7.1, 7.2, 7.3, 7.4, 6.1, 6.2, 3.4

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { PurchaseOrderLineView } from '../types/ordering';
import { poLinesKeys } from './orderingQueryKeys';

// ===== Parameter Types =====

export interface PoLinesParams {
  po_id: string;
  // Trailing window (in weeks) for the N_Week_Average context; defaults to 4.
  n_weeks?: number;
}

const DEFAULT_N_WEEKS = 4;

// ===== Fetch =====

async function fetchPoLines(
  poId: string,
  nWeeks: number,
): Promise<PurchaseOrderLineView[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_po_lines is SECURITY INVOKER + RLS-scoped; per line it returns the
  // demand/supply/net/pack components, the preserved AI suggestion, the layered
  // override, the effective qty, the CCP/within-par flags, and the Last_Order +
  // N_Week_Average decision-support context (null when absent) (Req 6.1, 6.2,
  // 7.1, 7.2, 7.3, 7.4) — read only, no side effects.
  const { data, error } = await supabase.rpc('get_po_lines', {
    p_po_id: poId,
    p_n_weeks: nWeeks,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as PurchaseOrderLineView[];
}

export function usePoLines(
  params: Partial<PoLinesParams>,
  options?: Omit<UseQueryOptions<PurchaseOrderLineView[]>, 'queryKey' | 'queryFn'>,
) {
  const nWeeks = params.n_weeks ?? DEFAULT_N_WEEKS;

  return useQuery<PurchaseOrderLineView[]>({
    queryKey: poLinesKeys.detail(params.po_id ?? '', nWeeks),
    queryFn: () => fetchPoLines(params.po_id as string, nWeeks),
    enabled: Boolean(params.po_id) && (options?.enabled ?? true),
    ...options,
  });
}
