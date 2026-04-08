import { lazy, startTransition, Suspense, useEffect, useState } from 'react';
import { salesData as defaultSalesData } from '../../data/appConfig';
import {
  buildFallbackDashboardBundle,
  loadDashboardReleaseSource,
  type DashboardReleaseSource,
} from '../../data/app-config/dashboardReleases';
import { CP_DATABASE } from '../../data/masterSauceScience';
import type { CurryPaste, InventoryRow, MenuLinkedRow, RecipeLinkedRow, SalesPoint } from '../../types';
import { Card } from '../ui/Card';
import { scheduleIdleWork } from '../../utils/scheduleIdleWork';
import { DashboardGuideShortcutCard } from './dashboard/DashboardGuideShortcutCard';
import { DashboardMetricCards } from './dashboard/DashboardMetricCards';
import { DashboardPricingSnapshotCard } from './dashboard/DashboardPricingSnapshotCard';
import { DashboardProductionStatusCard } from './dashboard/DashboardProductionStatusCard';
import { DashboardQuickActionsCard } from './dashboard/DashboardQuickActionsCard';
import { DashboardStockAlertsCard } from './dashboard/DashboardStockAlertsCard';
import { deriveDashboardMetrics } from './dashboard/dashboardMetrics';

const LazyDashboardSalesChartCard = lazy(async () => {
  const module = await import('./dashboard/DashboardSalesChartCard');
  return { default: module.DashboardSalesChartCard };
});

type DashboardTabProps = {
  salesData?: SalesPoint[];
  inventoryData: InventoryRow[];
  mainMenuRows: MenuLinkedRow[];
  recipeLinkedData: RecipeLinkedRow[];
  cpDatabase?: Record<string, Pick<CurryPaste, 'id' | 'label_color' | 'name_th' | 'target_gp'>>;
  setActiveTab: (tab: string) => void;
};

function DashboardSalesChartLoadingState() {
  return (
    <Card className="col-span-12 lg:col-span-8">
      <div className="flex justify-between items-center mb-6">
        <h4 className="text-lg font-bold text-stone-800">สถิติยอดขาย vs ต้นทุน (7 วัน)</h4>
        <div className="h-9 w-9 rounded-lg bg-stone-100 animate-pulse" aria-hidden="true" />
      </div>
      <div className="h-72 w-full rounded-3xl bg-gradient-to-br from-stone-50 via-white to-stone-100 animate-pulse" />
    </Card>
  );
}

export function DashboardTab({
  salesData = defaultSalesData,
  inventoryData,
  mainMenuRows,
  recipeLinkedData,
  cpDatabase = CP_DATABASE,
  setActiveTab,
}: DashboardTabProps) {
  const [releaseSource, setReleaseSource] = useState<DashboardReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: buildFallbackDashboardBundle(salesData),
    projectionId: null,
    releasedAt: null,
    detail: 'initial-fallback',
  }));
  const [shouldRenderSalesChart, setShouldRenderSalesChart] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void loadDashboardReleaseSource(salesData).then((nextSource) => {
      if (!cancelled) {
        setReleaseSource(nextSource);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [salesData]);

  const activeSalesData = releaseSource.bundle.salesData;
  const metrics = deriveDashboardMetrics({ salesData: activeSalesData, mainMenuRows, cpDatabase });
  const runtimeSourceLabel = releaseSource.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : releaseSource.detail === 'supabase-unconfigured'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';

  useEffect(() => {
    return scheduleIdleWork(() => {
      startTransition(() => {
        setShouldRenderSalesChart(true);
      });
    }, 180, 900);
  }, []);

  return (
    <div className="grid grid-cols-12 gap-6">
      <Card className="col-span-12 border border-stone-200 bg-white/90">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{runtimeSourceLabel}</div>
            <p className="mt-1 text-sm text-stone-500">Dashboard และ Reports ใช้ sales runtime bundle เดียวกันเพื่อให้ KPI overview กับ analytics ตรง source กัน</p>
          </div>
          {releaseSource.projectionId ? (
            <div className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              Projection {releaseSource.projectionId}
            </div>
          ) : null}
        </div>
      </Card>
      <DashboardMetricCards metrics={metrics} />
      <DashboardQuickActionsCard
        inventoryData={inventoryData}
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        cpDatabase={cpDatabase}
        setActiveTab={setActiveTab}
      />
      {shouldRenderSalesChart ? (
        <Suspense fallback={<DashboardSalesChartLoadingState />}>
          <LazyDashboardSalesChartCard salesData={activeSalesData} />
        </Suspense>
      ) : (
        <DashboardSalesChartLoadingState />
      )}
      <DashboardStockAlertsCard inventoryData={inventoryData} setActiveTab={setActiveTab} />
      <DashboardGuideShortcutCard />
      <DashboardProductionStatusCard cpDatabase={cpDatabase} setActiveTab={setActiveTab} />
      <DashboardPricingSnapshotCard
        mainMenuRows={mainMenuRows}
        recipeLinkedData={recipeLinkedData}
        setActiveTab={setActiveTab}
      />
    </div>
  );
}