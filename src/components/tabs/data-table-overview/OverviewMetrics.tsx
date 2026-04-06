import type { SupplierSyncAudit } from '../../../types';

type OverviewMetricsProps = {
  ingredientRowsCount: number;
  filteredIngredientCount: number;
  ingredientMainCount: number;
  supplierSyncAudit: SupplierSyncAudit | null;
  phase2Coverage: number;
  phase3Coverage: number;
  phase4Coverage: number;
};

export function OverviewMetrics({
  ingredientRowsCount,
  filteredIngredientCount,
  ingredientMainCount,
  supplierSyncAudit,
  phase2Coverage,
  phase3Coverage,
  phase4Coverage,
}: OverviewMetricsProps) {
  return (
    <>
      <div className="flex items-start justify-between gap-4 flex-wrap mb-5">
        <div>
          <h3 className="text-lg font-black text-stone-800">สถาปัตยกรรมข้อมูลและมาตรฐานอนุกรมวิธาน</h3>
          <p className="text-sm text-stone-500 mt-1">
            กรอบหมวดหมู่สำหรับบูรณาการข้อมูลวัตถุดิบสดและแช่แข็งจากแพลตฟอร์มค้าส่งเข้าสู่ระบบกลาง
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold">Taxonomy v1.5 · ERP Ready</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <p className="text-[11px] text-stone-400 font-bold mb-1 uppercase tracking-wider">รายการทั้งหมด</p>
          <p className="text-2xl font-black text-stone-800">{ingredientRowsCount}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <p className="text-[11px] text-stone-400 font-bold mb-1 uppercase tracking-wider">หลังกรอง</p>
          <p className="text-2xl font-black text-[#2D5A27]">{filteredIngredientCount}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <p className="text-[11px] text-stone-400 font-bold mb-1 uppercase tracking-wider">หมวดหลักที่พบ</p>
          <p className="text-2xl font-black text-stone-800">{ingredientMainCount}</p>
        </div>
      </div>

      {supplierSyncAudit && (
        <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 mb-4">
          <p className="text-[11px] text-blue-600 font-bold uppercase tracking-wider mb-1">Sync Audit (ล่าสุด)</p>
          <p className="text-sm font-bold text-blue-900">
            ดึงได้ {supplierSyncAudit.pulledUnique.toLocaleString()} / Makro Found {supplierSyncAudit.makroFound.toLocaleString()}
          </p>
          <p className="text-xs text-blue-700 mt-1">
            Raw pulled: {supplierSyncAudit.pulled.toLocaleString()} รายการ
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
          <p className="text-[11px] text-emerald-600 font-bold uppercase tracking-wider">Phase 2: Coding + Yield</p>
          <p className="text-sm font-bold text-emerald-900 mt-1">พร้อมใช้งาน</p>
          <p className="text-xs text-emerald-800 mt-1">{phase2Coverage.toLocaleString()} / {ingredientRowsCount.toLocaleString()} รายการ</p>
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3">
          <p className="text-[11px] text-amber-600 font-bold uppercase tracking-wider">Phase 3: Ledger + COGS</p>
          <p className="text-sm font-bold text-amber-900 mt-1">พร้อมใช้งาน</p>
          <p className="text-xs text-amber-800 mt-1">{phase3Coverage.toLocaleString()} / {ingredientRowsCount.toLocaleString()} รายการ</p>
        </div>
        <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-3">
          <p className="text-[11px] text-violet-600 font-bold uppercase tracking-wider">Phase 4: Continuous Refinement</p>
          <p className="text-sm font-bold text-violet-900 mt-1">{phase4Coverage > 0 ? 'กำลังเรียนรู้จากรอบ Sync' : 'พร้อมเริ่มเรียนรู้'}</p>
          <p className="text-xs text-violet-800 mt-1">รายการที่ปรับจากข้อมูลจริงแล้ว {phase4Coverage.toLocaleString()} รายการ</p>
        </div>
      </div>
    </>
  );
}