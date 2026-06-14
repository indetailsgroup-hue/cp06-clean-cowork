// src/features/recipe-bom-management/hooks/useMenu.ts
// Read-only hook for a single menu plus its menu items via the Supabase RPC
// get_menu(p_menu_id).
// Requirements: 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { MenuWithItems } from './useMenus';
import { menuKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// ===== Fetch =====

async function fetchMenu(menuId: string): Promise<MenuWithItems | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_menu is SECURITY INVOKER + RLS-scoped; it returns the menu object with its
  // items, or null when the menu is not visible / does not exist (Req 13.4).
  const { data, error } = await supabase.rpc('get_menu', {
    p_menu_id: menuId,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return (data ?? null) as MenuWithItems | null;
}

export function useMenu(
  menuId: string,
  options?: Omit<UseQueryOptions<MenuWithItems | null>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<MenuWithItems | null>({
    queryKey: menuKeys.detail(menuId),
    queryFn: () => fetchMenu(menuId),
    enabled: menuId.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
