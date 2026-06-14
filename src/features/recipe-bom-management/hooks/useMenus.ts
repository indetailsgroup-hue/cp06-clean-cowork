// src/features/recipe-bom-management/hooks/useMenus.ts
// Read-only hook for the menus of a brand scope (each with its menu items) via the
// Supabase RPC get_menus(p_brand_scope).
// Requirements: 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { Menu, MenuItem } from '../types/recipe';
import { menuKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// get_menus / get_menu return each menu enriched with an updated_at timestamp and its
// nested menu_item rows, so the read shape is the persisted Menu plus those fields.
export interface MenuWithItems extends Menu {
  updated_at: string;
  items: MenuItem[];
}

// ===== Fetch =====

async function fetchMenus(brandScope: string): Promise<MenuWithItems[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_menus is SECURITY INVOKER + RLS-scoped; it returns a jsonb array of the menus
  // visible to the caller for the brand scope, each with its menu_items (Req 13.4).
  const { data, error } = await supabase.rpc('get_menus', {
    p_brand_scope: brandScope,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return (data ?? []) as MenuWithItems[];
}

export function useMenus(
  brandScope: string,
  options?: Omit<UseQueryOptions<MenuWithItems[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<MenuWithItems[]>({
    queryKey: menuKeys.list(brandScope),
    queryFn: () => fetchMenus(brandScope),
    enabled: brandScope.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
