// src/features/recipe-bom-management/hooks/useRecipeAudit.ts
// Read-only hook for the filterable, RLS-scoped, append-only recipe audit trail via the
// Supabase RPC get_recipe_audit(p_event_type, p_recipe_ref, p_brand_scope, p_site_code,
// p_performed_by, p_from, p_to).
// Requirements: 12.5, 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { RecipeAuditEntry, RecipeEventType } from '../types/recipe';
import { auditKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// ===== Parameter Types =====

// Every filter is optional; an unset filter is passed as null so the RPC's
// `(p_x is null or column = x)` predicate leaves that dimension unconstrained.
export interface RecipeAuditFilters {
  event_type?: RecipeEventType;
  recipe_ref?: string; // matches the audit entry's entity_ref
  brand_scope?: string;
  site_code?: string;
  performed_by?: string;
  from?: string; // ISO timestamp lower bound (performed_at >=)
  to?: string; // ISO timestamp upper bound (performed_at <=)
}

// ===== Fetch =====

async function fetchRecipeAudit(
  filters: RecipeAuditFilters,
): Promise<RecipeAuditEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_recipe_audit is SECURITY INVOKER + RLS-scoped; it returns audit entries matching
  // any combination of the supplied filters, ordered newest-first, visible only for the
  // brands/sites the caller can read (Req 12.5, 13.4).
  const { data, error } = await supabase.rpc('get_recipe_audit', {
    p_event_type: filters.event_type ?? null,
    p_recipe_ref: filters.recipe_ref ?? null,
    p_brand_scope: filters.brand_scope ?? null,
    p_site_code: filters.site_code ?? null,
    p_performed_by: filters.performed_by ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return (data ?? []) as RecipeAuditEntry[];
}

export function useRecipeAudit(
  filters: RecipeAuditFilters = {},
  options?: Omit<UseQueryOptions<RecipeAuditEntry[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<RecipeAuditEntry[]>({
    queryKey: auditKeys.list(filters),
    queryFn: () => fetchRecipeAudit(filters),
    retry: retryRecipeQuery,
    ...options,
  });
}
