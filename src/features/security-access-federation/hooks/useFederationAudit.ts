// src/features/security-access-federation/hooks/useFederationAudit.ts
// Read-only hook for the federation audit trail using TanStack React Query + Supabase
// Requirements: 9.3, 11.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  FederationAuditEntry,
  FederationEventType,
  RoleKey,
  PaginatedResponse,
} from '../types/federation';

// ===== Query Key Factory =====

export const federationAuditKeys = {
  all: ['federation_audit_log'] as const,
  lists: () => [...federationAuditKeys.all, 'list'] as const,
  list: (params: FederationAuditListParams) =>
    [...federationAuditKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface FederationAuditListParams {
  page?: number;
  page_size?: number;
  event_type?: FederationEventType;
  principal_id?: string;
  role_key?: RoleKey;
  site_code?: string;
  performed_by?: string;
  performed_at_start?: string;
  performed_at_end?: string;
}

// ===== List Hook =====

async function fetchFederationAudit(
  params: FederationAuditListParams,
): Promise<PaginatedResponse<FederationAuditEntry>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    event_type,
    principal_id,
    role_key,
    site_code,
    performed_by,
    performed_at_start,
    performed_at_end,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('federation_audit_log')
    .select('*', { count: 'exact' });

  if (event_type) {
    query = query.eq('event_type', event_type);
  }

  if (principal_id) {
    query = query.eq('principal_id', principal_id);
  }

  if (role_key) {
    query = query.eq('role_key', role_key);
  }

  if (site_code) {
    query = query.eq('site_code', site_code);
  }

  if (performed_by) {
    query = query.eq('performed_by', performed_by);
  }

  // Date range filter on performed_at
  if (performed_at_start) {
    query = query.gte('performed_at', performed_at_start);
  }

  if (performed_at_end) {
    query = query.lte('performed_at', performed_at_end);
  }

  query = query
    .order('performed_at', { ascending: false })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as FederationAuditEntry[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useFederationAudit(
  params: FederationAuditListParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedResponse<FederationAuditEntry>>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<PaginatedResponse<FederationAuditEntry>>({
    queryKey: federationAuditKeys.list(params),
    queryFn: () => fetchFederationAudit(params),
    ...options,
  });
}
