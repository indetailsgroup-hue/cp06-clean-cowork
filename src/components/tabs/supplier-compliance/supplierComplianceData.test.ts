import { describe, expect, it } from 'vitest';
import {
  buildFallbackSupplierComplianceBundle,
  loadSupplierComplianceReleaseSource,
  type SupplierComplianceReleaseClient,
  type SupplierComplianceReleaseRow,
} from './supplierComplianceData';

function createReleaseClient(
  result: { data: SupplierComplianceReleaseRow | null; error: { message: string } | null },
): SupplierComplianceReleaseClient {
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

describe('supplierComplianceData', () => {
  it('builds the fallback supplier compliance bundle', () => {
    const bundle = buildFallbackSupplierComplianceBundle();

    expect(bundle.headline).toBe('Supplier Compliance Runtime');
    expect(bundle.referenceCards).toHaveLength(3);
    expect(bundle.vendorApprovalStages[0]).toMatchObject({ status: 'pending_review' });
    expect(bundle.coaVerificationStages[1]).toMatchObject({ status: 'accepted' });
  });

  it('falls back to local guidance when Supabase is not configured', async () => {
    const result = await loadSupplierComplianceReleaseSource(null);

    expect(result.status).toBe('local-fallback');
    expect(result.detail).toBe('supabase-unconfigured');
    expect(result.bundle.referenceCards).toHaveLength(3);
  });

  it('returns the active release bundle when a valid projection exists', async () => {
    const fallbackBundle = buildFallbackSupplierComplianceBundle();
    const result = await loadSupplierComplianceReleaseSource(createReleaseClient({
      data: {
        id: 'supplier-projection-1',
        released_at: '2026-04-08T00:00:00Z',
        bundle_snapshot: {
          headline: 'Released Supplier Runtime',
          summary: 'released summary',
          referenceCards: [
            {
              title: 'Released card',
              emphasis: 'released emphasis',
              detail: 'released detail',
              tone: 'success',
            },
          ],
          governanceChecklist: ['released checklist'],
          operatorNotes: ['released note'],
          vendorApprovalStages: fallbackBundle.vendorApprovalStages.map((stage) => (
            stage.status === 'approved'
              ? {
                ...stage,
                label: 'Released approved',
                description: 'released approved desc',
              }
              : stage
          )),
          coaVerificationStages: fallbackBundle.coaVerificationStages.map((stage) => (
            stage.status === 'accepted'
              ? {
                ...stage,
                label: 'Released accepted',
                description: 'released accepted desc',
              }
              : stage
          )),
        },
      },
      error: null,
    }));

    expect(result.status).toBe('release-projection');
    expect(result.projectionId).toBe('supplier-projection-1');
    expect(result.bundle.headline).toBe('Released Supplier Runtime');
    expect(result.bundle.referenceCards[0]).toMatchObject({ title: 'Released card' });
    expect(result.bundle.vendorApprovalStages).toHaveLength(fallbackBundle.vendorApprovalStages.length);
    expect(result.bundle.coaVerificationStages).toHaveLength(fallbackBundle.coaVerificationStages.length);
  });

  it('falls back to local guidance when the release bundle is invalid or query errors', async () => {
    const invalidSnapshot = await loadSupplierComplianceReleaseSource(createReleaseClient({
      data: {
        id: 'supplier-invalid',
        released_at: '2026-04-08T00:00:00Z',
        bundle_snapshot: { headline: 'invalid only' },
      },
      error: null,
    }));

    expect(invalidSnapshot.status).toBe('invalid-release-projection');
    expect(invalidSnapshot.projectionId).toBe('supplier-invalid');
    expect(invalidSnapshot.releasedAt).toBe('2026-04-08T00:00:00Z');
    expect(invalidSnapshot.detail).toBe('invalid-bundle-snapshot');

    const errored = await loadSupplierComplianceReleaseSource(createReleaseClient({
      data: null,
      error: { message: 'permission denied' },
    }));

    expect(errored.status).toBe('supabase-error');
    expect(errored.detail).toBe('permission denied');
  });

  it('treats partial stage bundles as invalid release projections', async () => {
    const partialStages = await loadSupplierComplianceReleaseSource(createReleaseClient({
      data: {
        id: 'supplier-partial',
        released_at: '2026-04-08T00:00:00Z',
        bundle_snapshot: {
          headline: 'Released Supplier Runtime',
          summary: 'released summary',
          referenceCards: [
            {
              title: 'Released card',
              emphasis: 'released emphasis',
              detail: 'released detail',
              tone: 'success',
            },
          ],
          governanceChecklist: ['released checklist'],
          operatorNotes: ['released note'],
          vendorApprovalStages: [
            {
              status: 'approved',
              label: 'Released approved',
              description: 'released approved desc',
            },
          ],
          coaVerificationStages: [
            {
              status: 'accepted',
              label: 'Released accepted',
              description: 'released accepted desc',
            },
          ],
        },
      },
      error: null,
    }));

    expect(partialStages.status).toBe('invalid-release-projection');
    expect(partialStages.detail).toBe('invalid-bundle-snapshot');
  });
});