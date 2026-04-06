import type { PricingSnapshotArchivePanelModel } from './pricingSnapshotArchivePanelTypes';
import { formatArchiveTimestamp } from './pricingSnapshotArchivePanelSharedUtils';
import { ArchiveSummaryCard } from './PricingSnapshotArchiveSummaryCard';

export function ArchiveSummaryGrid({
  model,
}: {
  model: PricingSnapshotArchivePanelModel;
}) {
  if (model.analyticsArchiveCount === 0) {
    return null;
  }

  return (
    <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
      <ArchiveSummaryCard
        title="Baseline"
        value={model.baselineAnalyticsArchive?.analyticsLabel ?? 'ยังไม่ได้ตั้ง'}
        description={
          model.baselineAnalyticsArchive
            ? formatArchiveTimestamp(model.baselineAnalyticsArchive.capturedAt)
            : 'เลือก snapshot เพื่อใช้เป็นฐานเทียบ'
        }
      />
      <ArchiveSummaryCard
        title="Latest Snapshot"
        value={model.latestAnalyticsArchive?.analyticsLabel ?? '-'}
        description={
          model.latestAnalyticsArchive
            ? `${formatArchiveTimestamp(model.latestAnalyticsArchive.capturedAt)} • ใช้ preset ${model.latestAnalyticsArchive.totalPresetUses} ครั้ง`
            : 'ยังไม่มี snapshot'
        }
      />
      <ArchiveSummaryCard
        title="Highest Usage"
        value={model.highestUsageAnalyticsArchive?.analyticsLabel ?? '-'}
        description={
          model.highestUsageAnalyticsArchive
            ? `ใช้ preset ${model.highestUsageAnalyticsArchive.totalPresetUses} ครั้ง`
            : 'ยังไม่มีข้อมูล usage'
        }
      />
      <ArchiveSummaryCard
        accentClassName="border-red-100 bg-red-50/60"
        title="Highest Risk"
        titleClassName="text-red-500"
        value={model.highestRiskAnalyticsArchive?.analyticsLabel ?? '-'}
        description={
          model.highestRiskAnalyticsArchive
            ? `สูตรเสี่ยง ${model.highestRiskAnalyticsArchive.riskCount} สูตร`
            : 'ยังไม่มีข้อมูล risk'
        }
      />
    </div>
  );
}