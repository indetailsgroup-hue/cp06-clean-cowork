import type { IngredientTaxonomyDefinition } from '../../types';
import {
  buildFallbackIngredientTaxonomyBundle,
  cloneIngredientTaxonomyRuntimeBundle,
  loadIngredientTaxonomyReleaseSource,
  type IngredientTaxonomyReleaseClient,
  type IngredientTaxonomyReleaseSource,
  type IngredientTaxonomyRuntimeBundle,
} from './ingredientTaxonomyReleases';

function createFallbackRuntimeSource(detail: string): IngredientTaxonomyReleaseSource {
  return {
    status: 'local-fallback',
    bundle: buildFallbackIngredientTaxonomyBundle(),
    projectionId: null,
    releasedAt: null,
    detail,
  };
}

function cloneRuntimeSource(source: IngredientTaxonomyReleaseSource): IngredientTaxonomyReleaseSource {
  return {
    ...source,
    bundle: cloneIngredientTaxonomyRuntimeBundle(source.bundle),
  };
}

const NO_ACTIVE_RELEASE_RETRY_INTERVAL_MS = 60_000;
const RETRYABLE_LOCAL_FALLBACK_DETAILS = new Set([
  'invalid-bundle-snapshot',
  'no-active-release',
]);

let runtimeSource = createFallbackRuntimeSource('runtime-bootstrap');
let hydrationPromise: Promise<IngredientTaxonomyReleaseSource> | null = null;
let hasHydratedRuntimeSource = false;
let runtimeSourceGeneration = 0;
let activeHydrationGeneration = 0;
let lastResolvedHydrationAt = 0;

function shouldRetryCachedLocalFallback(now: number = Date.now()): boolean {
  return runtimeSource.status === 'local-fallback'
    && RETRYABLE_LOCAL_FALLBACK_DETAILS.has(runtimeSource.detail ?? '')
    && now - lastResolvedHydrationAt >= NO_ACTIVE_RELEASE_RETRY_INTERVAL_MS;
}

function invalidatePendingHydration(): void {
  runtimeSourceGeneration += 1;
  activeHydrationGeneration = 0;
  hydrationPromise = null;
}

function startIngredientTaxonomyRuntimeHydration(
  client: IngredientTaxonomyReleaseClient | null | undefined = undefined,
): Promise<IngredientTaxonomyReleaseSource> {
  const hydrationGeneration = ++runtimeSourceGeneration;
  activeHydrationGeneration = hydrationGeneration;

  const nextHydrationPromise = loadIngredientTaxonomyReleaseSource(undefined, undefined, client)
    .then((nextSource) => {
      if (activeHydrationGeneration !== hydrationGeneration) {
        return getIngredientTaxonomyRuntimeSource();
      }

      runtimeSource = cloneRuntimeSource(nextSource);
      hasHydratedRuntimeSource = nextSource.status !== 'supabase-error';
      lastResolvedHydrationAt = Date.now();
      return getIngredientTaxonomyRuntimeSource();
    })
    .finally(() => {
      if (activeHydrationGeneration === hydrationGeneration) {
        hydrationPromise = null;
        activeHydrationGeneration = 0;
      }
    });

  hydrationPromise = nextHydrationPromise;

  return nextHydrationPromise;
}

export function getIngredientTaxonomyRuntimeSource(): IngredientTaxonomyReleaseSource {
  return cloneRuntimeSource(runtimeSource);
}

export function getIngredientTaxonomyRuntimeBundle(): IngredientTaxonomyRuntimeBundle {
  return cloneIngredientTaxonomyRuntimeBundle(runtimeSource.bundle);
}

export function getIngredientTaxonomyDefinitions(): IngredientTaxonomyDefinition[] {
  return getIngredientTaxonomyRuntimeBundle().taxonomyDefinitions;
}

export function getIngredientTaxonomyRuntimeSourceLabel(
  source: Pick<IngredientTaxonomyReleaseSource, 'status'>,
): string {
  return source.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : source.status === 'supabase-error'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';
}

export function applyIngredientTaxonomyReleaseSource(source: IngredientTaxonomyReleaseSource): IngredientTaxonomyReleaseSource {
  invalidatePendingHydration();
  runtimeSource = cloneRuntimeSource(source);
  hasHydratedRuntimeSource = true;
  lastResolvedHydrationAt = Date.now();
  return getIngredientTaxonomyRuntimeSource();
}

export async function ensureIngredientTaxonomyRuntimeSource(
  client: IngredientTaxonomyReleaseClient | null | undefined = undefined,
): Promise<IngredientTaxonomyReleaseSource> {
  if (hasHydratedRuntimeSource && !shouldRetryCachedLocalFallback()) {
    return getIngredientTaxonomyRuntimeSource();
  }

  if (hydrationPromise) {
    return hydrationPromise;
  }

  return startIngredientTaxonomyRuntimeHydration(client);
}

export async function refreshIngredientTaxonomyRuntimeSource(
  client: IngredientTaxonomyReleaseClient | null | undefined = undefined,
): Promise<IngredientTaxonomyReleaseSource> {
  if (hydrationPromise) {
    return hydrationPromise;
  }

  return startIngredientTaxonomyRuntimeHydration(client);
}

export function resetIngredientTaxonomyRuntimeSource(): IngredientTaxonomyReleaseSource {
  invalidatePendingHydration();
  runtimeSource = createFallbackRuntimeSource('runtime-reset');
  hasHydratedRuntimeSource = false;
  lastResolvedHydrationAt = 0;
  return getIngredientTaxonomyRuntimeSource();
}