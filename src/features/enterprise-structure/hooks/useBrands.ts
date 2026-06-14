// src/features/enterprise-structure/hooks/useBrands.ts
// CRUD hooks for Brand entity using TanStack React Query + Supabase

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  Brand,
  CreateBrandInput,
  PaginatedResponse,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const brandKeys = {
  all: ['brands'] as const,
  lists: () => [...brandKeys.all, 'list'] as const,
  list: (params: BrandListParams) => [...brandKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface BrandListParams {
  page?: number;
  page_size?: number;
  company_id?: string;
  is_active?: boolean;
  search?: string;
}

// ===== List Hook =====

async function fetchBrands(
  params: BrandListParams
): Promise<PaginatedResponse<Brand>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    company_id,
    is_active,
    search,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('brands')
    .select('*', { count: 'exact' });

  if (company_id) {
    query = query.eq('company_id', company_id);
  }

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  if (search) {
    // Search across brand_name and brand_code (case-insensitive partial match)
    query = query.or(
      `brand_name.ilike.%${search}%,brand_code.ilike.%${search}%`
    );
  }

  query = query
    .order('brand_name', { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as Brand[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useBrands(
  params: BrandListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<Brand>>, 'queryKey' | 'queryFn'>
) {
  return useQuery<PaginatedResponse<Brand>>({
    queryKey: brandKeys.list(params),
    queryFn: () => fetchBrands(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createBrand(input: CreateBrandInput): Promise<Brand> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_brand', {
    p_company_id: input.company_id,
    p_brand_name: input.brand_name,
    p_brand_code: input.brand_code,
    p_description: input.description ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  // The RPC returns the new brand UUID; fetch the full record
  const { data: brand, error: fetchError } = await supabase
    .from('brands')
    .select('*')
    .eq('id', data)
    .single();

  if (fetchError) {
    throw new Error(fetchError.message);
  }

  return brand as Brand;
}

export function useCreateBrand() {
  const queryClient = useQueryClient();

  return useMutation<Brand, Error, CreateBrandInput>({
    mutationFn: createBrand,
    onSuccess: (_data, variables) => {
      // Invalidate all brand lists (including any filtered by company_id)
      queryClient.invalidateQueries({ queryKey: brandKeys.lists() });
      // Also invalidate company queries since brand count may be relevant
      queryClient.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}

// ===== Deactivate Mutation =====

async function deactivateBrand(brandId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('deactivate_brand', {
    p_brand_id: brandId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useDeactivateBrand() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: deactivateBrand,
    onSuccess: () => {
      // Invalidate brand lists and related assignments
      queryClient.invalidateQueries({ queryKey: brandKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ['brand_location_assignments'] });
    },
  });
}
