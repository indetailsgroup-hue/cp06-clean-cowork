// src/features/costing-engine/hooks/useCostAudit.ts
// Read-only hook for the filterable, RLS-scoped, append-only Cost_Audit_Log via the
// Supabase RPC get_cost_audit(p_event_type, p_entity_ref, p_brand_scope, p_site_code,
// p_performed_by, p_from, p_to). Every filter is optional; an unset filter is passed as
// null so the RPC's `(p_x is null or column = x)` predicate leaves that dimension
// unconstrained. Returns entries newest-first, visible only for the brands/sites the
// caller can read. SECURITY INVOKER + RLS-scoped.
// Requirements: 9.1

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { CostAuditEntry } from '../types/costing';
import { costAuditKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// ===== Parameter Types =====

// Every filter is optional; an unset filter is passed as null so the RPC leaves that
// dimension unconstrained.
export interface CostAuditFilters {
  event_type?: string;
  entity_ref?: string;
  brand_scope?: string;
  site_code?: string;
  performed_by?: string;
  from?: string; // ISO timestamp lower bound (performed_at >=)
  to?: string; // ISO timestamp upper bound (performed_at <=)
}

// ===== Fetch =====

async function fetchCostAudit(
  filters: CostAuditFilters,
): Promise<CostAuditEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_cost_audit', {
    p_event_type: filters.event_type ?? null,
    p_entity_ref: filters.entity_ref ?? null,
    p_brand_scope: filters.brand_scope ?? null,
    p_site_code: filters.site_code ?? null,
    p_performed_by: filters.performed_by ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  return (data ?? []) as CostAuditEntry[];
}

export function useCostAudit(
  filters: CostAuditFilters = {},
  options?: Omit<UseQueryOptions<CostAuditEntry[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<CostAuditEntry[]>({
    queryKey: costAuditKeys.list(filters),
    queryFn: () => fetchCostAudit(filters),
    retry: retryCostingQuery,
    ...options,
  });
}
