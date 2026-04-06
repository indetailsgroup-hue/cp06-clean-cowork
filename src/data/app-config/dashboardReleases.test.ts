import { describe, expect, it } from 'vitest';
import type { SalesPoint } from '../../types';
import {
  buildFallbackDashboardBundle,
  loadDashboardReleaseSource,
  type DashboardReleaseClient,
  type DashboardReleaseRow,
} from './dashboardReleases';

function createReleaseClient(
  result: { data: DashboardReleaseRow | null; error: { message: string } | null },
): DashboardReleaseClient {
  const query = {
    select() {
      return query;
    },
    eq() {
      return query;
    },
    async maybeSingle() {
      return result;
    },
  };

  return {
    from() {
      return query;
    },
  };
}

const fallbackSalesData: SalesPoint[] = [
  { name: 'Mon', sales: 10000, cost: 2500 },
  { name: 'Tue', sales: 12000, cost: 3000 },
];

describe('dashboardReleases', () => {
  it('builds the fallback dashboard bundle from local sales data', () => {
    const bundle = buildFallbackDashboardBundle(fallbackSalesData);

    expect(bundle.salesData).toHaveLength(2);
    expect(bundle.salesData[0]).toMatchObject({ name: 'Mon', sales: 10000 });
  });

  it('falls back to local sales data when Supabase is not configured', async () => {
    const result = await loadDashboardReleaseSource(fallbackSalesData, null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(result.bundle.salesData).toHaveLength(2);
  });

  it('returns the active release bundle when Supabase has a valid dashboard projection', async () => {
    const result = await loadDashboardReleaseSource(fallbackSalesData, createReleaseClient({
      data: {
        id: 'dashboard-projection-1',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: {
          salesData: [
            { name: 'Fri', sales: 20000, cost: 7000 },
          ],
        },
      },
      error: null,
    }));

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('dashboard-projection-1');
    expect(result.bundle.salesData[0]).toMatchObject({ name: 'Fri', sales: 20000, cost: 7000 });
  });

  it('falls back to local data when the release snapshot is invalid or the query errors', async () => {
    const invalidSnapshot = await loadDashboardReleaseSource(fallbackSalesData, createReleaseClient({
      data: {
        id: 'dashboard-invalid',
        released_at: '2026-04-05T00:00:00Z',
        bundle_snapshot: { hello: 'world' },
      },
      error: null,
    }));

    expect(invalidSnapshot.status).toBe('local-fallback');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadDashboardReleaseSource(fallbackSalesData, createReleaseClient({
      data: null,
      error: { message: 'permission denied' },
    }));

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });
});