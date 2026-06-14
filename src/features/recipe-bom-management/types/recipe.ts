// src/features/recipe-bom-management/types/recipe.ts

// App-facing API shape for Recipe / BOM Management (A3). These types are the
// snake_case shapes returned by the Supabase RPCs / jsonb payloads, so DB rows and
// RPC results map directly onto them. String unions mirror the PostgreSQL enum
// labels defined in the recipe-bom-management migrations exactly.
//
// NOTE: This file is intentionally distinct from the pure-core `utils/types.ts`
// (camelCase compute types used by the in-memory explosion core). Keep both
// consistent but separate — do not import them together under colliding names.
// The Explosion contract below is the snake_case API shape consumed by A14 Costing
// and AI Predictive Ordering; the camelCase compute variant lives in utils/.
//
// No React or Supabase imports — pure type definitions only.

// ---------------------------------------------------------------------------
// Enums / string unions (mirror public enum types)
// ---------------------------------------------------------------------------

// public.menu_status
export type MenuStatus = 'draft' | 'published';

// public.version_status
export type VersionStatus = 'draft' | 'published' | 'archived';

// public.sales_type
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';

// public.bom_component_kind
export type ComponentKind = 'ingredient' | 'sub_recipe';

// public.propagation_status
export type PropagationStatus = 'current' | 'review_required' | 'reviewed';

// public.recipe_event_type
export type RecipeEventType =
  | 'recipe_created'
  | 'version_created'
  | 'draft_edited'
  | 'version_published'
  | 'version_archived'
  | 'variant_changed'
  | 'packaging_changed'
  | 'allergen_map_changed'
  | 'auto_propagated';

// ---------------------------------------------------------------------------
// Entity interfaces (DB row / RPC shapes)
// ---------------------------------------------------------------------------

export interface Menu {
  id: string;
  name: string;
  brand_scope: string;
  status: MenuStatus;
  created_by: string;
  created_at: string;
}

export interface MenuItem {
  id: string;
  menu_id: string;
  name: string;
  recipe_id: string;
  created_at: string;
}

export interface Recipe {
  id: string;
  brand_scope: string;
  name: string;
  created_by: string;
  created_at: string;
}

export interface RecipeVersion {
  id: string;
  recipe_id: string;
  version_number: number;
  status: VersionStatus;
  yield_qty: number;
  yield_uom: string;
  effective_date: string | null;
  effective_end: string | null;
  propagation_status: PropagationStatus;
  r02_ready: boolean;
  allergen_complete: boolean;
  published_by: string | null;
  published_at: string | null;
  created_by: string;
  created_at: string;
}

export interface BomLine {
  id: string;
  recipe_version_id: string;
  component_kind: ComponentKind;
  ingredient_ref: string | null;
  sub_recipe_id: string | null;
  quantity: number;
  uom: string;
  sales_type: SalesType | null;
  is_packaging: boolean;
}

export interface RecipeAuditEntry {
  id: string;
  event_type: RecipeEventType;
  entity_ref: string;
  brand_scope: string;
  site_code: string | null;
  performed_by: string;
  performed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  detail: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Explosion_Contract shape (read interface consumed by A14 Costing and AI
// Predictive Ordering). Carries quantities + allergens only — never cost,
// price, or supplier data (Req 6.7, 11.1–11.5).
// ---------------------------------------------------------------------------

export interface ExplosionLeaf {
  ingredient_ref: string; // A2 ingredient id
  quantity: number; // rolled up across ALL paths, in base UOM (Req 6.3, 6.4)
  base_uom: string; // A2 ingredient base UOM
  allergens: string[]; // sorted, deduped, sourced from A2
  source_paths: string[][]; // each path: recipe_version ids root -> leaf (Req 6.4)
}

export interface ExplosionContract {
  outcome: 'explosion_ok';
  recipe_version_id: string;
  sales_type: SalesType;
  leaves: ExplosionLeaf[]; // canonically ordered by ingredient_ref (determinism, Req 11.3)
  allergen_rollup: string[]; // sorted union of all leaf allergens (Req 8.1, 8.2, 11.2)
  allergen_complete: boolean; // Req 8.5
  unresolved_ingredients: string[]; // leaves with unresolved A2 declarations
}

export interface ExplosionFailed {
  outcome: 'explosion_failed';
  recipe_version_id: string;
  sales_type: SalesType;
  errors: ExplosionError[]; // EVERY accumulated error; NO partial leaves (Req 6.5, 6.6)
}

export type ExplosionError =
  | {
      kind: 'missing_conversion';
      ingredient_ref: string;
      from_uom: string;
      to_uom: string;
      recipe_version_id: string;
    }
  | { kind: 'cycle'; recipes_in_cycle: string[] }
  | { kind: 'missing_active_version'; sub_recipe_id: string; recipe_version_id: string };

export type ExplosionResult = ExplosionContract | ExplosionFailed;
