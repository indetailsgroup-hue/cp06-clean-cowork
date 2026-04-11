function normalizeTimestamp(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function getComparableTimestamp(...values) {
  for (const value of values) {
    const normalizedValue = normalizeTimestamp(value);
    if (!normalizedValue) {
      continue;
    }

    const parsedValue = new Date(normalizedValue).getTime();
    if (!Number.isNaN(parsedValue)) {
      return parsedValue;
    }
  }

  return Number.NEGATIVE_INFINITY;
}

function appendBlockingReason(blockingReasons, key, count, message) {
  if (count <= 0) {
    return;
  }

  blockingReasons.push({ key, count, message });
}

function buildLatestCoaBySourceLotId(coas) {
  const latestCoaBySourceLotId = new Map();

  for (const coa of coas) {
    const sourceLotId = typeof coa?.source_lot_id === 'string' ? coa.source_lot_id : '';
    if (sourceLotId.length === 0) {
      continue;
    }

    const currentCoa = latestCoaBySourceLotId.get(sourceLotId);
    const currentTimestamp = currentCoa
      ? getComparableTimestamp(currentCoa.updated_at, currentCoa.created_at)
      : Number.NEGATIVE_INFINITY;
    const nextTimestamp = getComparableTimestamp(coa.updated_at, coa.created_at);

    if (!currentCoa || nextTimestamp >= currentTimestamp) {
      latestCoaBySourceLotId.set(sourceLotId, coa);
    }
  }

  return latestCoaBySourceLotId;
}

function isVendorStatusReady(status) {
  return status === 'approved' || status === 'conditionally_approved';
}

function buildSourceLotReadinessEntry(sourceLot, latestCoa, vendor) {
  const blockingReasons = [];

  if (!sourceLot.approved_vendor_id) {
    blockingReasons.push('missing_approved_vendor_link');
  } else if (!vendor) {
    blockingReasons.push('linked_vendor_not_visible');
  } else if (!isVendorStatusReady(vendor.approval_status)) {
    blockingReasons.push('linked_vendor_not_ready');
  }

  if (!latestCoa) {
    blockingReasons.push('missing_latest_coa');
  } else if (latestCoa.verification_status === 'pending') {
    blockingReasons.push('latest_coa_pending');
  } else if (latestCoa.verification_status === 'rejected') {
    blockingReasons.push('latest_coa_rejected');
  } else if (latestCoa.verification_status === 'superseded') {
    blockingReasons.push('latest_coa_superseded');
  }

  return {
    id: sourceLot.id,
    internalLotCode: sourceLot.internal_lot_code,
    ingredientKey: sourceLot.ingredient_key,
    supplierCode: sourceLot.supplier_code,
    supplierLotCode: sourceLot.supplier_lot_code,
    receivedAt: sourceLot.received_at,
    expiryAt: sourceLot.expiry_at,
    coaReference: sourceLot.coa_reference,
    incomingQcStatus: sourceLot.incoming_qc_status,
    approvedVendorId: sourceLot.approved_vendor_id,
    approvedVendorName: vendor?.vendor_name ?? null,
    approvedVendorStatus: vendor?.approval_status ?? null,
    latestCoa: latestCoa
      ? {
        id: latestCoa.id,
        coaCode: latestCoa.coa_code,
        verificationStatus: latestCoa.verification_status,
        certificateReference: latestCoa.certificate_reference ?? null,
        updatedAt: latestCoa.updated_at,
        createdAt: latestCoa.created_at,
        documentUri: latestCoa.document_uri ?? null,
      }
      : null,
    ready: blockingReasons.length === 0,
    blockingReasons,
  };
}

export function buildSupplierComplianceReadinessReport(options = {}) {
  const sourceLots = Array.isArray(options.sourceLots) ? options.sourceLots : [];
  const coas = Array.isArray(options.coas) ? options.coas : [];
  const vendors = Array.isArray(options.vendors) ? options.vendors : [];
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const evaluationWindowSize = Number.isFinite(options.evaluationWindowSize)
    ? Number(options.evaluationWindowSize)
    : sourceLots.length;

  const latestCoaBySourceLotId = buildLatestCoaBySourceLotId(coas);
  const vendorById = new Map(vendors.map((vendor) => [vendor.id, vendor]));
  const sourceLotEntries = sourceLots.map((sourceLot) => buildSourceLotReadinessEntry(
    sourceLot,
    latestCoaBySourceLotId.get(sourceLot.id) ?? null,
    sourceLot.approved_vendor_id ? vendorById.get(sourceLot.approved_vendor_id) ?? null : null,
  ));

  const summary = sourceLotEntries.reduce((nextSummary, entry) => {
    if (entry.ready) {
      nextSummary.readySourceLotCount += 1;
    } else {
      nextSummary.blockingSourceLotCount += 1;
    }

    if (!entry.approvedVendorId) {
      nextSummary.missingApprovedVendorLinkCount += 1;
    } else if (!entry.approvedVendorStatus || !isVendorStatusReady(entry.approvedVendorStatus)) {
      nextSummary.linkedVendorNotReadyCount += 1;
    }

    if (!entry.latestCoa) {
      nextSummary.missingLatestCoaCount += 1;
    } else if (entry.latestCoa.verificationStatus === 'pending') {
      nextSummary.pendingLatestCoaCount += 1;
    } else if (entry.latestCoa.verificationStatus === 'accepted') {
      nextSummary.acceptedLatestCoaCount += 1;
    } else if (entry.latestCoa.verificationStatus === 'accepted_with_deviation') {
      nextSummary.acceptedWithDeviationLatestCoaCount += 1;
    } else if (entry.latestCoa.verificationStatus === 'rejected') {
      nextSummary.rejectedLatestCoaCount += 1;
    } else if (entry.latestCoa.verificationStatus === 'superseded') {
      nextSummary.supersededLatestCoaCount += 1;
    }

    return nextSummary;
  }, {
    sourceLotCount: sourceLotEntries.length,
    readySourceLotCount: 0,
    blockingSourceLotCount: 0,
    missingApprovedVendorLinkCount: 0,
    linkedVendorNotReadyCount: 0,
    missingLatestCoaCount: 0,
    pendingLatestCoaCount: 0,
    acceptedLatestCoaCount: 0,
    acceptedWithDeviationLatestCoaCount: 0,
    rejectedLatestCoaCount: 0,
    supersededLatestCoaCount: 0,
  });

  const blockingReasons = [];
  if (summary.sourceLotCount === 0) {
    blockingReasons.push({
      key: 'no_source_lots_in_window',
      count: 1,
      message: 'No source lots were found in the evaluation window.',
    });
  }

  appendBlockingReason(
    blockingReasons,
    'missing_approved_vendor_link',
    summary.missingApprovedVendorLinkCount,
    'One or more recent source lots are missing an approved vendor link.',
  );
  appendBlockingReason(
    blockingReasons,
    'linked_vendor_not_ready',
    summary.linkedVendorNotReadyCount,
    'One or more linked approved vendors are not in approved or conditionally approved status.',
  );
  appendBlockingReason(
    blockingReasons,
    'missing_latest_coa',
    summary.missingLatestCoaCount,
    'One or more recent source lots have no visible supplier COA in the evaluation window.',
  );
  appendBlockingReason(
    blockingReasons,
    'latest_coa_pending',
    summary.pendingLatestCoaCount,
    'One or more recent source lots still have a pending latest supplier COA decision.',
  );
  appendBlockingReason(
    blockingReasons,
    'latest_coa_rejected',
    summary.rejectedLatestCoaCount,
    'One or more recent source lots have a rejected latest supplier COA.',
  );
  appendBlockingReason(
    blockingReasons,
    'latest_coa_superseded',
    summary.supersededLatestCoaCount,
    'One or more recent source lots have a superseded latest supplier COA and need a newer accepted record.',
  );

  return {
    schemaVersion: 1,
    generatedAt,
    evaluationWindowSize,
    overallStatus: blockingReasons.length === 0 ? 'passed' : 'failed',
    summary,
    blockingReasons,
    sourceLots: sourceLotEntries,
  };
}

export function renderSupplierComplianceReadinessSummary(report) {
  const blockingLines = Array.isArray(report.blockingReasons) && report.blockingReasons.length > 0
    ? report.blockingReasons.map((item) => `- ${item.message} (${item.count})`).join('\n')
    : '- No blocking recent source lots in the evaluation window.';

  return [
    `Supplier compliance readiness: ${report.overallStatus}`,
    `Evaluated recent source lots: ${report.summary.sourceLotCount}`,
    `Ready source lots: ${report.summary.readySourceLotCount}`,
    `Blocking source lots: ${report.summary.blockingSourceLotCount}`,
    `Missing approved vendor links: ${report.summary.missingApprovedVendorLinkCount}`,
    `Missing latest COA: ${report.summary.missingLatestCoaCount}`,
    `Pending latest COA: ${report.summary.pendingLatestCoaCount}`,
    `Accepted latest COA: ${report.summary.acceptedLatestCoaCount}`,
    `Accepted with deviation latest COA: ${report.summary.acceptedWithDeviationLatestCoaCount}`,
    `Rejected latest COA: ${report.summary.rejectedLatestCoaCount}`,
    `Superseded latest COA: ${report.summary.supersededLatestCoaCount}`,
    '',
    'Blocking reasons:',
    blockingLines,
  ].join('\n');
}