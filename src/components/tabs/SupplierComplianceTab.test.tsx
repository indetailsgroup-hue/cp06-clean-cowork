import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeAppAccessClaims } from '../../data/accessControl';
import * as supplierComplianceBackend from '../../data/supplierComplianceBackend';
import * as supplierComplianceData from './supplier-compliance/supplierComplianceData';
import { createDeferred } from '../../test/createDeferred';
import { SupplierComplianceTab } from './SupplierComplianceTab';

describe('SupplierComplianceTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a released summary bundle and prompts for sign-in when auth is required', async () => {
    const releasedBundle = supplierComplianceData.buildFallbackSupplierComplianceBundle();
    releasedBundle.headline = 'Released Supplier Runtime';
    releasedBundle.summary = 'released summary';

    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'release-projection',
      bundle: releasedBundle,
      projectionId: 'supplier-projection-1',
      releasedAt: '2026-04-08T00:00:00Z',
      detail: 'active-release-found',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'auth required detail',
      actor: null,
      liveClaims: normalizeAppAccessClaims(),
      liveVendorCount: null,
      liveCoaCount: null,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText('Released Supplier Runtime')).toBeTruthy();
    expect(screen.getByText('Projection supplier-projection-1')).toBeTruthy();
    expect(screen.getByText(/auth required detail/i)).toBeTruthy();
    expect(screen.getByText(/Sign in to live governance lane/i)).toBeTruthy();
  });

  it('renders live vendor and COA cards when the session is ready', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'food.science@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['food_science'],
        workspaceAudiences: ['central'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 1,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: 'Preferred for pilot lots',
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-1',
          coaCode: 'COA-001',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-1',
          sampledAt: '2026-04-05T00:00:00Z',
          expiresAt: '2026-07-05T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'HPLC panel',
          markerResults: { curcumin_pct: 5.2 },
          deviationSummary: null,
          verificationStatus: 'accepted',
          verifiedBy: 'qa.release@thai-curry.local',
          verifiedAt: '2026-04-05T01:00:00Z',
          documentUri: 'https://example.com/coa-001.pdf',
          createdAt: '2026-04-05T00:00:00Z',
          updatedAt: '2026-04-05T01:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-9',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-04T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-1',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getAllByText('Northern Herbs Co.').length).toBeGreaterThan(0);
    });

    expect(screen.getByText('COA-001')).toBeTruthy();
    expect(screen.getByText(/Record supplier COA/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open document/i })).toBeTruthy();
    expect(screen.getByText(/Live coverage/i)).toBeTruthy();
  });

  it('surfaces invalid active release projections explicitly instead of treating them like ordinary fallback', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'invalid-release-projection',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: 'supplier-invalid',
      releasedAt: '2026-04-08T00:00:00Z',
      detail: 'invalid-bundle-snapshot',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'auth required detail',
      actor: null,
      liveClaims: normalizeAppAccessClaims(),
      liveVendorCount: null,
      liveCoaCount: null,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Runtime source · invalid active release projection/i)).toBeTruthy();
    });

    expect(screen.getByText(/Active release projection supplier-invalid มี bundle snapshot ที่ parse ไม่ผ่าน/i)).toBeTruthy();
    expect(screen.getByText('Projection supplier-invalid')).toBeTruthy();
  });

  it('reloads the release-backed summary when refreshing the live state', async () => {
    const user = userEvent.setup();
    const refreshedBundle = supplierComplianceData.buildFallbackSupplierComplianceBundle();
    refreshedBundle.headline = 'Refreshed Supplier Runtime';
    refreshedBundle.summary = 'refreshed summary';

    const loadReleaseSourceSpy = vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource')
      .mockResolvedValueOnce({
        status: 'local-fallback',
        bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
        projectionId: null,
        releasedAt: null,
        detail: 'no-active-release',
      })
      .mockResolvedValueOnce({
        status: 'release-projection',
        bundle: refreshedBundle,
        projectionId: 'supplier-projection-2',
        releasedAt: '2026-04-09T00:00:00Z',
        detail: 'active-release-found',
      });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
      }),
      liveVendorCount: 0,
      liveCoaCount: 0,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [],
      coas: [],
      sourceLots: [],
      error: null,
      fetchedAt: '2026-04-09T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText('Supplier Compliance Runtime')).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /Refresh live state/i }));

    await waitFor(() => {
      expect(screen.getByText('Refreshed Supplier Runtime')).toBeTruthy();
    });

    expect(loadReleaseSourceSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Projection supplier-projection-2')).toBeTruthy();
  });

  it('prefills the COA form from a recent source lot card and keeps the linked vendor context', async () => {
    const user = userEvent.setup();

    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 2,
      liveCoaCount: 0,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
        {
          id: 'vendor-2',
          vendorCode: 'VN-002',
          vendorName: 'Spice Route Ltd.',
          legalEntityName: 'Spice Route Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'low',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-9',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-04T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-1',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /Use in COA form/i }));

    const vendorSelect = screen.getByLabelText(/Approved vendor/i) as HTMLSelectElement;
    const sourceLotSelect = screen.getByLabelText(/Source lot/i) as HTMLSelectElement;
    const certificateReferenceInput = screen.getByLabelText(/Certificate reference/i) as HTMLInputElement;

    expect(vendorSelect.value).toBe('vendor-1');
    expect(sourceLotSelect.value).toBe('lot-1');
    expect(certificateReferenceInput.value).toBe('CERT-1');
    expect(screen.getByText(/prefilled linked vendor Northern Herbs Co\./i)).toBeTruthy();
  });

  it('surfaces recent source lot COA attention for missing and pending intake', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 1,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-1',
          coaCode: 'COA-001',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-pending',
          sourceLotCode: 'LOT-2026-002',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-2',
          sampledAt: '2026-04-05T00:00:00Z',
          expiresAt: '2026-07-05T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'HPLC panel',
          markerResults: { curcumin_pct: 5.2 },
          deviationSummary: null,
          verificationStatus: 'pending',
          verifiedBy: null,
          verifiedAt: null,
          documentUri: 'https://example.com/coa-001.pdf',
          createdAt: '2026-04-05T00:00:00Z',
          updatedAt: '2026-04-05T01:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-missing',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-1',
          ingredientKey: 'galangal',
          receivedAt: '2026-04-06T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: null,
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
        {
          id: 'lot-pending',
          internalLotCode: 'LOT-2026-002',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-2',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-05T00:00:00Z',
          expiryAt: '2026-07-05T00:00:00Z',
          coaReference: 'CERT-2',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    const noVisibleCard = screen.getByText(/^No visible COA$/i).closest('div');
    const pendingCard = screen.getByText(/^Pending verification$/i).closest('div');
    expect(noVisibleCard).toBeTruthy();
    expect(pendingCard).toBeTruthy();
    if (!noVisibleCard || !pendingCard) {
      return;
    }

    expect(within(noVisibleCard).getByText('1')).toBeTruthy();
    expect(within(pendingCard).getByText('1')).toBeTruthy();
    expect(screen.getByText(/COA-001 · Pending/i)).toBeTruthy();
    expect(screen.getByText(/ยังไม่มี COA row ที่มองเห็นได้/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open latest COA/i })).toBeTruthy();
  });

  it('keeps the newest COA evidence visible even when an older row is re-verified later', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 2,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-old',
          coaCode: 'COA-OLD',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-OLD',
          sampledAt: '2026-04-01T00:00:00Z',
          expiresAt: '2026-07-01T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'Legacy panel',
          markerResults: { curcumin_pct: 4.8 },
          deviationSummary: null,
          verificationStatus: 'accepted',
          verifiedBy: 'qa.release@thai-curry.local',
          verifiedAt: '2026-04-08T01:00:00Z',
          documentUri: 'https://example.com/coa-old.pdf',
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T01:00:00Z',
        },
        {
          id: 'coa-new',
          coaCode: 'COA-NEW',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-NEW',
          sampledAt: '2026-04-05T00:00:00Z',
          expiresAt: '2026-07-05T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'New panel',
          markerResults: { curcumin_pct: 5.2 },
          deviationSummary: null,
          verificationStatus: 'pending',
          verifiedBy: null,
          verifiedAt: null,
          documentUri: 'https://example.com/coa-new.pdf',
          createdAt: '2026-04-05T00:00:00Z',
          updatedAt: '2026-04-05T01:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-1',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-06T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-NEW',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    const pendingCard = screen.getByText(/^Pending verification$/i).closest('div');
    expect(pendingCard).toBeTruthy();
    if (!pendingCard) {
      return;
    }

    expect(within(pendingCard).getByText('1')).toBeTruthy();
    expect(screen.getByText(/COA-NEW · Pending/i)).toBeTruthy();
  });

  it('keeps the latest visible COA document link when the newest visible row has no document URI', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 2,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-old',
          coaCode: 'COA-OLD',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-OLD',
          sampledAt: '2026-04-01T00:00:00Z',
          expiresAt: '2026-07-01T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'Legacy panel',
          markerResults: { curcumin_pct: 4.8 },
          deviationSummary: null,
          verificationStatus: 'accepted',
          verifiedBy: 'qa.release@thai-curry.local',
          verifiedAt: '2026-04-08T01:00:00Z',
          documentUri: 'https://example.com/coa-old.pdf',
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T01:00:00Z',
        },
        {
          id: 'coa-new',
          coaCode: 'COA-NEW',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-NEW',
          sampledAt: '2026-04-05T00:00:00Z',
          expiresAt: '2026-07-05T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'New panel',
          markerResults: { curcumin_pct: 5.2 },
          deviationSummary: null,
          verificationStatus: 'pending',
          verifiedBy: null,
          verifiedAt: null,
          documentUri: null,
          createdAt: '2026-04-05T00:00:00Z',
          updatedAt: '2026-04-05T01:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-1',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-06T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-NEW',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    expect(screen.getByText(/COA-NEW · Pending/i)).toBeTruthy();
    const documentLink = screen.getByRole('link', { name: /Open latest COA/i }) as HTMLAnchorElement;
    expect(documentLink.getAttribute('href')).toBe('https://example.com/coa-old.pdf');
  });

  it('prioritizes source-lot COA recency by sampled evidence time before row insertion time', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 2,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-current',
          coaCode: 'COA-CURRENT',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-CURRENT',
          sampledAt: '2026-04-07T00:00:00Z',
          expiresAt: '2026-07-07T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'Current panel',
          markerResults: { curcumin_pct: 5.4 },
          deviationSummary: null,
          verificationStatus: 'accepted',
          verifiedBy: 'qa.release@thai-curry.local',
          verifiedAt: '2026-04-07T01:00:00Z',
          documentUri: 'https://example.com/coa-current.pdf',
          createdAt: '2026-04-07T01:00:00Z',
          updatedAt: '2026-04-07T01:00:00Z',
        },
        {
          id: 'coa-backfill',
          coaCode: 'COA-BACKFILL',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-BACKFILL',
          sampledAt: '2026-03-01T00:00:00Z',
          expiresAt: '2026-06-01T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'Historical panel',
          markerResults: { curcumin_pct: 4.3 },
          deviationSummary: null,
          verificationStatus: 'pending',
          verifiedBy: null,
          verifiedAt: null,
          documentUri: 'https://example.com/coa-backfill.pdf',
          createdAt: '2026-04-09T00:00:00Z',
          updatedAt: '2026-04-09T00:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-1',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-08T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-CURRENT',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-09T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    const sourceLotCard = screen.getByText('LOT-2026-001').closest('article');
    expect(sourceLotCard).toBeTruthy();
    if (!sourceLotCard) {
      return;
    }

    const sourceLotWithin = within(sourceLotCard);
    expect(sourceLotWithin.getByText(/COA-CURRENT · Accepted/i)).toBeTruthy();
    const documentLink = sourceLotWithin.getByRole('link', { name: /Open latest COA/i }) as HTMLAnchorElement;
    expect(documentLink.getAttribute('href')).toBe('https://example.com/coa-current.pdf');
    expect(sourceLotWithin.queryByText(/COA-BACKFILL · Pending/i)).toBeNull();
  });

  it('treats superseded source-lot COAs as unresolved attention and removes superseded from runtime decisions', async () => {
    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 1,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-1',
          coaCode: 'COA-OLD',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-OLD',
          sampledAt: '2026-04-05T00:00:00Z',
          expiresAt: '2026-07-05T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'HPLC panel',
          markerResults: { curcumin_pct: 5.2 },
          deviationSummary: null,
          verificationStatus: 'superseded',
          verifiedBy: 'qa.release@thai-curry.local',
          verifiedAt: '2026-04-05T01:00:00Z',
          documentUri: 'https://example.com/coa-old.pdf',
          createdAt: '2026-04-05T00:00:00Z',
          updatedAt: '2026-04-05T01:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-1',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-06T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-OLD',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    const noVisibleCard = screen.getByText(/^No visible COA$/i).closest('div');
    const decidedCard = screen.getByText(/^Decided COA$/i).closest('div');
    expect(noVisibleCard).toBeTruthy();
    expect(decidedCard).toBeTruthy();
    if (!noVisibleCard || !decidedCard) {
      return;
    }

    expect(within(noVisibleCard).getByText('1')).toBeTruthy();
    expect(within(decidedCard).getByText('0')).toBeTruthy();
    expect(screen.getByText(/COA-OLD · Superseded \(replacement link required\)/i)).toBeTruthy();
    expect(screen.getByText(/current runtime ยังไม่มี replacement-link contract/i)).toBeTruthy();
    expect(screen.queryByRole('option', { name: /^Superseded$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Update COA status/i })).toBeNull();
  });

  it('blocks non-UUID release projection ids before recording a COA', async () => {
    const user = userEvent.setup();
    const recordSupplierCoaSpy = vi.spyOn(supplierComplianceBackend, 'recordSupplierComplianceCoa').mockResolvedValue({
      ok: true,
      entityId: 'coa-2',
      message: 'COA recorded',
    });

    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 0,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-9',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-04T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-1',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getByText(/Recent source lot intake/i)).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /Use in COA form/i }));
    await user.type(screen.getByLabelText(/COA code/i), 'COA-UUID-01');
    await user.type(screen.getByLabelText(/Release projection id/i), 'projection-1');

    const recordButton = screen.getByRole('button', { name: /Record COA/i }) as HTMLButtonElement;
    expect(recordButton.disabled).toBe(true);
    expect(screen.getByText(/release projection id ต้องเป็น UUID ที่ถูกต้องก่อนบันทึก COA/i)).toBeTruthy();
    expect(recordSupplierCoaSpy).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/Release projection id/i));
    await user.type(screen.getByLabelText(/Release projection id/i), '11111111-1111-4111-8111-111111111111');

    expect(recordButton.disabled).toBe(false);
    await user.click(recordButton);

    await waitFor(() => {
      expect(recordSupplierCoaSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          coaCode: 'COA-UUID-01',
          vendorId: 'vendor-1',
          sourceLotId: 'lot-1',
          releaseProjectionId: '11111111-1111-4111-8111-111111111111',
        }),
      });
    });
  });

  it('limits vendor and COA actions to runtime-valid transitions before submit', async () => {
    const user = userEvent.setup();
    const setVendorApprovalStatusSpy = vi.spyOn(supplierComplianceBackend, 'setSupplierVendorApprovalStatus').mockResolvedValue({
      ok: true,
      entityId: 'vendor-1',
      message: 'Vendor updated',
    });
    const verifySupplierCoaSpy = vi.spyOn(supplierComplianceBackend, 'verifySupplierComplianceCoa').mockResolvedValue({
      ok: true,
      entityId: 'coa-1',
      message: 'COA updated',
    });

    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'food.science@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['food_science', 'qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 1,
      configured: true,
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot').mockResolvedValue({
      vendors: [
        {
          id: 'vendor-1',
          vendorCode: 'VN-001',
          vendorName: 'Northern Herbs Co.',
          legalEntityName: 'Northern Herbs Company Limited',
          countryCode: 'TH',
          ingredientScope: ['turmeric'],
          riskLevel: 'medium',
          approvalStatus: 'approved',
          qualificationPayload: {},
          approvedBy: 'food.science@thai-curry.local',
          approvedAt: '2026-04-01T00:00:00Z',
          suspendedBy: null,
          suspendedAt: null,
          suspensionReason: null,
          notes: null,
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-08T00:00:00Z',
        },
      ],
      coas: [
        {
          id: 'coa-1',
          coaCode: 'COA-001',
          vendorId: 'vendor-1',
          vendorName: 'Northern Herbs Co.',
          sourceLotId: 'lot-1',
          sourceLotCode: 'LOT-2026-001',
          ingredientKey: 'turmeric',
          releaseProjectionId: null,
          certificateReference: 'CERT-1',
          sampledAt: '2026-04-05T00:00:00Z',
          expiresAt: '2026-07-05T00:00:00Z',
          labName: 'Thai Curry QA Lab',
          methodSummary: 'HPLC panel',
          markerResults: { curcumin_pct: 5.2 },
          deviationSummary: null,
          verificationStatus: 'pending',
          verifiedBy: null,
          verifiedAt: null,
          documentUri: 'https://example.com/coa-001.pdf',
          createdAt: '2026-04-05T00:00:00Z',
          updatedAt: '2026-04-05T01:00:00Z',
        },
      ],
      sourceLots: [
        {
          id: 'lot-1',
          internalLotCode: 'LOT-2026-001',
          supplierCode: 'VN-001',
          supplierLotCode: 'SUP-LOT-9',
          ingredientKey: 'turmeric',
          receivedAt: '2026-04-04T00:00:00Z',
          expiryAt: '2026-07-04T00:00:00Z',
          coaReference: 'CERT-1',
          incomingQcStatus: 'pending',
          approvedVendorId: 'vendor-1',
          approvedVendorName: 'Northern Herbs Co.',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockReturnValue(() => {});

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(screen.getAllByText('Northern Herbs Co.').length).toBeGreaterThan(0);
    });

    const vendorCard = screen.getByRole('button', { name: /Update vendor status/i }).closest('article');
    expect(vendorCard).toBeTruthy();
    if (!vendorCard) {
      return;
    }

    const vendorWithin = within(vendorCard);
    expect(vendorWithin.queryByRole('option', { name: /^Pending review$/i })).toBeNull();

    await user.selectOptions(vendorWithin.getByLabelText(/Next status/i), 'suspended');

    const updateVendorButton = vendorWithin.getByRole('button', { name: /Update vendor status/i }) as HTMLButtonElement;
    expect(updateVendorButton.disabled).toBe(true);
    expect(vendorWithin.getByText(/ต้องระบุ suspension reason/i)).toBeTruthy();

    await user.type(vendorWithin.getByLabelText(/Suspension reason/i), 'Missing audit evidence');
    expect(updateVendorButton.disabled).toBe(false);
    await user.click(updateVendorButton);

    await waitFor(() => {
      expect(setVendorApprovalStatusSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          vendorId: 'vendor-1',
          currentStatus: 'approved',
          nextStatus: 'suspended',
          suspensionReason: 'Missing audit evidence',
          expectedUpdatedAt: '2026-04-08T00:00:00Z',
        }),
      });
    });

    const coaCard = screen.getByRole('button', { name: /Update COA status/i }).closest('article');
    expect(coaCard).toBeTruthy();
    if (!coaCard) {
      return;
    }

    const coaWithin = within(coaCard);
    await user.selectOptions(coaWithin.getByLabelText(/Verification status/i), 'rejected');

    const updateCoaButton = coaWithin.getByRole('button', { name: /Update COA status/i }) as HTMLButtonElement;
    expect(updateCoaButton.disabled).toBe(true);
    expect(coaWithin.getByText(/ต้องระบุ deviation summary/i)).toBeTruthy();

    await user.type(coaWithin.getByLabelText(/Deviation summary/i), 'Marker panel drifted outside acceptance range');
    expect(updateCoaButton.disabled).toBe(false);
    await user.click(updateCoaButton);

    await waitFor(() => {
      expect(verifySupplierCoaSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          coaId: 'coa-1',
          currentStatus: 'pending',
          verificationStatus: 'rejected',
          deviationSummary: 'Marker panel drifted outside acceptance range',
          expectedUpdatedAt: '2026-04-05T01:00:00Z',
        }),
      });
    });
  });

  it('keeps the newest supplier compliance snapshot when an earlier refresh resolves later', async () => {
    const firstLiveSnapshot = createDeferred<Awaited<ReturnType<typeof supplierComplianceBackend.loadSupplierComplianceLiveSnapshot>>>();
    const secondLiveSnapshot = createDeferred<Awaited<ReturnType<typeof supplierComplianceBackend.loadSupplierComplianceLiveSnapshot>>>();
    let handleSessionChange: ((change: supplierComplianceBackend.SupplierComplianceSessionChange) => void) | null = null;

    vi.spyOn(supplierComplianceData, 'loadSupplierComplianceReleaseSource').mockResolvedValue({
      status: 'local-fallback',
      bundle: supplierComplianceData.buildFallbackSupplierComplianceBundle(),
      projectionId: null,
      releasedAt: null,
      detail: 'no-active-release',
    });
    vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase supplier compliance',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        capabilities: ['supplier_coa.verify'],
      }),
      liveVendorCount: 1,
      liveCoaCount: 1,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(supplierComplianceBackend, 'loadSupplierComplianceLiveSnapshot')
      .mockImplementationOnce(() => firstLiveSnapshot.promise)
      .mockImplementationOnce(() => secondLiveSnapshot.promise);
    vi.spyOn(supplierComplianceBackend, 'subscribeToSupplierComplianceSessionChanges').mockImplementation(({ onChange }) => {
      handleSessionChange = onChange;
      return () => {};
    });

    render(<SupplierComplianceTab />);

    await waitFor(() => {
      expect(handleSessionChange).not.toBeNull();
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(1);
    });

    act(() => {
      handleSessionChange?.({ event: 'SIGNED_IN', actor: null, hasSession: true });
    });

    await waitFor(() => {
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    act(() => {
      secondLiveSnapshot.resolve({
        vendors: [
          {
            id: 'vendor-new',
            vendorCode: 'VN-NEW',
            vendorName: 'Fresh Herbs Co.',
            legalEntityName: 'Fresh Herbs Company Limited',
            countryCode: 'TH',
            ingredientScope: ['holy_basil'],
            riskLevel: 'low',
            approvalStatus: 'approved',
            qualificationPayload: {},
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T02:00:00Z',
            suspendedBy: null,
            suspendedAt: null,
            suspensionReason: null,
            notes: null,
            createdAt: '2026-04-08T02:00:00Z',
            updatedAt: '2026-04-08T02:00:00Z',
          },
        ],
        coas: [
          {
            id: 'coa-new',
            coaCode: 'COA-NEW-001',
            vendorId: 'vendor-new',
            vendorName: 'Fresh Herbs Co.',
            sourceLotId: null,
            sourceLotCode: null,
            ingredientKey: 'holy_basil',
            releaseProjectionId: null,
            certificateReference: 'CERT-NEW',
            sampledAt: '2026-04-08T02:00:00Z',
            expiresAt: '2026-07-08T02:00:00Z',
            labName: 'Thai Curry QA Lab',
            methodSummary: 'Newest panel',
            markerResults: {},
            deviationSummary: null,
            verificationStatus: 'accepted',
            verifiedBy: 'qa.release@thai-curry.local',
            verifiedAt: '2026-04-08T02:10:00Z',
            documentUri: null,
            createdAt: '2026-04-08T02:00:00Z',
            updatedAt: '2026-04-08T02:10:00Z',
          },
        ],
        sourceLots: [],
        error: null,
        fetchedAt: '2026-04-08T02:10:00Z',
      });
    });

    expect(await screen.findByText('COA-NEW-001')).toBeTruthy();

    act(() => {
      firstLiveSnapshot.resolve({
        vendors: [
          {
            id: 'vendor-old',
            vendorCode: 'VN-OLD',
            vendorName: 'Legacy Spice Route',
            legalEntityName: 'Legacy Spice Route Limited',
            countryCode: 'TH',
            ingredientScope: ['turmeric'],
            riskLevel: 'medium',
            approvalStatus: 'approved',
            qualificationPayload: {},
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T01:00:00Z',
            suspendedBy: null,
            suspendedAt: null,
            suspensionReason: null,
            notes: null,
            createdAt: '2026-04-08T01:00:00Z',
            updatedAt: '2026-04-08T01:00:00Z',
          },
        ],
        coas: [
          {
            id: 'coa-old',
            coaCode: 'COA-OLD-001',
            vendorId: 'vendor-old',
            vendorName: 'Legacy Spice Route',
            sourceLotId: null,
            sourceLotCode: null,
            ingredientKey: 'turmeric',
            releaseProjectionId: null,
            certificateReference: 'CERT-OLD',
            sampledAt: '2026-04-08T01:00:00Z',
            expiresAt: '2026-07-08T01:00:00Z',
            labName: 'Thai Curry QA Lab',
            methodSummary: 'Older panel',
            markerResults: {},
            deviationSummary: null,
            verificationStatus: 'pending',
            verifiedBy: null,
            verifiedAt: null,
            documentUri: null,
            createdAt: '2026-04-08T01:00:00Z',
            updatedAt: '2026-04-08T01:00:00Z',
          },
        ],
        sourceLots: [],
        error: null,
        fetchedAt: '2026-04-08T01:10:00Z',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('COA-NEW-001')).toBeTruthy();
    });
    expect(screen.queryByText('COA-OLD-001')).toBeNull();
  });
});