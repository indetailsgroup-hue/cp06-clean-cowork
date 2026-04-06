export function PricingSnapshotControlsMetrics({
  approvedCount,
  missingCount,
  passingCount,
  readyCount,
  riskCount,
}: {
  approvedCount: number;
  missingCount: number;
  passingCount: number;
  readyCount: number;
  riskCount: number;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-5">
      <div className="rounded-2xl bg-[#edf5e8] p-4">
        <div className="text-sm text-slate-500">สูตรพร้อมใช้งาน</div>
        <div className="mt-1 text-2xl font-black text-[#23461f]">{readyCount}</div>
      </div>
      <div className="rounded-2xl bg-[#fff7ed] p-4">
        <div className="text-sm text-slate-500">สูตรข้อมูลไม่ครบ</div>
        <div className="mt-1 text-2xl font-black text-[#b45309]">{missingCount}</div>
      </div>
      <div className="rounded-2xl bg-[#feecec] p-4">
        <div className="text-sm text-slate-500">สูตรเสี่ยงต่ำกว่า 62%</div>
        <div className="mt-1 text-2xl font-black text-[#b91c1c]">{riskCount}</div>
      </div>
      <div className="rounded-2xl bg-[#ecf5ff] p-4">
        <div className="text-sm text-slate-500">สูตรที่คำนวณแล้วผ่าน</div>
        <div className="mt-1 text-2xl font-black text-[#0f4c81]">{passingCount}</div>
      </div>
      <div className="rounded-2xl bg-[#f0fdf4] p-4">
        <div className="text-sm text-slate-500">สูตรที่อนุมัติแล้ว</div>
        <div className="mt-1 text-2xl font-black text-[#166534]">{approvedCount}</div>
      </div>
    </div>
  );
}