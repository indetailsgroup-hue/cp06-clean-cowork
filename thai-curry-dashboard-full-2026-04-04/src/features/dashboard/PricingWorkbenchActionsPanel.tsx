import type { PricingWorkbenchActionsSectionProps } from './pricingWorkbenchInputPanelTypes';

export function PricingWorkbenchActionsSection({
  dirtyFieldCount,
  fileInputRef,
  importMessage,
  onCommitAllDraftFields,
  onExportCsv,
  onExportJson,
  onImportFile,
  onOpenImportPicker,
  onResetSelectedScenario,
}: PricingWorkbenchActionsSectionProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.csv"
        onChange={(event) => {
          void onImportFile(event);
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={onResetSelectedScenario}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        ล้างข้อมูลสูตรนี้
      </button>
      <button
        type="button"
        onClick={onCommitAllDraftFields}
        disabled={dirtyFieldCount === 0}
        className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f] disabled:cursor-not-allowed disabled:bg-[#b8c8b0]"
      >
        บันทึกการแก้ไข
      </button>
      <button
        type="button"
        onClick={onOpenImportPicker}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        นำเข้าไฟล์
      </button>
      <button
        type="button"
        onClick={onExportJson}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        ดาวน์โหลด JSON
      </button>
      <button
        type="button"
        onClick={onExportCsv}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        ดาวน์โหลด CSV
      </button>
      <div className="text-sm text-slate-500">
        สูตรคำนวณ: True Cost = Raw Cost ÷ Yield% · GP% = (Selling Price − True Cost) / Selling Price × 100
      </div>
      {importMessage && <div className="text-sm font-bold text-[#2D5A27]">{importMessage}</div>}
    </div>
  );
}