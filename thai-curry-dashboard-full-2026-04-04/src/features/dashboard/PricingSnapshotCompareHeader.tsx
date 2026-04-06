import type { PricingSnapshotComparePanelActions, PricingSnapshotComparePanelModel } from './pricingSnapshotComparePanelTypes';

export function PricingSnapshotCompareHeader({
  actions,
  model,
}: {
  actions: PricingSnapshotComparePanelActions;
  model: PricingSnapshotComparePanelModel;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Cycle Compare</div>
        {model.selectedArchiveId.length > 0 && (
          <button
            type="button"
            onClick={actions.onClearSelectedAnalyticsComparison}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            {model.baselineAnalyticsArchive ? 'กลับไปใช้ baseline อัตโนมัติ' : 'ล้างการเลือก snapshot'}
          </button>
        )}
      </div>
      {model.comparisonArchive && (
        <>
          <div className="mt-2 text-sm text-slate-600">
            เทียบ {model.analyticsLabel || 'รอบปัจจุบัน'} กับ {model.comparisonArchive.analyticsLabel} ที่บันทึกเมื่อ {new Date(model.comparisonArchive.capturedAt).toLocaleString('th-TH')}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {model.comparisonArchive.isBaseline && (
              <div className="inline-flex rounded-full bg-[#2D5A27] px-3 py-1 text-xs font-bold text-white">
                {model.isAutoBaselineCompare ? 'กำลังเทียบกับ baseline อัตโนมัติ' : 'กำลังเทียบกับ baseline'}
              </div>
            )}
            {model.selectedAnalyticsArchive && model.baselineAnalyticsArchive && model.selectedAnalyticsArchive.id !== model.baselineAnalyticsArchive.id && (
              <div className="inline-flex rounded-full bg-slate-200 px-3 py-1 text-xs font-bold text-slate-700">
                baseline ปัจจุบัน: {model.baselineAnalyticsArchive.analyticsLabel}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}