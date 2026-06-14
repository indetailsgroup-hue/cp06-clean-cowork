// src/features/enterprise-structure/hooks/useLocationHierarchy.ts
// Read-only hook for location hierarchy RPC using TanStack React Query + Supabase
// Requirements: 6.4

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { LocationHierarchyNode } from '../types/enterprise';

// ===== Query Key Factory =====

export const locationHierarchyKeys = {
  all: ['location_hierarchy'] as const,
  tree: (rootId?: string | null) => [...locationHierarchyKeys.all, 'tree', rootId ?? 'all'] as const,
};

// ===== Fetch Function =====

async function fetchLocationHierarchy(
  rootId?: string | null,
): Promise<LocationHierarchyNode[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_location_hierarchy', {
    p_root_id: rootId ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as LocationHierarchyNode[];
}

// ===== Hook =====

export function useLocationHierarchy(
  rootId?: string | null,
  options?: Omit<UseQueryOptions<LocationHierarchyNode[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<LocationHierarchyNode[]>({
    queryKey: locationHierarchyKeys.tree(rootId),
    queryFn: () => fetchLocationHierarchy(rootId),
    ...options,
  });
}
