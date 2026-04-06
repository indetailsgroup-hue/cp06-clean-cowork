import { PricingSnapshotCompareHeader } from './PricingSnapshotCompareHeader';
import { PricingSnapshotCompareMoversSections } from './PricingSnapshotCompareMoversSections';
import { PricingSnapshotCompareSummaryCards } from './PricingSnapshotCompareSummaryCards';
import type { PricingSnapshotComparePanelProps } from './pricingSnapshotComparePanelTypes';

export type {
  PricingSnapshotComparePanelActions,
  PricingSnapshotComparePanelModel,
  PricingSnapshotComparePanelProps,
} from './pricingSnapshotComparePanelTypes';

export function PricingSnapshotComparePanel({
  model,
  actions,
}: PricingSnapshotComparePanelProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <PricingSnapshotCompareHeader actions={actions} model={model} />
      {model.comparisonArchive ? (
        <>
          <PricingSnapshotCompareSummaryCards model={model} />
          <PricingSnapshotCompareMoversSections model={model} />
        </>
      ) : (
        <div className="mt-2 rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">เลือก snapshot ทางซ้ายหรือตั้ง baseline เพื่อดูการเปรียบเทียบ</div>
      )}
    </div>
  );
}