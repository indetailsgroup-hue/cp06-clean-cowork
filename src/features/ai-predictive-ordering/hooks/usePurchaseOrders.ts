// src/features/ai-predictive-ordering/hooks/usePurchaseOrders.ts
// Read-only hook for an ordering session header + its per-supplier purchase orders
// via Supabase RPC (get_ordering_session + get_purchase_orders).
// Requirements: 4.1, 8.1, 12.1, 12.2, 12.3

import {
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { OrderingSession, PurchaseOrder } from '../types/ordering';
import { orderingSessionKeys, purchaseOrdersKeys } from './orderingQueryKeys';

// ===== Fetch =====

async function fetchOrderingSession(
  sessionId: string,
): Promise<OrderingSession | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_ordering_session is SECURITY INVOKER + RLS-scoped; it returns the session
  // header (coverage window, forecast model version, unmapped/unsuppliable notes)
  // for permitted sites only — read only, no side effects (Req 8.1, 12.1–12.3).
  const { data, error } = await supabase.rpc('get_ordering_session', {
    p_session_id: sessionId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []) as OrderingSession[];
  return rows[0] ?? null;
}

async function fetchPurchaseOrders(
  sessionId: string,
): Promise<PurchaseOrder[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_purchase_orders is SECURITY INVOKER + RLS-scoped; it returns one PO per
  // supplier for the session (joined for supplier_code/name) with status, autonomy
  // tier, auto-submit eligibility, and submission fields (Req 4.1, 8.1, 12.1–12.3).
  const { data, error } = await supabase.rpc('get_purchase_orders', {
    p_session_id: sessionId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as PurchaseOrder[];
}

// ===== Hooks =====

export function useOrderingSession(
  sessionId: string | undefined,
  options?: Omit<UseQueryOptions<OrderingSession | null>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<OrderingSession | null>({
    queryKey: orderingSessionKeys.detail(sessionId ?? ''),
    queryFn: () => fetchOrderingSession(sessionId as string),
    enabled: Boolean(sessionId) && (options?.enabled ?? true),
    ...options,
  });
}

export function usePurchaseOrders(
  sessionId: string | undefined,
  options?: Omit<UseQueryOptions<PurchaseOrder[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<PurchaseOrder[]>({
    queryKey: purchaseOrdersKeys.detail(sessionId ?? ''),
    queryFn: () => fetchPurchaseOrders(sessionId as string),
    enabled: Boolean(sessionId) && (options?.enabled ?? true),
    ...options,
  });
}

// Combined read: the session header plus its per-supplier POs, scoped by session id.
// Mirrors how the forecasting reads compose related queries — each underlying query
// keeps its own cache entry and RLS-scoped fetch, enabled only when a session id is
// provided (Req 4.1, 8.1).
export function useSessionPurchaseOrders(
  sessionId: string | undefined,
) {
  const sessionQuery = useOrderingSession(sessionId);
  const purchaseOrdersQuery = usePurchaseOrders(sessionId);

  return {
    session: sessionQuery.data ?? null,
    purchaseOrders: purchaseOrdersQuery.data ?? [],
    isLoading: sessionQuery.isLoading || purchaseOrdersQuery.isLoading,
    isError: sessionQuery.isError || purchaseOrdersQuery.isError,
    error: sessionQuery.error ?? purchaseOrdersQuery.error,
    sessionQuery,
    purchaseOrdersQuery,
  };
}
