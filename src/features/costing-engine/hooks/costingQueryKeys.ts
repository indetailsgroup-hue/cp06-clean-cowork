// src/features/costing-engine/hooks/costingQueryKeys.ts
// Centralized React Query key factories + per-mutation invalidation sets for the
// Costing Engine (A14) feature. Both the read hooks (task 15.1: useCostRates /
// useResolveCostRate / useActualPrices / useStandardCost / useActualCost /
// useCostVariance / useTopDriftItems / useMenuCost / useRetroAdjustments /
// useCostAudit) and the mutation hooks (task 15.2) import these factories so the
// invalidations on a successful mutation match the exact keys the read hooks
// subscribe with.
//
// The root strings are derived from the read RPC / table names in design.md so they
// stay stable across tasks:
//   cost_rate (direct .from) / resolve_cost_rate -> ['costing_cost_rates'] / ['costing_resolve_rate']
//   actual_purchase_price (direct .from)         -> ['costing_actual_prices']
//   get_standard_cost                            -> ['costing_standard_cost']
//   get_actual_cost                              -> ['costing_actual_cost']
//   get_cost_variance                            -> ['costing_variance']
//   get_top_drift_items                          -> ['costing_drift']
//   get_menu_cost                                -> ['costing_menu_cost']
//   get_retroactive_adjustments                  -> ['costing_retro']
//   get_cost_audit                               -> ['costing_audit']
//
// Invalidating a root matches every nested key (TanStack Query prefix match), so a
// mutation can invalidate a whole read family without knowing its detail args.

import type { QueryKey, useQueryClient } from '@tanstack/react-query';
import type { CostScope, SalesType } from '../types/costing';

// ===== Query Key Factories (shared with the read hooks, task 15.1) =====

// There is NO dedicated list read RPC for cost rates; useCostRates drives a direct,
// RLS-scoped `.from('cost_rate').select()` read keyed by ingredient + scope/brand.
export const costRateKeys = {
  all: ['costing_cost_rates'] as const,
  lists: () => [...costRateKeys.all, 'list'] as const,
  list: (ingredientRef: string, brandScope: string) =>
    [...costRateKeys.lists(), ingredientRef, brandScope] as const,
};

// resolve_cost_rate(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_costing_date)
export const resolveCostRateKeys = {
  all: ['costing_resolve_rate'] as const,
  details: () => [...resolveCostRateKeys.all, 'detail'] as const,
  detail: (
    ingredientRef: string,
    scope: CostScope,
    siteCode: string | null,
    brandScope: string,
    costingDate: string,
  ) =>
    [
      ...resolveCostRateKeys.details(),
      ingredientRef,
      scope,
      siteCode ?? '',
      brandScope,
      costingDate,
    ] as const,
};

// There is NO dedicated list read RPC for actual prices either; useActualPrices drives
// a direct, RLS-scoped `.from('actual_purchase_price').select()` read.
export const actualPriceKeys = {
  all: ['costing_actual_prices'] as const,
  lists: () => [...actualPriceKeys.all, 'list'] as const,
  list: (ingredientRef: string, brandScope: string) =>
    [...actualPriceKeys.lists(), ingredientRef, brandScope] as const,
};

// get_standard_cost(p_recipe_version_id, p_sales_type, p_costing_date)
export const standardCostKeys = {
  all: ['costing_standard_cost'] as const,
  details: () => [...standardCostKeys.all, 'detail'] as const,
  detail: (recipeVersionId: string, salesType: SalesType, costingDate: string) =>
    [...standardCostKeys.details(), recipeVersionId, salesType, costingDate] as const,
};

// get_actual_cost(p_recipe_version_id, p_sales_type, p_period)
export const actualCostKeys = {
  all: ['costing_actual_cost'] as const,
  details: () => [...actualCostKeys.all, 'detail'] as const,
  detail: (recipeVersionId: string, salesType: SalesType, period: string) =>
    [...actualCostKeys.details(), recipeVersionId, salesType, period] as const,
};

// get_cost_variance(p_subject, p_period)
export const varianceKeys = {
  all: ['costing_variance'] as const,
  lists: () => [...varianceKeys.all, 'list'] as const,
  list: (subject: string, period: string) =>
    [...varianceKeys.lists(), subject, period] as const,
};

// get_top_drift_items(p_brand_scope, p_site_code, p_period, p_threshold, p_limit)
export const driftKeys = {
  all: ['costing_drift'] as const,
  lists: () => [...driftKeys.all, 'list'] as const,
  list: (
    brandScope: string,
    siteCode: string | null,
    period: string,
    threshold: number,
    limit: number,
  ) =>
    [...driftKeys.lists(), brandScope, siteCode ?? '', period, threshold, limit] as const,
};

// get_menu_cost(p_menu_item_id, p_sales_type, p_costing_date, p_basis)
export const menuCostKeys = {
  all: ['costing_menu_cost'] as const,
  details: () => [...menuCostKeys.all, 'detail'] as const,
  detail: (
    menuItemId: string,
    salesType: SalesType,
    costingDate: string,
    basis: string,
  ) => [...menuCostKeys.details(), menuItemId, salesType, costingDate, basis] as const,
};

// get_retroactive_adjustments(p_original_snapshot_id)
export const retroKeys = {
  all: ['costing_retro'] as const,
  details: () => [...retroKeys.all, 'detail'] as const,
  detail: (originalSnapshotId: string) =>
    [...retroKeys.details(), originalSnapshotId] as const,
};

// get_cost_audit(p_event_type, p_entity_ref, p_brand_scope, p_site_code, p_performed_by, p_from, p_to)
export const costAuditKeys = {
  all: ['costing_audit'] as const,
  lists: () => [...costAuditKeys.all, 'list'] as const,
  // The audit read accepts any combination of filters; the root still matches for
  // invalidation regardless of the filter object.
  list: (filters: object) => [...costAuditKeys.lists(), filters] as const,
};

// Read-query roots. Invalidating a root matches every nested key (prefix match).
export const costingReadKeys = {
  costRates: costRateKeys.all,
  resolveRate: resolveCostRateKeys.all,
  actualPrices: actualPriceKeys.all,
  standardCost: standardCostKeys.all,
  actualCost: actualCostKeys.all,
  variance: varianceKeys.all,
  drift: driftKeys.all,
  menuCost: menuCostKeys.all,
  retro: retroKeys.all,
  audit: costAuditKeys.all,
} as const;

// ===== Per-mutation invalidation sets — only the reads each mutation affects =====
//
// Used by the task 15.2 mutation hooks. Every mutation appends to cost_audit_log, so
// audit is invalidated broadly; each mutation additionally invalidates the entity
// families it mutates. A snapshot recompute shifts both the snapshot reads and the
// downstream variance/drift/menu-cost reads derived from snapshots.

export const COSTING_MUTATION_INVALIDATION = {
  // create_cost_rate — a new effective-dated rate; resolution + downstream costs shift.
  createCostRate: [
    costingReadKeys.costRates,
    costingReadKeys.resolveRate,
    costingReadKeys.standardCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // retire_cost_rate — closes a rate's open window; resolution + downstream costs shift.
  retireCostRate: [
    costingReadKeys.costRates,
    costingReadKeys.resolveRate,
    costingReadKeys.standardCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // set_actual_purchase_price — a realized price into the A11 upgrade-point seam.
  setActualPurchasePrice: [
    costingReadKeys.actualPrices,
    costingReadKeys.actualCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // compute_standard_cost — a new draft standard snapshot for a recipe version.
  computeStandardCost: [
    costingReadKeys.standardCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // compute_actual_cost — a new draft actual snapshot for a recipe version + period.
  computeActualCost: [
    costingReadKeys.actualCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // compute_batch_cost_snapshot — a new actual snapshot + linked batch snapshot.
  computeBatchCostSnapshot: [
    costingReadKeys.actualCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // post_snapshot — a draft snapshot becomes posted (immutable); all snapshot reads shift.
  postSnapshot: [
    costingReadKeys.standardCost,
    costingReadKeys.actualCost,
    costingReadKeys.menuCost,
    costingReadKeys.audit,
  ],
  // compute_cost_variance — a new variance row; the variance + drift KPI shift.
  computeCostVariance: [
    costingReadKeys.variance,
    costingReadKeys.drift,
    costingReadKeys.audit,
  ],
  // recalc_retroactive_cogs — appends a retroactive adjustment chain.
  recalcRetroactiveCogs: [costingReadKeys.retro, costingReadKeys.audit],
  // approve_retroactive_adjustment — a pending adjustment becomes approved.
  approveRetroAdjustment: [costingReadKeys.retro, costingReadKeys.audit],
} satisfies Record<string, readonly QueryKey[]>;

// Invalidate a set of read-query roots on a successful mutation.
export function invalidateCostingQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}
