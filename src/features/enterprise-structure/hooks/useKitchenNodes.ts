// src/features/enterprise-structure/hooks/useKitchenNodes.ts
// CRUD hooks for KitchenNode entity using TanStack React Query + Supabase
// Requirements: 5.1, 5.5, 9.3

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  KitchenNode,
  KitchenNodeType,
  PaginatedResponse,
  CreateKitchenNodeInput,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const kitchenNodeKeys = {
  all: ['kitchen_nodes'] as const,
  lists: () => [...kitchenNodeKeys.all, 'list'] as const,
  list: (params: KitchenNodeListParams) => [...kitchenNodeKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface KitchenNodeListParams {
  page?: number;
  page_size?: number;
  location_id?: string;
  node_type?: KitchenNodeType;
  is_active?: boolean;
  search?: string;
}

// ===== List Hook =====

async function fetchKitchenNodes(
  params: KitchenNodeListParams,
): Promise<PaginatedResponse<KitchenNode>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    location_id,
    node_type,
    is_active,
    search,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('kitchen_nodes')
    .select('*', { count: 'exact' });

  if (location_id) {
    query = query.eq('location_id', location_id);
  }

  if (node_type) {
    query = query.eq('node_type', node_type);
  }

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  // Text search: ilike on node_name
  if (search) {
    query = query.ilike('node_name', `%${search}%`);
  }

  // Sort by sort_order ASC, then node_name ASC
  query = query
    .order('sort_order', { ascending: true })
    .order('node_name', { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as KitchenNode[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useKitchenNodes(
  params: KitchenNodeListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<KitchenNode>>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<PaginatedResponse<KitchenNode>>({
    queryKey: kitchenNodeKeys.list(params),
    queryFn: () => fetchKitchenNodes(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createKitchenNode(input: CreateKitchenNodeInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_kitchen_node', {
    p_location_id: input.location_id,
    p_node_name: input.node_name,
    p_node_type: input.node_type,
    p_capacity_units: input.capacity_units,
    p_sort_order: input.sort_order ?? 0,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateKitchenNode() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateKitchenNodeInput>({
    mutationFn: createKitchenNode,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: kitchenNodeKeys.lists() });
    },
  });
}

// ===== Deactivate Mutation =====

async function deactivateKitchenNode(kitchenNodeId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('deactivate_kitchen_node', {
    p_kitchen_node_id: kitchenNodeId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useDeactivateKitchenNode() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: deactivateKitchenNode,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: kitchenNodeKeys.lists() });
    },
  });
}
