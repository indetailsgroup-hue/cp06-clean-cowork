import { getSupabaseClient } from '../../../lib/supabaseClient';
import { searchNodes, nodeToShortResponse } from '../../../data/ingredient-knowledge/ingredientKnowledgeStore';
import { AI_RESPONSES } from './aiSopKnowledgeBase';
import { FALLBACK_AI_REPLY, INITIAL_AI_MESSAGE } from './aiSopMessages';
import { PDI_ASSETS, SAFETY_LIMITS, SOUS_VIDE_ROWS } from './aiSopReferenceData';

/** Ingredient knowledge store lookup — ESM-safe, returns null on miss */
function findIngredientStoreReply(input: string): string | null {
  try {
    const matches = searchNodes(input);
    if (matches.length > 0) return nodeToShortResponse(matches[0]);
  } catch {
    // store unavailable — degrade gracefully
  }
  return null;
}

export { AI_RESPONSES } from './aiSopKnowledgeBase';
export { FALLBACK_AI_REPLY, INITIAL_AI_MESSAGE } from './aiSopMessages';
export { PDI_ASSETS, SAFETY_LIMITS, SOUS_VIDE_ROWS } from './aiSopReferenceData';

export type AiSopSousVideRow = {
  protein: string;
  temp: string;
  hours: string;
  mechanism: string;
};

export type AiSopSafetyLimit = {
  label: string;
  value: string;
};

export type AiSopAsset = {
  label: string;
  file: string;
  desc: string;
};

export type AiSopRuntimeBundle = {
  initialAiMessage: string;
  fallbackAiReply: string;
  responses: Record<string, string>;
  sousVideRows: AiSopSousVideRow[];
  safetyLimits: AiSopSafetyLimit[];
  pdiAssets: AiSopAsset[];
};

export type AiSopReleaseRow = {
  id: string;
  released_at: string | null;
  bundle_snapshot: unknown;
};

type AiSopReleaseQuery = {
  select(columns: string): AiSopReleaseQuery;
  eq(column: string, value: string): AiSopReleaseQuery;
  maybeSingle(): Promise<{ data: AiSopReleaseRow | null; error: { message: string } | null }>;
};

export interface AiSopReleaseClient {
  from(table: 'release_projections'): AiSopReleaseQuery;
}

export type AiSopReleaseSource = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  bundle: AiSopRuntimeBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export const AI_SOP_RUNTIME_KEY = 'ai_sop_reference_layer';
export const AI_SOP_BUNDLE_TYPE = 'ai_sop_runtime_bundle';

const FALLBACK_AI_SOP_BUNDLE: AiSopRuntimeBundle = {
  initialAiMessage: INITIAL_AI_MESSAGE,
  fallbackAiReply: FALLBACK_AI_REPLY,
  responses: AI_RESPONSES,
  sousVideRows: SOUS_VIDE_ROWS,
  safetyLimits: SAFETY_LIMITS,
  pdiAssets: PDI_ASSETS,
};

function cloneAiSopBundle(bundle: AiSopRuntimeBundle): AiSopRuntimeBundle {
  return {
    initialAiMessage: bundle.initialAiMessage,
    fallbackAiReply: bundle.fallbackAiReply,
    responses: { ...bundle.responses },
    sousVideRows: bundle.sousVideRows.map((row) => ({ ...row })),
    safetyLimits: bundle.safetyLimits.map((limit) => ({ ...limit })),
    pdiAssets: bundle.pdiAssets.map((asset) => ({ ...asset })),
  };
}

function isRecordOfStrings(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  return Object.values(value).every((entry) => typeof entry === 'string');
}

function isAiSopSousVideRow(value: unknown): value is AiSopSousVideRow {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<AiSopSousVideRow>;
  return typeof candidate.protein === 'string'
    && typeof candidate.temp === 'string'
    && typeof candidate.hours === 'string'
    && typeof candidate.mechanism === 'string';
}

function isAiSopSafetyLimit(value: unknown): value is AiSopSafetyLimit {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<AiSopSafetyLimit>;
  return typeof candidate.label === 'string' && typeof candidate.value === 'string';
}

function isAiSopAsset(value: unknown): value is AiSopAsset {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<AiSopAsset>;
  return typeof candidate.label === 'string' && typeof candidate.file === 'string' && typeof candidate.desc === 'string';
}

function isAiSopRuntimeBundle(value: unknown): value is AiSopRuntimeBundle {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<AiSopRuntimeBundle>;
  return typeof candidate.initialAiMessage === 'string'
    && typeof candidate.fallbackAiReply === 'string'
    && isRecordOfStrings(candidate.responses)
    && Array.isArray(candidate.sousVideRows)
    && candidate.sousVideRows.every(isAiSopSousVideRow)
    && Array.isArray(candidate.safetyLimits)
    && candidate.safetyLimits.every(isAiSopSafetyLimit)
    && Array.isArray(candidate.pdiAssets)
    && candidate.pdiAssets.every(isAiSopAsset);
}

export function buildFallbackAiSopBundle(): AiSopRuntimeBundle {
  return cloneAiSopBundle(FALLBACK_AI_SOP_BUNDLE);
}

export async function loadAiSopReleaseSource(
  client: AiSopReleaseClient | null = getSupabaseClient() as unknown as AiSopReleaseClient | null,
): Promise<AiSopReleaseSource> {
  const fallbackBundle = buildFallbackAiSopBundle();

  if (!client) {
    return {
      status: 'local-fallback',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'supabase-unconfigured',
    };
  }

  const { data, error } = await client
    .from('release_projections')
    .select('id, bundle_snapshot, released_at')
    .eq('runtime_key', AI_SOP_RUNTIME_KEY)
    .eq('bundle_type', AI_SOP_BUNDLE_TYPE)
    .eq('release_status', 'active')
    .maybeSingle();

  if (error) {
    return {
      status: 'supabase-error',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: error.message,
    };
  }

  if (!data) {
    return {
      status: 'local-fallback',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    };
  }

  if (!isAiSopRuntimeBundle(data.bundle_snapshot)) {
    return {
      status: 'local-fallback',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'invalid-bundle-snapshot',
    };
  }

  return {
    status: 'release-projection',
    bundle: cloneAiSopBundle(data.bundle_snapshot),
    projectionId: data.id,
    releasedAt: data.released_at,
    detail: 'active-release-found',
  };
}

export function findAiSopReply(input: string, bundle: AiSopRuntimeBundle = FALLBACK_AI_SOP_BUNDLE) {
  const lower = input.toLowerCase();

  // 1. Check hand-crafted + vault knowledge base first
  for (const [key, value] of Object.entries(bundle.responses)) {
    if (lower.includes(key)) {
      return value;
    }
  }

  // 2. Fallback: search ingredient knowledge store (hierarchical node system)
  const ingredientReply = findIngredientStoreReply(input);
  if (ingredientReply) return ingredientReply;

  return bundle.fallbackAiReply;
}