// src/features/ai-assistant-autonomy-ladder/components/EscalationResolveControl.tsx
// Human resolution control for an open escalation_record. Renders a button that
// calls useResolveEscalation().mutate({ escalation_id }) — the SECURITY DEFINER RPC
// re-checks can_manage_autonomy for the escalation's site, sets resolved_at /
// resolved_by = resolve_actor(), and performs NO retroactive autonomous execution.
// That last point is made explicit to the operator: resolving acknowledges the
// escalation and clears it from the open queue, it does NOT re-run or auto-execute
// the demoted action. Permission-denied (42501) and validation (check_violation)
// surface as NON-RETRYABLE inline warnings; a successful resolution shows a
// confirmation.
// Validates: Requirements 5.4, 11.2

import { useState } from 'react';
import { useResolveEscalation } from '../hooks/useResolveEscalation';
import { isAutonomyRpcError } from '../hooks/autonomyErrors';

interface EscalationResolveControlProps {
  /** The escalation_record id to resolve. */
  escalationId: string;
}

// ===== Error classification (mirrors the predictive-ordering orderingErrors pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string }
  | { kind: 'success'; message: string };

function classifyError(error: unknown): Feedback {
  if (isAutonomyRpcError(error) && error.nonRetryable) {
    const isPermission = error.code === '42501';
    return {
      kind: 'blocked',
      message: isPermission
        ? 'ไม่มีสิทธิ์แก้ไขการยกระดับของสาขานี้ — ต้องเป็น branch_manager ของสาขา หรือ admin/operations'
        : 'ไม่สามารถแก้ไขการยกระดับได้ — รายการนี้อาจถูกแก้ไขไปแล้ว',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการแก้ไขการยกระดับ';
  return { kind: 'retryable', message };
}

// ===== Component =====

export function EscalationResolveControl({
  escalationId,
}: EscalationResolveControlProps) {
  const resolve = useResolveEscalation();
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const resolved = feedback?.kind === 'success';

  async function handleResolve() {
    setFeedback(null);
    try {
      await resolve.mutateAsync({ escalation_id: escalationId });
      setFeedback({
        kind: 'success',
        message:
          'แก้ไขการยกระดับเรียบร้อยแล้ว — การแก้ไขนี้เป็นการรับทราบเท่านั้น ระบบจะไม่ดำเนินการอัตโนมัติย้อนหลัง',
      });
    } catch (error) {
      setFeedback(classifyError(error));
    }
  }

  const disabled = resolve.isPending || resolved;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleResolve}
          disabled={disabled}
          aria-disabled={disabled}
          aria-label="แก้ไขการยกระดับ (Resolve escalation)"
          className="rounded-xl border border-[#2D5A27]/30 bg-white px-4 py-2 text-sm font-medium text-[#2D5A27] transition-colors hover:bg-[#2D5A27]/5 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {resolve.isPending ? 'กำลังแก้ไข...' : 'แก้ไขการยกระดับ (Resolve)'}
        </button>
        <span className="text-xs text-stone-400">
          การแก้ไขไม่ดำเนินการอัตโนมัติย้อนหลัง
        </span>
      </div>

      {/* Non-retryable policy warning (permission / already resolved). */}
      {feedback?.kind === 'blocked' && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <span className="font-semibold">ไม่สามารถแก้ไขได้</span>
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
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {feedback.message}
        </div>
      )}

      {feedback?.kind === 'success' && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800"
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
