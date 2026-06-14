// src/features/costing-engine/utils/types.ts
//
// Shared pure-core types for the Costing Engine (A14) — tier-free. These are the
// in-memory contracts the cost-rate resolution, standard-cost summation, actual
// roll-up, variance decomposition, KPI, and drift-ranking functions operate
// over. They are decoupled from the DB and from Supabase/React so the core can
// be property-tested in-memory. This module is pure: no IO, no side effects.
//
// A14 does costing math, not BOM math: it consumes the A3 Explosion_Contract
// (leaf Ingredient, rolled-up quantity, base UOM, allergens, source paths) as
// the quantity basis and multiplies quantities by resolved cost rates. It never
// recomputes the explosion and owns no recipe/BOM data.

/**
 * Channel/serving variant of a MenuItem for which an explosion and a cost are
 * computed. Sourced from A3; mirrors the `public.sales_type` enum.
 */
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';

/**
 * Whether a CostRate / Actual_Purchase_Price is Site_Code-scoped or brand-wide.
 * Mirrors the `public.cost_scope` enum (Req 1.1, 1.6).
 */
export type CostScope = 'site' | 'brand';

/**
 * Which cost a snapshot captures. Mirrors the `public.cost_snapshot_kind` enum
 * (Req 2, 3, 7).
 */
export type SnapshotKind = 'standard' | 'actual' | 'batch';

/**
 * Snapshot lifecycle; `posted` is immutable. Mirrors the
 * `public.snapshot_status` enum (Req 7).
 */
export type SnapshotStatus = 'draft' | 'posted';

/**
 * What triggered a Retroactive_COGS_Recalculation. Mirrors the
 * `public.retro_trigger` enum (Req 8.1, 8.2, 8.3).
 */
export type RetroTrigger = 'backdated_recipe' | 'credit_note' | 'corrected_price';

/**
 * The cost basis a Menu_Cost (or recomputation) is derived from (Req 6.1).
 */
export type CostBasis = 'standard' | 'actual';

// ---------------------------------------------------------------------------
// A3 Explosion_Contract (consumed by A14 — quantities + allergens only, never
// cost). A14 keys cost on `recipe_version_id` + `sales_type` and uses each leaf
// quantity EXACTLY as the contract provides it (no re-roll-up / re-convert).
// ---------------------------------------------------------------------------

/**
 * One leaf of a successful A3 explosion: a leaf Ingredient reference, its
 * rolled-up quantity in base UOM, that base UOM, the declared allergen set, and
 * the source paths that produced it. A14 reads these verbatim.
 */
export interface ExplosionLeaf {
  ingredient_ref: string;
  quantity: number; // rolled up, in base UOM
  base_uom: string;
  allergens: string[];
  source_paths: string[][];
}

/**
 * The A3 Explosion_Contract A14 consumes, as a discriminated union matching the
 * A3 contract: a successful `explosion_ok` carrying the leaves and allergen
 * roll-up, or a hard `explosion_failed` carrying accumulated errors and no
 * partial quantities. A14 must fail closed on `explosion_failed` (Req 2.3).
 */
export type ExplosionResult =
  | {
      outcome: 'explosion_ok';
      recipe_version_id: string;
      sales_type: SalesType;
      leaves: ExplosionLeaf[];
      allergen_rollup: string[];
      allergen_complete: boolean;
      unresolved_ingredients: string[];
    }
  | {
      outcome: 'explosion_failed';
      recipe_version_id: string;
      sales_type: SalesType;
      errors: unknown[];
    };

// ---------------------------------------------------------------------------
// Cost rates (effective-dated, overlap-free; owned by A14).
// ---------------------------------------------------------------------------

/**
 * An effective-dated unit cost for an Ingredient at a given scope (Site_Code or
 * brand-wide), expressed per Ingredient base UOM. The half-open window
 * `[effectiveDate, effectiveEnd)` guarantees at most one rate is in effect for a
 * given Ingredient and scope at any instant (Req 1). `siteCode` is set when
 * `scope = 'site'` and `null` for a brand-wide rate.
 */
export interface CostRate {
  id: string;
  ingredientRef: string;
  scope: CostScope;
  siteCode: string | null; // set when scope = 'site'
  brandScope: string;
  unitCost: number; // per base UOM
  baseUom: string;
  effectiveDate: string; // ISO date
  effectiveEnd: string | null; // null = open window
}

/**
 * The outcome of Cost_Rate_Resolution: either the single CostRate whose
 * half-open window covers the costing date (site-over-brand precedence), or an
 * explicit `no_rate_in_effect` error identifying the Ingredient and costing
 * date. NEVER a default or zero rate (Req 1.4, 1.5, 1.6).
 */
export type RateResolution =
  | { ok: true; rate: CostRate }
  | { ok: false; reason: 'no_rate_in_effect'; ingredientRef: string; costingDate: string };

// ---------------------------------------------------------------------------
// Standard cost (Σ leaf.quantity × resolvedRate.unitCost; fail closed).
// ---------------------------------------------------------------------------

/**
 * One priced leaf of a StandardCost computation: the resolved rate, the leaf
 * quantity used verbatim from the contract, and the resulting line cost.
 */
export interface StandardCostLine {
  ingredientRef: string;
  quantity: number;
  unitCost: number;
  effectiveDate: string;
  lineCost: number;
}

/**
 * The Provenance of a computed StandardCost (Req 2.4): the RecipeVersion, the
 * Sales_Type, the costing date, and the resolved CostRate effective date for
 * each Ingredient.
 */
export interface StandardCostProvenance {
  recipeVersionId: string;
  salesType: SalesType;
  costingDate: string;
  resolvedRates: { ingredientRef: string; effectiveDate: string }[];
}

/**
 * The result of `computeStandardCost`: a successful total + priced lines +
 * provenance, or an explicit error. `unresolved_rates` lists every Ingredient
 * with no rate in effect (never a partial sum); `explosion_failed` propagates an
 * A3 failure and produces no cost (Req 2.3, 2.5, 2.6).
 */
export type StandardCostResult =
  | { ok: true; totalCost: number; lines: StandardCostLine[]; provenance: StandardCostProvenance }
  | { ok: false; reason: 'unresolved_rates'; ingredientRefs: string[] }
  | { ok: false; reason: 'explosion_failed' };

// ---------------------------------------------------------------------------
// Actual cost (roll-up from consumed qty, Waste, Output_Yield, Actual_Prices).
// ---------------------------------------------------------------------------

/**
 * One consumed Ingredient line of an ActualCost roll-up: the Ingredient and the
 * quantity actually consumed during the Batch/period.
 */
export interface ConsumedLine {
  ingredientRef: string;
  consumedQty: number;
}

/**
 * A realized Actual_Purchase_Price for an Ingredient (the A11 upgrade-point
 * input): per base UOM. A missing price is an error, never a silent
 * substitution of the standard CostRate (Req 3.3).
 */
export interface ActualPrice {
  ingredientRef: string;
  unitPrice: number;
  baseUom: string;
}

/**
 * The Provenance of a computed ActualCost (Req 3.6): the Output_Yield, the
 * Waste, and the Actual_Purchase_Price sources used.
 */
export interface ActualCostProvenance {
  outputYield: number;
  waste: number;
  priceSources: { ingredientRef: string; unitPrice: number; baseUom: string }[];
}

/**
 * The result of `computeActualCost`: a successful total + per-Output_Yield unit
 * cost + provenance, or an explicit error. A missing Actual_Purchase_Price
 * identifies the Ingredient; an Output_Yield <= 0 is rejected (Req 3.1, 3.3,
 * 3.4).
 */
export type ActualCostResult =
  | { ok: true; totalCost: number; unitCost: number; provenance: ActualCostProvenance }
  | { ok: false; reason: 'missing_actual_price'; ingredientRef: string }
  | { ok: false; reason: 'invalid_output_yield'; outputYield: number };

// ---------------------------------------------------------------------------
// Cost variance (decomposed into price + usage/yield; provably sums to total).
// ---------------------------------------------------------------------------

/**
 * One line of a variance decomposition: the standard vs actual quantity and the
 * standard rate vs actual price for an Ingredient.
 */
export interface VarianceLine {
  ingredientRef: string;
  standardQty: number;
  actualQty: number;
  standardRate: number;
  actualPrice: number;
}

/**
 * A decomposed CostVariance: the total, the Price_Variance, the
 * Usage_Yield_Variance (guaranteed to sum to the total — Req 4.3), and the
 * Variance_Percent (undefined when StandardCost is zero — Req 4.4).
 */
export interface CostVariance {
  totalVariance: number;
  priceVariance: number;
  usageYieldVariance: number;
  variancePercent: number | undefined; // undefined when StandardCost === 0
}

// ---------------------------------------------------------------------------
// Drift ranking (rank subjects by |CostVariance|; flag Drift_Items).
// ---------------------------------------------------------------------------

/**
 * A costing subject considered for the top-drift-items KPI: its identity, its
 * decomposed CostVariance, and its Food_Cost_Percent (undefined when the selling
 * price is zero or absent — Req 5.4).
 */
export interface DriftSubject {
  subjectId: string;
  variance: CostVariance;
  foodCostPercent: number | undefined;
}
