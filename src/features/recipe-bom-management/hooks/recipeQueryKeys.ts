// src/features/recipe-bom-management/hooks/recipeQueryKeys.ts
// Centralized React Query key factories + per-mutation invalidation sets for the
// Recipe / BOM Management (A3) feature. Both the read hooks (task 15.1: useMenus /
// useMenu / useRecipes / useRecipe / useRecipeVersion / useExplosion / useDependents /
// useRecipeAudit, plus the get_recipe_kpis read) and the mutation hooks (task 15.2)
// import these factories so invalidations on a successful mutation match the exact
// keys the read hooks subscribe with.
//
// The root strings are derived from the read RPC names in design.md so they stay
// stable across tasks:
//   get_menus / get_menu        -> ['recipe_menus']
//   get_recipe                  -> ['recipe_recipes']
//   get_recipe_version          -> ['recipe_versions']
//   explode_recipe_version/recipe -> ['recipe_explosion']
//   get_dependents              -> ['recipe_dependents']
//   get_recipe_audit            -> ['recipe_audit']
//   get_recipe_kpis             -> ['recipe_kpis']
//
// Invalidating a root matches every nested key (TanStack Query prefix match), so a
// mutation can invalidate a whole read family without knowing its detail args.

import type { QueryKey, useQueryClient } from '@tanstack/react-query';
import type { SalesType } from '../types/recipe';

// ===== Query Key Factories (shared with the read hooks, task 15.1) =====

export const menuKeys = {
  all: ['recipe_menus'] as const,
  lists: () => [...menuKeys.all, 'list'] as const,
  // Menus are listed per brand scope (get_menus(p_brand_scope)).
  list: (brandScope: string) => [...menuKeys.lists(), brandScope] as const,
  details: () => [...menuKeys.all, 'detail'] as const,
  detail: (menuId: string) => [...menuKeys.details(), menuId] as const,
};

export const recipeKeys = {
  all: ['recipe_recipes'] as const,
  lists: () => [...recipeKeys.all, 'list'] as const,
  // No get_recipes RPC exists; useRecipes fans out get_recipe over a set of ids.
  list: (recipeIds: readonly string[]) =>
    [...recipeKeys.lists(), [...recipeIds].sort()] as const,
  details: () => [...recipeKeys.all, 'detail'] as const,
  detail: (recipeId: string) => [...recipeKeys.details(), recipeId] as const,
};

export const recipeVersionKeys = {
  all: ['recipe_versions'] as const,
  details: () => [...recipeVersionKeys.all, 'detail'] as const,
  detail: (recipeVersionId: string) =>
    [...recipeVersionKeys.details(), recipeVersionId] as const,
};

export const explosionKeys = {
  all: ['recipe_explosion'] as const,
  details: () => [...explosionKeys.all, 'detail'] as const,
  // Explosion is keyed by the exploded entity + sales type. `by` distinguishes a
  // version-keyed explosion (explode_recipe_version) from a recipe-keyed one
  // (explode_recipe, which resolves the Active_Published_Version).
  byVersion: (recipeVersionId: string, salesType: SalesType) =>
    [...explosionKeys.details(), 'version', recipeVersionId, salesType] as const,
  byRecipe: (recipeId: string, salesType: SalesType) =>
    [...explosionKeys.details(), 'recipe', recipeId, salesType] as const,
};

export const dependentsKeys = {
  all: ['recipe_dependents'] as const,
  lists: () => [...dependentsKeys.all, 'list'] as const,
  list: (recipeId: string) => [...dependentsKeys.lists(), recipeId] as const,
};

export const auditKeys = {
  all: ['recipe_audit'] as const,
  lists: () => [...auditKeys.all, 'list'] as const,
  // The audit read accepts any combination of filters; the root still matches for
  // invalidation regardless of the filter object.
  list: (filters: object) => [...auditKeys.lists(), filters] as const,
};

export const kpiKeys = {
  all: ['recipe_kpis'] as const,
  details: () => [...kpiKeys.all, 'detail'] as const,
  detail: (brandScope: string) => [...kpiKeys.details(), brandScope] as const,
};

// Read-query roots. Invalidating a root matches every nested key (prefix match).
export const recipeReadKeys = {
  menus: menuKeys.all,
  recipes: recipeKeys.all,
  versions: recipeVersionKeys.all,
  explosion: explosionKeys.all,
  dependents: dependentsKeys.all,
  audit: auditKeys.all,
  kpis: kpiKeys.all,
} as const;

// ===== Per-mutation invalidation sets — only the reads each mutation affects =====
//
// Used by the task 15.2 mutation hooks. Every mutation appends to recipe_audit_log
// and almost always shifts a KPI aggregate, so audit + kpis are invalidated broadly;
// each mutation additionally invalidates the entity families it mutates.

export const RECIPE_MUTATION_INVALIDATION = {
  // create_menu — a new draft menu under a brand scope.
  createMenu: [recipeReadKeys.menus, recipeReadKeys.audit, recipeReadKeys.kpis],
  // add_menu_item — a menu's item set changes.
  addMenuItem: [recipeReadKeys.menus, recipeReadKeys.audit, recipeReadKeys.kpis],
  // publish_menu — a menu's status changes to published.
  publishMenu: [recipeReadKeys.menus, recipeReadKeys.audit, recipeReadKeys.kpis],
  // create_recipe — a new recipe + its initial draft version.
  createRecipe: [
    recipeReadKeys.recipes,
    recipeReadKeys.versions,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // create_draft_revision — a new draft version copying a source version's BOM.
  createDraftRevision: [
    recipeReadKeys.recipes,
    recipeReadKeys.versions,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // edit_draft_version — yield/metadata of a draft version changes; re-explosion shifts.
  editDraftVersion: [
    recipeReadKeys.versions,
    recipeReadKeys.explosion,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // add_bom_line / remove_bom_line — a draft version's BOM changes; re-explode + deps.
  addBomLine: [
    recipeReadKeys.versions,
    recipeReadKeys.explosion,
    recipeReadKeys.dependents,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  removeBomLine: [
    recipeReadKeys.versions,
    recipeReadKeys.explosion,
    recipeReadKeys.dependents,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // define_sales_type_variant — a menu item's variants change.
  defineSalesTypeVariant: [
    recipeReadKeys.menus,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // define_packaging_spec — packaging lines for a sales type change; re-explode.
  definePackagingSpec: [
    recipeReadKeys.versions,
    recipeReadKeys.explosion,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // publish_recipe_version — single-active dating + archive superseded + auto-propagate.
  publishRecipeVersion: [
    recipeReadKeys.recipes,
    recipeReadKeys.versions,
    recipeReadKeys.explosion,
    recipeReadKeys.dependents,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // archive_recipe_version — a published version becomes an archived record.
  archiveRecipeVersion: [
    recipeReadKeys.recipes,
    recipeReadKeys.versions,
    recipeReadKeys.explosion,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
  // review_dependent — a review_required dependent becomes reviewed (optionally drafts).
  reviewDependent: [
    recipeReadKeys.versions,
    recipeReadKeys.dependents,
    recipeReadKeys.audit,
    recipeReadKeys.kpis,
  ],
} satisfies Record<string, readonly QueryKey[]>;

// Invalidate a set of read-query roots on a successful mutation.
export function invalidateRecipeQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}
