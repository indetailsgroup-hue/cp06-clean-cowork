// src/features/enterprise-structure/hooks/useCostCenters.ts
// CRUD hooks for CostCenter entity using TanStack React Query + Supabase
// Requirements: 7.1

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  CostCenter,
  CostCenterEntityType,
  CreateCostCenterInput,
  PaginatedResponse,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const costCenterKeys = {
  all: ['cost_centers'] as const,
  lists: () => [...costCenterKeys.all, 'list'] as const,
  list: (params: CostCenterListParams) => [...costCenterKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface CostCenterListParams {
  page?: number;
  page_size?: number;
  entity_type?: CostCenterEntityType;
  entity_id?: string;
  is_active?: boolean;
}

// ===== List Hook =====

async function fetchCostCenters(
  params: CostCenterListParams,
): Promise<PaginatedResponse<CostCenter>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    entity_type,
    entity_id,
    is_active,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('cost_centers')
    .select('*', { count: 'exact' });

  if (entity_type) {
    query = query.eq('entity_type', entity_type);
  }

  if (entity_id) {
    query = query.eq('entity_id', entity_id);
  }

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  query = query
    .order('cost_center_code', { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as CostCenter[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useCostCenters(
  params: CostCenterListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<CostCenter>>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<PaginatedResponse<CostCenter>>({
    queryKey: costCenterKeys.list(params),
    queryFn: () => fetchCostCenters(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createCostCenter(input: CreateCostCenterInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_cost_center', {
    p_cost_center_code: input.cost_center_code,
    p_cost_center_name: input.cost_center_name,
    p_entity_type: input.entity_type,
    p_entity_id: input.entity_id,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateCostCenter() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateCostCenterInput>({
    mutationFn: createCostCenter,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: costCenterKeys.lists() });
    },
  });
}
