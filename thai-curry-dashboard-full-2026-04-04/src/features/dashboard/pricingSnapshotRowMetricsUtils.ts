import type { PricingExportRow } from '../../lib/pricing';

export function buildPricingSnapshotRowMetrics(rows: PricingExportRow[]) {
  const availableCpIds = new Set(rows.map((row) => row.cpId));
  const readyCount = rows.filter((row) => row.isReady).length;
  const missingCount = rows.length - readyCount;
  const riskCount = rows.filter((row) => row.calculatedGp !== null && row.calculatedGp < 62).length;
  const passingCount = rows.filter((row) => row.calculatedGp !== null && row.calculatedGp >= 62).length;
  const approvedCount = rows.filter((row) => row.approvalStatus === 'approved').length;
  const riskCpIds = new Set(
    rows
      .filter((row) => row.calculatedGp !== null && row.calculatedGp < 62)
      .map((row) => row.cpId),
  );

  return {
    approvedCount,
    availableCpIds,
    missingCount,
    passingCount,
    readyCount,
    riskCount,
    riskCpIds,
  };
}