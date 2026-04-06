import type { YieldStandard } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { yieldStandards as defaultYieldStandards } from './referenceData';

export type LabAnalysisRuntimeBundle = {
  yieldStandards: YieldStandard[];
};

export type LabAnalysisReleaseRow = {
  id: string;
  released_at: string | null;
  bundle_snapshot: unknown;
};

type LabAnalysisReleaseQuery = {
  select(columns: string): LabAnalysisReleaseQuery;
  eq(column: string, value: string): LabAnalysisReleaseQuery;
  maybeSingle(): Promise<{ data: LabAnalysisReleaseRow | null; error: { message: string } | null }>;
};

export interface LabAnalysisReleaseClient {
  from(table: 'release_projections'): LabAnalysisReleaseQuery;
}

export type LabAnalysisReleaseSource = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  bundle: LabAnalysisRuntimeBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export const LAB_ANALYSIS_RUNTIME_KEY = 'lab_analysis_reference_layer';
export const LAB_ANALYSIS_BUNDLE_TYPE = 'lab_analysis_reference_bundle';

function cloneYieldStandards(items: YieldStandard[]): YieldStandard[] {
  return items.map((item) => ({ ...item }));
}

function isYieldStandard(value: unknown): value is YieldStandard {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<YieldStandard>;
  return typeof candidate.id === 'string'
    && typeof candidate.ingredient === 'string'
    && typeof candidate.process === 'string'
    && typeof candidate.rawCost === 'number'
    && Number.isFinite(candidate.rawCost)
    && typeof candidate.yieldPercent === 'number'
    && Number.isFinite(candidate.yieldPercent);
}

function isLabAnalysisRuntimeBundle(value: unknown): value is LabAnalysisRuntimeBundle {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<LabAnalysisRuntimeBundle>;
  return Array.isArray(candidate.yieldStandards) && candidate.yieldStandards.every(isYieldStandard);
}

export function buildFallbackLabAnalysisBundle(
  fallbackYieldStandards: YieldStandard[] = defaultYieldStandards,
): LabAnalysisRuntimeBundle {
  return {
    yieldStandards: cloneYieldStandards(fallbackYieldStandards),
  };
}

export async function loadLabAnalysisReleaseSource(
  fallbackYieldStandards: YieldStandard[] = defaultYieldStandards,
  client: LabAnalysisReleaseClient | null = getSupabaseClient() as unknown as LabAnalysisReleaseClient | null,
): Promise<LabAnalysisReleaseSource> {
  const fallbackBundle = buildFallbackLabAnalysisBundle(fallbackYieldStandards);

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
    .eq('runtime_key', LAB_ANALYSIS_RUNTIME_KEY)
    .eq('bundle_type', LAB_ANALYSIS_BUNDLE_TYPE)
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

  if (!isLabAnalysisRuntimeBundle(data.bundle_snapshot)) {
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
    bundle: {
      yieldStandards: cloneYieldStandards(data.bundle_snapshot.yieldStandards),
    },
    projectionId: data.id,
    releasedAt: data.released_at,
    detail: 'active-release-found',
  };
}