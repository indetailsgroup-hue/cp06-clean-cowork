// src/features/channel-profitability/hooks/useChannelProfitabilityAudit.ts
// Read-only hook for the filterable, RLS-scoped, append-only Profitability_Audit_Log via the
// Supabase RPC get_channel_profitability_audit(p_event_type, p_entity_ref, p_brand_scope,
// p_site_code, p_channel, p_performed_by, p_from, p_to). Every filter is optional; an unset
// filter is passed as null so the RPC's `(p_x is null or column = x)` predicate leaves that
// dimension unconstrained. Returns entries newest-first, visible only for the brands/sites
// the caller can read. SECURITY INVOKER + RLS-scoped. Requirements: 6.1.

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type {
  ChannelEventType,
  ChannelProfitabilityAuditEntry,
} from '../types/channelProfitability';
import { channelAuditKeys } from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

// ===== Parameter Types =====

// Every filter is optional; an unset filter is passed as null so the RPC leaves that
// dimension unconstrained.
export interface ChannelProfitabilityAuditFilters {
  event_type?: ChannelEventType;
  entity_ref?: string;
  brand_scope?: string;
  site_code?: string;
  channel?: string; // canonical channel id: '{base_sales_type}:{sub_channel}'
  performed_by?: string;
  from?: string; // ISO timestamp lower bound (performed_at >=)
  to?: string; // ISO timestamp upper bound (performed_at <=)
}

// ===== Fetch =====

async function fetchChannelProfitabilityAudit(
  filters: ChannelProfitabilityAuditFilters,
): Promise<ChannelProfitabilityAuditEntry[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_channel_profitability_audit', {
    p_event_type: filters.event_type ?? null,
    p_entity_ref: filters.entity_ref ?? null,
    p_brand_scope: filters.brand_scope ?? null,
    p_site_code: filters.site_code ?? null,
    p_channel: filters.channel ?? null,
    p_performed_by: filters.performed_by ?? null,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  return (data ?? []) as ChannelProfitabilityAuditEntry[];
}

export function useChannelProfitabilityAudit(
  filters: ChannelProfitabilityAuditFilters = {},
  options?: Omit<
    UseQueryOptions<ChannelProfitabilityAuditEntry[]>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<ChannelProfitabilityAuditEntry[]>({
    queryKey: channelAuditKeys.list(filters),
    queryFn: () => fetchChannelProfitabilityAudit(filters),
    retry: retryChannelProfitabilityQuery,
    ...options,
  });
}
