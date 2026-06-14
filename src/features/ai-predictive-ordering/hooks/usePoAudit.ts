// src/features/ai-predictive-ordering/hooks/usePoAudit.ts
// Read-only hook for the filterable, RLS-scoped PO audit trail via Supabase RPC
// (get_po_audit).
// Requirements: 14.5

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { PoAuditEntry, PoEventType } from '../types/ordering';
import { poAuditKeys } from './orderingQueryKeys';

// ===== Parameter Types =====

export interface PoAuditFilters {
  site_code?: string;
  event_type?: PoEventType;
  performed_by?: string;
  // performed_at range bounds (ISO timestamps); any combination may be unset.
  from?: string;
  to?: string;
}

// ===== Fetch =====

async function fetchPoAudit(
  filters: PoAuditFilters,
): Promise<PoAuditEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_po_audit is SECURITY INVOKER + RLS-scoped; it filters by any combination of
  // event_type, site_code, performed_by, and a performed_at date range, returning
  // only entries for permitted sites. Unset filters are passed as null so the RPC's
  // `(p_x is null or ...)` predicates leave that dimension unconstrained (Req 14.5).
  const { data, error } = await supabase.rpc('get_po_audit', {
    p_site_code: filters.site_code ?? null,
    p_event_type: filters.event_type ?? null,
    p_performed_by: filters.performed_by ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as PoAuditEntry[];
}

export function usePoAudit(
  filters: PoAuditFilters = {},
  options?: Omit<UseQueryOptions<PoAuditEntry[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<PoAuditEntry[]>({
    queryKey: poAuditKeys.list(filters),
    queryFn: () => fetchPoAudit(filters),
    ...options,
  });
}
