import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  getBranchMenuManualsForPaste,
  getProductionManualModulesForPaste,
  PRODUCTION_MANUAL_PRINCIPLES,
} from './productionManualData';
import type { ProductionManualBundle } from './productionManualOverrides';

export interface ProductionManualReleaseRow {
  id: string;
  bundle_snapshot: unknown;
  released_at: string | null;
}

interface ProductionManualReleaseQueryResult {
  data: ProductionManualReleaseRow | null;
  error: { message: string } | null;
}

interface ProductionManualReleaseQuery {
  select(columns: string): ProductionManualReleaseQuery;
  eq(column: string, value: string): ProductionManualReleaseQuery;
  maybeSingle(): Promise<ProductionManualReleaseQueryResult>;
}

export interface ProductionManualReleaseClient {
  from(table: 'release_projections'): ProductionManualReleaseQuery;
}

export interface ProductionManualReleaseSource {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  bundle: ProductionManualBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
}

function cloneBundle(bundle: ProductionManualBundle): ProductionManualBundle {
  return JSON.parse(JSON.stringify(bundle)) as ProductionManualBundle;
}

function isProductionManualBundle(value: unknown): value is ProductionManualBundle {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const bundle = value as Partial<ProductionManualBundle>;
  return Array.isArray(bundle.principles)
    && Array.isArray(bundle.modules)
    && Array.isArray(bundle.branchMenus);
}

export function buildFallbackProductionManualBundle(pasteId: string): ProductionManualBundle {
  return cloneBundle({
    principles: PRODUCTION_MANUAL_PRINCIPLES,
    modules: getProductionManualModulesForPaste(pasteId),
    branchMenus: getBranchMenuManualsForPaste(pasteId),
  });
}

export async function loadProductionManualReleaseSource(
  pasteId: string,
  client: ProductionManualReleaseClient | null = getSupabaseClient() as unknown as ProductionManualReleaseClient | null,
): Promise<ProductionManualReleaseSource> {
  const fallbackBundle = buildFallbackProductionManualBundle(pasteId);

  if (client === null) {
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
      .eq('runtime_key', pasteId)
      .eq('bundle_type', 'production_manual_bundle')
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
        detail: 'no-active-release-projection',
      };
    }

    if (!isProductionManualBundle(data.bundle_snapshot)) {
      return {
        status: 'local-fallback',
        bundle: fallbackBundle,
        projectionId: data.id,
        releasedAt: data.released_at,
        detail: 'invalid-bundle-snapshot',
      };
    }

    return {
      status: 'release-projection',
      bundle: cloneBundle(data.bundle_snapshot),
      projectionId: data.id,
      releasedAt: data.released_at,
      detail: null,
    };
  } catch (error) {
    return {
      status: 'supabase-error',
      bundle: fallbackBundle,
      projectionId: null,
      releasedAt: null,
      detail: error instanceof Error ? error.message : 'unknown-supabase-error',
    };
  }
}