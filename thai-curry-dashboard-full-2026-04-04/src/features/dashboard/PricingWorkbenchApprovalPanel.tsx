import type { KeyboardEvent } from 'react';
import {
  getApprovalStatusClass,
  getApprovalStatusLabel,
} from '../../lib/pricing';
import type {
  PricingApprovalStatus,
  PricingAuditEntry,
} from '../../types/pricing';

interface PricingWorkbenchApprovalSectionProps {
  approvalStatus: PricingApprovalStatus;
  latestAudit: PricingAuditEntry | null;
  onApprovalStatusChange: (status: PricingApprovalStatus) => void;
  onReviewNoteBlur: () => void;
  onReviewNoteChange: (value: string) => void;
  onReviewNoteKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  reviewNote: string;
  reviewNoteDirty: boolean;
  reviewedAt: string | null;
}

export function PricingWorkbenchApprovalSection({
  approvalStatus,
  latestAudit,
  onApprovalStatusChange,
  onReviewNoteBlur,
  onReviewNoteChange,
  onReviewNoteKeyDown,
  reviewNote,
  reviewNoteDirty,
  reviewedAt,
}: PricingWorkbenchApprovalSectionProps) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm text-slate-500">สถานะอนุมัติราคา</div>
          <div className={`mt-1 inline-flex rounded-full border px-3 py-1 text-sm font-bold ${getApprovalStatusClass(approvalStatus)}`}>
            {getApprovalStatusLabel(approvalStatus)}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onApprovalStatusChange('draft')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            ตั้งเป็นร่าง
          </button>
          <button
            type="button"
            onClick={() => onApprovalStatusChange('review')}
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100"
          >
            ส่งตรวจทาน
          </button>
          <button
            type="button"
            onClick={() => onApprovalStatusChange('approved')}
            className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f]"
          >
            อนุมัติราคา
          </button>
        </div>
      </div>

      <label className="mt-4 flex flex-col gap-2 text-sm font-bold text-slate-700">
        หมายเหตุการ review
        <textarea
          value={reviewNote}
          onChange={(event) => onReviewNoteChange(event.target.value)}
          onBlur={onReviewNoteBlur}
          onKeyDown={onReviewNoteKeyDown}
          rows={3}
          placeholder="เช่น รออัปเดตราคากะปิ / อนุมัติหลังเช็กราคาวัตถุดิบรอบเช้า"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900 outline-none transition-colors placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
        />
        <span className={`text-xs font-bold ${reviewNoteDirty ? 'text-amber-700' : 'text-slate-400'}`}>
          {reviewNoteDirty ? 'หมายเหตุยังไม่บันทึกลง history' : 'หมายเหตุบันทึกล่าสุดแล้ว'}
        </span>
      </label>

      <div className="mt-3 text-sm text-slate-500">
        อัปเดตล่าสุด: {reviewedAt ? new Date(reviewedAt).toLocaleString('th-TH') : 'ยังไม่มีการ review'}
      </div>
      <div className="mt-2 text-sm text-slate-500">
        กิจกรรมล่าสุด: {latestAudit ? `${latestAudit.message} · ${latestAudit.actorName} · ${new Date(latestAudit.createdAt).toLocaleString('th-TH')}` : 'ยังไม่มี'}
      </div>
    </div>
  );
}