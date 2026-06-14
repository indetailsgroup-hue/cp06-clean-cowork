// src/features/ai-predictive-ordering/hooks/orderingQueryKeys.ts
// Centralized React Query key factories + per-mutation invalidation sets for the
// AI Predictive Ordering feature. Both the read hooks (task 10.1:
// usePurchaseOrders / usePoLines / usePoAudit) and the mutation hooks (task 10.2)
// import these factories so invalidations on a successful mutation match the
// exact keys the read hooks subscribe with.
//
// The root strings are derived from the RPC names in design.md so they stay
// stable across tasks:
//   get_ordering_session -> ['ordering_session']
//   get_purchase_orders  -> ['purchase_orders']
//   get_po_lines         -> ['po_lines']
//   get_po_audit         -> ['po_audit']
//
// Invalidating a root matches every nested key (TanStack Query prefix match), so
// a mutation can invalidate a whole read family without knowing its detail args.

import type { QueryKey, useQueryClient } from '@tanstack/react-query';

// ===== Query Key Factories (shared with the read hooks, task 10.1) =====

export const orderingSessionKeys = {
  all: ['ordering_session'] as const,
  detail: (sessionId: string) =>
    [...orderingSessionKeys.all, sessionId] as const,
};

export const purchaseOrdersKeys = {
  all: ['purchase_orders'] as const,
  list: (sessionId: string) => [...purchaseOrdersKeys.all, sessionId] as const,
  // Alias used by the read hooks; same key shape as list (one PO set per session).
  detail: (sessionId: string) => [...purchaseOrdersKeys.all, sessionId] as const,
};

export const poLinesKeys = {
  all: ['po_lines'] as const,
  list: (poId: string) => [...poLinesKeys.all, poId] as const,
  // Read hooks scope the cache entry by po id + trailing-week window for the
  // Last_Order / N_Week_Average context; the root still matches for invalidation.
  detail: (poId: string, nWeeks: number) =>
    [...poLinesKeys.all, poId, nWeeks] as const,
};

export const poAuditKeys = {
  all: ['po_audit'] as const,
  lists: () => [...poAuditKeys.all, 'list'] as const,
  list: (filters: object) => [...poAuditKeys.lists(), filters] as const,
};

// Read-query roots. Invalidating a root matches every nested key (prefix match).
export const orderingReadKeys = {
  session: orderingSessionKeys.all,
  purchaseOrders: purchaseOrdersKeys.all,
  poLines: poLinesKeys.all,
  audit: poAuditKeys.all,
} as const;

// ===== Per-mutation invalidation sets — only the reads each mutation affects =====

export const ORDERING_MUTATION_INVALIDATION = {
  // Generating a session creates the session header, one PO per supplier, and
  // their lines, and writes a session_generated audit entry.
  generate: [
    orderingReadKeys.session,
    orderingReadKeys.purchaseOrders,
    orderingReadKeys.poLines,
    orderingReadKeys.audit,
  ],
  // A session-scoped on-hand adjustment recomputes the affected line(s) (and may
  // drop a line whose net requirement hits zero), so the PO and its lines change;
  // it writes an on_hand_adjusted audit entry.
  onHandAdjust: [
    orderingReadKeys.poLines,
    orderingReadKeys.purchaseOrders,
    orderingReadKeys.audit,
  ],
  // Setting / removing a line override changes only the line's effective qty
  // (the AI suggestion is preserved) and writes an override_set/removed audit entry.
  lineOverride: [orderingReadKeys.poLines, orderingReadKeys.audit],
  // A lifecycle transition or human submission changes PO status/submission
  // fields and writes a status_transitioned / po_submitted audit entry.
  lifecycle: [
    orderingReadKeys.purchaseOrders,
    orderingReadKeys.session,
    orderingReadKeys.audit,
  ],
} satisfies Record<string, readonly QueryKey[]>;

// Invalidate a set of read-query roots on a successful mutation.
export function invalidateOrderingQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}
