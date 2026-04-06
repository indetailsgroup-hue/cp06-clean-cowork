import { formatCurrency } from '../../lib/pricing';
import type { ExecutiveReportModel } from './executiveReportUtils';

export function ExecutiveReportSummaryCards({
  model,
}: {
  model: ExecutiveReportModel;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-5">
      <div className="rounded-2xl bg-[#edf5e8] p-4">
        <div className="text-sm text-slate-500">สูตรพร้อมใช้</div>
        <div className="mt-1 text-2xl font-black text-[#23461f]">{model.readyRowsCount}</div>
      </div>
      <div className="rounded-2xl bg-[#feecec] p-4">
        <div className="text-sm text-slate-500">สูตรเสี่ยง GP ต่ำกว่า 62%</div>
        <div className="mt-1 text-2xl font-black text-[#b91c1c]">{model.riskRowsCount}</div>
      </div>
      <div className="rounded-2xl bg-[#ecf5ff] p-4">
        <div className="text-sm text-slate-500">GP คำนวณเฉลี่ย</div>
        <div className="mt-1 text-2xl font-black text-[#0f4c81]">
          {model.hasCalculatedGp ? `${model.averageCalculatedGp}%` : 'รอข้อมูล'}
        </div>
      </div>
      <div className="rounded-2xl bg-[#fff7ed] p-4">
        <div className="text-sm text-slate-500">True Cost เฉลี่ยต่อหน่วย</div>
        <div className="mt-1 text-2xl font-black text-[#b45309]">
          {model.hasReadyRows ? formatCurrency(model.averageTrueCost, 2) : 'รอข้อมูล'}
        </div>
      </div>
      <div className="rounded-2xl bg-[#f0fdf4] p-4">
        <div className="text-sm text-slate-500">สูตรอนุมัติแล้ว</div>
        <div className="mt-1 text-2xl font-black text-[#166534]">{model.approvedRowsCount}</div>
      </div>
    </div>
  );
}