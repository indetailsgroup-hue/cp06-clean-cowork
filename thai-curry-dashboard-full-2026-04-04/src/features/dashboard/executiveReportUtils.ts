import { buildPricingExportRows } from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';

export type ExecutiveReportRow = ReturnType<typeof buildPricingExportRows>[number];

export interface ExecutiveReportModel {
  approvedRowsCount: number;
  averageCalculatedGp: number;
  averageTrueCost: number;
  hasCalculatedGp: boolean;
  hasReadyRows: boolean;
  passingRowsCount: number;
  readyRowsCount: number;
  riskRowsCount: number;
  rows: ExecutiveReportRow[];
  topRiskRows: ExecutiveReportRow[];
}

export function deriveExecutiveReportModel(
  cpItems: CurryPaste[],
  scenarios: PricingScenarioMap,
): ExecutiveReportModel {
  const rows = buildPricingExportRows(cpItems, scenarios);
  const readyRows = rows.filter((row) => row.isReady);
  const riskRows = rows.filter((row) => row.calculatedGp !== null && row.calculatedGp < 62);
  const passingRows = rows.filter((row) => row.calculatedGp !== null && row.calculatedGp >= 62);
  const calculatedRowsCount = passingRows.length + riskRows.length;
  const averageCalculatedGp = calculatedRowsCount > 0
    ? Math.round(
        [...passingRows, ...riskRows].reduce((sum, row) => sum + (row.calculatedGp ?? 0), 0)
          / calculatedRowsCount,
      )
    : 0;
  const averageTrueCost = readyRows.length > 0
    ? readyRows.reduce((sum, row) => sum + (row.trueCostPerPortion ?? 0), 0) / readyRows.length
    : 0;
  const topRiskRows = [...riskRows]
    .sort((left, right) => (left.calculatedGp ?? 0) - (right.calculatedGp ?? 0))
    .slice(0, 3);

  return {
    approvedRowsCount: rows.filter((row) => row.approvalStatus === 'approved').length,
    averageCalculatedGp,
    averageTrueCost,
    hasCalculatedGp: calculatedRowsCount > 0,
    hasReadyRows: readyRows.length > 0,
    passingRowsCount: passingRows.length,
    readyRowsCount: readyRows.length,
    riskRowsCount: riskRows.length,
    rows,
    topRiskRows,
  };
}