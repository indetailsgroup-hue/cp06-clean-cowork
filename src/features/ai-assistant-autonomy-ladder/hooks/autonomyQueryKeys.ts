// src/features/ai-assistant-autonomy-ladder/hooks/autonomyQueryKeys.ts
// Centralized React Query key factories + per-mutation invalidation sets for the
// AI Assistant Autonomy Ladder feature. Both the read hooks (task 9.1:
// useActionRegistry / useAutonomyPolicies / useAutonomousActions / useEscalations /
// useAutonomyKpis) and the mutation hooks (task 9.2) import these factories so
// invalidations on a successful mutation match the exact keys the read hooks
// subscribe with.
//
// The root strings are derived from the RPC names in design.md so they stay
// stable across tasks:
//   get_action_registry   -> ['action_registry']
//   get_autonomy_policies -> ['autonomy_policies']
//   get_autonomous_actions-> ['autonomous_actions']
//   get_escalations       -> ['autonomy_escalations']
//   get_autonomy_kpis     -> ['autonomy_kpis']
//
// Invalidating a root matches every nested key (TanStack Query prefix match), so
// a mutation can invalidate a whole read family without knowing its detail args.

import type { QueryKey, useQueryClient } from '@tanstack/react-query';

// ===== Query Key Factories (shared with the read hooks, task 9.1) =====

export const actionRegistryKeys = {
  all: ['action_registry'] as const,
  lists: () => [...actionRegistryKeys.all, 'list'] as const,
  // The registry read takes no args; the root doubles as the list key.
  list: () => [...actionRegistryKeys.all] as const,
};

export const autonomyPoliciesKeys = {
  all: ['autonomy_policies'] as const,
  lists: () => [...autonomyPoliciesKeys.all, 'list'] as const,
  // Policies are filterable by an optional action_type (null when absent); the
  // root still matches for invalidation.
  list: (actionType?: string | null) =>
    [...autonomyPoliciesKeys.lists(), actionType ?? null] as const,
};

export const autonomousActionsKeys = {
  all: ['autonomous_actions'] as const,
  lists: () => [...autonomousActionsKeys.all, 'list'] as const,
  list: (filters: object) => [...autonomousActionsKeys.lists(), filters] as const,
};

export const escalationsKeys = {
  all: ['autonomy_escalations'] as const,
  lists: () => [...escalationsKeys.all, 'list'] as const,
  list: (filters: object) => [...escalationsKeys.lists(), filters] as const,
};

export const autonomyKpisKeys = {
  all: ['autonomy_kpis'] as const,
  details: () => [...autonomyKpisKeys.all, 'detail'] as const,
  detail: (filters: object) => [...autonomyKpisKeys.details(), filters] as const,
};

// Read-query roots. Invalidating a root matches every nested key (prefix match).
export const autonomyReadKeys = {
  actionRegistry: actionRegistryKeys.all,
  autonomyPolicies: autonomyPoliciesKeys.all,
  autonomousActions: autonomousActionsKeys.all,
  escalations: escalationsKeys.all,
  kpis: autonomyKpisKeys.all,
} as const;

// ===== Per-mutation invalidation sets — only the reads each mutation affects =====

export const AUTONOMY_MUTATION_INVALIDATION = {
  // upsert_action_type changes the registry catalog (risk_class / ceiling /
  // r02_bound), which in turn changes the resolved effective tier and KPIs.
  upsertActionType: [
    autonomyReadKeys.actionRegistry,
    autonomyReadKeys.autonomyPolicies,
    autonomyReadKeys.kpis,
  ],
  // set_autonomy_policy / retire_autonomy_policy insert or end a scoped policy
  // window, changing the effective tier (policies + KPIs).
  setPolicy: [autonomyReadKeys.autonomyPolicies, autonomyReadKeys.kpis],
  retirePolicy: [autonomyReadKeys.autonomyPolicies, autonomyReadKeys.kpis],
  // execute_autonomous_action appends a log row on a guardrail pass or an
  // escalation_record on a fail; both change the KPI aggregates.
  executeAction: [
    autonomyReadKeys.autonomousActions,
    autonomyReadKeys.escalations,
    autonomyReadKeys.kpis,
  ],
  // reverse_autonomous_action appends a reversal log row (the original is never
  // mutated) and changes the reversal-rate KPI.
  reverseAction: [autonomyReadKeys.autonomousActions, autonomyReadKeys.kpis],
  // resolve_escalation marks an escalation resolved (no retroactive execution).
  resolveEscalation: [autonomyReadKeys.escalations, autonomyReadKeys.kpis],
} satisfies Record<string, readonly QueryKey[]>;

// Invalidate a set of read-query roots on a successful mutation.
export function invalidateAutonomyQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}
