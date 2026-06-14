// src/features/security-access-federation/hooks/useAppRoles.ts
// Read hook for the App_Role registry using TanStack React Query + Supabase

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { AppRole } from '../types/federation';

// ===== Query Key Factory =====

export const appRoleKeys = {
  all: ['app_roles'] as const,
  lists: () => [...appRoleKeys.all, 'list'] as const,
};

// ===== List Hook =====

async function fetchAppRoles(): Promise<AppRole[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase
    .from('app_roles')
    .select('role_key, role_category, display_name, is_active')
    .order('role_category', { ascending: true })
    .order('role_key', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as AppRole[];
}

export function useAppRoles(
  options?: Omit<UseQueryOptions<AppRole[]>, 'queryKey' | 'queryFn'>
) {
  return useQuery<AppRole[]>({
    queryKey: appRoleKeys.lists(),
    queryFn: fetchAppRoles,
    ...options,
  });
}
