import type { PendingAnalyticsArchiveImportState } from './pricingSnapshotAnalyticsTypes';
import type { PricingSnapshotArchivePanelActions } from './pricingSnapshotArchivePanelTypes';

export function PendingArchiveImportModePanel({
  actions,
  pendingImport,
}: {
  actions: PricingSnapshotArchivePanelActions;
  pendingImport: PendingAnalyticsArchiveImportState;
}) {
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white/80 p-3">
      <div className="text-sm font-bold text-slate-900">โหมดการนำเข้า</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => actions.onPendingAnalyticsArchiveImportModeChange('merge')}
          className={`rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
            pendingImport.mode === 'merge'
              ? 'bg-[#2D5A27] text-white'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          merge กับ archive เดิม
        </button>
        <button
          type="button"
          onClick={() => actions.onPendingAnalyticsArchiveImportModeChange('replace')}
          className={`rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
            pendingImport.mode === 'replace'
              ? 'bg-[#7c2d12] text-white'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          replace archive เดิม
        </button>
      </div>
      <div className="mt-2 text-sm text-slate-600">
        {pendingImport.mode === 'merge'
          ? 'ระบบจะเพิ่ม snapshot ใหม่จากไฟล์และข้ามรายการที่ id ซ้ำกับเครื่องนี้'
          : 'ระบบจะใช้ analytics archive จากไฟล์เป็นชุดหลักแทนของเดิมทั้งหมด'}
      </div>
    </div>
  );
}