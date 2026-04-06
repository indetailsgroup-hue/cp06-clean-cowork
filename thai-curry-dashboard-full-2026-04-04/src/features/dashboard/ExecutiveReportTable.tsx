import {
  formatCurrency,
  getApprovalStatusClass,
  getApprovalStatusLabel,
} from '../../lib/pricing';
import type { ExecutiveReportRow } from './executiveReportUtils';

export function ExecutiveReportTable({
  rows,
}: {
  rows: ExecutiveReportRow[];
}) {
  return (
    <div className="overflow-x-auto rounded-[1.5rem] border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 bg-white text-sm">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3 text-left font-bold">สูตร</th>
            <th className="px-4 py-3 text-left font-bold">สถานะข้อมูล</th>
            <th className="px-4 py-3 text-left font-bold">ราคาขาย/หน่วย</th>
            <th className="px-4 py-3 text-left font-bold">True Cost/หน่วย</th>
            <th className="px-4 py-3 text-left font-bold">GP จริง</th>
            <th className="px-4 py-3 text-left font-bold">สถานะอนุมัติ</th>
            <th className="px-4 py-3 text-left font-bold">กิจกรรมล่าสุด</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const gpClass =
              row.calculatedGp === null
                ? 'text-slate-500'
                : row.calculatedGp < 62
                  ? 'text-red-600'
                  : 'text-emerald-700';

            return (
              <tr key={row.cpId}>
                <td className="px-4 py-3 align-top">
                  <div className="font-bold text-slate-900">{row.cpId}</div>
                  <div className="text-slate-500">{row.nameTh}</div>
                </td>
                <td className="px-4 py-3 align-top">
                  <div className={`font-bold ${row.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {row.completedFields}/3
                  </div>
                </td>
                <td className="px-4 py-3 align-top font-bold text-slate-900">
                  {row.sellingPrice !== null ? formatCurrency(row.sellingPrice, 2) : 'รอข้อมูล'}
                </td>
                <td className="px-4 py-3 align-top font-bold text-slate-900">
                  {row.trueCostPerPortion !== null ? formatCurrency(row.trueCostPerPortion, 2) : 'รอข้อมูล'}
                </td>
                <td className={`px-4 py-3 align-top font-bold ${gpClass}`}>
                  {row.calculatedGp !== null ? `${row.calculatedGp}%` : 'รอข้อมูล'}
                </td>
                <td className="px-4 py-3 align-top">
                  <div className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getApprovalStatusClass(row.approvalStatus)}`}>
                    {getApprovalStatusLabel(row.approvalStatus)}
                  </div>
                </td>
                <td className="px-4 py-3 align-top text-slate-500">
                  {row.latestActivityAt
                    ? `${row.latestActivity ?? ''} · ${row.latestActivityActor ?? 'ไม่ระบุผู้แก้ไข'} · ${new Date(row.latestActivityAt).toLocaleString('th-TH')}`
                    : 'ยังไม่มี'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}