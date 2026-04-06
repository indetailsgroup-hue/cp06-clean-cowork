import type { PricingWorkbenchHeaderSectionProps } from './pricingWorkbenchInputPanelTypes';

export function PricingWorkbenchHeaderSection({
  actorName,
  cpItems,
  onActorNameChange,
  onSelectedCpChange,
  rawWeightG,
  selectedCp,
}: PricingWorkbenchHeaderSectionProps) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
        <label className="flex flex-col gap-2 text-sm font-bold text-slate-700">
          เลือกสูตร CP
          <select
            value={selectedCp.id}
            onChange={(event) => onSelectedCpChange(event.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 outline-none transition-colors hover:border-[#9fb497] focus:border-[#2D5A27]"
          >
            {cpItems.map((cp) => (
              <option key={cp.id} value={cp.id}>
                {cp.id} · {cp.name_th}
              </option>
            ))}
          </select>
        </label>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          สูตรนี้ใช้ yield_index = <span className="font-black text-slate-900">{selectedCp.yield_index}</span>
          {' '}
          และมีน้ำหนักตั้งต้นรวม <span className="font-black text-slate-900">{rawWeightG.toLocaleString()} g</span>
        </div>
      </div>

      <label className="flex max-w-md flex-col gap-2 text-sm font-bold text-slate-700">
        ผู้ปฏิบัติงาน / ผู้ตรวจทานที่กำลังใช้งาน
        <input
          type="text"
          value={actorName}
          onChange={(event) => onActorNameChange(event.target.value)}
          placeholder="เช่น เชฟเมย์ / ผู้จัดการกะเช้า"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
        />
      </label>
    </>
  );
}