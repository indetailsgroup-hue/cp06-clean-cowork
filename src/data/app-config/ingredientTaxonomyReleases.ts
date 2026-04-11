import type { IngredientTaxonomyDefinition, TaxonomyFrameworkRow } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  ingredientTaxonomyDefinitions as defaultIngredientTaxonomyDefinitions,
  integrationRoadmap as defaultIntegrationRoadmap,
  taxonomyFramework as defaultTaxonomyFramework,
} from './referenceData';

export type IngredientTaxonomyRuntimeBundle = {
  taxonomyFramework: TaxonomyFrameworkRow[];
  integrationRoadmap: string[];
  taxonomyDefinitions: IngredientTaxonomyDefinition[];
};

type IngredientTaxonomyRuntimeSnapshot = {
  taxonomyFramework: TaxonomyFrameworkRow[];
  integrationRoadmap: string[];
  taxonomyDefinitions?: IngredientTaxonomyDefinition[];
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

function cloneTaxonomyDefinitions(items: IngredientTaxonomyDefinition[]): IngredientTaxonomyDefinition[] {
  return items.map((item) => ({
    ...item,
    allergenTags: [...item.allergenTags],
    examples: [...item.examples],
    matchKeywords: [...item.matchKeywords],
  }));
}

export function cloneIngredientTaxonomyRuntimeBundle(bundle: IngredientTaxonomyRuntimeBundle): IngredientTaxonomyRuntimeBundle {
  return {
    taxonomyFramework: cloneTaxonomyFramework(bundle.taxonomyFramework),
    integrationRoadmap: cloneIntegrationRoadmap(bundle.integrationRoadmap),
    taxonomyDefinitions: cloneTaxonomyDefinitions(bundle.taxonomyDefinitions),
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isIngredientTaxonomyDefinition(value: unknown): value is IngredientTaxonomyDefinition {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<IngredientTaxonomyDefinition>;
  return typeof candidate.lifecycleCode === 'string'
    && typeof candidate.lifecycleLabel === 'string'
    && typeof candidate.mainCategoryCode === 'string'
    && typeof candidate.mainCategoryLabel === 'string'
    && typeof candidate.subCategoryCode === 'string'
    && typeof candidate.subCategoryLabel === 'string'
    && typeof candidate.specificTypeCode === 'string'
    && typeof candidate.specificTypeLabel === 'string'
    && typeof candidate.storageConditionCode === 'string'
    && typeof candidate.storageConditionLabel === 'string'
    && typeof candidate.ledgerCode === 'string'
    && typeof candidate.defaultYieldPct === 'number'
    && isStringArray(candidate.allergenTags)
    && isStringArray(candidate.examples)
    && isStringArray(candidate.matchKeywords);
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

function isIngredientTaxonomyRuntimeSnapshot(value: unknown): value is IngredientTaxonomyRuntimeSnapshot {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<IngredientTaxonomyRuntimeSnapshot>;
  return Array.isArray(candidate.taxonomyFramework)
    && candidate.taxonomyFramework.every(isTaxonomyFrameworkRow)
    && isStringArray(candidate.integrationRoadmap)
    && (candidate.taxonomyDefinitions === undefined || (
      Array.isArray(candidate.taxonomyDefinitions)
      && candidate.taxonomyDefinitions.every(isIngredientTaxonomyDefinition)
    ));
}

function resolveIngredientTaxonomyRuntimeBundle(
  snapshot: IngredientTaxonomyRuntimeSnapshot,
  fallbackTaxonomyDefinitions: IngredientTaxonomyDefinition[],
): { bundle: IngredientTaxonomyRuntimeBundle; detail: string } {
  const taxonomyDefinitions = Array.isArray(snapshot.taxonomyDefinitions)
    ? cloneTaxonomyDefinitions(snapshot.taxonomyDefinitions)
    : cloneTaxonomyDefinitions(fallbackTaxonomyDefinitions);

  return {
    bundle: {
      taxonomyFramework: cloneTaxonomyFramework(snapshot.taxonomyFramework),
      integrationRoadmap: cloneIntegrationRoadmap(snapshot.integrationRoadmap),
      taxonomyDefinitions,
    },
    detail: Array.isArray(snapshot.taxonomyDefinitions)
      ? 'active-release-found'
      : 'active-release-found-legacy-taxonomy-definitions',
  };
}

export function buildFallbackIngredientTaxonomyBundle(
  fallbackTaxonomyFramework: TaxonomyFrameworkRow[] = defaultTaxonomyFramework,
  fallbackIntegrationRoadmap: string[] = defaultIntegrationRoadmap,
  fallbackTaxonomyDefinitions: IngredientTaxonomyDefinition[] = defaultIngredientTaxonomyDefinitions,
): IngredientTaxonomyRuntimeBundle {
  return cloneIngredientTaxonomyRuntimeBundle({
    taxonomyFramework: cloneTaxonomyFramework(fallbackTaxonomyFramework),
    integrationRoadmap: cloneIntegrationRoadmap(fallbackIntegrationRoadmap),
    taxonomyDefinitions: cloneTaxonomyDefinitions(fallbackTaxonomyDefinitions),
  });
}

export async function loadIngredientTaxonomyReleaseSource(
  fallbackTaxonomyFramework: TaxonomyFrameworkRow[] = defaultTaxonomyFramework,
  fallbackIntegrationRoadmap: string[] = defaultIntegrationRoadmap,
  client: IngredientTaxonomyReleaseClient | null = getSupabaseClient() as unknown as IngredientTaxonomyReleaseClient | null,
  fallbackTaxonomyDefinitions: IngredientTaxonomyDefinition[] = defaultIngredientTaxonomyDefinitions,
): Promise<IngredientTaxonomyReleaseSource> {
  const fallbackBundle = buildFallbackIngredientTaxonomyBundle(
    fallbackTaxonomyFramework,
    fallbackIntegrationRoadmap,
    fallbackTaxonomyDefinitions,
  );

  if (!client) {
    return {
      status: 'local-fallback',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'supabase-unconfigured',
    };
  }

  try {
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

    if (!isIngredientTaxonomyRuntimeSnapshot(data.bundle_snapshot)) {
      return {
        status: 'local-fallback',
        bundle: fallbackBundle,
        projectionId: null,
        releasedAt: null,
        detail: 'invalid-bundle-snapshot',
      };
    }

    const resolvedBundle = resolveIngredientTaxonomyRuntimeBundle(
      data.bundle_snapshot,
      fallbackTaxonomyDefinitions,
    );

    return {
      status: 'release-projection',
      bundle: resolvedBundle.bundle,
      projectionId: data.id,
      releasedAt: data.released_at,
      detail: resolvedBundle.detail,
    };
  } catch (error) {
    return {
      status: 'supabase-error',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}