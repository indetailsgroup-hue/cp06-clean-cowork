import { useEffect, useState } from 'react';
import { salesData as defaultSalesData } from '../../data/appConfig';
import {
  buildFallbackDashboardBundle,
  loadDashboardReleaseSource,
  type DashboardReleaseSource,
} from '../../data/app-config/dashboardReleases';
import type { SalesPoint } from '../../types';
import { ReportsMetricCards } from './reports/ReportsMetricCards';
import { ReportsSalesChartCard } from './reports/ReportsSalesChartCard';

type ReportsTabProps = {
  salesData?: SalesPoint[];
};

export function ReportsTab({ salesData = defaultSalesData }: ReportsTabProps) {
  const [releaseSource, setReleaseSource] = useState<DashboardReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: buildFallbackDashboardBundle(salesData),
    projectionId: null,
    releasedAt: null,
    detail: 'initial-fallback',
  }));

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
  const totalSales = activeSalesData.reduce((accumulator, current) => accumulator + current.sales, 0);
  const totalCost = activeSalesData.reduce((accumulator, current) => accumulator + current.cost, 0);
  const grossProfitPercent = totalSales > 0 ? ((totalSales - totalCost) / totalSales * 100).toFixed(1) : '0.0';
  const runtimeSourceLabel = releaseSource.status === 'release-projection'
    ? 'Runtime source · active release projection'
    : releaseSource.detail === 'supabase-unconfigured'
      ? 'Runtime source · local fallback bundle (Supabase unavailable)'
      : 'Runtime source · local fallback bundle';

  return (
    <div className="grid grid-cols-12 gap-6">
      <div className="col-span-12 rounded-[1.5rem] border border-stone-200 bg-white px-4 py-4 shadow-sm sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">{runtimeSourceLabel}</div>
            <p className="mt-1 text-sm text-stone-500">Reports ใช้ sales runtime bundle เดียวกับ Dashboard เพื่อให้ weekly summary ไม่ drift จาก KPI overview</p>
          </div>
          {releaseSource.projectionId ? (
            <div className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              Projection {releaseSource.projectionId}
            </div>
          ) : null}
        </div>
      </div>
      <ReportsMetricCards totalSales={totalSales} totalCost={totalCost} grossProfitPercent={grossProfitPercent} />
      <ReportsSalesChartCard salesData={activeSalesData} />
    </div>
  );
}