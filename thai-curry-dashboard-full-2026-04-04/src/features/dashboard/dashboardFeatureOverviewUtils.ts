import type { CurryPaste } from '../../types/curryPaste';
import type { DashboardOverviewMetrics } from './dashboardFeatureTypes';

function calculateGp(sellingPrice: number, trueCost: number): number {
  if (sellingPrice <= 0) {
    return 0;
  }

  return Math.round(((sellingPrice - trueCost) / sellingPrice) * 100);
}

export function buildDashboardOverviewMetrics(cpItems: CurryPaste[]): DashboardOverviewMetrics {
  const averageTargetGp = cpItems.length
    ? Math.round(cpItems.reduce((sum, cp) => sum + cp.target_gp, 0) / cpItems.length)
    : 0;
  const lowGpItems = cpItems.filter((cp) => cp.target_gp < 62).length;
  const protectedItems = cpItems.length - lowGpItems;
  const ccpCoveredItems = cpItems.filter((cp) => cp.critical_steps.length > 0).length;
  const averageYield = cpItems.length
    ? Number((cpItems.reduce((sum, cp) => sum + cp.yield_index, 0) / cpItems.length).toFixed(3))
    : 0;
  const gpChartData = cpItems.map((cp) => ({
    id: cp.id,
    gp: cp.target_gp,
    fill: cp.target_gp < 62 ? '#dc2626' : cp.label_color,
  }));
  const highestGpItem = cpItems.reduce(
    (best, current) => (current.target_gp > best.target_gp ? current : best),
    cpItems[0],
  );
  const sampleSelling = 100;
  const sampleRaw = 35;

  return {
    averageTargetGp,
    averageYield,
    ccpCoveredItems,
    gpChartData,
    highestGpItem,
    lowGpItems,
    protectedItems,
    sampleCalculatedGp: calculateGp(sampleSelling, sampleRaw),
    sampleRaw,
    sampleSelling,
  };
}