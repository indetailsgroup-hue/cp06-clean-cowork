import type { CurryPaste, MenuLinkedRow, SalesPoint } from '../../../types';

const GP_GUARDRAIL = 62;

function parseMarginValue(value: string) {
  const numericValue = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(numericValue) ? numericValue : null;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

export interface DashboardDerivedMetrics {
  totalSales: number;
  totalCost: number;
  grossProfit: number;
  grossMarginPct: number;
  foodCostPct: number;
  passingMenuCount: number;
  atRiskMenuCount: number;
  totalMenuCount: number;
  averageMenuMargin: number | null;
  passingCpCount: number;
  flaggedCpCount: number;
}

export function deriveDashboardMetrics({
  salesData,
  mainMenuRows,
  cpDatabase,
}: {
  salesData: SalesPoint[];
  mainMenuRows: MenuLinkedRow[];
  cpDatabase: Record<string, Pick<CurryPaste, 'id' | 'target_gp'>>;
}): DashboardDerivedMetrics {
  const totalSales = salesData.reduce((sum, point) => sum + Number(point.sales || 0), 0);
  const totalCost = salesData.reduce((sum, point) => sum + Number(point.cost || 0), 0);
  const grossProfit = totalSales - totalCost;
  const grossMarginPct = totalSales > 0 ? round1((grossProfit / totalSales) * 100) : 0;
  const foodCostPct = totalSales > 0 ? round1((totalCost / totalSales) * 100) : 0;

  const menuMargins = mainMenuRows
    .map((row) => parseMarginValue(row.margin))
    .filter((value): value is number => value !== null);

  const passingMenuCount = menuMargins.filter((margin) => margin >= GP_GUARDRAIL).length;
  const atRiskMenuCount = menuMargins.filter((margin) => margin < GP_GUARDRAIL).length;
  const totalMenuCount = menuMargins.length;
  const averageMenuMargin = menuMargins.length > 0
    ? round1(menuMargins.reduce((sum, margin) => sum + margin, 0) / menuMargins.length)
    : null;

  const cpItems = Object.values(cpDatabase);
  const passingCpCount = cpItems.filter((cp) => Number(cp.target_gp || 0) >= GP_GUARDRAIL).length;
  const flaggedCpCount = cpItems.length - passingCpCount;

  return {
    totalSales,
    totalCost,
    grossProfit,
    grossMarginPct,
    foodCostPct,
    passingMenuCount,
    atRiskMenuCount,
    totalMenuCount,
    averageMenuMargin,
    passingCpCount,
    flaggedCpCount,
  };
}