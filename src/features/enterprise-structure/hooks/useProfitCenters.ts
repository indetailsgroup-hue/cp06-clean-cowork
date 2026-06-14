// src/features/enterprise-structure/hooks/useProfitCenters.ts
// CRUD hooks for ProfitCenter entity using TanStack React Query + Supabase
// Requirements: 7.3

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  ProfitCenter,
  CreateProfitCenterInput,
  PaginatedResponse,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const profitCenterKeys = {
  all: ['profit_centers'] as const,
  lists: () => [...profitCenterKeys.all, 'list'] as const,
  list: (params: ProfitCenterListParams) => [...profitCenterKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface ProfitCenterListParams {
  page?: number;
  page_size?: number;
  brand_location_assignment_id?: string;
  is_active?: boolean;
}

// ===== List Hook =====

async function fetchProfitCenters(
  params: ProfitCenterListParams,
): Promise<PaginatedResponse<ProfitCenter>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    brand_location_assignment_id,
    is_active,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('profit_centers')
    .select('*', { count: 'exact' });

  if (brand_location_assignment_id) {
    query = query.eq('brand_location_assignment_id', brand_location_assignment_id);
  }

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  query = query
    .order('profit_center_code', { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as ProfitCenter[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useProfitCenters(
  params: ProfitCenterListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<ProfitCenter>>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<PaginatedResponse<ProfitCenter>>({
    queryKey: profitCenterKeys.list(params),
    queryFn: () => fetchProfitCenters(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createProfitCenter(input: CreateProfitCenterInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_profit_center', {
    p_profit_center_code: input.profit_center_code,
    p_profit_center_name: input.profit_center_name,
    p_brand_location_assignment_id: input.brand_location_assignment_id,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateProfitCenter() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateProfitCenterInput>({
    mutationFn: createProfitCenter,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: profitCenterKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ['topology_kpis'] });
    },
  });
}
