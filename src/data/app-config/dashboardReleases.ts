import type { SalesPoint } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { salesData as defaultSalesData } from './dashboardData';

export type DashboardRuntimeBundle = {
  salesData: SalesPoint[];
};

export type DashboardReleaseRow = {
  id: string;
  released_at: string | null;
  bundle_snapshot: unknown;
};

type DashboardReleaseQuery = {
  select(columns: string): DashboardReleaseQuery;
  eq(column: string, value: string): DashboardReleaseQuery;
  maybeSingle(): Promise<{ data: DashboardReleaseRow | null; error: { message: string } | null }>;
};

export interface DashboardReleaseClient {
  from(table: 'release_projections'): DashboardReleaseQuery;
}

export type DashboardReleaseSource = {
  status: 'local-fallback' | 'release-projection' | 'supabase-error';
  bundle: DashboardRuntimeBundle;
  projectionId: string | null;
  releasedAt: string | null;
  detail: string | null;
};

export const DASHBOARD_RUNTIME_KEY = 'dashboard_reference_layer';
export const DASHBOARD_BUNDLE_TYPE = 'dashboard_reference_bundle';

function cloneSalesData(items: SalesPoint[]): SalesPoint[] {
  return items.map((item) => ({ ...item }));
}

function isSalesPoint(value: unknown): value is SalesPoint {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<SalesPoint>;
  return typeof candidate.name === 'string'
    && typeof candidate.sales === 'number'
    && Number.isFinite(candidate.sales)
    && typeof candidate.cost === 'number'
    && Number.isFinite(candidate.cost);
}

function isDashboardRuntimeBundle(value: unknown): value is DashboardRuntimeBundle {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<DashboardRuntimeBundle>;
  return Array.isArray(candidate.salesData) && candidate.salesData.every(isSalesPoint);
}

export function buildFallbackDashboardBundle(
  fallbackSalesData: SalesPoint[] = defaultSalesData,
): DashboardRuntimeBundle {
  return {
    salesData: cloneSalesData(fallbackSalesData),
  };
}

export async function loadDashboardReleaseSource(
  fallbackSalesData: SalesPoint[] = defaultSalesData,
  client: DashboardReleaseClient | null = getSupabaseClient() as unknown as DashboardReleaseClient | null,
): Promise<DashboardReleaseSource> {
  const fallbackBundle = buildFallbackDashboardBundle(fallbackSalesData);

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
    .eq('runtime_key', DASHBOARD_RUNTIME_KEY)
    .eq('bundle_type', DASHBOARD_BUNDLE_TYPE)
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

  if (!isDashboardRuntimeBundle(data.bundle_snapshot)) {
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
      salesData: cloneSalesData(data.bundle_snapshot.salesData),
    },
    projectionId: data.id,
    releasedAt: data.released_at,
    detail: 'active-release-found',
  };
}