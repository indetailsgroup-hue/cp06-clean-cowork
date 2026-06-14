// src/features/costing-engine/hooks/useMenuCost.ts
// Read-only hook for Menu_Cost via the Supabase RPC get_menu_cost(p_menu_item_id,
// p_sales_type, p_costing_date, p_basis). Menu_Cost = the RecipeVersion standard/actual
// cost_snapshot total_cost (packaging leaves are already inside the Sales_Type explosion
// the snapshot was costed from — A14 never re-adds packaging). The RPC returns a
// discriminated jsonb result: { available: true, ... } when a snapshot is found,
// { available: false, reason } when absent / invalid basis, or
// { available: false, error: 'explosion_failed', ... } when a fresh A3 explosion FAILS
// CLOSED (Req 6.4). SECURITY INVOKER + RLS-scoped.
// Requirements: 6.1, 6.2, 6.3, 6.4, 6.5

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { SalesType } from '../types/costing';
import { menuCostKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// The cost basis a Menu_Cost is derived from (p_basis of get_menu_cost). Declared
// locally to keep the API-facing snake_case types/costing.ts surface separate from the
// camelCase pure-core utils/types.ts (which also defines CostBasis); both stay in sync.
export type CostBasis = 'standard' | 'actual';

// Discriminated outcomes from get_menu_cost.
export interface MenuCostAvailable {
  available: true;
  menu_item_id: string;
  recipe_id: string;
  snapshot_id: string;
  menu_cost: number;
  unit_cost: number | null;
  status: 'draft' | 'posted';
  provenance: {
    recipe_version_id: string;
    sales_type: SalesType;
    basis: CostBasis;
    snapshot_id: string;
    costing_date: string;
    period: string | null;
  };
}

export interface MenuCostUnavailable {
  available: false;
  reason?: string; // invalid_basis | menu_item_not_found | no_active_recipe_version | no_snapshot
  error?: 'explosion_failed'; // fail-closed outcome (Req 6.4)
  menu_item_id: string;
  recipe_id?: string;
  recipe_version_id?: string;
  sales_type?: SalesType;
  costing_date?: string;
  basis?: string;
  errors?: unknown;
}

export type MenuCostResult = MenuCostAvailable | MenuCostUnavailable;

export function isMenuCostAvailable(
  result: MenuCostResult,
): result is MenuCostAvailable {
  return result.available;
}

export function isExplosionFailed(result: MenuCostResult): boolean {
  return !isMenuCostAvailable(result) && result.error === 'explosion_failed';
}

export interface MenuCostArgs {
  menuItemId: string;
  salesType: SalesType;
  costingDate: string;
  basis: CostBasis;
}

// ===== Fetch =====

async function fetchMenuCost(args: MenuCostArgs): Promise<MenuCostResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_menu_cost', {
    p_menu_item_id: args.menuItemId,
    p_sales_type: args.salesType,
    p_costing_date: args.costingDate,
    p_basis: args.basis,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // explosion_failed is a normal successful response (the data), not a thrown error.
  return data as MenuCostResult;
}

export function useMenuCost(
  args: MenuCostArgs,
  options?: Omit<UseQueryOptions<MenuCostResult>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<MenuCostResult>({
    queryKey: menuCostKeys.detail(
      args.menuItemId,
      args.salesType,
      args.costingDate,
      args.basis,
    ),
    queryFn: () => fetchMenuCost(args),
    enabled: args.menuItemId.length > 0 && args.costingDate.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
