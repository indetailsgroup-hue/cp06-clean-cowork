import type { TaxonomyFrameworkRow } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  integrationRoadmap as defaultIntegrationRoadmap,
  taxonomyFramework as defaultTaxonomyFramework,
} from './referenceData';

export type IngredientTaxonomyRuntimeBundle = {
  taxonomyFramework: TaxonomyFrameworkRow[];
  integrationRoadmap: string[];
};

export type IngredientTaxonomyReleaseRow = {
  id: string;
  released_at: string | null;
  bundle_snapshot: unknown;
};

type IngredientTaxonomyReleaseQuery = {
  select(columns: string): IngredientTaxonomyReleaseQuery;
  eq(column: string, value: string): IngredientTaxonomyReleaseQuery;
  maybeSingle(): Promise<{ data: IngredientTaxonomyReleaseRow | null; error: { message: string } | null }>;
};

export interface IngredientTaxonomyReleaseClient {
  from(table: 'release_projections'): IngredientTaxonomyReleaseQuery;
}

export type IngredientTaxonomyReleaseSource = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  bundle: IngredientTaxonomyRuntimeBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export const INGREDIENT_TAXONOMY_RUNTIME_KEY = 'ingredient_taxonomy_reference_layer';
export const INGREDIENT_TAXONOMY_BUNDLE_TYPE = 'ingredient_taxonomy_reference_bundle';

function cloneTaxonomyFramework(items: TaxonomyFrameworkRow[]): TaxonomyFrameworkRow[] {
  return items.map((item) => ({
    ...item,
    subs: [...item.subs],
    examples: [...item.examples],
  }));
}

function cloneIntegrationRoadmap(items: string[]): string[] {
  return [...items];
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isTaxonomyFrameworkRow(value: unknown): value is TaxonomyFrameworkRow {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<TaxonomyFrameworkRow>;
  return typeof candidate.storage === 'string'
    && typeof candidate.main === 'string'
    && isStringArray(candidate.subs)
    && isStringArray(candidate.examples);
}

function isIngredientTaxonomyRuntimeBundle(value: unknown): value is IngredientTaxonomyRuntimeBundle {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<IngredientTaxonomyRuntimeBundle>;
  return Array.isArray(candidate.taxonomyFramework)
    && candidate.taxonomyFramework.every(isTaxonomyFrameworkRow)
    && isStringArray(candidate.integrationRoadmap);
}

export function buildFallbackIngredientTaxonomyBundle(
  fallbackTaxonomyFramework: TaxonomyFrameworkRow[] = defaultTaxonomyFramework,
  fallbackIntegrationRoadmap: string[] = defaultIntegrationRoadmap,
): IngredientTaxonomyRuntimeBundle {
  return {
    taxonomyFramework: cloneTaxonomyFramework(fallbackTaxonomyFramework),
    integrationRoadmap: cloneIntegrationRoadmap(fallbackIntegrationRoadmap),
  };
}

export async function loadIngredientTaxonomyReleaseSource(
  fallbackTaxonomyFramework: TaxonomyFrameworkRow[] = defaultTaxonomyFramework,
  fallbackIntegrationRoadmap: string[] = defaultIntegrationRoadmap,
  client: IngredientTaxonomyReleaseClient | null = getSupabaseClient() as unknown as IngredientTaxonomyReleaseClient | null,
): Promise<IngredientTaxonomyReleaseSource> {
  const fallbackBundle = buildFallbackIngredientTaxonomyBundle(fallbackTaxonomyFramework, fallbackIntegrationRoadmap);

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
    .eq('runtime_key', INGREDIENT_TAXONOMY_RUNTIME_KEY)
    .eq('bundle_type', INGREDIENT_TAXONOMY_BUNDLE_TYPE)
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

  if (!isIngredientTaxonomyRuntimeBundle(data.bundle_snapshot)) {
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
      taxonomyFramework: cloneTaxonomyFramework(data.bundle_snapshot.taxonomyFramework),
      integrationRoadmap: cloneIntegrationRoadmap(data.bundle_snapshot.integrationRoadmap),
    },
    projectionId: data.id,
    releasedAt: data.released_at,
    detail: 'active-release-found',
  };
}