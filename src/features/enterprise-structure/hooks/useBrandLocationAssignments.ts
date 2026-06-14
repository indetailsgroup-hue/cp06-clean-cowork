// src/features/enterprise-structure/hooks/useBrandLocationAssignments.ts
// CRUD hooks for BrandLocationAssignment entity using TanStack React Query + Supabase
// Requirements: 4.1, 4.4

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  BrandLocationAssignment,
  CreateBrandLocationAssignmentInput,
  PaginatedResponse,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const brandLocationAssignmentKeys = {
  all: ['brand_location_assignments'] as const,
  lists: () => [...brandLocationAssignmentKeys.all, 'list'] as const,
  list: (params: BrandLocationAssignmentListParams) =>
    [...brandLocationAssignmentKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface BrandLocationAssignmentListParams {
  page?: number;
  page_size?: number;
  brand_id?: string;
  location_id?: string;
  is_active?: boolean;
  effective_from_start?: string;
  effective_from_end?: string;
}

// ===== List Hook =====

async function fetchBrandLocationAssignments(
  params: BrandLocationAssignmentListParams,
): Promise<PaginatedResponse<BrandLocationAssignment>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    brand_id,
    location_id,
    is_active,
    effective_from_start,
    effective_from_end,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('brand_location_assignments')
    .select('*', { count: 'exact' });

  if (brand_id) {
    query = query.eq('brand_id', brand_id);
  }

  if (location_id) {
    query = query.eq('location_id', location_id);
  }

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  // Date range filter on effective_from
  if (effective_from_start) {
    query = query.gte('effective_from', effective_from_start);
  }

  if (effective_from_end) {
    query = query.lte('effective_from', effective_from_end);
  }

  query = query
    .order('effective_from', { ascending: false })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as BrandLocationAssignment[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useBrandLocationAssignments(
  params: BrandLocationAssignmentListParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedResponse<BrandLocationAssignment>>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<PaginatedResponse<BrandLocationAssignment>>({
    queryKey: brandLocationAssignmentKeys.list(params),
    queryFn: () => fetchBrandLocationAssignments(params),
    ...options,
  });
}

// ===== Assign (Create) Mutation =====

async function assignBrandToLocation(
  input: CreateBrandLocationAssignmentInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('assign_brand_to_location', {
    p_brand_id: input.brand_id,
    p_location_id: input.location_id,
    p_effective_from: input.effective_from,
    p_effective_until: input.effective_until ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useAssignBrandToLocation() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateBrandLocationAssignmentInput>({
    mutationFn: assignBrandToLocation,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: brandLocationAssignmentKeys.lists() });
      // Invalidate related queries that depend on assignment counts
      queryClient.invalidateQueries({ queryKey: ['topology_kpis'] });
    },
  });
}

// ===== Deactivate Mutation =====

async function deactivateBrandLocationAssignment(
  assignmentId: string,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('deactivate_brand_location_assignment', {
    p_assignment_id: assignmentId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useDeactivateBrandLocationAssignment() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: deactivateBrandLocationAssignment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: brandLocationAssignmentKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ['profit_centers'] });
      queryClient.invalidateQueries({ queryKey: ['topology_kpis'] });
    },
  });
}
