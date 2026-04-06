import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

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

export interface ChatMessage {
  role: 'user' | 'ai';
  text: string;
}

export interface FormField {
  name: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'date' | 'datetime-local' | 'dynamic-ingredients';
  options?: string[];
}

export interface FormConfig {
  title: string;
  fields: FormField[];
}

export interface IngredientOption {
  name: string;
  useUnit: string;
}

export interface SalesPoint {
  name: string;
  sales: number;
  cost: number;
}

export interface SupplierSyncAudit {
  makroFound: number;
  pulled: number;
  pulledUnique: number;
}

export interface TaxonomyFrameworkRow {
  storage: string;
  main: string;
  subs: string[];
  examples: string[];
}

export interface InventoryRow {
  id: string;
  name: string;
  qty: number;
  unit: string;
  min: number;
  status: 'critical' | 'low' | 'ok' | 'normal';
}

export interface PurchaseRow {
  id: string;
  date: string;
  supplier: string;
  item: string;
  qty: number;
  unit: string;
  total: number;
}

export interface MenuRow {
  id: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  margin: string;
}

export interface RecipeRow {
  id: string;
  name: string;
  ingredients: string;
  totalCost: number | string;
  menu?: string;
}

export interface MenuLinkedRow {
  id: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  margin: string;
  linkedRecipeName: string;
  recipeCost: number | null;
  costDelta: number | null;
}

export interface RecipeLinkedRow {
  id: string;
  name: string;
  linkedMenuName: string;
  ingredientCount: number;
  ingredients: string;
  totalCost: string;
}

export interface MasterSauceRow {
  id: string;
  name: string;
  ingredients: string;
  yield: string;
  totalCost: number;
  costPerUnit: number;
}

export interface SalesRecordRow {
  id: string;
  date: string;
  menu: string;
  qty: number;
  payment: string;
  total: number;
}

export interface ExpenseRow {
  id: string;
  date: string;
  category: string;
  note: string;
  amount: number;
}

export interface ConfigRow {
  category: string;
  value: string;
}

export interface YieldStandard {
  id: string;
  ingredient: string;
  process: string;
  rawCost: number;
  yieldPercent: number;
}

export interface AppNavItem {
  id: string;
  icon: LucideIcon;
  label: string;
}

export type FormConfigMap = Record<string, FormConfig>;
export type FormRecord = Record<string, string | number>;

export interface TableDataResult {
  columns: string[];
  rawData: FormRecord[];
  data: ReactNode[][];
}

export interface IngredientRow {
  id: string;
  name: string;
  category: string;
  buyUnit: string;
  useUnit: string;
  ratio: number;
  costPerUse: number;
  minAlert: number;
  supplierSku?: string;
  storage?: string;
  mainCategory?: string;
  subCategory?: string;
  source?: string;
  gpcBrickCode?: string;
  defaultYieldPct?: number;
  refinedYieldPct?: number;
  refinementCount?: number;
  cogsPerUse?: number;
  ledgerCode?: string;
  linkedRecipes?: number;
}

export interface SupplierSyncItem {
  ingredient_id: string;
  supplier_sku: string;
  name: string;
  taxonomy?: { l1?: string; l2?: string; l3?: string; l4?: string };
  unit?: string;
  ap_price?: string | number;
  yield_percentage?: string | number;
}

export interface SupplierSyncResponse {
  success?: boolean;
  message?: string;
  error?: string;
  data?: Record<string, SupplierSyncItem[]>;
  audit?: {
    makroFoundTotal?: number;
    pulledTotal?: number;
    pulledUniqueSku?: number;
    categoryAudit?: Array<{ id: string; name: string; url: string; found: number }>;
  };
}

export interface AssemblyPhase {
  phase: number;
  range: string;
  action: string;
  temp: string;
  startSec: number;
  endSec: number;
}

export interface ChiliSpecies {
  name: string;
  species: string;
  shu_min: number;
  shu_max: number;
  cap_mg_g: number | null;
  color: string;
  usage: string;
}

export interface Sweetener {
  name: string;
  gi: number;
  brix: number;
  ash: number;
  caramelLimit: number;
  usedWith: string[];
  note: string;
  flavor: string;
}