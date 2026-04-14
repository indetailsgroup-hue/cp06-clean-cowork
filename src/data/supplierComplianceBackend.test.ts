import { describe, expect, it, vi } from 'vitest';
import {
  createEmptySupplierComplianceLiveSnapshot,
  loadSupplierComplianceBackendSnapshot,
  loadSupplierComplianceLiveSnapshot,
  recordSupplierComplianceCoa,
  setSupplierVendorApprovalStatus,
  verifySupplierComplianceCoa,
  type SupplierComplianceLiveQueries,
  type SupplierComplianceProbeClient,
  type SupplierComplianceRpcClient,
} from './supplierComplianceBackend';

function createProbeClient(options: {
  hasSession?: boolean;
  sessionError?: string | null;
  vendorCount?: number;
  coaCount?: number;
  countError?: string | null;
  appMetadata?: Record<string, unknown> | null;
} = {}): SupplierComplianceProbeClient {
  return {
    auth: {
      async getSession() {
        return {
          data: {
            session: options.hasSession === false
              ? null
              : {
                user: {
                  email: 'food.science@thai-curry.local',
                  app_metadata: options.appMetadata ?? null,
                },
              },
          },
          error: options.sessionError ? { message: options.sessionError } : null,
        };
      },
    },
    from(table) {
      return {
        async select() {
          if (options.countError) {
            return {
              count: null,
              error: { message: options.countError },
            };
          }

          return {
            count: table === 'approved_vendors' ? (options.vendorCount ?? 4) : (options.coaCount ?? 6),
            error: null,
          };
        },
      };
    },
  };
}

function createLiveQueries(options: {
  vendors?: Awaited<ReturnType<SupplierComplianceLiveQueries['fetchVendors']>>['data'];
  coas?: Awaited<ReturnType<SupplierComplianceLiveQueries['fetchCoas']>>['data'];
  sourceLotCoas?: Awaited<ReturnType<NonNullable<SupplierComplianceLiveQueries['fetchCoasBySourceLotIds']>>>['data'];
  sourceLots?: Awaited<ReturnType<SupplierComplianceLiveQueries['fetchSourceLots']>>['data'];
  lookupVendors?: Awaited<ReturnType<NonNullable<SupplierComplianceLiveQueries['fetchVendorsByIds']>>>['data'];
  lookupSourceLots?: Awaited<ReturnType<NonNullable<SupplierComplianceLiveQueries['fetchSourceLotsByIds']>>>['data'];
  error?: string | null;
} = {}): SupplierComplianceLiveQueries {
  return {
    async fetchVendors() {
      return {
        data: options.vendors ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchCoas() {
      return {
        data: options.coas ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchCoasBySourceLotIds(sourceLotIds) {
      return {
        data: (options.sourceLotCoas ?? []).filter((coa) => sourceLotIds.includes(coa.source_lot_id)),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchSourceLots() {
      return {
        data: options.sourceLots ?? [],
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchVendorsByIds(vendorIds) {
      return {
        data: (options.lookupVendors ?? []).filter((vendor) => vendorIds.includes(vendor.id)),
        error: options.error ? { message: options.error } : null,
      };
    },
    async fetchSourceLotsByIds(sourceLotIds) {
      return {
        data: (options.lookupSourceLots ?? []).filter((sourceLot) => sourceLotIds.includes(sourceLot.id)),
        error: options.error ? { message: options.error } : null,
      };
    },
  };
}

function createRpcClient(options: {
  responseId?: string | null;
  rpcError?: string | null;
} = {}): SupplierComplianceRpcClient {
  return {
    async rpc() {
      if (options.rpcError) {
        return {
          data: null,
          error: { message: options.rpcError },
        };
      }

      return {
        data: options.responseId ?? 'entity-123',
        error: null,
      };
    },
  };
}

describe('supplierComplianceBackend', () => {
  it('returns local-only mode when Supabase runtime is not configured', async () => {
    const result = await loadSupplierComplianceBackendSnapshot({
      config: { url: null, anonKey: null, configured: false },
      client: null,
    });

    expect(result.mode).toBe('local-only');
    expect(result.configured).toBe(false);
    expect(result.liveVendorCount).toBeNull();
  });

  it('returns a ready backend snapshot with claims and counts', async () => {
    const result = await loadSupplierComplianceBackendSnapshot({
      config: { url: 'https://demo.supabase.co', anonKey: 'anon-key', configured: true },
      client: createProbeClient({
        vendorCount: 8,
        coaCount: 12,
        appMetadata: {
          roles: ['food_science'],
          workspace_audiences: ['central'],
          site_codes: ['BKK-HQ-01'],
        },
      }),
    });

    expect(result.mode).toBe('supabase-ready');
    expect(result.actor).toBe('food.science@thai-curry.local');
    expect(result.liveClaims.roles).toEqual(['food_science']);
    expect(result.liveVendorCount).toBe(8);
    expect(result.liveCoaCount).toBe(12);
  });

  it('builds a live snapshot that maps vendor names and source lot context onto COAs', async () => {
    const result = await loadSupplierComplianceLiveSnapshot({
      queries: createLiveQueries({
        vendors: [
          {
            id: 'vendor-1',
            vendor_code: 'VN-001',
            vendor_name: 'Northern Herbs Co.',
            legal_entity_name: 'Northern Herbs Company Limited',
            country_code: 'TH',
            ingredient_scope: ['turmeric'],
            risk_level: 'medium',
            approval_status: 'approved',
            qualification_payload: { lastAudit: '2026-04-01' },
            approved_by: 'food.science@thai-curry.local',
            approved_at: '2026-04-01T00:00:00Z',
            suspended_by: null,
            suspended_at: null,
            suspension_reason: null,
            notes: 'Preferred for pilot lots',
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-08T00:00:00Z',
          },
        ],
        sourceLots: [
          {
            id: 'lot-1',
            internal_lot_code: 'LOT-2026-001',
            supplier_code: 'VN-001',
            supplier_lot_code: 'SUP-LOT-9',
            ingredient_key: 'turmeric',
            received_at: '2026-04-04T00:00:00Z',
            expiry_at: '2026-07-04T00:00:00Z',
            coa_reference: 'CERT-1',
            incoming_qc_status: 'pending',
            approved_vendor_id: 'vendor-1',
          },
        ],
        coas: [
          {
            id: 'coa-1',
            coa_code: 'COA-001',
            vendor_id: 'vendor-1',
            source_lot_id: 'lot-1',
            release_projection_id: null,
            certificate_reference: 'CERT-1',
            sampled_at: '2026-04-05T00:00:00Z',
            expires_at: '2026-07-05T00:00:00Z',
            lab_name: 'Thai Curry QA Lab',
            method_summary: 'HPLC panel',
            marker_results_json: { curcumin_pct: 5.2 },
            deviation_summary: null,
            verification_status: 'accepted',
            verified_by: 'qa.release@thai-curry.local',
            verified_at: '2026-04-05T01:00:00Z',
            document_uri: 'https://example.com/coa-001.pdf',
            created_at: '2026-04-05T00:00:00Z',
            updated_at: '2026-04-05T01:00:00Z',
          },
        ],
      }),
    });

    expect(result.error).toBeNull();
    expect(result.vendors[0]).toMatchObject({ vendorName: 'Northern Herbs Co.' });
    expect(result.coas[0]).toMatchObject({
      vendorName: 'Northern Herbs Co.',
      sourceLotCode: 'LOT-2026-001',
      ingredientKey: 'turmeric',
    });
    expect(result.sourceLots[0]).toMatchObject({ approvedVendorName: 'Northern Herbs Co.' });
  });

  it('hydrates source-lot COAs outside the recent global COA slice so recent intake cards do not lose visible evidence', async () => {
    const result = await loadSupplierComplianceLiveSnapshot({
      queries: createLiveQueries({
        vendors: [
          {
            id: 'vendor-1',
            vendor_code: 'VN-001',
            vendor_name: 'Northern Herbs Co.',
            legal_entity_name: 'Northern Herbs Company Limited',
            country_code: 'TH',
            ingredient_scope: ['turmeric'],
            risk_level: 'medium',
            approval_status: 'approved',
            qualification_payload: {},
            approved_by: 'food.science@thai-curry.local',
            approved_at: '2026-04-01T00:00:00Z',
            suspended_by: null,
            suspended_at: null,
            suspension_reason: null,
            notes: null,
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-08T00:00:00Z',
          },
        ],
        coas: [],
        sourceLotCoas: [
          {
            id: 'coa-lot-1',
            coa_code: 'COA-LOT-1',
            vendor_id: 'vendor-1',
            source_lot_id: 'lot-1',
            release_projection_id: null,
            certificate_reference: 'CERT-LOT-1',
            sampled_at: '2026-04-05T00:00:00Z',
            expires_at: '2026-07-05T00:00:00Z',
            lab_name: 'Thai Curry QA Lab',
            method_summary: 'Marker panel',
            marker_results_json: { curcumin_pct: 5.2 },
            deviation_summary: null,
            verification_status: 'pending',
            verified_by: null,
            verified_at: null,
            document_uri: 'https://example.com/coa-lot-1.pdf',
            created_at: '2026-04-05T00:00:00Z',
            updated_at: '2026-04-05T00:00:00Z',
          },
        ],
        sourceLots: [
          {
            id: 'lot-1',
            internal_lot_code: 'LOT-2026-001',
            supplier_code: 'VN-001',
            supplier_lot_code: 'SUP-LOT-9',
            ingredient_key: 'turmeric',
            received_at: '2026-04-04T00:00:00Z',
            expiry_at: '2026-07-04T00:00:00Z',
            coa_reference: 'CERT-LOT-1',
            incoming_qc_status: 'pending',
            approved_vendor_id: 'vendor-1',
          },
        ],
      }),
    });

    expect(result.coas).toEqual([
      expect.objectContaining({
        coaCode: 'COA-LOT-1',
        sourceLotId: 'lot-1',
        sourceLotCode: 'LOT-2026-001',
        verificationStatus: 'pending',
      }),
    ]);
  });

  it('hydrates missing vendor and source-lot relationships outside the initial slices', async () => {
    const result = await loadSupplierComplianceLiveSnapshot({
      queries: createLiveQueries({
        vendors: [
          {
            id: 'vendor-1',
            vendor_code: 'VN-001',
            vendor_name: 'Northern Herbs Co.',
            legal_entity_name: 'Northern Herbs Company Limited',
            country_code: 'TH',
            ingredient_scope: ['turmeric'],
            risk_level: 'medium',
            approval_status: 'approved',
            qualification_payload: {},
            approved_by: 'food.science@thai-curry.local',
            approved_at: '2026-04-01T00:00:00Z',
            suspended_by: null,
            suspended_at: null,
            suspension_reason: null,
            notes: null,
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-08T00:00:00Z',
          },
        ],
        lookupVendors: [
          {
            id: 'vendor-2',
            vendor_code: 'VN-099',
            vendor_name: 'Spice Route Ltd.',
            legal_entity_name: 'Spice Route Limited',
            country_code: 'TH',
            ingredient_scope: ['kaffir_lime'],
            risk_level: 'low',
            approval_status: 'approved',
            qualification_payload: {},
            approved_by: 'food.science@thai-curry.local',
            approved_at: '2026-04-01T00:00:00Z',
            suspended_by: null,
            suspended_at: null,
            suspension_reason: null,
            notes: null,
            created_at: '2026-04-01T00:00:00Z',
            updated_at: '2026-04-08T00:00:00Z',
          },
        ],
        coas: [
          {
            id: 'coa-99',
            coa_code: 'COA-099',
            vendor_id: 'vendor-2',
            source_lot_id: 'lot-99',
            release_projection_id: null,
            certificate_reference: 'CERT-99',
            sampled_at: '2026-04-05T00:00:00Z',
            expires_at: '2026-07-05T00:00:00Z',
            lab_name: 'Thai Curry QA Lab',
            method_summary: 'Marker panel',
            marker_results_json: { kaffir_lime_oil_pct: 1.2 },
            deviation_summary: null,
            verification_status: 'accepted',
            verified_by: 'qa.release@thai-curry.local',
            verified_at: '2026-04-05T01:00:00Z',
            document_uri: 'https://example.com/coa-099.pdf',
            created_at: '2026-04-05T00:00:00Z',
            updated_at: '2026-04-05T01:00:00Z',
          },
        ],
        sourceLots: [
          {
            id: 'lot-1',
            internal_lot_code: 'LOT-2026-001',
            supplier_code: 'VN-001',
            supplier_lot_code: 'SUP-LOT-1',
            ingredient_key: 'turmeric',
            received_at: '2026-04-04T00:00:00Z',
            expiry_at: '2026-07-04T00:00:00Z',
            coa_reference: 'CERT-1',
            incoming_qc_status: 'pending',
            approved_vendor_id: 'vendor-1',
          },
        ],
        lookupSourceLots: [
          {
            id: 'lot-99',
            internal_lot_code: 'LOT-2026-099',
            supplier_code: 'VN-099',
            supplier_lot_code: 'SUP-LOT-99',
            ingredient_key: 'kaffir_lime',
            received_at: '2026-04-03T00:00:00Z',
            expiry_at: '2026-07-03T00:00:00Z',
            coa_reference: 'CERT-99',
            incoming_qc_status: 'pending',
            approved_vendor_id: 'vendor-2',
          },
        ],
      }),
    });

    expect(result.vendors).toHaveLength(2);
    expect(result.coas[0]).toMatchObject({
      vendorName: 'Spice Route Ltd.',
      sourceLotCode: 'LOT-2026-099',
      ingredientKey: 'kaffir_lime',
    });
  });

  it('returns an empty snapshot when no live queries are available', async () => {
    const result = await loadSupplierComplianceLiveSnapshot({ queries: null, client: null });

    expect(result.vendors).toEqual(createEmptySupplierComplianceLiveSnapshot().vendors);
    expect(result.coas).toEqual(createEmptySupplierComplianceLiveSnapshot().coas);
    expect(result.sourceLots).toEqual(createEmptySupplierComplianceLiveSnapshot().sourceLots);
    expect(result.error).toBeNull();
    expect(result.fetchedAt === null || typeof result.fetchedAt === 'string').toBe(true);
  });

  it('uses the phase-2b RPC contracts for vendor and COA mutations', async () => {
    const calls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const rpcClient = {
      async rpc(fn: 'set_vendor_approval_status' | 'record_supplier_coa' | 'verify_supplier_coa', params: Record<string, unknown>) {
        calls.push({ fn, params });

        return {
          data: 'entity-999',
          error: null,
        };
      },
    };

    const vendorResult = await setSupplierVendorApprovalStatus({
      client: rpcClient,
      input: {
        vendorId: 'vendor-1',
        nextStatus: 'conditionally_approved',
        notes: 'Follow-up lot check required',
        expectedUpdatedAt: '2026-04-08T00:00:00Z',
      },
    });

    const coaRecordResult = await recordSupplierComplianceCoa({
      client: rpcClient,
      input: {
        coaCode: 'COA-NEW-01',
        vendorId: 'vendor-1',
        sourceLotId: 'lot-1',
        markerResultsJson: { moisture_pct: 8.7 },
      },
    });

    const coaVerifyResult = await verifySupplierComplianceCoa({
      client: rpcClient,
      input: {
        coaId: 'coa-1',
        verificationStatus: 'accepted',
        expectedUpdatedAt: '2026-04-05T01:00:00Z',
      },
    });

    expect(vendorResult).toMatchObject({ ok: true, entityId: 'entity-999' });
    expect(coaRecordResult).toMatchObject({ ok: true, entityId: 'entity-999' });
    expect(coaVerifyResult).toMatchObject({ ok: true, entityId: 'entity-999' });
    expect(calls).toEqual([
      {
        fn: 'set_vendor_approval_status',
        params: {
          p_vendor_id: 'vendor-1',
          p_next_status: 'conditionally_approved',
          p_notes: 'Follow-up lot check required',
          p_suspension_reason: null,
          p_expected_updated_at: '2026-04-08T00:00:00Z',
        },
      },
      {
        fn: 'record_supplier_coa',
        params: {
          p_coa_code: 'COA-NEW-01',
          p_vendor_id: 'vendor-1',
          p_source_lot_id: 'lot-1',
          p_release_projection_id: null,
          p_certificate_reference: null,
          p_sampled_at: null,
          p_expires_at: null,
          p_lab_name: null,
          p_method_summary: null,
          p_marker_results_json: { moisture_pct: 8.7 },
          p_document_uri: null,
          p_deviation_summary: null,
        },
      },
      {
        fn: 'verify_supplier_coa',
        params: {
          p_coa_id: 'coa-1',
          p_verification_status: 'accepted',
          p_deviation_summary: null,
          p_expected_updated_at: '2026-04-05T01:00:00Z',
        },
      },
    ]);
  });

  it('maps stale vendor and COA conflicts to reselect messages', async () => {
    const vendorResult = await setSupplierVendorApprovalStatus({
      client: createRpcClient({ rpcError: 'stale vendor approval update' }),
      input: {
        vendorId: 'vendor-1',
        currentStatus: 'approved',
        nextStatus: 'suspended',
        suspensionReason: 'Missing audit evidence',
        expectedUpdatedAt: '2026-04-08T00:00:00Z',
      },
    });

    const coaResult = await verifySupplierComplianceCoa({
      client: createRpcClient({ rpcError: 'stale supplier COA verification update' }),
      input: {
        coaId: 'coa-1',
        currentStatus: 'pending',
        verificationStatus: 'accepted',
        expectedUpdatedAt: '2026-04-05T01:00:00Z',
      },
    });

    expect(vendorResult).toMatchObject({
      ok: false,
      entityId: null,
      message: 'Live vendor approval state changed after refresh. Reload the current status before submitting.',
    });
    expect(coaResult).toMatchObject({
      ok: false,
      entityId: null,
      message: 'Live supplier COA state changed after refresh. Reload the current verification status before submitting.',
    });
  });

  it('rejects no-op vendor and COA transitions before calling RPC', async () => {
    const rpc = vi.fn();

    const vendorResult = await setSupplierVendorApprovalStatus({
      client: {
        rpc,
      },
      input: {
        vendorId: 'vendor-1',
        currentStatus: 'approved',
        nextStatus: 'approved',
      },
    });

    const coaResult = await verifySupplierComplianceCoa({
      client: {
        rpc,
      },
      input: {
        coaId: 'coa-1',
        currentStatus: 'accepted',
        verificationStatus: 'accepted',
      },
    });

    expect(vendorResult).toMatchObject({
      ok: false,
      entityId: 'vendor-1',
      message: 'Vendor อยู่ในสถานะ approved อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ',
    });
    expect(coaResult).toMatchObject({
      ok: false,
      entityId: 'coa-1',
      message: 'Supplier COA อยู่ในสถานะ accepted อยู่แล้ว จึงไม่ควรยิง transition ซ้ำ',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects runtime superseded verification until replacement-link support exists', async () => {
    const rpc = vi.fn();

    const result = await verifySupplierComplianceCoa({
      client: {
        rpc,
      },
      input: {
        coaId: 'coa-1',
        verificationStatus: 'superseded' as never,
      },
    });

    expect(result).toMatchObject({
      ok: false,
      entityId: null,
      message: 'current runtime ยังไม่รองรับ supplier COA supersede โดยไม่มี replacement-link contract',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects vendor transitions that the current contract forbids before calling RPC', async () => {
    const rpc = vi.fn();

    const revokedResult = await setSupplierVendorApprovalStatus({
      client: {
        rpc,
      },
      input: {
        vendorId: 'vendor-1',
        currentStatus: 'revoked',
        nextStatus: 'approved',
      },
    });

    expect(revokedResult).toMatchObject({
      ok: false,
      entityId: null,
      message: 'revoked vendor vendor-1 cannot transition to approved',
    });

    const pendingReviewResult = await setSupplierVendorApprovalStatus({
      client: {
        rpc,
      },
      input: {
        vendorId: 'vendor-2',
        currentStatus: 'approved',
        nextStatus: 'pending_review',
      },
    });

    expect(pendingReviewResult).toMatchObject({
      ok: false,
      entityId: null,
      message: 'vendor vendor-2 cannot transition back to pending_review from approved',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('requires suspension reason and deviation summary before calling RPC', async () => {
    const rpc = vi.fn();

    const suspendResult = await setSupplierVendorApprovalStatus({
      client: {
        rpc,
      },
      input: {
        vendorId: 'vendor-1',
        currentStatus: 'approved',
        nextStatus: 'suspended',
      },
    });

    expect(suspendResult).toMatchObject({
      ok: false,
      entityId: null,
      message: 'suspension reason is required when suspending vendor vendor-1',
    });

    const verifyResult = await verifySupplierComplianceCoa({
      client: {
        rpc,
      },
      input: {
        coaId: 'coa-1',
        currentStatus: 'pending',
        verificationStatus: 'rejected',
      },
    });

    expect(verifyResult).toMatchObject({
      ok: false,
      entityId: null,
      message: 'deviation summary is required when supplier COA verification becomes rejected',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('requires release projection id to be a UUID before recording COA', async () => {
    const rpc = vi.fn();

    const result = await recordSupplierComplianceCoa({
      client: {
        rpc,
      },
      input: {
        coaCode: 'COA-UUID-01',
        vendorId: 'vendor-1',
        sourceLotId: 'lot-1',
        releaseProjectionId: 'projection-1',
        markerResultsJson: { moisture_pct: 8.7 },
      },
    });

    expect(result).toMatchObject({
      ok: false,
      entityId: null,
      message: 'release projection id ต้องเป็น UUID ที่ถูกต้องก่อนบันทึก COA',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects historical superseded COA rows before calling RPC', async () => {
    const rpc = vi.fn();

    const result = await verifySupplierComplianceCoa({
      client: {
        rpc,
      },
      input: {
        coaId: 'coa-9',
        currentStatus: 'superseded',
        verificationStatus: 'accepted',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      entityId: null,
      message: 'supplier COA coa-9 is already superseded',
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});