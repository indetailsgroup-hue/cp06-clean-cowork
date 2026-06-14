// src/features/enterprise-structure/hooks/useLocations.ts
// CRUD hooks for Location entity using TanStack React Query + Supabase
// Requirements: 3.1, 3.5, 9.2

import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  Location,
  LocationType,
  PaginatedResponse,
  CreateLocationInput,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const locationKeys = {
  all: ['locations'] as const,
  lists: () => [...locationKeys.all, 'list'] as const,
  list: (params: LocationListParams) => [...locationKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface LocationListParams {
  page?: number;
  page_size?: number;
  company_id?: string;
  location_type?: LocationType;
  is_active?: boolean;
  parent_location_id?: string | null;
  search?: string;
}

// ===== List Hook =====

async function fetchLocations(
  params: LocationListParams,
): Promise<PaginatedResponse<Location>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    company_id,
    location_type,
    is_active,
    parent_location_id,
    search,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('locations')
    .select('*', { count: 'exact' });

  if (company_id) {
    query = query.eq('company_id', company_id);
  }

  if (location_type) {
    query = query.eq('location_type', location_type);
  }

  if (is_active !== undefined) {
    query = query.eq('is_active', is_active);
  }

  // parent_location_id: use `is null` when explicitly null, otherwise eq
  if (parent_location_id !== undefined) {
    if (parent_location_id === null) {
      query = query.is('parent_location_id', null);
    } else {
      query = query.eq('parent_location_id', parent_location_id);
    }
  }

  // Text search: ilike on location_name OR site_code
  if (search) {
    const searchTerm = `%${search}%`;
    query = query.or(`location_name.ilike.${searchTerm},site_code.ilike.${searchTerm}`);
  }

  query = query
    .order('location_name', { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as Location[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useLocations(
  params: LocationListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<Location>>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<PaginatedResponse<Location>>({
    queryKey: locationKeys.list(params),
    queryFn: () => fetchLocations(params),
    ...options,
  });
}

// ===== Create Mutation =====

async function createLocation(input: CreateLocationInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_location', {
    p_company_id: input.company_id,
    p_location_name: input.location_name,
    p_site_code: input.site_code,
    p_location_type: input.location_type,
    p_address_line: input.address_line ?? null,
    p_district: input.district ?? null,
    p_province: input.province ?? null,
    p_postal_code: input.postal_code ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useCreateLocation() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, CreateLocationInput>({
    mutationFn: createLocation,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: locationKeys.lists() });
    },
  });
}

// ===== Deactivate Mutation =====

async function deactivateLocation(locationId: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('deactivate_location', {
    p_location_id: locationId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useDeactivateLocation() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, string>({
    mutationFn: deactivateLocation,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: locationKeys.lists() });
    },
  });
}

// ===== Set Parent Mutation =====

export interface SetLocationParentInput {
  location_id: string;
  parent_location_id: string | null;
}

async function setLocationParent(input: SetLocationParentInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('set_location_parent', {
    p_location_id: input.location_id,
    p_parent_location_id: input.parent_location_id,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

export function useSetLocationParent() {
  const queryClient = useQueryClient();

  return useMutation<string, Error, SetLocationParentInput>({
    mutationFn: setLocationParent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: locationKeys.lists() });
    },
  });
}
