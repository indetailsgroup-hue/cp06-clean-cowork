// src/features/security-access-federation/hooks/useGrants.ts
// Filtered, paginated grant listing hook using TanStack React Query + Supabase

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  AccessGrant,
  GrantStatus,
  PaginatedResponse,
  RoleCategory,
  RoleKey,
} from '../types/federation';

// ===== Parameter Types =====

export interface GrantListParams {
  principal_id?: string;
  role_key?: RoleKey;
  role_category?: RoleCategory;
  site_code?: string;
  status?: GrantStatus;
  email_search?: string;
  page?: number;
  page_size?: number;
}

// ===== Query Key Factory =====

export const grantKeys = {
  all: ['grants'] as const,
  lists: () => [...grantKeys.all, 'list'] as const,
  list: (params: GrantListParams) => [...grantKeys.lists(), params] as const,
};

// list_grants returns each grant row enriched with a window total_count.
type GrantListRow = AccessGrant & { total_count: number };

// ===== List Hook =====

async function fetchGrants(
  params: GrantListParams
): Promise<PaginatedResponse<AccessGrant>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    principal_id,
    role_key,
    role_category,
    site_code,
    status,
    email_search,
    page = 1,
    page_size = 20,
  } = params;

  const pageNumber = Math.max(page, 1);
  const pageSize = Math.min(Math.max(page_size, 1), 100);

  const { data, error } = await supabase.rpc('list_grants', {
    p_principal_id: principal_id ?? null,
    p_role_key: role_key ?? null,
    p_role_category: role_category ?? null,
    p_site_code: site_code ?? null,
    p_status: status ?? null,
    p_email_search: email_search ?? null,
    p_page: pageNumber,
    p_page_size: pageSize,
  });

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as GrantListRow[];
  const total_count = rows.length > 0 ? rows[0].total_count : 0;
  const grants = rows.map(({ total_count: _ignored, ...grant }) => grant as AccessGrant);

  return {
    data: grants,
    total_count,
    page: pageNumber,
    page_size: pageSize,
  };
}

export function useGrants(
  params: GrantListParams = {},
  options?: Omit<UseQueryOptions<PaginatedResponse<AccessGrant>>, 'queryKey' | 'queryFn'>
) {
  return useQuery<PaginatedResponse<AccessGrant>>({
    queryKey: grantKeys.list(params),
    queryFn: () => fetchGrants(params),
    ...options,
  });
}
