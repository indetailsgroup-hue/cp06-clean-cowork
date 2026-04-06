export function ExecutiveReportHeader({
  onPrint,
}: {
  onPrint: () => void;
}) {
  return (
    <div className="print-hidden mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div>
        <div className="text-sm text-slate-500">รายงาน ณ เวลาปัจจุบัน</div>
        <div className="font-bold text-slate-900">อ้างอิงข้อมูลจาก pricing snapshot และ workbench ในหน้าเดียวกัน</div>
      </div>
      <button
        type="button"
        onClick={onPrint}
        className="rounded-xl bg-[#2D5A27] px-4 py-2 font-bold text-white transition-colors hover:bg-[#23461f]"
      >
        พิมพ์รายงาน / Save PDF
      </button>
    </div>
  );
}