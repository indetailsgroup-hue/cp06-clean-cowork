import type { AssemblyPhase, ChiliSpecies, CriticalStep, CurryPaste, Ingredient, NoteClassification, PoundingStep, Sweetener } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { ASSEMBLY_PHASES as defaultAssemblyPhases } from './assemblyData';
import { CP_DATABASE as defaultCpDatabase } from './curryPasteData';
import {
  CHILI_SPECIES as defaultChiliSpecies,
  SWEETENERS as defaultSweeteners,
} from './ingredientReferenceData';

export type MasterSauceReferenceRuntimeBundle = {
  cpDatabase: Record<string, CurryPaste>;
  assemblyPhases: AssemblyPhase[];
  sweeteners: Sweetener[];
  chiliSpecies: ChiliSpecies[];
};

export type MasterSauceReferenceReleaseRow = {
  id: string;
  released_at: string | null;
  bundle_snapshot: unknown;
};

type MasterSauceReferenceReleaseQuery = {
  select(columns: string): MasterSauceReferenceReleaseQuery;
  eq(column: string, value: string): MasterSauceReferenceReleaseQuery;
  maybeSingle(): Promise<{ data: MasterSauceReferenceReleaseRow | null; error: { message: string } | null }>;
};

export interface MasterSauceReferenceReleaseClient {
  from(table: 'release_projections'): MasterSauceReferenceReleaseQuery;
}

export type MasterSauceReferenceReleaseSource = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  bundle: MasterSauceReferenceRuntimeBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export const MASTER_SAUCE_REFERENCE_RUNTIME_KEY = 'master_sauce_reference_layer';
export const MASTER_SAUCE_REFERENCE_BUNDLE_TYPE = 'master_sauce_reference_bundle';

function cloneMasterSauceReferenceBundle(
  bundle: MasterSauceReferenceRuntimeBundle,
): MasterSauceReferenceRuntimeBundle {
  return JSON.parse(JSON.stringify(bundle)) as MasterSauceReferenceRuntimeBundle;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isIngredient(value: unknown): value is Ingredient {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<Ingredient>;
  return typeof candidate.name === 'string'
    && typeof candidate.note === 'string'
    && isFiniteNumber(candidate.weight_g)
    && isFiniteNumber(candidate.yield_loss_pct)
    && typeof candidate.active_compound === 'string'
    && typeof candidate.function === 'string'
    && (candidate.shu_range === undefined || typeof candidate.shu_range === 'string');
}

function isCriticalStep(value: unknown): value is CriticalStep {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<CriticalStep>;
  return typeof candidate.type === 'string'
    && typeof candidate.description === 'string'
    && (candidate.enzyme === null || typeof candidate.enzyme === 'string')
    && typeof candidate.limit === 'string';
}

function isPoundingStep(value: unknown): value is PoundingStep {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<PoundingStep>;
  return isFiniteNumber(candidate.step)
    && typeof candidate.time_min === 'string'
    && typeof candidate.action === 'string'
    && (candidate.temp_c === null || isFiniteNumber(candidate.temp_c))
    && typeof candidate.chem_mechanism === 'string'
    && typeof candidate.physical_sign === 'string';
}

function isNoteBucket(value: unknown): value is NoteClassification['base'] {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<NoteClassification['base']>;
  return isStringArray(candidate.ingredients) && isStringArray(candidate.compounds);
}

function isNoteClassification(value: unknown): value is NoteClassification {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<NoteClassification>;
  return isNoteBucket(candidate.base)
    && isNoteBucket(candidate.middle)
    && isNoteBucket(candidate.top);
}

function isTargetBand(value: unknown): value is CurryPaste['target_ph'] {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<CurryPaste['target_ph']>;
  return isFiniteNumber(candidate.min)
    && isFiniteNumber(candidate.max)
    && isFiniteNumber(candidate.optimal);
}

function isCurryPaste(value: unknown): value is CurryPaste {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<CurryPaste>;
  return typeof candidate.id === 'string'
    && typeof candidate.name_th === 'string'
    && typeof candidate.name_en === 'string'
    && isStringArray(candidate.use_with)
    && typeof candidate.label_color === 'string'
    && isFiniteNumber(candidate.target_gp)
    && isFiniteNumber(candidate.yield_index)
    && isTargetBand(candidate.target_ph)
    && isTargetBand(candidate.target_brix)
    && isFiniteNumber(candidate.target_aw)
    && isFiniteNumber(candidate.shelf_life_days_chilled)
    && isFiniteNumber(candidate.shelf_life_months_frozen)
    && isNoteClassification(candidate.note_classification)
    && Array.isArray(candidate.ingredients)
    && candidate.ingredients.every(isIngredient)
    && (candidate.pounding_steps === undefined || (Array.isArray(candidate.pounding_steps) && candidate.pounding_steps.every(isPoundingStep)))
    && Array.isArray(candidate.critical_steps)
    && candidate.critical_steps.every(isCriticalStep);
}

function isCpDatabase(value: unknown): value is Record<string, CurryPaste> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  return Object.values(value).every(isCurryPaste);
}

function isAssemblyPhase(value: unknown): value is AssemblyPhase {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<AssemblyPhase>;
  return isFiniteNumber(candidate.phase)
    && typeof candidate.range === 'string'
    && typeof candidate.action === 'string'
    && typeof candidate.temp === 'string'
    && isFiniteNumber(candidate.startSec)
    && isFiniteNumber(candidate.endSec);
}

function isSweetener(value: unknown): value is Sweetener {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<Sweetener>;
  return typeof candidate.name === 'string'
    && isFiniteNumber(candidate.gi)
    && isFiniteNumber(candidate.brix)
    && isFiniteNumber(candidate.ash)
    && isFiniteNumber(candidate.caramelLimit)
    && isStringArray(candidate.usedWith)
    && typeof candidate.note === 'string'
    && typeof candidate.flavor === 'string';
}

function isChiliSpecies(value: unknown): value is ChiliSpecies {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<ChiliSpecies>;
  return typeof candidate.name === 'string'
    && typeof candidate.species === 'string'
    && isFiniteNumber(candidate.shu_min)
    && isFiniteNumber(candidate.shu_max)
    && (candidate.cap_mg_g === null || isFiniteNumber(candidate.cap_mg_g))
    && typeof candidate.color === 'string'
    && typeof candidate.usage === 'string';
}

function isMasterSauceReferenceRuntimeBundle(value: unknown): value is MasterSauceReferenceRuntimeBundle {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<MasterSauceReferenceRuntimeBundle>;
  return isCpDatabase(candidate.cpDatabase)
    && Array.isArray(candidate.assemblyPhases)
    && candidate.assemblyPhases.every(isAssemblyPhase)
    && Array.isArray(candidate.sweeteners)
    && candidate.sweeteners.every(isSweetener)
    && Array.isArray(candidate.chiliSpecies)
    && candidate.chiliSpecies.every(isChiliSpecies);
}

export function buildFallbackMasterSauceReferenceBundle(
  fallbackBundle: Partial<MasterSauceReferenceRuntimeBundle> = {},
): MasterSauceReferenceRuntimeBundle {
  return cloneMasterSauceReferenceBundle({
    cpDatabase: fallbackBundle.cpDatabase ?? defaultCpDatabase,
    assemblyPhases: fallbackBundle.assemblyPhases ?? defaultAssemblyPhases,
    sweeteners: fallbackBundle.sweeteners ?? defaultSweeteners,
    chiliSpecies: fallbackBundle.chiliSpecies ?? defaultChiliSpecies,
  });
}

export async function loadMasterSauceReferenceReleaseSource(
  fallbackBundle: Partial<MasterSauceReferenceRuntimeBundle> = {},
  client: MasterSauceReferenceReleaseClient | null = getSupabaseClient() as unknown as MasterSauceReferenceReleaseClient | null,
): Promise<MasterSauceReferenceReleaseSource> {
  const localBundle = buildFallbackMasterSauceReferenceBundle(fallbackBundle);

  if (!client) {
    return {
      status: 'local-fallback',
      bundle: localBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'supabase-unconfigured',
    };
  }

  const { data, error } = await client
    .from('release_projections')
    .select('id, bundle_snapshot, released_at')
    .eq('runtime_key', MASTER_SAUCE_REFERENCE_RUNTIME_KEY)
    .eq('bundle_type', MASTER_SAUCE_REFERENCE_BUNDLE_TYPE)
    .eq('release_status', 'active')
    .maybeSingle();

  if (error) {
    return {
      status: 'supabase-error',
      bundle: localBundle,
      projectionId: null,
      releasedAt: null,
      detail: error.message,
    };
  }

  if (!data) {
    return {
      status: 'local-fallback',
      bundle: localBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    };
  }

  if (!isMasterSauceReferenceRuntimeBundle(data.bundle_snapshot)) {
    return {
      status: 'local-fallback',
      bundle: localBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'invalid-bundle-snapshot',
    };
  }

  return {
    status: 'release-projection',
    bundle: cloneMasterSauceReferenceBundle(data.bundle_snapshot),
    projectionId: data.id,
    releasedAt: data.released_at,
    detail: 'active-release-found',
  };
}