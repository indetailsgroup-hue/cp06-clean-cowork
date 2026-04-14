import { describe, expect, it } from 'vitest';

import {
  buildSupplierComplianceReadinessReport,
} from './lib/supplierComplianceReadiness.mjs';

describe('supplierComplianceReadiness', () => {
  it('fails when recent source lots are missing approved vendor links or latest COA decisions', () => {
    const report = buildSupplierComplianceReadinessReport({
      generatedAt: '2026-04-09T06:00:00.000Z',
      evaluationWindowSize: 2,
      sourceLots: [
        {
          id: 'lot-1',
          internal_lot_code: 'LOT-1',
          supplier_code: 'VN-001',
          supplier_lot_code: 'SUP-1',
          ingredient_key: 'turmeric',
          received_at: '2026-04-09T00:00:00.000Z',
          expiry_at: null,
          coa_reference: null,
          incoming_qc_status: 'pending',
          approved_vendor_id: null,
        },
        {
          id: 'lot-2',
          internal_lot_code: 'LOT-2',
          supplier_code: 'VN-002',
          supplier_lot_code: 'SUP-2',
          ingredient_key: 'galangal',
          received_at: '2026-04-08T00:00:00.000Z',
          expiry_at: null,
          coa_reference: 'CERT-2',
          incoming_qc_status: 'pending',
          approved_vendor_id: 'vendor-2',
        },
      ],
      vendors: [
        {
          id: 'vendor-2',
          vendor_name: 'Spice Route Ltd.',
          approval_status: 'approved',
        },
      ],
      coas: [
        {
          id: 'coa-2',
          coa_code: 'COA-2',
          source_lot_id: 'lot-2',
          vendor_id: 'vendor-2',
          verification_status: 'pending',
          updated_at: '2026-04-08T01:00:00.000Z',
          created_at: '2026-04-08T00:30:00.000Z',
          certificate_reference: 'CERT-2',
          document_uri: null,
        },
      ],
    });

    expect(report.overallStatus).toBe('failed');
    expect(report.summary).toMatchObject({
      sourceLotCount: 2,
      blockingSourceLotCount: 2,
      missingApprovedVendorLinkCount: 1,
      missingLatestCoaCount: 1,
      pendingLatestCoaCount: 1,
    });
    expect(report.blockingReasons.map((item) => item.key)).toEqual([
      'missing_approved_vendor_link',
      'missing_latest_coa',
      'latest_coa_pending',
    ]);
  });

  it('passes when the latest visible COAs are accepted or accepted with deviation for ready vendors', () => {
    const report = buildSupplierComplianceReadinessReport({
      generatedAt: '2026-04-09T06:00:00.000Z',
      evaluationWindowSize: 2,
      sourceLots: [
        {
          id: 'lot-1',
          internal_lot_code: 'LOT-1',
          supplier_code: 'VN-001',
          supplier_lot_code: 'SUP-1',
          ingredient_key: 'turmeric',
          received_at: '2026-04-09T00:00:00.000Z',
          expiry_at: null,
          coa_reference: 'CERT-1',
          incoming_qc_status: 'pending',
          approved_vendor_id: 'vendor-1',
        },
        {
          id: 'lot-2',
          internal_lot_code: 'LOT-2',
          supplier_code: 'VN-002',
          supplier_lot_code: 'SUP-2',
          ingredient_key: 'galangal',
          received_at: '2026-04-08T00:00:00.000Z',
          expiry_at: null,
          coa_reference: 'CERT-2',
          incoming_qc_status: 'pending',
          approved_vendor_id: 'vendor-2',
        },
      ],
      vendors: [
        {
          id: 'vendor-1',
          vendor_name: 'Northern Herbs Co.',
          approval_status: 'approved',
        },
        {
          id: 'vendor-2',
          vendor_name: 'Spice Route Ltd.',
          approval_status: 'conditionally_approved',
        },
      ],
      coas: [
        {
          id: 'coa-1-old',
          coa_code: 'COA-1-OLD',
          source_lot_id: 'lot-1',
          vendor_id: 'vendor-1',
          verification_status: 'pending',
          updated_at: '2026-04-08T01:00:00.000Z',
          created_at: '2026-04-08T00:00:00.000Z',
          certificate_reference: 'CERT-1-OLD',
          document_uri: null,
        },
        {
          id: 'coa-1-new',
          coa_code: 'COA-1-NEW',
          source_lot_id: 'lot-1',
          vendor_id: 'vendor-1',
          verification_status: 'accepted',
          updated_at: '2026-04-09T01:00:00.000Z',
          created_at: '2026-04-09T00:30:00.000Z',
          certificate_reference: 'CERT-1',
          document_uri: null,
        },
        {
          id: 'coa-2',
          coa_code: 'COA-2',
          source_lot_id: 'lot-2',
          vendor_id: 'vendor-2',
          verification_status: 'accepted_with_deviation',
          updated_at: '2026-04-08T01:00:00.000Z',
          created_at: '2026-04-08T00:30:00.000Z',
          certificate_reference: 'CERT-2',
          document_uri: null,
        },
      ],
    });

    expect(report.overallStatus).toBe('passed');
    expect(report.summary).toMatchObject({
      sourceLotCount: 2,
      readySourceLotCount: 2,
      blockingSourceLotCount: 0,
      acceptedLatestCoaCount: 1,
      acceptedWithDeviationLatestCoaCount: 1,
    });
    expect(report.blockingReasons).toEqual([]);
    expect(report.sourceLots[0]?.latestCoa?.coaCode).toBe('COA-1-NEW');
  });
});