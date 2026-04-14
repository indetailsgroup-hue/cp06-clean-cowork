/**
 * types.ts — Hierarchical Thai Ingredient Knowledge Schema
 * ─────────────────────────────────────────────────────────
 * Mirrors the JSON schema in:
 *   Second Brain/03-Resources/Ingredient Knowledge/schema/ingredient-node.schema.json
 *
 * 4-Level hierarchy:
 *   L1 = Ingredient Family     (e.g., พริก)
 *   L2 = Major Type            (e.g., พริกชี้ฟ้า)
 *   L3 = Subtype / Cultivar    (e.g., พริกชี้ฟ้าแดง, บางช้าง)
 *   L4 = Form / Processing     (e.g., สด, แห้ง, ป่น)
 */

// ─── Shared enums ──────────────────────────────────────────────────────────

export type NodeLevel = 1 | 2 | 3 | 4;

export type NodeStatus =
  | 'confirmed'      // supported by peer-reviewed evidence
  | 'provisional'    // likely correct but evidence incomplete
  | 'ambiguous';     // market term or regional name — unclear boundaries

export type EvidenceTag = 'evidence-based' | 'inferred';

export type ClassificationType =
  | 'taxonomic'   // species / genus level
  | 'market'      // commercial / market name
  | 'culinary'    // Thai culinary grouping
  | 'agricultural'// agricultural / crop science grouping
  | 'regional'    // geographic / regional identity
  | 'processing'; // form or processing state

export type AmbiguityStatus = 'clear' | 'semi-ambiguous' | 'ambiguous';

export type ImportanceLevel = 'critical' | 'high' | 'medium' | 'low';

export type ResearchDepth = 'deep' | 'medium' | 'shallow';

export type FormType =
  | 'maturity_state'    // สด เขียว แดงสุก
  | 'physical_form'     // ป่น flakes เส้น
  | 'processing_form'   // แห้ง คั่ว ดอง แช่แข็ง
  | 'extracted_form';   // oleoresin extract essential_oil

// ─── Section 1: Node Identity (all levels) ────────────────────────────────

export interface NodeIdentity {
  node_id: string;           // e.g., "CHILI", "CHILI-CHEEFA", "CHILI-CHEEFA-RED", "CHILI-CHEEFA-RED-DRIED"
  parent_id: string | null;  // null for L1 roots
  node_level: NodeLevel;
  node_status: NodeStatus;
  canonical_name: string;
  thai_name: string;
  synonyms: string[];
  species?: string;          // Linnean binomial if known
  classification_type: ClassificationType;
  ambiguity_status: AmbiguityStatus;
  evidence_count: number;
  source_domains: string[];  // e.g., ["food_chemistry", "sensory_science", "agricultural_research"]
  taxonomy_type: string;     // free text, e.g., "C. annuum cultivar group"
  thai_culinary_priority: ImportanceLevel;
  commercial_importance: ImportanceLevel;
  research_depth: ResearchDepth;
  last_updated: string;      // ISO 8601
  form_type?: FormType;      // L4 only
}

// ─── Section 2: Functional Roles ──────────────────────────────────────────

export type FunctionalRoleName =
  | 'heat_source' | 'aroma_source' | 'top_note' | 'middle_note' | 'base_note'
  | 'color_source' | 'umami_support' | 'sweetness_support' | 'sourness_support'
  | 'bitterness_modulator' | 'curry_paste_body' | 'sulfur_depth' | 'herbal_freshness'
  | 'antioxidant_source' | 'preservative_support' | 'antimicrobial_support'
  | 'flavor_bridge' | 'oil_phase_carrier' | 'water_phase_contributor'
  | 'texture_contributor' | 'emulsifier' | 'viscosity_builder';

export interface FunctionalRole {
  role: FunctionalRoleName | string;  // string fallback for unlisted roles
  evidence: EvidenceTag;
  notes?: string;
  /** Gap #1: Source trace per claim — author/year/journal for this specific role assignment */
  source_ref?: string;  // e.g., "Soikam et al. 2024 (Appl. Sci.)"
}

// ─── Section 3: Intensity Profile ─────────────────────────────────────────

export interface IntensityProfile {
  /** 0.0–1.0 scale */
  overall_impact: number;
  umami: number;
  sweetness: number;
  saltiness: number;
  sourness: number;
  bitterness: number;
  heat: number;
  aroma_strength: number;
  pungency: number;
  astringency: number;
  herbal_freshness: number;
  sulfur_intensity: number;
  fatty_richness: number;
  color_impact: number;
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
}

// ─── Section 4: Aroma Architecture ────────────────────────────────────────

export interface AromaArchitecture {
  top_note: string;
  middle_note: string;
  base_note: string;
  dominant_layer: 'top' | 'middle' | 'base';
  role_in_thai_system: string;
  aroma_function: 'first_hit' | 'body' | 'backbone' | 'bridge' | 'finishing';
  key_volatile_compounds?: string[];
  notes?: string;
}

// ─── Section 5: Interactions / Compatibility ──────────────────────────────

export interface IngredientInteraction {
  ingredient: string;
  interaction_type: 'synergy' | 'balance' | 'conflict' | 'neutral';
  evidence: EvidenceTag;
  notes?: string;
}

export interface Interactions {
  synergistic: IngredientInteraction[];
  balancing: IngredientInteraction[];
  conflicting: IngredientInteraction[];
  protein_pairings: string[];
  regional_pairings: string[];
  thai_dish_pairings: string[];
  process_pairings: string[];
  evidence_notes?: string;
}

// ─── Section 6: Processing Behavior ───────────────────────────────────────

export interface ProcessingBehavior {
  heat_response: string;
  volatility: 'high' | 'medium' | 'low';
  water_solubility: 'high' | 'medium' | 'low' | 'insoluble';
  oil_behavior: string;
  maillard_participation: boolean;
  enzymatic_release: string;
  oxidation_sensitivity: 'high' | 'medium' | 'low';
  degradation_risks: string[];
  bitterness_risks: string[];
  color_changes: string;
  texture_changes?: string;
  drying_behavior?: string;
  rehydration_behavior?: string;
  coconut_milk_compatibility: string;
  frying_roasting_simmering: string;
  notes?: string;
}

// ─── Section 7: Chemical Composition ──────────────────────────────────────

export interface CompoundEntry {
  compound: string;
  value?: string;      // e.g., "35–120 mg/100g DW"
  unit?: string;
  significance: string;
  evidence: EvidenceTag;
}

export interface ChemicalComposition {
  water_pct?: number;
  carbohydrate_pct?: number;
  protein_pct?: number;
  fat_pct?: number;
  fiber_pct?: number;
  ash_pct?: number;
  key_compounds: CompoundEntry[];
  notes?: string;
}

// ─── Section 8: Usage Constraints ─────────────────────────────────────────

export interface UsageConstraints {
  recommended_range?: string;        // e.g., "0.5–2.5 wt%"
  practical_thai_range?: string;     // [inferred] e.g., "1–3% of paste weight"
  overuse_effects: string[];
  sensory_overload_risks: string[];
  bitterness_risks: string[];
  instability_risks: string[];
  safety_concerns: string[];
  allergen_concerns: string[];
  storage_limits: string;
  lot_variability_notes: string;
  evidence: EvidenceTag;
}

// ─── Section 9: Temporal Profile ──────────────────────────────────────────

export interface TemporalProfile {
  onset: string;           // e.g., "immediate (< 1s)"
  peak: string;            // e.g., "5–15s"
  finish: string;          // e.g., "45–90s"
  lingering_effects: string;
  aftertaste: string;
  trigeminal_persistence: 'high' | 'medium' | 'low' | 'none';
  aroma_persistence: 'high' | 'medium' | 'low';
  notes?: string;
}

// ─── Section 10: Form Factor Impact ───────────────────────────────────────

export interface FormComparison {
  form: string;
  aroma_change: string;
  taste_change: string;
  chemistry_change: string;
  function_change: string;
  process_suitability: string;
  evidence: EvidenceTag;
}

// ─── Section 11: Thai System Fit ──────────────────────────────────────────

export type ThaiDishSystem =
  | 'แกงแดง' | 'แกงเผ็ด' | 'แกงคั่ว' | 'แกงเขียวหวาน' | 'พะแนง' | 'ฉู่ฉี่'
  | 'แกงกะหรี่ไทย' | 'แกงส้มกลาง' | 'แกงส้มใต้' | 'น้ำพริก' | 'น้ำจิ้ม'
  | 'ต้ม' | 'ผัด' | 'ยำ' | 'marinade' | 'central_sauce';

export interface ThaiSystemFit {
  system: ThaiDishSystem | string;
  fit_level: 'essential' | 'high' | 'medium' | 'low' | 'not_recommended';
  role: string;
  pairing_notes: string;
  dominance_warning?: string;
}

// ─── Gap #8: Machine-readable QC Thresholds ───────────────────────────────
// Addresses Redline Review Gap #8: "QC checkpoints in machine-readable format"

export interface QcThreshold {
  name: string;           // e.g., "aflatoxin_total", "shu_min", "moisture_max"
  unit: string;           // e.g., "ppb", "SHU", "%", "mg/kg", "µg/kg"
  min?: number;           // lower bound (inclusive)
  max?: number;           // upper bound (inclusive)
  target?: number;        // ideal value
  action_on_breach: 'reject' | 'hold_and_test' | 'escalate' | 'downgrade';
  test_method?: string;   // e.g., "HPLC", "ELISA", "Scoville titration", "refractometer"
  source?: string;        // regulatory or literature basis
}

// ─── Gap #9: Procurement / Receiving / Rejection Criteria ─────────────────
// Addresses Redline Review Gap #9: "procurement/receiving/rejection criteria"

export interface ProcurementCriteria {
  preferred_suppliers?: string[];       // known good suppliers
  provenance_spec?: string;             // e.g., "Thai domestic only", "Sri Lanka preferred"
  reject_on: string[];                  // immediate rejection triggers (visual, smell, etc.)
  hold_on: string[];                    // hold for further testing
  lot_documentation: string[];          // required documents (COA, phytosanitary cert, etc.)
  receiving_temp_c?: { min: number; max: number };  // receiving temperature window
  shelf_life_on_receipt_days?: number;  // minimum remaining shelf life at receiving
}

// ─── Section 12: Central Kitchen Implications ─────────────────────────────

export interface CentralKitchenImplications {
  repeatability_risk: 'high' | 'medium' | 'low';
  lot_variability: 'high' | 'medium' | 'low';
  best_form_for_scale: string;
  prep_difficulty: 'high' | 'medium' | 'low';
  process_losses: string;
  aroma_stability: 'high' | 'medium' | 'low';
  storage_stability: 'high' | 'medium' | 'low';
  batching_suitability: 'excellent' | 'good' | 'fair' | 'poor';
  chilled_frozen_suitability: string;
  /** Human-readable checklist (backward compat) */
  qc_checkpoints: string[];
  /** Gap #8: Machine-readable QC thresholds for automated checks */
  qc_thresholds?: QcThreshold[];
  /** Gap #9: Procurement and receiving criteria */
  procurement?: ProcurementCriteria;
  key_failure_modes: string[];
  notes?: string;
}

// ─── Full Node Object ──────────────────────────────────────────────────────

export interface IngredientNode extends NodeIdentity {
  /** L1: family overview text */
  family_overview?: {
    definition: string;
    why_matters: string;
    subdivision_logic: string;
    key_variation_axes: string[];
  };

  /** L2-L4: full 12-section analysis */
  functional_roles?: FunctionalRole[];
  intensity_profile?: IntensityProfile;
  aroma_architecture?: AromaArchitecture;
  interactions?: Interactions;
  processing_behavior?: ProcessingBehavior;
  chemical_composition?: ChemicalComposition;
  usage_constraints?: UsageConstraints;
  temporal_profile?: TemporalProfile;
  form_comparisons?: FormComparison[];
  thai_system_fit?: ThaiSystemFit[];
  central_kitchen?: CentralKitchenImplications;

  /** Children populated at runtime by the store (not stored in JSON) */
  children?: IngredientNode[];
}

// ─── Ingredient Family Package ─────────────────────────────────────────────
// This is what a complete `pepper_family.json` etc. looks like

export interface IngredientFamilyPackage {
  schema_version: '1.0';
  family_id: string;           // e.g., "CHILI"
  family_name_th: string;      // พริก
  family_name_en: string;      // Chili / Pepper
  generated_at: string;        // ISO 8601
  author: string;
  source_refs: string[];
  nodes: IngredientNode[];     // flat array — all L1/L2/L3/L4 nodes
}

// ─── Store / Query interface ───────────────────────────────────────────────

export interface IngredientKnowledgeStore {
  /** All loaded nodes, flat */
  nodes: Map<string, IngredientNode>;
  /** Quick lookups */
  byLevel: Map<NodeLevel, IngredientNode[]>;
  byFamily: Map<string, IngredientNode[]>;
}
