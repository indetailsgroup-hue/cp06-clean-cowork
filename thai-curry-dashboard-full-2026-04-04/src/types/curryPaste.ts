export interface Ingredient {
  name: string;
  note: string;
  weight_g: number;
  yield_loss_pct: number;
  active_compound: string;
  function: string;
  shu_range?: string;
}

export interface CriticalStep {
  type: string;
  description: string;
  enzyme: string | null;
  limit: string;
}

export interface PoundingStep {
  step: number;
  time_min: string;
  action: string;
  temp_c: number | null;
  chem_mechanism: string;
  physical_sign: string;
}

export interface NoteClassification {
  base: { ingredients: string[]; compounds: string[] };
  middle: { ingredients: string[]; compounds: string[] };
  top: { ingredients: string[]; compounds: string[] };
}

export interface CurryPaste {
  id: string;
  name_th: string;
  name_en: string;
  use_with: string[];
  label_color: string;
  target_gp: number;
  yield_index: number;
  target_ph: { min: number; max: number; optimal: number };
  target_brix: { min: number; max: number; optimal: number };
  target_aw: number;
  shelf_life_days_chilled: number;
  shelf_life_months_frozen: number;
  note_classification: NoteClassification;
  ingredients: Ingredient[];
  pounding_steps?: PoundingStep[];
  critical_steps: CriticalStep[];
}