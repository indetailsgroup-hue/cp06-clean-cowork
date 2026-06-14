// src/features/enterprise-structure/hooks/useEnterpriseAuditTrail.ts
// Read-only hook for enterprise audit trail using TanStack React Query + Supabase
// Requirements: 11.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  EnterpriseAuditEntry,
  AuditActionType,
  PaginatedResponse,
} from '../types/enterprise';

// ===== Query Key Factory =====

export const enterpriseAuditKeys = {
  all: ['enterprise_audit_trail'] as const,
  lists: () => [...enterpriseAuditKeys.all, 'list'] as const,
  list: (params: EnterpriseAuditListParams) =>
    [...enterpriseAuditKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface EnterpriseAuditListParams {
  page?: number;
  page_size?: number;
  entity_type?: string;
  entity_id?: string;
  action_type?: AuditActionType;
  performed_by?: string;
  performed_at_start?: string;
  performed_at_end?: string;
}

// ===== List Hook =====

async function fetchEnterpriseAuditTrail(
  params: EnterpriseAuditListParams,
): Promise<PaginatedResponse<EnterpriseAuditEntry>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const {
    page = 1,
    page_size = 20,
    entity_type,
    entity_id,
    action_type,
    performed_by,
    performed_at_start,
    performed_at_end,
  } = params;

  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (Math.max(page, 1) - 1) * pageSize;

  let query = supabase
    .from('enterprise_audit_log')
    .select('*', { count: 'exact' });

  if (entity_type) {
    query = query.eq('entity_type', entity_type);
  }

  if (entity_id) {
    query = query.eq('entity_id', entity_id);
  }

  if (action_type) {
    query = query.eq('action_type', action_type);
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
    data: (data ?? []) as EnterpriseAuditEntry[],
    total_count: count ?? 0,
    page: Math.max(page, 1),
    page_size: pageSize,
  };
}

export function useEnterpriseAuditTrail(
  params: EnterpriseAuditListParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedResponse<EnterpriseAuditEntry>>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<PaginatedResponse<EnterpriseAuditEntry>>({
    queryKey: enterpriseAuditKeys.list(params),
    queryFn: () => fetchEnterpriseAuditTrail(params),
    ...options,
  });
}
