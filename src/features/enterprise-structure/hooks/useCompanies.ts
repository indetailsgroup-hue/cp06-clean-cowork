// src/features/enterprise-structure/hooks/useCompanies.ts
// CRUD hooks for Company entity using TanStack React Query + Supabase

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  Company,
  CreateCompanyInput,
  PaginatedResponse,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const companyKeys = {
  all: ['companies'] as const,
  lists: () => [...companyKeys.all, 'list'] as const,
  list: (params: CompanyListParams) => [...companyKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface CompanyListParams {
  page?: number;
  page_size?: number;
  is_active?: boolean;
  search?: string;
}

// ===== List Hook =====

async function fetchCompanies(
  params: CompanyListParams
): Promise<PaginatedResponse<Company>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    is_active,
    search,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('companies')
    .select('*', { count: 'exact' });

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  if (search) {
    query = query.ilike('company_name', `%${search}%`);
  }

  query = query
    .order('company_name', { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as Company[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useCompanies(
  params: CompanyListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<Company>>, 'queryKey' | 'queryFn'>
) {
  return useQuery<PaginatedResponse<Company>>({
    queryKey: companyKeys.list(params),
    queryFn: () => fetchCompanies(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createCompany(input: CreateCompanyInput): Promise<Company> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_company', {
    p_company_name: input.company_name,
    p_tax_id: input.tax_id,
    p_contact_email: input.contact_email,
  });

  if (error) {
    throw new Error(error.message);
  }

  // The RPC returns the new company UUID; fetch the full record
  const { data: company, error: fetchError } = await supabase
    .from('companies')
    .select('*')
    .eq('id', data)
    .single();

  if (fetchError) {
    throw new Error(fetchError.message);
  }

  return company as Company;
}

export function useCreateCompany() {
  const queryClient = useQueryClient();

  return useMutation<Company, Error, CreateCompanyInput>({
    mutationFn: createCompany,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: companyKeys.lists() });
    },
  });
}

// ===== Deactivate Mutation =====

async function deactivateCompany(companyId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('deactivate_company', {
    p_company_id: companyId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useDeactivateCompany() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: deactivateCompany,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: companyKeys.lists() });
    },
  });
}
