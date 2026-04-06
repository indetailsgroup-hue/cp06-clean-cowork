import type { PricingApprovalStatus } from '../../types/pricing';
import type { BulkActionPreview } from './pricingSnapshotInteractionTypes';

export interface PricingSnapshotBulkActionsPanelProps {
  pendingBulkAction: BulkActionPreview | null;
  selectedNonDraftCount: number;
  selectedPassingCount: number;
  selectedReadyCount: number;
  selectedRowsCount: number;
  onCancelBulkAction: () => void;
  onConfirmBulkAction: () => void;
  onHandleBulkApprovePassing: () => void;
  onHandleBulkResetToDraft: () => void;
  onHandleBulkSendReadyToReview: () => void;
  getApprovalStatusLabel: (status: PricingApprovalStatus) => string;
}

export function PricingSnapshotBulkActionsPanel({
  pendingBulkAction,
  selectedNonDraftCount,
  selectedPassingCount,
  selectedReadyCount,
  selectedRowsCount,
  onCancelBulkAction,
  onConfirmBulkAction,
  onHandleBulkApprovePassing,
  onHandleBulkResetToDraft,
  onHandleBulkSendReadyToReview,
  getApprovalStatusLabel,
}: PricingSnapshotBulkActionsPanelProps) {
  return (
    <>
      {selectedRowsCount > 0 && (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">สูตรที่เลือกและข้อมูลครบ</div>
            <div className="mt-1 text-2xl font-black text-[#23461f]">{selectedReadyCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">สูตรที่เลือกและผ่านเกณฑ์ GP</div>
            <div className="mt-1 text-2xl font-black text-[#0f4c81]">{selectedPassingCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-500">สูตรที่เลือกและไม่ใช่ draft</div>
            <div className="mt-1 text-2xl font-black text-[#b45309]">{selectedNonDraftCount}</div>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <button
          type="button"
          onClick={onHandleBulkSendReadyToReview}
          className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100"
        >
          ส่งตรวจทานทุกสูตรที่ข้อมูลครบ
        </button>
        <button
          type="button"
          onClick={onHandleBulkApprovePassing}
          className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f]"
        >
          อนุมัติทุกสูตรที่ผ่านเกณฑ์
        </button>
        <button
          type="button"
          onClick={onHandleBulkResetToDraft}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          ตั้งเป็นร่างทุกสูตรที่ถูกอัปเดตแล้ว
        </button>
        <div className="text-sm text-slate-500">
          ใช้ bulk action เมื่อข้อมูลต้นทุนครบและต้องอัปเดตสถานะหลายสูตรในรอบเดียว
        </div>
      </div>

      {pendingBulkAction && (
        <div className="mt-4 rounded-[1.5rem] border border-amber-200 bg-amber-50 p-4">
          <div className="text-sm font-bold text-amber-800">{pendingBulkAction.title}</div>
          <div className="mt-1 text-sm text-slate-700">{pendingBulkAction.description}</div>
          <div className="mt-2 text-sm text-slate-700">
            จำนวนสูตรที่จะได้รับผลกระทบ: <span className="font-bold text-slate-900">{pendingBulkAction.affectedRows.length}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">กด Esc เพื่อปิดหน้าต่างนี้ได้</div>

          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {pendingBulkAction.affectedRows.length > 0 ? (
              pendingBulkAction.affectedRows.map((row) => (
                <div key={row.cpId} className="rounded-2xl border border-amber-200 bg-white/80 p-3 text-sm">
                  <div className="font-bold text-slate-900">{row.cpId} · {row.nameTh}</div>
                  <div className="mt-1 text-slate-600">สถานะปัจจุบัน: {getApprovalStatusLabel(row.approvalStatus)}</div>
                  <div className="text-slate-600">ข้อมูลครบ: {row.completedFields}/3</div>
                  <div className="text-slate-600">GP จริง: {row.calculatedGp !== null ? `${row.calculatedGp}%` : 'รอข้อมูล'}</div>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 text-sm text-slate-500 md:col-span-2 xl:col-span-3">
                ไม่มีสูตรที่เข้าเงื่อนไขสำหรับ bulk action นี้
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onConfirmBulkAction}
              disabled={pendingBulkAction.affectedRows.length === 0}
              className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f] disabled:cursor-not-allowed disabled:bg-[#b8c8b0]"
            >
              ยืนยันดำเนินการ
            </button>
            <button
              type="button"
              onClick={onCancelBulkAction}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}
    </>
  );
}