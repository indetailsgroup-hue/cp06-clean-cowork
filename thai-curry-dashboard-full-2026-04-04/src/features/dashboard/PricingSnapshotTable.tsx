import {
  formatCurrency,
  getApprovalStatusClass,
  getApprovalStatusLabel,
} from '../../lib/pricing';
import type { PricingExportRow } from '../../lib/pricing';
import type { SnapshotSortKey } from './pricingSnapshotPresetTypes';

export interface PricingSnapshotTableProps {
  displayRows: PricingExportRow[];
  selectedCpIds: string[];
  getSortIndicator: (key: SnapshotSortKey) => string;
  onOpenCp: (cpId: string) => void;
  onToggleCpSelection: (cpId: string) => void;
  onToggleSort: (key: SnapshotSortKey) => void;
}

export function PricingSnapshotTable({
  displayRows,
  selectedCpIds,
  getSortIndicator,
  onOpenCp,
  onToggleCpSelection,
  onToggleSort,
}: PricingSnapshotTableProps) {
  return (
    <div className="mt-4 max-h-[720px] overflow-auto rounded-[1.5rem] border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 bg-white text-sm">
        <thead className="sticky top-0 z-[1] bg-slate-50 text-slate-500 shadow-sm">
          <tr>
            <th className="px-4 py-3 text-left font-bold">เลือก</th>
            <th className="px-4 py-3 text-left font-bold">
              <button type="button" onClick={() => onToggleSort('cpId')} className="transition-colors hover:text-slate-700">
                สูตร{getSortIndicator('cpId')}
              </button>
            </th>
            <th className="px-4 py-3 text-left font-bold">ข้อมูล</th>
            <th className="px-4 py-3 text-left font-bold">True Cost/หน่วย</th>
            <th className="px-4 py-3 text-left font-bold">
              <button type="button" onClick={() => onToggleSort('calculatedGp')} className="transition-colors hover:text-slate-700">
                GP จริง{getSortIndicator('calculatedGp')}
              </button>
            </th>
            <th className="px-4 py-3 text-left font-bold">Net Yield</th>
            <th className="px-4 py-3 text-left font-bold">
              <button type="button" onClick={() => onToggleSort('approvalStatus')} className="transition-colors hover:text-slate-700">
                อนุมัติ{getSortIndicator('approvalStatus')}
              </button>
            </th>
            <th className="px-4 py-3 text-left font-bold">
              <button type="button" onClick={() => onToggleSort('latestActivityAt')} className="transition-colors hover:text-slate-700">
                กิจกรรมล่าสุด{getSortIndicator('latestActivityAt')}
              </button>
            </th>
            <th className="px-4 py-3 text-left font-bold">ดำเนินการ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {displayRows.map((row) => {
            const gpStatusClass =
              row.calculatedGp === null
                ? 'text-slate-500'
                : row.calculatedGp < 62
                  ? 'text-red-600'
                  : 'text-emerald-700';

            return (
              <tr key={row.cpId}>
                <td className="px-4 py-3 align-top">
                  <input
                    type="checkbox"
                    checked={selectedCpIds.includes(row.cpId)}
                    onChange={() => onToggleCpSelection(row.cpId)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#2D5A27] focus:ring-[#2D5A27]"
                  />
                </td>
                <td className="px-4 py-3 align-top">
                  <div className="font-bold text-slate-900">{row.cpId}</div>
                  <div className="text-slate-500">{row.nameTh}</div>
                </td>
                <td className="px-4 py-3 align-top">
                  <div className={`font-bold ${row.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {row.completedFields}/3
                  </div>
                  <div className="text-slate-500">ราคาขาย/ต้นทุน/portion</div>
                </td>
                <td className="px-4 py-3 align-top font-bold text-slate-900">
                  {row.trueCostPerPortion !== null ? formatCurrency(row.trueCostPerPortion, 2) : 'รอข้อมูล'}
                </td>
                <td className={`px-4 py-3 align-top font-bold ${gpStatusClass}`}>
                  {row.calculatedGp !== null ? `${row.calculatedGp}%` : 'รอข้อมูล'}
                </td>
                <td className="px-4 py-3 align-top font-bold text-slate-900">{row.netYieldG.toLocaleString()} g</td>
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
                <td className="px-4 py-3 align-top">
                  <button
                    type="button"
                    onClick={() => onOpenCp(row.cpId)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    เปิดสูตรนี้
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}