// src/features/security-access-federation/components/AccessReviewBoard.tsx
// Access review board: lists in-scope grant decisions, shows overdue status +
// undecided count, and gates completion while undecided grants remain.
// Validates: Requirements 6.2, 6.4, 6.5

import { useCallback } from 'react';
import {
  useReviewDecisions,
} from '../hooks/useReviewDecisions';
import {
  useAccessReviewStatus,
  useCompleteAccessReview,
} from '../hooks/useAccessReviews';
import { ReviewDecisionRow } from './ReviewDecisionRow';

export interface AccessReviewBoardProps {
  /** The access review being worked on */
  reviewId: string;
  /** Callback fired after the review is successfully completed */
  onCompleted?: () => void;
}

export function AccessReviewBoard({ reviewId, onCompleted }: AccessReviewBoardProps) {
  const {
    data: decisions,
    isLoading: decisionsLoading,
    isError: decisionsError,
    error: decisionsErr,
  } = useReviewDecisions(reviewId);

  const { data: status, isLoading: statusLoading } =
    useAccessReviewStatus(reviewId);

  const completeReview = useCompleteAccessReview();

  const undecidedCount = status?.undecided_grants ?? 0;
  const hasUndecided = undecidedCount > 0;
  const isOverdue = status?.status === 'overdue';
  const isCompleted = status?.status === 'completed';

  const handleComplete = useCallback(async () => {
    if (hasUndecided) {
      return;
    }
    try {
      await completeReview.mutateAsync(reviewId);
      onCompleted?.();
    } catch {
      // Error surfaced via completeReview.error
    }
  }, [completeReview, reviewId, hasUndecided, onCompleted]);

  const rows = decisions ?? [];

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isOverdue && (
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700"
              role="status"
            >
              เกินกำหนด
            </span>
          )}
          {isCompleted && (
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-500"
              role="status"
            >
              เสร็จสิ้นแล้ว
            </span>
          )}
          {!statusLoading && status && (
            <span className="text-sm text-stone-600" aria-live="polite">
              ยังไม่ตัดสิน {undecidedCount} จาก {status.total_grants} รายการ
            </span>
          )}
        </div>

        <div className="flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={handleComplete}
            disabled={
              hasUndecided ||
              isCompleted ||
              completeReview.isPending ||
              statusLoading
            }
            aria-disabled={hasUndecided || isCompleted ? 'true' : undefined}
            className="px-6 py-3 bg-[#2D5A27] text-white rounded-xl font-medium hover:bg-[#234A1F] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {completeReview.isPending ? 'กำลังปิดรอบทบทวน...' : 'ปิดรอบทบทวน'}
          </button>
          {hasUndecided && !isCompleted && (
            <p className="text-xs text-amber-600" role="alert">
              ยังมีสิทธิ์ที่ยังไม่ได้ตัดสิน {undecidedCount} รายการ
              ต้องตัดสินทั้งหมดก่อนปิดรอบทบทวน
            </p>
          )}
          {completeReview.isError && (
            <p className="text-xs text-red-500" role="alert">
              {completeReview.error.message}
            </p>
          )}
        </div>
      </div>

      {/* Decisions Table */}
      <div className="overflow-x-auto rounded-2xl border border-stone-200">
        <table className="w-full text-sm" aria-label="รายการสิทธิ์ในรอบทบทวน">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th scope="col" className="text-left px-4 py-3 font-medium text-stone-600">
                บทบาท
              </th>
              <th scope="col" className="text-left px-4 py-3 font-medium text-stone-600">
                รหัสสาขา
              </th>
              <th scope="col" className="text-left px-4 py-3 font-medium text-stone-600">
                ผู้ใช้
              </th>
              <th scope="col" className="text-center px-4 py-3 font-medium text-stone-600">
                สถานะ
              </th>
              <th scope="col" className="text-center px-4 py-3 font-medium text-stone-600">
                การดำเนินการ
              </th>
            </tr>
          </thead>
          <tbody>
            {decisionsLoading && (
              <tr>
                <td colSpan={5} className="text-center px-4 py-8 text-stone-400">
                  กำลังโหลด...
                </td>
              </tr>
            )}
            {decisionsError && (
              <tr>
                <td colSpan={5} className="text-center px-4 py-8 text-red-500">
                  เกิดข้อผิดพลาด: {decisionsErr?.message}
                </td>
              </tr>
            )}
            {!decisionsLoading && !decisionsError && rows.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center px-4 py-8 text-stone-400">
                  ไม่พบสิทธิ์ในรอบทบทวนนี้
                </td>
              </tr>
            )}
            {rows.map((decision) => (
              <ReviewDecisionRow
                key={decision.id}
                reviewId={reviewId}
                decision={decision}
                disabled={isCompleted}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
