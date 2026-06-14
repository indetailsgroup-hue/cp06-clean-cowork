// src/features/ai-sales-forecasting/hooks/useForecastAudit.ts
// Read-only hook for the Forecast_Audit_Log trail using TanStack React Query + Supabase
// Requirements: 11.1, 11.4

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { auditFilterSchema } from '../schemas/querySchema';
import type {
  ForecastAuditEntry,
  ForecastEventType,
  PaginatedResponse,
} from '../types/forecasting';

// ===== Query Key Factory =====

export const forecastAuditKeys = {
  all: ['forecast_audit_log'] as const,
  lists: () => [...forecastAuditKeys.all, 'list'] as const,
  list: (params: ForecastAuditListParams) =>
    [...forecastAuditKeys.lists(), params] as const,
};

// ===== Parameter Types =====

export interface ForecastAuditListParams {
  page?: number;
  page_size?: number;
  event_type?: ForecastEventType;
  site_code?: string;
  performed_by?: string;
  // performed_at range bounds (YYYY-MM-DD), validated by auditFilterSchema.
  from?: string;
  to?: string;
}

// ===== Fetch =====

async function fetchForecastAudit(
  params: ForecastAuditListParams,
): Promise<PaginatedResponse<ForecastAuditEntry>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { page = 1, page_size = 20, ...filters } = params;

  // Validate the filter portion against the shared schema (event_type, site_code,
  // performed_by, and an ordered performed_at date range) (Req 11.4).
  const {
    event_type,
    site_code,
    performed_by,
    from,
    to,
  } = auditFilterSchema.parse(filters);

  const pageNumber = Math.max(page, 1);
  const pageSize = Math.min(Math.max(page_size, 1), 100);
  const offset = (pageNumber - 1) * pageSize;

  // forecast_audit_log carries an RLS read policy scoped to permitted sites, so
  // this select only returns entries the caller may read (Req 11.4).
  let query = supabase
    .from('forecast_audit_log')
    .select('*', { count: 'exact' });

  if (event_type) {
    query = query.eq('event_type', event_type);
  }

  if (site_code) {
    query = query.eq('site_code', site_code);
  }

  if (performed_by) {
    query = query.eq('performed_by', performed_by);
  }

  if (from) {
    query = query.gte('performed_at', from);
  }

  if (to) {
    query = query.lte('performed_at', to);
  }

  query = query
    .order('performed_at', { ascending: false })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return {
    data: (data ?? []) as ForecastAuditEntry[],
    total_count: count ?? 0,
    page: pageNumber,
    page_size: pageSize,
  };
}

export function useForecastAudit(
  params: ForecastAuditListParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedResponse<ForecastAuditEntry>>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<PaginatedResponse<ForecastAuditEntry>>({
    queryKey: forecastAuditKeys.list(params),
    queryFn: () => fetchForecastAudit(params),
    ...options,
  });
}
