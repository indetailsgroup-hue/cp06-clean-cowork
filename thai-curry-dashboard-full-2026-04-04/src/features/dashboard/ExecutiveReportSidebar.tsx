import {
  formatCurrency,
  getApprovalStatusLabel,
} from '../../lib/pricing';
import type { ExecutiveReportRow } from './executiveReportUtils';

export function ExecutiveReportSidebar({
  topRiskRows,
}: {
  topRiskRows: ExecutiveReportRow[];
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-[1.5rem] border border-slate-200 bg-[linear-gradient(180deg,#f8faf7_0%,#eef5e8_100%)] p-4">
        <div className="text-sm text-slate-500">Top Risk</div>
        <div className="mt-1 text-lg font-black text-slate-900">สูตรที่ควรทวนต้นทุนก่อนอนุมัติราคา</div>
        <div className="mt-3 space-y-2">
          {topRiskRows.length > 0 ? (
            topRiskRows.map((row) => (
              <div key={row.cpId} className="rounded-2xl bg-white/80 p-3">
                <div className="font-bold text-slate-900">{row.cpId} · {row.nameTh}</div>
                <div className="mt-1 text-sm text-red-600">GP {row.calculatedGp}%</div>
                <div className="text-sm text-slate-500">
                  True Cost/หน่วย {row.trueCostPerPortion !== null ? formatCurrency(row.trueCostPerPortion, 2) : 'รอข้อมูล'}
                </div>
                <div className="mt-1 text-sm text-slate-500">สถานะ {getApprovalStatusLabel(row.approvalStatus)}</div>
              </div>
            ))
          ) : (
            <div className="rounded-2xl bg-white/80 p-3 text-sm text-slate-500">
              ยังไม่มีสูตรที่คำนวณแล้วต่ำกว่า 62%
            </div>
          )}
        </div>
      </div>

      <div className="rounded-[1.5rem] border border-slate-200 bg-white p-4">
        <div className="text-sm text-slate-500">หมายเหตุสำหรับรายงาน</div>
        <div className="mt-2 space-y-2 text-sm text-slate-700">
          <div>1. ตัวเลขทั้งหมดมาจากข้อมูลใน workbench ปัจจุบันของเครื่องนี้</div>
          <div>2. สูตรที่ข้อมูลไม่ครบจะยังไม่สามารถยืนยัน GP จริงได้</div>
          <div>3. ใช้รายงานนี้เป็น draft ก่อนย้าย pricing ไป data source ถาวร</div>
        </div>
      </div>
    </div>
  );
}