// src/features/ai-predictive-ordering/components/SubmitPanel.tsx
// Human-gated Purchase_Order submission panel: a submission-channel select plus a
// human "Submit" button enabled ONLY when the PO status is `approved`. Submission
// goes through usePoLifecycle().submit (submit_po), validated by submitSchema, and
// records intent only — it sets submission_status = 'pending' and performs NO
// transmission to the supplier (Req 8.6, 9.2). Optional lifecycle transitions
// (draft → under_review → approved, and cancel) are exposed via
// usePoLifecycle().transition; submit_po remains the only path to `submitted`.
//
// Permission-denied (42501) and validation (23514) failures are surfaced as
// NON-RETRYABLE inline warnings; the panel does not auto-retry them.
// Validates: Requirements 8.2, 8.3, 8.6, 9.1, 9.2, 9.3

import { useState } from 'react';
import { usePoLifecycle, type TransitionTargetStatus } from '../hooks/usePoLifecycle';
import { isOrderingRpcError } from '../hooks/orderingErrors';
import { submitSchema } from '../schemas/submitSchema';
import type { PurchaseOrder, PoStatus, SubmissionChannel } from '../types/ordering';

// ===== Constants =====

const CHANNEL_OPTIONS: { value: SubmissionChannel; label: string }[] = [
  { value: 'email', label: 'อีเมล (Email)' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'direct_integration', label: 'เชื่อมต่อโดยตรง (Direct Integration)' },
];

const STATUS_LABELS: Record<PoStatus, string> = {
  draft: 'ฉบับร่าง (Draft)',
  under_review: 'กำลังตรวจสอบ (Under Review)',
  approved: 'อนุมัติแล้ว (Approved)',
  submitted: 'ส่งแล้ว (Submitted)',
  cancelled: 'ยกเลิก (Cancelled)',
};

const STATUS_BADGE_STYLES: Record<PoStatus, string> = {
  draft: 'bg-stone-50 text-stone-700 border-stone-200',
  under_review: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-green-50 text-green-700 border-green-200',
  submitted: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
};

// The lifecycle graph (transition_po never sets `submitted`). The "advance"
// target moves the PO one step forward; `cancelled` is reachable from any
// non-submitted, non-cancelled state.
const ADVANCE_TARGET: Partial<Record<PoStatus, TransitionTargetStatus>> = {
  draft: 'under_review',
  under_review: 'approved',
};

// ===== Helpers =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string }
  | { kind: 'success'; message: string };

function classifyError(error: unknown): Feedback {
  if (isOrderingRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์ดำเนินการกับใบสั่งซื้อของสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations'
        : 'ข้อมูลไม่ผ่านการตรวจสอบ — โปรดตรวจสอบสถานะใบสั่งซื้อและช่องทางการส่ง',
    };
  }
  const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการดำเนินการ';
  return { kind: 'retryable', message };
}

function statusLabel(status: PoStatus): string {
  return STATUS_LABELS[status] ?? status;
}

// ===== Component =====

interface SubmitPanelProps {
  /** The purchase order being reviewed/submitted. */
  purchaseOrder: PurchaseOrder;
}

export function SubmitPanel({ purchaseOrder }: SubmitPanelProps) {
  const [channel, setChannel] = useState<SubmissionChannel>(
    purchaseOrder.submission_channel ?? 'email',
  );
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const { transition, submit } = usePoLifecycle();

  const status = purchaseOrder.status;
  // The human Submit button is the ONLY path to `submitted` and is enabled
  // EXCLUSIVELY when the PO is `approved` (Req 8.2, 8.3).
  const canSubmit = status === 'approved';
  const advanceTarget = ADVANCE_TARGET[status];
  const canCancel = status !== 'submitted' && status !== 'cancelled';

  // Validate the prospective submission payload before enabling the action so a
  // malformed channel surfaces client-side (mirrors submitSchema — Req 9.1).
  const submitCheck = submitSchema.safeParse({
    po_id: purchaseOrder.id,
    submission_channel: channel,
  });

  const busy = transition.isPending || submit.isPending;

  async function handleSubmit() {
    setFeedback(null);
    try {
      await submit.mutateAsync({
        po_id: purchaseOrder.id,
        submission_channel: channel,
      });
      setFeedback({
        kind: 'success',
        message:
          'บันทึกความตั้งใจส่งใบสั่งซื้อแล้ว (สถานะการส่ง: pending) — ยังไม่ได้ส่งถึงซัพพลายเออร์',
      });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  async function handleTransition(target: TransitionTargetStatus) {
    setFeedback(null);
    try {
      await transition.mutateAsync({ po_id: purchaseOrder.id, target_status: target });
      setFeedback({
        kind: 'success',
        message: `เปลี่ยนสถานะเป็น "${statusLabel(target)}" แล้ว`,
      });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-stone-800">
          ส่งใบสั่งซื้อ ({purchaseOrder.supplier_name})
        </h2>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${STATUS_BADGE_STYLES[status]}`}
        >
          {statusLabel(status)}
        </span>
      </div>

      {/* Prominent no-transmission notice (Req 8.6, 9.2). */}
      <div
        className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        role="note"
      >
        <p className="font-semibold">หมายเหตุสำคัญ</p>
        <p>
          การส่งนี้บันทึก<strong>ความตั้งใจในการส่งเท่านั้น</strong> —
          ระบบจะ<strong>ไม่ส่งใบสั่งซื้อไปยังซัพพลายเออร์</strong>โดยอัตโนมัติ
          (This records submission intent only — it does NOT transmit the order to the
          supplier.)
        </p>
      </div>

      {/* Optional lifecycle transitions (never sets `submitted`). */}
      {(advanceTarget || canCancel) && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {advanceTarget && (
            <button
              type="button"
              onClick={() => handleTransition(advanceTarget)}
              disabled={busy}
              aria-label={`เปลี่ยนสถานะเป็น ${statusLabel(advanceTarget)}`}
              className="rounded-xl border border-[#2D5A27]/30 bg-white px-4 py-2 text-sm font-medium text-[#2D5A27] hover:bg-[#2D5A27]/5 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
            >
              {transition.isPending ? 'กำลังเปลี่ยนสถานะ...' : `→ ${statusLabel(advanceTarget)}`}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => handleTransition('cancelled')}
              disabled={busy}
              aria-label="ยกเลิกใบสั่งซื้อ"
              className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
            >
              ยกเลิกใบสั่งซื้อ
            </button>
          )}
        </div>
      )}

      {/* Submission channel + human Submit */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <label htmlFor="submit-channel" className="text-xs font-medium text-stone-700">
            ช่องทางการส่ง (Submission Channel)
          </label>
          <select
            id="submit-channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value as SubmissionChannel)}
            disabled={!canSubmit || busy}
            className="border border-stone-200 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {CHANNEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit || busy || !submitCheck.success}
          aria-disabled={!canSubmit || busy || !submitCheck.success}
          aria-describedby={!canSubmit ? 'submit-disabled-hint' : undefined}
          className="bg-[#2D5A27] text-white font-medium rounded-xl py-3 px-6 hover:bg-[#234a1f] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {submit.isPending ? 'กำลังบันทึก...' : 'ส่งใบสั่งซื้อ (Submit)'}
        </button>
      </div>

      {/* Disabled hint when not yet approved (Req 8.2). */}
      {!canSubmit && (
        <p id="submit-disabled-hint" className="mt-2 text-xs text-stone-500">
          ปุ่มส่งจะใช้งานได้เมื่อใบสั่งซื้ออยู่ในสถานะ “อนุมัติแล้ว (approved)” เท่านั้น
          (สถานะปัจจุบัน: {statusLabel(status)})
        </p>
      )}

      {/* Non-retryable policy warnings (permission / validation). */}
      {feedback?.kind === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">ไม่สามารถดำเนินการได้</span>
          <span>{feedback.message}</span>
          <span className="text-xs text-amber-600">
            การกระทำนี้ถูกปฏิเสธตามนโยบายและจะไม่ลองใหม่อัตโนมัติ
          </span>
        </div>
      )}

      {feedback?.kind === 'retryable' && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}

      {feedback?.kind === 'success' && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
